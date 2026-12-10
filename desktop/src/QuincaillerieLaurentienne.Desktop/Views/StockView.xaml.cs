using System.Windows.Controls;
using System.Windows.Input;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

public partial class StockView : UserControl
{
    public StockView() => InitializeComponent();

    public void FocusSearch() => SearchInput.Focus();

    private void OnSearchKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && DataContext is StaffDashboardViewModel staff)
        {
            staff.SearchStockCommand.Execute(null);
            e.Handled = true;
        }
    }
}
