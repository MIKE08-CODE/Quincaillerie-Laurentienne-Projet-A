using System.Globalization;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using QuincaillerieLaurentienne.Desktop.I18n;
using QuincaillerieLaurentienne.Desktop.Models;
using QuincaillerieLaurentienne.Desktop.Services;

namespace QuincaillerieLaurentienne.Desktop.ViewModels;

/// <summary>
/// Opérations de stock L3 du poste : ajustements (A-INV-03), transferts (A-INV-07), retours (A-INV-06),
/// stock faible en CSV (A-INV-04) et commandes non récupérées (A-PCK-04). Toutes les règles (seuils,
/// délai de 30 jours, droits, magasin) sont vérifiées par l'API; le poste guide la saisie.
/// </summary>
public sealed partial class StaffDashboardViewModel
{
    public const string OperationsSection = "operations";
    public static IReadOnlyList<string> AdjustmentReasons { get; } = ["loss", "damage", "count_correction", "other"];

    public bool ShowOperations => SignedIn && Section == OperationsSection;

    // Ajustement : produit choisi dans le stock (SelectedStock), écart signé, motif obligatoire.
    [ObservableProperty] private string adjustmentQuantity = "";
    [ObservableProperty] private string adjustmentReason = "damage";
    [ObservableProperty] private string adjustmentNote = "";
    [ObservableProperty] private IReadOnlyList<StockAdjustment> pendingAdjustments = [];

    // Transferts : le magasin choisi demande au magasin d'origine.
    [ObservableProperty] private StaffStore? transferSource;
    [ObservableProperty] private string transferQuantity = "";
    [ObservableProperty] private IReadOnlyList<TransferRow> transfers = [];

    // Retour : une ligne à la fois (numéro de commande = preuve d'achat).
    [ObservableProperty] private string returnOrderNumber = "";
    [ObservableProperty] private string returnQuantity = "1";
    [ObservableProperty] private bool returnResellable = true;
    [ObservableProperty] private string returnReason = "";

    [ObservableProperty] private IReadOnlyList<StaleOrder> staleOrders = [];

