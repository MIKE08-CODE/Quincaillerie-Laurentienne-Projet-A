using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Markup.Xaml;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

public partial class CatalogView : UserControl
{
    public CatalogView() => AvaloniaXamlLoader.Load(this);

    private void OnSearchKey(object? sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && DataContext is ProductListViewModel model && model.LoadCommand.CanExecute(null))
        {
            model.LoadCommand.Execute(null);
            e.Handled = true;
        }
    }
}
