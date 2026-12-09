using System.Collections;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Media;
using QRCoder;

namespace QuincaillerieLaurentienne.Desktop.Views;

/// <summary>
/// Code QR dessiné en vecteurs (net à toutes les échelles d'affichage), noir sur blanc avec la marge
/// blanche de 4 modules exigée par la norme : lisible par Google Authenticator, Microsoft Authenticator, etc.
/// Le texte n'est gardé qu'en mémoire, le temps de l'affichage (rien n'est écrit sur le disque).
/// </summary>
public sealed class QrCodeView : Control
{
    public static readonly StyledProperty<string?> TextProperty =
        AvaloniaProperty.Register<QrCodeView, string?>(nameof(Text));

    private List<BitArray>? modules;

    static QrCodeView() => AffectsRender<QrCodeView>(TextProperty);

    public string? Text
    {
        get => GetValue(TextProperty);
        set => SetValue(TextProperty, value);
    }

    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property == TextProperty)
            modules = Encode(Text);
    }

    /// <summary>Matrice des modules, marge de 4 modules comprise; null si rien à afficher.</summary>
    internal static List<BitArray>? Encode(string? text)
    {
        if (string.IsNullOrEmpty(text))
            return null;
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(text, QRCodeGenerator.ECCLevel.M);
        return data.ModuleMatrix.Select(row => new BitArray(row)).ToList();
    }

    public override void Render(DrawingContext context)
    {
        var size = Math.Min(Bounds.Width, Bounds.Height);
        if (size <= 0)
            return;
        var origin = new Point((Bounds.Width - size) / 2, (Bounds.Height - size) / 2);
        context.FillRectangle(Brushes.White, new Rect(origin, new Size(size, size)));
        if (modules is not { Count: > 0 } matrix)
            return;

        // Modules entiers en pixels (pas de demi-pixel flou), le reste devient marge blanche.
        var count = matrix.Count;
        var cell = Math.Max(1, Math.Floor(size / count));
        var offset = origin + new Point((size - cell * count) / 2, (size - cell * count) / 2);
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
                    // Les modules sombres consécutifs d'une ligne forment un seul rectangle.
                    var start = x;
                    while (x + 1 < count && row[x + 1])
                        x++;
                    var left = offset.X + start * cell;
                    var top = offset.Y + y * cell;
                    var right = offset.X + (x + 1) * cell;
                    var bottom = top + cell;
                    path.BeginFigure(new Point(left, top), isFilled: true);
                    path.LineTo(new Point(right, top));
                    path.LineTo(new Point(right, bottom));
                    path.LineTo(new Point(left, bottom));
                    path.EndFigure(isClosed: true);
                }
            }
        }
        context.DrawGeometry(Brushes.Black, null, geometry);
    }
}
