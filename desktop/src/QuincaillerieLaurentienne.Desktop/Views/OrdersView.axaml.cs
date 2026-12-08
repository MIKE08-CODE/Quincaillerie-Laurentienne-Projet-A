using Avalonia.Controls;
using Avalonia.Interactivity;
using Avalonia.Markup.Xaml;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

public partial class OrdersView : UserControl
{
    public OrdersView() => AvaloniaXamlLoader.Load(this);

    private async void OnPrint(object? sender, RoutedEventArgs e)
    {
        if (DataContext is StaffDashboardViewModel model)
            await MainWindow.PrintSelectedAsync(this, model);
    }
}
