using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Markup.Xaml;
using Avalonia.Threading;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

public partial class LoginView : UserControl
{
    private readonly TextBox email;
    private readonly TextBox password;
    private readonly TextBox mfa;
    private readonly TextBox setup;
    private StaffDashboardViewModel? subscribed;

    public LoginView()
    {
        AvaloniaXamlLoader.Load(this);
        email = this.FindControl<TextBox>("EmailInput")!;
        password = this.FindControl<TextBox>("PasswordInput")!;
        mfa = this.FindControl<TextBox>("MfaInput")!;
        mfa.TextChanged += OnMfaChanged;
        mfa.AddHandler(TextInputEvent, OnDigitsOnly, RoutingStrategies.Tunnel);
        setup = this.FindControl<TextBox>("SetupInput")!;
        setup.TextChanged += OnSetupChanged;
        setup.AddHandler(TextInputEvent, OnDigitsOnly, RoutingStrategies.Tunnel);
    }

    private StaffDashboardViewModel? Model => DataContext as StaffDashboardViewModel;

    protected override void OnDataContextChanged(EventArgs e)
    {
        base.OnDataContextChanged(e);
        if (subscribed is not null)
            subscribed.PropertyChanged -= OnModelChanged;
        subscribed = Model;
        if (subscribed is not null)
            subscribed.PropertyChanged += OnModelChanged;
    }

    private void OnModelChanged(object? sender, System.ComponentModel.PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(StaffDashboardViewModel.AwaitingMfa) or nameof(StaffDashboardViewModel.SignedIn)
            or nameof(StaffDashboardViewModel.SettingUpMfa))
            Dispatcher.UIThread.Post(FocusCurrentStep, DispatcherPriority.Input);
    }

    protected override void OnAttachedToVisualTree(VisualTreeAttachmentEventArgs e)
    {
        base.OnAttachedToVisualTree(e);
        Dispatcher.UIThread.Post(FocusCurrentStep, DispatcherPriority.Input);
    }

    private async void OnLogin(object? sender, RoutedEventArgs e) => await LoginAsync();

    private async Task LoginAsync()
    {
        if (Model is not { Working: false } model)
            return;
        // Le mot de passe ne passe jamais par une propriété liée : il est lu puis effacé.
        var secret = password.Text ?? "";
        password.Text = "";
        await model.LoginAsync(secret);
        if (!model.SignedIn && !model.AwaitingMfa && !model.SettingUpMfa)
            password.Focus();
    }

    /// <summary>Entrée dans le courriel passe au mot de passe; dans le mot de passe, connecte.</summary>
    private async void OnCredentialKey(object? sender, KeyEventArgs e)
    {
        if (e.Key != Key.Enter)
            return;
        e.Handled = true;
        if (sender == email && string.IsNullOrEmpty(password.Text))
            password.Focus();
        else
            await LoginAsync();
    }

    private void OnMfaKey(object? sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && Model is { } model)
        {
            model.VerifyCommand.Execute(null);
            e.Handled = true;
        }
    }

    private void OnSetupKey(object? sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && Model is { } model)
        {
            model.EnableMfaCommand.Execute(null);
            e.Handled = true;
        }
    }

    /// <summary>Comme à la connexion : le sixième chiffre active la MFA.</summary>
    private void OnSetupChanged(object? sender, TextChangedEventArgs e)
    {
        if (Model is { Working: false, SettingUpMfa: true } model && setup.Text is { Length: 6 } code && code.All(char.IsAsciiDigit))
        {
            model.MfaCode = code;
            model.EnableMfaCommand.Execute(null);
        }
    }

    private void OnDigitsOnly(object? sender, TextInputEventArgs e)
    {
        if (e.Text is { } text && !text.All(char.IsAsciiDigit))
            e.Handled = true;
    }

    /// <summary>Le sixième chiffre lance la vérification : pas besoin d'aller chercher le bouton.</summary>
    private void OnMfaChanged(object? sender, TextChangedEventArgs e)
    {
        if (Model is { Working: false } model && mfa.Text is { Length: 6 } code && code.All(char.IsAsciiDigit))
        {
            model.MfaCode = code; // la liaison peut ne pas avoir encore transmis le dernier chiffre
            model.VerifyCommand.Execute(null);
        }
    }

    private void FocusCurrentStep()
    {
        if (!IsEffectivelyVisible)
            return;
        if (Model?.SettingUpMfa == true)
            setup.Focus();
        else if (Model?.AwaitingMfa == true)
            mfa.Focus();
        else if (string.IsNullOrEmpty(email.Text))
            email.Focus();
        else
            password.Focus();
    }
}
