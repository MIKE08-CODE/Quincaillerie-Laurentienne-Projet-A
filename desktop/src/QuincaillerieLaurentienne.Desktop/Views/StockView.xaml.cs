using System.IO;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using Microsoft.Win32;
using QuincaillerieLaurentienne.Desktop.I18n;
using System.Windows.Input;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

public partial class StockView : UserControl
{
    public StockView() => InitializeComponent();

    public void FocusSearch() => SearchInput.Focus();

    /// <summary>Stock faible en CSV (A-INV-04) : l'employé choisit l'emplacement du fichier.</summary>
    private async void OnExportCsv(object sender, RoutedEventArgs e)
    {
        if (DataContext is not StaffDashboardViewModel staff || await staff.LowStockCsvAsync() is not { } csv)
            return;
        var dialog = new SaveFileDialog
        {
            Filter = "CSV (*.csv)|*.csv",
            FileName = $"stock-faible-{DateTime.Now:yyyy-MM-dd}.csv",
            Title = Loc.T("stock.exportCsv"),
        };
        if (dialog.ShowDialog(Window.GetWindow(this)) == true)
            await File.WriteAllTextAsync(dialog.FileName, csv, new UTF8Encoding(false));
    }

    private void OnSearchKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && DataContext is StaffDashboardViewModel staff)
        {
            staff.SearchStockCommand.Execute(null);
            e.Handled = true;
        }
    }
}
