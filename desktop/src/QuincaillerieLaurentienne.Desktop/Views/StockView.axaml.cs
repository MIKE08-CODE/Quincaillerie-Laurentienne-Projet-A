using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Markup.Xaml;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

public partial class StockView : UserControl
{
    private readonly TextBox search;

    public StockView()
    {
        AvaloniaXamlLoader.Load(this);
        search = this.FindControl<TextBox>("SearchInput")!;
    }

    public void FocusSearch()
    {
        search.Focus();
        search.SelectAll();
    }

    private void OnSearchKey(object? sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && DataContext is StaffDashboardViewModel model)
        {
            model.SearchStockCommand.Execute(null);
            e.Handled = true;
        }
    }
}
