using System.Windows.Controls;
using System.Windows.Input;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

public partial class CatalogView : UserControl
{
    public CatalogView() => InitializeComponent();

    public void FocusSearch() => SearchInput.Focus();

    private void OnSearchKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && DataContext is ProductListViewModel catalog && catalog.LoadCommand.CanExecute(null))
        {
            catalog.LoadCommand.Execute(null);
            e.Handled = true;
        }
    }
}
