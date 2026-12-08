using System.ComponentModel;
using Avalonia.Platform.Storage;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Markup.Xaml;
using Avalonia.Threading;
using QuincaillerieLaurentienne.Desktop.Services;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

/// <summary>
/// Fenêtre du poste : la logique est dans les ViewModels (MVVM). Le code ici ne gère que ce qui
/// relève de la vue : raccourcis clavier, focus, impression et durée d'affichage des confirmations.
/// </summary>
public partial class MainWindow : Window
{
    private static readonly TimeSpan ConfirmationDelay = TimeSpan.FromSeconds(4);

    private readonly StaffDashboardViewModel staff;
    private readonly DispatcherTimer toastTimer;

    // Constructeur sans paramètre exigé par le prévisualiseur XAML; non utilisé à l'exécution.
    public MainWindow() : this(null!) { }

    public MainWindow(StaffDashboardViewModel staff)
    {
        AvaloniaXamlLoader.Load(this);
        this.staff = staff;
        DataContext = staff;
        toastTimer = new DispatcherTimer { Interval = ConfirmationDelay };
        if (staff is null)
            return;

        toastTimer.Tick += (_, _) =>
        {
            toastTimer.Stop();
            if (!staff.MessageIsError)
                staff.Message = "";
        };
        staff.PropertyChanged += OnStaffChanged;
        AddHandler(KeyDownEvent, OnShortcut, RoutingStrategies.Tunnel);
    }

    private void OnStaffChanged(object? sender, PropertyChangedEventArgs e)
    {
        // Une confirmation s'efface seule; une erreur reste jusqu'à ce que l'employé la ferme.
        if (e.PropertyName == nameof(StaffDashboardViewModel.Message))
        {
            toastTimer.Stop();
            if (staff.Message.Length > 0 && !staff.MessageIsError)
                toastTimer.Start();
        }
    }

    private void OnShortcut(object? sender, KeyEventArgs e)
    {
        if (!staff.SignedIn)
            return;

        switch (e.Key)
        {
            case Key.F2:
                staff.ShowSectionCommand.Execute(StaffDashboardViewModel.PickupSection);
                Dispatcher.UIThread.Post(() => this.FindControl<PickupView>("PickupPanel")?.FocusScan(), DispatcherPriority.Input);
                e.Handled = true;
                break;
            case Key.F3:
                staff.ShowSectionCommand.Execute(StaffDashboardViewModel.StockSection);
                Dispatcher.UIThread.Post(() => this.FindControl<StockView>("StockPanel")?.FocusSearch(), DispatcherPriority.Input);
                e.Handled = true;
                break;
            case Key.F5:
                staff.ReloadCommand.Execute(null);
                e.Handled = true;
                break;
            case Key.P when e.KeyModifiers.HasFlag(KeyModifiers.Control) || e.KeyModifiers.HasFlag(KeyModifiers.Meta):
                _ = PrintSelectedAsync(this, staff);
                e.Handled = true;
                break;
        }
    }

    /// <summary>Ouvre le bon de la commande ouverte dans le navigateur, qui lance l'impression.</summary>
    internal static async Task PrintSelectedAsync(Control origin, StaffDashboardViewModel model)
    {
        if (model.Section != StaffDashboardViewModel.OrdersSection || model.SelectedOrder is not { } order)
            return;
        var file = PreparationSlip.Write(order, model.SelectedStore?.ShortName ?? "");
        if (TopLevel.GetTopLevel(origin)?.Launcher is { } launcher)
            await launcher.LaunchFileInfoAsync(file);
    }
}
