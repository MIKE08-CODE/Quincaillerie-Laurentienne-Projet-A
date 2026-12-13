using QuincaillerieLaurentienne.Desktop.Services;
using QuincaillerieLaurentienne.Desktop.Views;
using Xunit;

namespace QuincaillerieLaurentienne.Desktop.Tests;

/// <summary>Lecture du QR de cueillette par webcam (A-PCK-02), sans caméra : images synthétiques.</summary>
public sealed class WebcamTests
{
    // Jeton au format de l'API : charge base64url + signature.
    private const string Token = "eyJvIjoiMDAwMDAwMDAtMDAwMC0wMDAwLTAwMDAtMDAwMDAwMDAwMDAxIiwicyI6IjEiLCJlIjo0MTAyNDQ0ODAwfQ.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

    [Theory]
    [InlineData(24, true)]  // format de la webcam sous Linux (V4L2, YUYV converti)
    [InlineData(32, false)] // BGRA de haut en bas
    public void A_qr_code_in_a_camera_frame_is_read(int bits, bool bottomUp)
    {
        var frame = Frame(Token, bits, bottomUp);
        Assert.Equal(Token, QrFrameDecoder.Decode(frame));
    }

    [Fact]
    public void A_frame_without_a_code_or_with_invalid_bytes_gives_nothing()
    {
        Assert.Null(QrFrameDecoder.Decode(Frame(null, 24, true)));
        Assert.Null(QrFrameDecoder.Decode([]));
        Assert.Null(QrFrameDecoder.Decode("pas une image"u8.ToArray()));
        var truncated = Frame(Token, 24, true)[..2000];
        Assert.Null(QrFrameDecoder.Decode(truncated));
    }

    [Theory]
    [InlineData("HP HD Camera: HP IR Camera", true)]
    [InlineData("Integrated Camera: Integrated I", false)]
    [InlineData("Windows Hello Infrared Camera", true)]
    [InlineData("HP HD Camera: HP HD Camera", false)]
    public void Face_recognition_infrared_cameras_are_ignored(string name, bool infrared) =>
        Assert.Equal(infrared, WebcamScanner.IsInfrared(name));

    /// <summary>Image 640 × 480 gris clair, code QR (modules de 5 px) au centre, comme un téléphone tenu devant la caméra.</summary>
    private static byte[] Frame(string? text, int bits, bool bottomUp)
    {
        const int width = 640, height = 480, module = 5;
        var light = new byte[width * height];
        Array.Fill(light, (byte)205);
        if (text is not null)
        {
            var matrix = QrCodeView.Encode(text)!;
            var size = matrix.Count * module;
            var left = (width - size) / 2;
            var top = (height - size) / 2;
            for (var y = 0; y < size; y++)
                for (var x = 0; x < size; x++)
                    light[(top + y) * width + left + x] = matrix[y / module][x / module] ? (byte)25 : (byte)240;
        }

        var bytesPerPixel = bits / 8;
        var stride = (width * bytesPerPixel + 3) & ~3;
        var bmp = new byte[54 + stride * height];
        bmp[0] = (byte)'B';
        bmp[1] = (byte)'M';
        BitConverter.GetBytes(bmp.Length).CopyTo(bmp, 2);
        BitConverter.GetBytes(54).CopyTo(bmp, 10);
        BitConverter.GetBytes(40).CopyTo(bmp, 14);
        BitConverter.GetBytes(width).CopyTo(bmp, 18);
        BitConverter.GetBytes(bottomUp ? height : -height).CopyTo(bmp, 22);
        BitConverter.GetBytes((short)1).CopyTo(bmp, 26);
        BitConverter.GetBytes((short)bits).CopyTo(bmp, 28);
        for (var y = 0; y < height; y++)
        {
            var row = 54 + (bottomUp ? height - 1 - y : y) * stride;
            for (var x = 0; x < width; x++)
            {
                var value = light[y * width + x];
                var p = row + x * bytesPerPixel;
                bmp[p] = bmp[p + 1] = bmp[p + 2] = value;
                if (bytesPerPixel == 4)
                    bmp[p + 3] = 255;
            }
        }
        return bmp;
    }
}
