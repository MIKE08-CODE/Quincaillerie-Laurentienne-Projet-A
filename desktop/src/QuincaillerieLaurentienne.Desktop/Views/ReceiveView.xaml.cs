using System.Windows.Controls;
using System.Windows.Input;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

public partial class ReceiveView : UserControl
{
    public ReceiveView() => InitializeComponent();


    private void OnSearchKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && DataContext is StaffDashboardViewModel staff)
        {
            staff.SearchStockCommand.Execute(null);
            e.Handled = true;
        }
    }
}