    /// <summary>Tous les magasins (liste publique) : un transfert vient d'un magasin hors de l'affectation.</summary>
    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(OtherStores))]
    private StaffStore[] allStores = [];

    public IReadOnlyList<StaffStore> OtherStores => AllStores.Where(store => store.Id != SelectedStore?.Id).ToArray();

    partial void OnStoresChanged(StaffStore[] value)
    {
        OnPropertyChanged(nameof(HasMultipleStores));
        OnPropertyChanged(nameof(OtherStores));
    }

    [RelayCommand]
    private Task LoadOperationsAsync() => ExecuteAsync(RefreshOperationsAsync);

    private async Task RefreshOperationsAsync()
    {
        if (SelectedStore is not { } store)
            throw new ApiException(422, "store_required", Loc.T("err.storeRequired"));
        if (Stock.Count == 0)
            await RefreshStockAsync();
        var adjustments = await api.AdjustmentsAsync(store.Id, "pending");
        var transfers = await api.TransfersAsync(store.Id);
        var stale = await api.StaleOrdersAsync(store.Id);
        if (SelectedStore?.Id != store.Id)
            return;
        PendingAdjustments = adjustments.Items;
        Transfers = transfers.Items.Select(t =>
        {
            var outgoing = t.FromStoreId == store.Id;
            var other = AllStores.FirstOrDefault(s => s.Id == (outgoing ? t.ToStoreId : t.FromStoreId))?.ShortName ?? "";
            return new TransferRow(t, other, outgoing);
        }).ToArray();
        StaleOrders = stale;
        OnPropertyChanged(nameof(OtherStores));
    }

    private static int ParseQuantity(string text, int min, int max, string errorKey)
    {
        if (!int.TryParse(text.Trim(), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var value)
            || value < min || value > max || value == 0)
            throw new ApiException(422, "quantity_invalid", Loc.T(errorKey));
        return value;
    }

    [RelayCommand]
    private Task AdjustAsync() => ExecuteAsync(async () =>
    {
        if (SelectedStore is not { } store || SelectedStock is not { } product)
            throw new ApiException(422, "adjust_input_required", Loc.T("err.adjustProduct"));
        var quantity = ParseQuantity(AdjustmentQuantity, -10000, 10000, "err.adjustQuantity");
        if (AdjustmentNote.Trim().Length < 3)
            throw new ApiException(422, "adjust_note_required", Loc.T("err.adjustNote"));
        var result = await api.AdjustAsync(store.Id, product.ProductId, quantity, AdjustmentReason, AdjustmentNote.Trim());
        AdjustmentQuantity = "";
        AdjustmentNote = "";
        await RefreshStockAsync();
        await RefreshOperationsAsync();
        Report(Loc.T(result.Status == "pending" ? "msg.adjustPending" : "msg.adjustApplied"));
    });

    [RelayCommand]
    private Task ApproveAdjustmentAsync(StockAdjustment? adjustment) => DecideAdjustmentAsync(adjustment, true);

    [RelayCommand]
    private Task RejectAdjustmentAsync(StockAdjustment? adjustment) => DecideAdjustmentAsync(adjustment, false);

    private Task DecideAdjustmentAsync(StockAdjustment? adjustment, bool approve) => ExecuteAsync(async () =>
    {
        if (adjustment is null)
            return;
        await api.DecideAdjustmentAsync(adjustment.Id, approve);
        await RefreshStockAsync();
        await RefreshOperationsAsync();
    });

    [RelayCommand]
    private Task RequestTransferAsync() => ExecuteAsync(async () =>
    {
        if (SelectedStore is not { } store || TransferSource is not { } source || SelectedStock is not { } product)
            throw new ApiException(422, "transfer_input_required", Loc.T("err.transferInput"));
        var quantity = ParseQuantity(TransferQuantity, 1, 10000, "err.quantity");
        await api.RequestTransferAsync(source.Id, store.Id, product.ProductId, quantity);
        TransferQuantity = "";
        await RefreshOperationsAsync();
        Report(Loc.T("msg.transferRequested"));
    });

    [RelayCommand]
    private Task ConfirmTransferAsync(TransferRow? row) => DecideTransferAsync(row, "confirm");

    [RelayCommand]
    private Task RejectTransferAsync(TransferRow? row) => DecideTransferAsync(row, row?.Outgoing == true ? "reject" : "cancel");

    private Task DecideTransferAsync(TransferRow? row, string decision) => ExecuteAsync(async () =>
    {
        if (row is null)
            return;
        await api.DecideTransferAsync(row.Transfer.Id, decision);
        await RefreshStockAsync();
        await RefreshOperationsAsync();
    });

    [RelayCommand]
    private Task RecordReturnAsync() => ExecuteAsync(async () =>
    {
        if (SelectedStore is not { } store || SelectedStock is not { } product || ReturnOrderNumber.Trim().Length < 4)
            throw new ApiException(422, "return_input_required", Loc.T("err.returnInput"));
        if (ReturnReason.Trim().Length < 3)
            throw new ApiException(422, "return_reason_required", Loc.T("err.returnReason"));
        var quantity = ParseQuantity(ReturnQuantity, 1, 20, "err.quantity");
        var result = await api.ReturnAsync(store.Id, ReturnOrderNumber.Trim().ToUpperInvariant(), product.ProductId,
            quantity, ReturnResellable, ReturnReason.Trim());
        ReturnOrderNumber = "";
        ReturnQuantity = "1";
        ReturnReason = "";
        await RefreshStockAsync();
        Report(Loc.F("msg.returnRecorded", result.OrderNumber, result.RefundDisplay));
    });

    [RelayCommand]
    private Task CancelStaleOrderAsync(StaleOrder? order) => ExecuteAsync(async () =>
    {
        if (order is null || !CanReceive)
            return;
        await api.CancelOrderAsync(order.Id);
        await RefreshDashboardAsync();
        await RefreshOperationsAsync();
        Report(Loc.F("msg.orderCancelled", order.Number));
    });

    /// <summary>Texte CSV du stock faible; la vue choisit le fichier (boîte de dialogue Windows).</summary>
    public async Task<string?> LowStockCsvAsync()
    {
        string? csv = null;
        await ExecuteAsync(async () =>
        {
            if (SelectedStore is not { } store)
                throw new ApiException(422, "store_required", Loc.T("err.storeRequired"));
            csv = await api.LowStockCsvAsync(store.Id);
        });
        return csv;
    }

    /// <summary>Message lisible pour un code d'erreur connu de l'API (ressource « code.* »).</summary>
    private static string DescribeCode(ApiException error)
    {
        var key = $"code.{error.Code}";
        var text = Loc.T(key);
        return text == key ? error.Message : text;
    }
}
