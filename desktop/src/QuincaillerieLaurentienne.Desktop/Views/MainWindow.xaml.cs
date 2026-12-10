using System.ComponentModel;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Threading;
using QuincaillerieLaurentienne.Desktop.I18n;
using QuincaillerieLaurentienne.Desktop.ViewModels;

namespace QuincaillerieLaurentienne.Desktop.Views;

/// <summary>
/// Fenêtre du poste. La logique est dans les ViewModels (MVVM) : le code ici ne gère que la vue
/// (langue, raccourcis clavier, focus et durée d'affichage des confirmations).
/// </summary>
public partial class MainWindow : Window
{
    private static readonly TimeSpan ConfirmationDelay = TimeSpan.FromSeconds(4);
    private readonly ProductListViewModel catalog;
    private readonly StaffDashboardViewModel staff;
    private readonly LanguageStore languages;
    private readonly DispatcherTimer toastTimer;

    public MainWindow(ProductListViewModel catalog, StaffDashboardViewModel staff, LanguageStore? languages = null)
    {
        InitializeComponent();
        this.catalog = catalog;
        this.staff = staff;
        this.languages = languages ?? new LanguageStore();
        DataContext = staff;
        CatalogPanel.DataContext = catalog;
        staff.Section = StaffDashboardViewModel.CatalogSection;
        LanguagePicker.SelectedIndex = Loc.Instance.Language == Loc.English ? 1 : 0;

        toastTimer = new DispatcherTimer { Interval = ConfirmationDelay };
        toastTimer.Tick += (_, _) =>
        {
            toastTimer.Stop();
            if (!staff.MessageIsError)
                staff.Message = "";
        };
        staff.PropertyChanged += OnStaffChanged;
        PreviewKeyDown += OnShortcut;
        Loaded += async (_, _) => await catalog.LoadPageAsync(1);
    }

    private void OnLanguageChanged(object sender, SelectionChangedEventArgs e)
    {
        if (LanguagePicker.SelectedItem is not ComboBoxItem { Tag: string language } || staff is null)
            return;
        Loc.Instance.SetLanguage(language);
        languages.Save(language);
        staff.RefreshTexts();
        catalog.RefreshTexts();
    }

    private void OnStaffChanged(object? sender, PropertyChangedEventArgs e)
    {
        // Une confirmation s'efface seule; une erreur reste jusqu'à ce que l'employé la ferme.
        if (e.PropertyName is nameof(StaffDashboardViewModel.Message) or "")
        {
            toastTimer.Stop();
            if (staff.Message.Length > 0 && !staff.MessageIsError)
                toastTimer.Start();
        }
    }

    private void OnShortcut(object sender, KeyEventArgs e)
    {
        switch (e.Key)
        {
            case Key.F2 when staff.SignedIn:
                staff.ShowSectionCommand.Execute(StaffDashboardViewModel.PickupSection);
                Dispatcher.BeginInvoke(PickupPanel.FocusScan, DispatcherPriority.Input);
                e.Handled = true;
                break;
            case Key.F3 when staff.SignedIn:
                staff.ShowSectionCommand.Execute(StaffDashboardViewModel.StockSection);
                Dispatcher.BeginInvoke(StockPanel.FocusSearch, DispatcherPriority.Input);
                e.Handled = true;
                break;
            case Key.F5:
                if (staff.SignedIn && staff.Section != StaffDashboardViewModel.CatalogSection)
                    staff.ReloadCommand.Execute(null);
                else
                    catalog.LoadCommand.Execute(null);
                e.Handled = true;
                break;
        }
    }
}
