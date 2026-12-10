using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using QuincaillerieLaurentienne.Desktop.Models;
using QuincaillerieLaurentienne.Desktop.Services;
using QuincaillerieLaurentienne.Desktop.I18n;

namespace QuincaillerieLaurentienne.Desktop.ViewModels;

/// <summary>
/// Liste des produits de l'API en ligne (L1) : chargement asynchrone, pagination, recherche et messages
/// d'erreur clairs quand l'API est inaccessible (A.8.3).
/// </summary>
public sealed partial class ProductListViewModel(ICatalogApiClient api, string apiBaseUrl) : ObservableObject
{
    public const int PageSize = 10;

    public const string ListView = "list";
    public const string GridView = "grid";

    public ObservableCollection<ProductSummary> Products { get; } = [];

    /// <summary>Adresse de l'API visée, affichée dans la barre d'état.</summary>
    public string ApiBaseUrl { get; } = apiBaseUrl;

    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(IsNotLoading))]
    [NotifyCanExecuteChangedFor(nameof(LoadCommand), nameof(NextPageCommand), nameof(PreviousPageCommand))]
    private bool isLoading;

    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(HasError))]
    private string? errorMessage;

    [ObservableProperty]
    private string statusText = Loc.T("catalog.ready");

    [ObservableProperty]
    private string searchText = string.Empty;

    /// <summary>Présentation choisie par le gérant : <see cref="ListView"/> ou <see cref="GridView"/> (cartes).</summary>
    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(IsListView), nameof(IsGridView))]
    private string viewMode = ListView;

    [ObservableProperty]
    [NotifyCanExecuteChangedFor(nameof(NextPageCommand), nameof(PreviousPageCommand))]
    [NotifyPropertyChangedFor(nameof(PageText), nameof(RangeText))]
    private int currentPage = 1;

    [ObservableProperty]
    [NotifyCanExecuteChangedFor(nameof(NextPageCommand))]
    [NotifyPropertyChangedFor(nameof(PageText), nameof(RangeText))]
    private int total;

    public bool IsNotLoading => !IsLoading;

    public bool HasError => !string.IsNullOrEmpty(ErrorMessage);

    public int PageCount => Math.Max(1, (int)Math.Ceiling(Total / (double)PageSize));

    public string PageText => Loc.F("paging.page", CurrentPage, PageCount);

    /// <summary>Produits affichés, par exemple « 11–20 sur 23 ».</summary>
    public string RangeText => Total == 0
        ? Loc.T("stock.summary.0")
        : Loc.F("paging.range", (CurrentPage - 1) * PageSize + 1, Math.Min(CurrentPage * PageSize, Total), Total);

    public bool IsListView => ViewMode != GridView;

    public bool IsGridView => ViewMode == GridView;

    /// <summary>Recherche active (texte non vide) : sinon, liste complète triée par nom.</summary>
    private string ActiveQuery => SearchText.Trim();

    [RelayCommand(CanExecute = nameof(CanLoad))]
    private Task LoadAsync() => LoadPageAsync(1);

    [RelayCommand(CanExecute = nameof(CanGoNext))]
    private Task NextPageAsync() => LoadPageAsync(CurrentPage + 1);

    [RelayCommand(CanExecute = nameof(CanGoPrevious))]
    private Task PreviousPageAsync() => LoadPageAsync(CurrentPage - 1);

    private bool CanLoad() => !IsLoading;

    private bool CanGoNext() => !IsLoading && CurrentPage < PageCount;

    private bool CanGoPrevious() => !IsLoading && CurrentPage > 1;

    public async Task LoadPageAsync(int page)
    {
        IsLoading = true;
        ErrorMessage = null;
        StatusText = Loc.T("catalog.loading");
        try
        {
            var query = ActiveQuery;
            var result = query.Length > 0
                ? await api.SearchAsync(query, page, PageSize)
                : await api.GetProductsAsync(page, PageSize);
            Products.Clear();
            foreach (var product in result.Items)
            {
                Products.Add(product);
            }

            Total = result.Total;
            CurrentPage = page;
            StatusText = result.Total == 0
                ? (query.Length > 0 ? Loc.F("catalog.noMatch", query) : Loc.T("catalog.none"))
                : Loc.F("catalog.count", result.Total);
        }
        catch (ApiException ex)
        {
            ErrorMessage = Describe(ex);
            StatusText = Loc.T("catalog.failed");
        }
        finally
        {
            IsLoading = false;
        }
    }

    /// <summary>Après un changement de langue : noms, prix et textes de pagination recalculés.</summary>
    public void RefreshTexts()
    {
        var items = Products.ToArray();
        Products.Clear();
        foreach (var product in items)
            Products.Add(product);
        OnPropertyChanged(string.Empty);
    }

    /// <summary>Message compréhensible pour le personnel, sans détail technique sensible.</summary>
    public string Describe(ApiException ex) => ex.Code switch
    {
        "network_error" => Loc.F("catalog.err.network", ApiBaseUrl),
        "timeout" => Loc.T("catalog.err.timeout"),
        "rate_limited" => Loc.T("catalog.err.rateLimited"),
        _ => Loc.F("catalog.err.other", ex.Status, ex.Code),
    };
}
