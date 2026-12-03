using System.Windows;
using System.Windows.Controls;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

public partial class StaffDashboard : UserControl
{
    public StaffDashboard() => InitializeComponent();

    private async void OnLogin(object sender, RoutedEventArgs e)
    {
        if (DataContext is not StaffDashboardViewModel model)
            return;
        var password = StaffPassword.Password;
        StaffPassword.Clear();
        await model.LoginAsync(password);
    }
}