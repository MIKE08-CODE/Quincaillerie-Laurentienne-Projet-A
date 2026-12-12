using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media.Imaging;
using QuincaillerieLaurentienne.Desktop.I18n;
using QuincaillerieLaurentienne.Desktop.Models;
using QuincaillerieLaurentienne.Desktop.Services;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

/// <summary>
/// Écran de cueillette. La caméra n'est allumée qu'à la demande de l'employé et s'éteint dès qu'un code
/// est lu ou que l'écran est quitté; les images ne servent qu'à l'aperçu et ne sont jamais enregistrées.
/// </summary>
public partial class PickupView : UserControl
{
    private WebcamScanner? scanner;

    public PickupView() => InitializeComponent();

    private StaffDashboardViewModel? Staff => DataContext as StaffDashboardViewModel;

    public void FocusScan() => ScanInput.Focus();

    private void OnScanKeyDown(object sender, KeyEventArgs e)
    {
        // Les lecteurs de codes à main tapent le code puis « Entrée ».
        if (e.Key == Key.Enter && Staff is { } staff)
        {
            staff.FindPickupCommand.Execute(null);
            e.Handled = true;
        }
    }

    private void OnReadyPicked(object sender, MouseButtonEventArgs e) => PickSelected(sender);

    private void OnReadyKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter)
        {
            PickSelected(sender);
            e.Handled = true;
        }
    }

    private void PickSelected(object sender)
    {
        if (sender is ListBox { SelectedItem: StaffOrder order } && Staff is { } staff)
            staff.PickReadyCommand.Execute(order);
    }

    private async void OnCameraClick(object sender, RoutedEventArgs e)
    {
        if (scanner is not null)
        {
            await StopCameraAsync();
            return;
        }

        scanner = new WebcamScanner();
        scanner.FrameArrived += frame => Dispatcher.BeginInvoke(() => ShowFrame(frame));
        scanner.CodeFound += code => Dispatcher.BeginInvoke(async () => await OnCodeFoundAsync(code));
        try
        {
            CameraStatus.Text = Loc.T("pickup.cameraOn");
            CameraButton.Content = Loc.T("pickup.stopScan");
            await scanner.StartAsync();
        }
        catch (WebcamException error)
        {
            await StopCameraAsync();
            CameraStatus.Text = error.Message;
        }
    }

    private async Task OnCodeFoundAsync(string code)
    {
        await StopCameraAsync();
        if (Staff is not { } staff)
            return;
        staff.PickupInput = code;
        staff.FindPickupCommand.Execute(null);
    }

    private void ShowFrame(byte[] bmp)
    {
        if (scanner is null)
            return;
        var image = new BitmapImage();
        image.BeginInit();
        image.CacheOption = BitmapCacheOption.OnLoad;
        image.StreamSource = new MemoryStream(bmp);
        image.EndInit();
        image.Freeze();
        Preview.Source = image;
    }

    private async Task StopCameraAsync()
    {
        var current = scanner;
        scanner = null;
        Preview.Source = null;
        CameraStatus.Text = "";
        CameraButton.Content = Loc.T("pickup.scan");
        if (current is not null)
            await current.DisposeAsync();
    }

    private async void OnVisibleChanged(object sender, DependencyPropertyChangedEventArgs e)
    {
        if (e.NewValue is false)
            await StopCameraAsync();
    }
}
