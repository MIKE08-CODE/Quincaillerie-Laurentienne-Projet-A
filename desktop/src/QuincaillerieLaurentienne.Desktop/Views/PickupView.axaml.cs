using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Markup.Xaml;
using Avalonia.Media.Imaging;
using Avalonia.Threading;
using QuincaillerieLaurentienne.Desktop.Models;
using QuincaillerieLaurentienne.Desktop.Services;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

/// <summary>
/// Comptoir de cueillette : le champ de lecture garde le focus (un lecteur USB « tape » le code
/// puis Entrée). Entrée retrouve la commande, Entrée encore confirme la remise, Échap annule.
/// La webcam est une troisième voie : le code lu suit exactement le même chemin qu'un code tapé.
/// </summary>
public partial class PickupView : UserControl
{
    private readonly TextBox scan;
    private readonly TextBox lastName;
    private readonly Control webcamPanel;
    private readonly Button webcamButton;
    private readonly Image webcamPreview;
    private readonly Control webcamStarting;
    private StaffDashboardViewModel? subscribed;
    private WebcamScanner? webcam;
    private byte[]? pendingFrame;
    private int previewQueued;

    public PickupView()
    {
        AvaloniaXamlLoader.Load(this);
        scan = this.FindControl<TextBox>("ScanInput")!;
        lastName = this.FindControl<TextBox>("LastNameInput")!;
        webcamPanel = this.FindControl<Control>("WebcamPanel")!;
        webcamButton = this.FindControl<Button>("WebcamButton")!;
        webcamPreview = this.FindControl<Image>("WebcamPreview")!;
        webcamStarting = this.FindControl<Control>("WebcamStarting")!;
        PropertyChanged += (_, e) =>
        {
            if (e.Property != IsVisibleProperty)
                return;
            if (IsVisible)
                Dispatcher.UIThread.Post(FocusScan, DispatcherPriority.Input);
            else
                _ = StopWebcamAsync(); // l'employé change d'écran : la caméra s'éteint
        };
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
        if (e.PropertyName == nameof(StaffDashboardViewModel.PickupState) && Model?.PickupState is "done" or "idle" && IsEffectivelyVisible)
            Dispatcher.UIThread.Post(FocusScan, DispatcherPriority.Input);
        if (e.PropertyName == nameof(StaffDashboardViewModel.SignedIn) && Model?.SignedIn != true)
            Dispatcher.UIThread.Post(() => _ = StopWebcamAsync());
    }

    protected override void OnDetachedFromVisualTree(VisualTreeAttachmentEventArgs e)
    {
        base.OnDetachedFromVisualTree(e);
        _ = StopWebcamAsync();
    }

    // Webcam -----------------------------------------------------------------------------------

    private async void OnWebcam(object? sender, RoutedEventArgs e) => await StartWebcamAsync();

    private async void OnStopWebcam(object? sender, RoutedEventArgs e)
    {
        await StopWebcamAsync();
        FocusScan();
    }

    private async Task StartWebcamAsync()
    {
        if (webcam is not null)
            return;
        var scanner = new WebcamScanner();
        scanner.FrameArrived += OnWebcamFrame;
        scanner.CodeFound += OnWebcamCode;
        webcam = scanner;
        Model?.CancelPickupCommand.Execute(null); // nouvelle lecture : l'ancienne commande affichée disparaît
        webcamButton.IsEnabled = false;
        webcamStarting.IsVisible = true;
        webcamPanel.IsVisible = true;
        try
        {
            await scanner.StartAsync();
        }
        catch (WebcamException error)
        {
            await StopWebcamAsync();
            if (Model is { } model)
            {
                model.MessageIsError = true;
                model.Message = error.Message;
            }
            FocusScan();
        }
    }

    private async Task StopWebcamAsync()
    {
        var scanner = webcam;
        webcam = null;
        webcamPanel.IsVisible = false;
        webcamButton.IsEnabled = true;
        Interlocked.Exchange(ref pendingFrame, null);
        if (webcamPreview.Source is Bitmap shown)
        {
            webcamPreview.Source = null;
            shown.Dispose();
        }
        if (scanner is null)
            return;
        scanner.FrameArrived -= OnWebcamFrame;
        scanner.CodeFound -= OnWebcamCode;
        await scanner.StopAsync();
    }

    /// <summary>Fil de capture : on ne garde que la dernière image, affichée dès que l'interface est libre.</summary>
    private void OnWebcamFrame(byte[] image)
    {
        Interlocked.Exchange(ref pendingFrame, image);
        if (Interlocked.Exchange(ref previewQueued, 1) == 0)
            Dispatcher.UIThread.Post(ShowPendingFrame, DispatcherPriority.Background);
    }

    private void ShowPendingFrame()
    {
        Volatile.Write(ref previewQueued, 0);
        if (Interlocked.Exchange(ref pendingFrame, null) is not { } image || webcam is null)
            return;
        using var stream = new MemoryStream(image);
        var previous = webcamPreview.Source as Bitmap;
        webcamPreview.Source = new Bitmap(stream);
        previous?.Dispose();
        webcamStarting.IsVisible = false;
    }

    /// <summary>Code lu : caméra éteinte, puis même traitement qu'un code scanné à la douchette.</summary>
    private void OnWebcamCode(string text) => Dispatcher.UIThread.Post(async () =>
    {
        await StopWebcamAsync();
        if (Model is not { } model)
            return;
        model.PickupInput = text;
        model.FindPickupCommand.Execute(null);
        FocusScan(); // Entrée confirme ensuite la remise, comme avec le lecteur USB
    });

    public void FocusScan()
    {
        scan.Focus();
        scan.SelectAll();
    }

    private void OnScanKey(object? sender, KeyEventArgs e)
    {
        if (Model is not { } model)
            return;
        if (e.Key == Key.Escape)
        {
            _ = StopWebcamAsync();
            model.CancelPickupCommand.Execute(null);
            e.Handled = true;
        }
        else if (e.Key == Key.Enter)
        {
            e.Handled = true;
            if (model.PickupNeedsLastName && model.PickupLastName.Trim().Length == 0)
                lastName.Focus();
            else
                Advance(model);
        }
    }

    private void OnLastNameKey(object? sender, KeyEventArgs e)
    {
        if (Model is not { } model)
            return;
        if (e.Key == Key.Escape)
        {
            model.CancelPickupCommand.Execute(null);
            e.Handled = true;
        }
        else if (e.Key == Key.Enter)
        {
            e.Handled = true;
            Advance(model);
        }
    }

    /// <summary>Première Entrée : afficher la commande. Seconde Entrée : confirmer la remise.</summary>
    private static void Advance(StaffDashboardViewModel model)
    {
        if (model.PickupState == "found")
            model.ConfirmPickupCommand.Execute(null);
        else
            model.FindPickupCommand.Execute(null);
    }

    private void OnReadyPicked(object? sender, SelectionChangedEventArgs e)
    {
        if (sender is not ListBox { SelectedItem: StaffOrder order } list || Model is not { } model)
            return;
        model.PickReadyCommand.Execute(order);
        list.SelectedItem = null;
        Dispatcher.UIThread.Post(() => lastName.Focus(), DispatcherPriority.Input);
    }
}
