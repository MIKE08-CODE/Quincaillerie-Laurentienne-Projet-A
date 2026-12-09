using System.Net.Http;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;
using QuincaillerieLaurentienne.Desktop.Services;
using QuincaillerieLaurentienne.Desktop.ViewModels;
using QuincaillerieLaurentienne.Desktop.Views;

namespace QuincaillerieLaurentienne.Desktop;

/// <summary>Point d'entrée : lit la configuration, crée le client de l'API et ouvre la fenêtre.</summary>
public partial class App : Application
{
    private HttpClient? http;

    public override void Initialize() => AvaloniaXamlLoader.Load(this);

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            try
            {
                var settings = SettingsLoader.Load();
                http = CatalogApiClient.CreateHttpClient(settings);
                desktop.MainWindow = new MainWindow(new StaffDashboardViewModel(new StaffApiClient(http)));
            }
            catch (Exception ex) when (ex is InvalidOperationException or System.Text.Json.JsonException)
            {
                desktop.MainWindow = ConfigurationError(ex.Message);
            }
            desktop.Exit += (_, _) => http?.Dispose();
        }
        base.OnFrameworkInitializationCompleted();
    }

    /// <summary>Configuration illisible : on l'explique au lieu de fermer sans un mot.</summary>
    private static Window ConfigurationError(string message) => new()
    {
        Title = "Quincaillerie Laurentienne",
        Width = 520,
        SizeToContent = SizeToContent.Height,
        WindowStartupLocation = WindowStartupLocation.CenterScreen,
        Content = new TextBlock
        {
            Text = $"Configuration invalide : {message}\n\nCorrigez appsettings.json ou la variable QL_API_BASE_URL, puis relancez.",
            TextWrapping = Avalonia.Media.TextWrapping.Wrap,
            Margin = new Thickness(24)
        }
    };
}
