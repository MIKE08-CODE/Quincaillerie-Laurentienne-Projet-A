using ZXing;
using ZXing.Common;

namespace QuincaillerieLaurentienne.Desktop.Services;

/// <summary>
/// Lit un code QR dans une image de webcam (A-PCK-02; le cahier cite « une bibliothèque webcam comme
/// ZXing.Net »). L'image arrive au format BMP (24 ou 32 bits), tel que FlashCap la fournit; elle est
/// réduite en niveaux de gris en mémoire puis oubliée : rien n'est enregistré.
/// </summary>
public static class QrFrameDecoder
{
    private static readonly DecodingOptions Options = new()
    {
        PossibleFormats = [BarcodeFormat.QR_CODE],
        TryHarder = true,
        // Code clair sur fond sombre (téléphone en mode sombre) : lisible aussi.
        TryInverted = true
    };

    /// <summary>Texte du code QR, ou null si l'image n'en contient pas de lisible.</summary>
    public static string? Decode(byte[] bmp)
    {
        if (!TryReadGray(bmp, out var gray, out var width, out var height))
            return null;
        var source = new RGBLuminanceSource(gray, width, height, RGBLuminanceSource.BitmapFormat.Gray8);
        var reader = new BarcodeReaderGeneric { Options = Options, AutoRotate = true };
        return reader.Decode(source)?.Text;
    }

    /// <summary>BMP non compressé (24 ou 32 bits, de bas en haut ou de haut en bas) vers niveaux de gris.</summary>
    internal static bool TryReadGray(byte[] bmp, out byte[] gray, out int width, out int height)
    {
        gray = [];
        width = height = 0;
        if (bmp.Length < 54 || bmp[0] != 'B' || bmp[1] != 'M')
            return false;

        var offset = BitConverter.ToInt32(bmp, 10);
        width = BitConverter.ToInt32(bmp, 18);
        var rawHeight = BitConverter.ToInt32(bmp, 22);
        var bits = BitConverter.ToInt16(bmp, 28);
        var compression = BitConverter.ToInt32(bmp, 30);
        height = Math.Abs(rawHeight);
        // 0 = BI_RGB, 3 = BI_BITFIELDS (32 bits BGRA) : seuls formats produits par la capture.
        if (width <= 0 || height <= 0 || bits is not (24 or 32) || compression is not (0 or 3))
            return false;

        var bytesPerPixel = bits / 8;
        var stride = (width * bytesPerPixel + 3) & ~3; // lignes alignées sur 4 octets
        if (offset < 0 || (long)offset + (long)stride * height > bmp.Length)
            return false;

        var bottomUp = rawHeight > 0;
        gray = new byte[width * height];
        for (var y = 0; y < height; y++)
        {
            var row = offset + (bottomUp ? height - 1 - y : y) * stride;
            var target = y * width;
            for (var x = 0; x < width; x++)
            {
                var p = row + x * bytesPerPixel;
                // Luminance (BT.601) en entiers : B, V, R dans cet ordre en BMP.
                gray[target + x] = (byte)((bmp[p] * 29 + bmp[p + 1] * 150 + bmp[p + 2] * 77) >> 8);
            }
        }
        return true;
    }
}
