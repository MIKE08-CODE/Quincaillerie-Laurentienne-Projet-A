using System.Windows;
using System.Windows.Documents;
using System.Windows.Media;
using QuincaillerieLaurentienne.Desktop.I18n;
using QuincaillerieLaurentienne.Desktop.Models;

namespace QuincaillerieLaurentienne.Desktop.Services;

/// <summary>
/// Bon de préparation (A.8.3) : document WPF construit en mémoire, prévisualisé puis imprimé par la
/// boîte d'impression de Windows. Aucun fichier n'est écrit (le bon contient le nom du client).
/// </summary>
public static class PreparationSlip
{
    public static FlowDocument Build(StaffOrder order, string store)
    {
        var ink = new SolidColorBrush(Color.FromRgb(0x16, 0x19, 0x1A));
        var muted = new SolidColorBrush(Color.FromRgb(0x5F, 0x67, 0x63));
        var document = new FlowDocument
        {
            PagePadding = new Thickness(56),
            ColumnWidth = double.PositiveInfinity,
            FontFamily = new FontFamily("Segoe UI"),
            FontSize = 13,
            Foreground = ink,
        };
        document.Blocks.Add(new Paragraph(new Run(Loc.T("slip.eyebrow"))) { Foreground = muted, FontSize = 11, Margin = new Thickness(0) });
        document.Blocks.Add(new Paragraph(new Run(order.Number)) { FontSize = 24, FontWeight = FontWeights.SemiBold, Margin = new Thickness(0, 4, 0, 0) });
        var meta = store.Length > 0 ? $"{order.Summary} · {store}" : order.Summary;
        document.Blocks.Add(new Paragraph(new Run(meta)) { Foreground = muted, Margin = new Thickness(0, 2, 0, 18) });

        var table = new Table { CellSpacing = 0 };
        table.Columns.Add(new TableColumn { Width = new GridLength(36) });
        table.Columns.Add(new TableColumn { Width = new GridLength(1, GridUnitType.Star) });
        table.Columns.Add(new TableColumn { Width = new GridLength(70) });
        var rows = new TableRowGroup();
        rows.Rows.Add(Row(muted, FontWeights.SemiBold, "", Loc.T("slip.item"), Loc.T("slip.quantity")));
        foreach (var line in order.Items)
            rows.Rows.Add(Row(ink, FontWeights.Normal, "☐", line.Name, line.Quantity.ToString(Loc.Instance.Culture)));
        table.RowGroups.Add(rows);
        document.Blocks.Add(table);
        document.Blocks.Add(new Paragraph(new Run(Loc.F("slip.signature", order.ItemsDisplay))) { Foreground = muted, Margin = new Thickness(0, 28, 0, 0) });
        return document;
    }

    private static TableRow Row(Brush brush, FontWeight weight, string box, string name, string quantity)
    {
        var row = new TableRow();
        row.Cells.Add(Cell(box, brush, weight, TextAlignment.Left));
        row.Cells.Add(Cell(name, brush, weight, TextAlignment.Left));
        row.Cells.Add(Cell(quantity, brush, weight, TextAlignment.Right));
        return row;
    }

    private static TableCell Cell(string text, Brush brush, FontWeight weight, TextAlignment alignment) =>
        new(new Paragraph(new Run(text)) { TextAlignment = alignment, Margin = new Thickness(0, 6, 0, 6) })
        {
            Foreground = brush,
            FontWeight = weight,
            BorderBrush = new SolidColorBrush(Color.FromRgb(0xD9, 0xDD, 0xD6)),
            BorderThickness = new Thickness(0, 0, 0, 1),
        };
}
