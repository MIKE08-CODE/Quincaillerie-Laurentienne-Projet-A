using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Markup.Xaml;
using Avalonia.Threading;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

/// <summary>
/// Réception : recherche (Entrée), choix de la ligne (le focus passe à la quantité),
/// quantité (chiffres seulement, Entrée ajoute au bordereau).
/// </summary>
public partial class ReceiveView : UserControl
{
    private readonly TextBox quantity;

    public ReceiveView()
    {
        AvaloniaXamlLoader.Load(this);
        quantity = this.FindControl<TextBox>("QuantityInput")!;
        quantity.AddHandler(TextInputEvent, OnQuantityText, Avalonia.Interactivity.RoutingStrategies.Tunnel);
    }

    private StaffDashboardViewModel? Model => DataContext as StaffDashboardViewModel;

    private static void OnQuantityText(object? sender, TextInputEventArgs e)
    {
        if (e.Text is { Length: > 0 } text && !text.All(char.IsAsciiDigit))
            e.Handled = true;
    }

    private void OnSearchKey(object? sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && Model is { } model)
        {
            model.SearchStockCommand.Execute(null);
            e.Handled = true;
        }
    }

    private void OnQuantityKey(object? sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && Model is { } model)
        {
            model.AddReceiptLineCommand.Execute(null);
            e.Handled = true;
        }
    }

    private void OnProductPicked(object? sender, SelectionChangedEventArgs e)
    {
        if (Model?.SelectedStock is not null)
            Dispatcher.UIThread.Post(() => { quantity.Focus(); quantity.SelectAll(); }, DispatcherPriority.Input);
    }
}
