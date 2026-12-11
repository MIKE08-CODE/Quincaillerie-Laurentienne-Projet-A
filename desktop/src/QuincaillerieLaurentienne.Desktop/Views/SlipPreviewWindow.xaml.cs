using System.Printing;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using QuincaillerieLaurentienne.Desktop.I18n;
using QuincaillerieLaurentienne.Desktop.Models;
using QuincaillerieLaurentienne.Desktop.Services;

namespace QuincaillerieLaurentienne.Desktop.Views;

/// <summary>Aperçu du bon de préparation, puis impression (A.8.3). Le document reste en mémoire.</summary>
public partial class SlipPreviewWindow : Window
{
    private readonly StaffOrder order;
    private readonly string store;

    public SlipPreviewWindow(StaffOrder order, string store)
    {
        InitializeComponent();
        this.order = order;
        this.store = store;
        Viewer.Document = PreparationSlip.Build(order, store);
    }

    private void OnPrint(object sender, RoutedEventArgs e)
    {
        var dialog = new PrintDialog();
        if (dialog.ShowDialog() != true)
            return;
        try
        {
            // Document neuf, mis en page au format de l'imprimante choisie (l'aperçu garde le sien).
            var document = PreparationSlip.Build(order, store);
            document.PageWidth = dialog.PrintableAreaWidth;
            document.PageHeight = dialog.PrintableAreaHeight;
            dialog.PrintDocument(((IDocumentPaginatorSource)document).DocumentPaginator, Loc.F("slip.jobName", order.Number));
            Status.Foreground = (System.Windows.Media.Brush)FindResource("OkBrush");
            Status.Text = Loc.T("slip.sent");
        }
        catch (Exception error) when (error is PrintingCanceledException or PrintQueueException or PrintSystemException
                                          or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            Status.Foreground = (System.Windows.Media.Brush)FindResource("DangerBrush");
            Status.Text = Loc.T("slip.failed");
        }
    }
}
