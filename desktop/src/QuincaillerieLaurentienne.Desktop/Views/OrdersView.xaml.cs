using System.Windows;
using System.Windows.Controls;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

public partial class OrdersView : UserControl
{
    public OrdersView() => InitializeComponent();

    /// <summary>Bon de préparation (A.8.3) : aperçu, puis impression par la boîte de dialogue de Windows.</summary>
    private void OnPrint(object sender, RoutedEventArgs e)
    {
        if (DataContext is StaffDashboardViewModel { SelectedOrder: { } order } staff)
            new SlipPreviewWindow(order, staff.SelectedStore?.ShortName ?? "") { Owner = Window.GetWindow(this) }.ShowDialog();
    }
}
