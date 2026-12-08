using FlashCap;

namespace QuincaillerieLaurentienne.Desktop.Services;

/// <summary>
/// Lecture du code QR de cueillette par webcam (A-PCK-02), avec FlashCap (Windows : DirectShow,
/// Linux : V4L2). Les images restent en mémoire : chacune sert à l'aperçu et à la lecture, puis est
/// oubliée. La caméra est arrêtée dès qu'un code est lu ou que l'employé quitte l'écran.
/// </summary>
public sealed class WebcamScanner : IAsyncDisposable
{
    /// <summary>Définition visée : suffisante pour un QR présenté à 15–30 cm, légère à analyser.</summary>
    private const int TargetWidth = 640;
    private const int TargetHeight = 480;

    private CaptureDevice? device;
    private int decoding;
    private int found;

    /// <summary>Image BMP pour l'aperçu (fil de capture : à transmettre au fil d'interface).</summary>
    public event Action<byte[]>? FrameArrived;

    /// <summary>Texte du code QR lu (une seule fois par démarrage).</summary>
    public event Action<string>? CodeFound;

    public bool IsRunning => device is not null;

    public async Task StartAsync()
    {
        if (device is not null)
            return;
        var (descriptor, characteristics) = ChooseCamera()
            ?? throw new WebcamException("Aucune webcam utilisable n’a été détectée. Branchez-en une, ou utilisez le lecteur USB ou la saisie manuelle.");

        found = 0;
        try
        {
            device = await descriptor.OpenAsync(characteristics, OnFrame);
            await device.StartAsync();
        }
        catch (Exception error) when (error is not WebcamException)
        {
            await StopAsync();
            throw new WebcamException("Impossible d’ouvrir la webcam : elle est peut-être utilisée par une autre application, ou l’accès à la caméra est refusé.");
        }
    }

    public async Task StopAsync()
    {
        var current = device;
        device = null;
        if (current is null)
            return;
        try
        {
            await current.StopAsync();
        }
        catch (Exception)
        {
            // Caméra débranchée pendant la lecture : il n'y a plus rien à arrêter.
        }
        current.Dispose();
    }

    public async ValueTask DisposeAsync() => await StopAsync();

    private void OnFrame(PixelBufferScope scope)
    {
        if (Volatile.Read(ref found) != 0)
            return;
        var image = scope.Buffer.CopyImage();
        FrameArrived?.Invoke(image);

        // Une seule analyse à la fois : les images reçues pendant l'analyse ne servent qu'à l'aperçu.
        if (Interlocked.CompareExchange(ref decoding, 1, 0) != 0)
            return;
        _ = Task.Run(() =>
        {
            try
            {
                if (QrFrameDecoder.Decode(image) is { Length: > 0 } text && Interlocked.Exchange(ref found, 1) == 0)
                    CodeFound?.Invoke(text);
            }
            finally
            {
                Volatile.Write(ref decoding, 0);
            }
        });
    }

    /// <summary>
    /// Caméra couleur (les caméras infrarouges de reconnaissance faciale sont écartées) et format non
    /// compressé le plus proche de 640 × 480 : il arrive en BMP, directement lisible par le décodeur.
    /// </summary>
    internal static (CaptureDeviceDescriptor, VideoCharacteristics)? ChooseCamera()
    {
        var candidates =
            from descriptor in new CaptureDevices().EnumerateDescriptors()
            where !IsInfrared(descriptor.Name)
            from format in descriptor.Characteristics
            where IsUncompressed(format.PixelFormat) && format.Width >= 320 && format.Height >= 240
            orderby Math.Abs(format.Width * format.Height - TargetWidth * TargetHeight),
                (double)format.FramesPerSecond descending
            select (descriptor, format);
        return candidates.Cast<(CaptureDeviceDescriptor, VideoCharacteristics)?>().FirstOrDefault();
    }

    internal static bool IsInfrared(string name) =>
        name.Contains(" IR ", StringComparison.OrdinalIgnoreCase)
        || name.EndsWith(" IR", StringComparison.OrdinalIgnoreCase)
        || name.Contains("IR Camera", StringComparison.OrdinalIgnoreCase)
        || name.Contains("Infrared", StringComparison.OrdinalIgnoreCase)
        || name.Contains("Infrarouge", StringComparison.OrdinalIgnoreCase);

    private static bool IsUncompressed(PixelFormats format) =>
        format is not (PixelFormats.Unknown or PixelFormats.JPEG or PixelFormats.PNG);
}

/// <summary>Problème de webcam, avec un message destiné à l'employé.</summary>
public sealed class WebcamException(string message) : Exception(message);
