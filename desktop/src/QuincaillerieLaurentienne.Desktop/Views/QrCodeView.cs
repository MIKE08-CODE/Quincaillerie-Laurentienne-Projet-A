using System.Collections;
using System.Windows;
using System.Windows.Media;
using ZXing.QrCode.Internal;

namespace QuincaillerieLaurentienne.Desktop.Views;

/// <summary>
/// Code QR dessiné en vecteurs (net à toutes les échelles), noir sur blanc avec la marge de 4 modules
/// exigée par la norme. Encodé par ZXing.Net, déjà utilisé pour la lecture : aucune dépendance de plus.
/// Le texte n'est gardé qu'en mémoire le temps de l'affichage (rien n'est écrit sur le disque).
/// </summary>
public sealed class QrCodeView : FrameworkElement
{
    private const int QuietZone = 4;

    public static readonly DependencyProperty TextProperty = DependencyProperty.Register(
        nameof(Text), typeof(string), typeof(QrCodeView),
        new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender,
            (target, _) => ((QrCodeView)target).modules = Encode(((QrCodeView)target).Text)));

    private List<BitArray>? modules;

    public string? Text
    {
        get => (string?)GetValue(TextProperty);
        set => SetValue(TextProperty, value);
    }

    /// <summary>Matrice des modules, marge de 4 modules comprise; null si rien à afficher.</summary>
    internal static List<BitArray>? Encode(string? text)
    {
        if (string.IsNullOrEmpty(text))
            return null;
        var matrix = Encoder.encode(text, ErrorCorrectionLevel.M).Matrix;
        var size = matrix.Width + 2 * QuietZone;
        var rows = new List<BitArray>(size);
        for (var y = 0; y < size; y++)
        {
            var row = new BitArray(size);
            var my = y - QuietZone;
            if (my >= 0 && my < matrix.Height)
                for (var x = 0; x < matrix.Width; x++)
                    row[x + QuietZone] = matrix[x, my] == 1;
            rows.Add(row);
        }
        return rows;
    }

    protected override void OnRender(DrawingContext context)
    {
        var size = Math.Min(ActualWidth, ActualHeight);
        if (size <= 0)
            return;
        var origin = new Point((ActualWidth - size) / 2, (ActualHeight - size) / 2);
        context.DrawRectangle(Brushes.White, null, new Rect(origin, new Size(size, size)));
        if (modules is not { Count: > 0 } matrix)
            return;
        var count = matrix.Count;
        var cell = Math.Max(1, Math.Floor(size / count));
        var offset = new Point(origin.X + (size - cell * count) / 2, origin.Y + (size - cell * count) / 2);
        var geometry = new StreamGeometry();
        using (var path = geometry.Open())
        {
            for (var y = 0; y < count; y++)
            {
                var row = matrix[y];
                for (var x = 0; x < count; x++)
                {
                    if (!row[x])
                        continue;
                    var start = x;
                    while (x + 1 < count && row[x + 1])
                        x++;
                    var left = offset.X + start * cell;
                    var top = offset.Y + y * cell;
                    path.BeginFigure(new Point(left, top), isFilled: true, isClosed: true);
                    path.PolyLineTo([new Point(offset.X + (x + 1) * cell, top),
                        new Point(offset.X + (x + 1) * cell, top + cell), new Point(left, top + cell)], true, false);
                }
            }
        }
        geometry.Freeze();
        context.DrawGeometry(Brushes.Black, null, geometry);
    }
}
