using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

/// <summary>
/// Connexion du personnel. Le mot de passe reste dans le PasswordBox (non lié, comme le veut WPF) et
/// n'est transmis au ViewModel qu'au moment de la connexion, puis effacé.
/// </summary>
public partial class LoginView : UserControl
{
    public LoginView() => InitializeComponent();

    private async void OnLogin(object sender, RoutedEventArgs e)
    {
        if (DataContext is not StaffDashboardViewModel staff)
            return;
        var password = PasswordInput.Password;
        PasswordInput.Clear();
        await staff.LoginAsync(password);
    }

    private void OnPasswordKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter)
        {
            OnLogin(sender, e);
            e.Handled = true;
        }
    }
}
