using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using QuincaillerieLaurentienne.Desktop.Models;
using QuincaillerieLaurentienne.Desktop.Services;

namespace QuincaillerieLaurentienne.Desktop.ViewModels;

public sealed partial class StaffDashboardViewModel(StaffApiClient api) : ObservableObject
{
    [ObservableProperty] private string email = "";
    [ObservableProperty] private string mfaCode = "";
    [ObservableProperty] private bool awaitingMfa;
    [ObservableProperty] private bool signedIn;
    [ObservableProperty] private bool canReceive;
    [ObservableProperty] private bool working;
    [ObservableProperty] private string message = "";
    [ObservableProperty] private string search = "";
    [ObservableProperty] private StaffStore[] stores = [];
    [ObservableProperty] private StaffStore? selectedStore;
    [ObservableProperty] private IReadOnlyList<StaffOrder> orders = [];
    [ObservableProperty] private StaffOrder? selectedOrder;
    [ObservableProperty] private IReadOnlyList<PreparationLine> preparationLines = [];
    [ObservableProperty] private bool canCheckPreparation;
    [ObservableProperty] private IReadOnlyList<StaffStock> stock = [];
    [ObservableProperty] private StaffStock? selectedStock;
    [ObservableProperty] private string pickupToken = "";
    [ObservableProperty] private string pickupNumber = "";
    [ObservableProperty] private string pickupLastName = "";
    [ObservableProperty] private string quantity = "";
    [ObservableProperty] private string receiptReference = "";
    [ObservableProperty] private IReadOnlyList<StaffReceiptLine> receiptLines = [];

    public Task LoginAsync(string password) => ExecuteAsync(async () =>
    {
        AwaitingMfa = await api.BeginLoginAsync(Email.Trim(), password);
        if (!AwaitingMfa)
            await EnterDashboardAsync();
    });

    [RelayCommand]
    private Task VerifyAsync() => ExecuteAsync(async () =>
    {
        await api.VerifyAsync(MfaCode.Trim());
        MfaCode = "";
        AwaitingMfa = false;
        await EnterDashboardAsync();
    });

    private async Task EnterDashboardAsync()
    {
        var staff = await api.MeAsync();
        if (staff.Role is not ("clerk" or "manager" or "admin"))
        {
            await api.LogoutAsync();
            throw new ApiException(403, "insufficient_role", "Un compte du personnel est requis.");
        }

        CanReceive = staff.Role is "manager" or "admin";
        Stores = (await api.StoresAsync()).Where(store => staff.Role == "admin" || staff.StoreIds.Contains(store.Id)).ToArray();
        SelectedStore = Stores.FirstOrDefault();
        SignedIn = true;
        if (SelectedStore is not null)
            await RefreshDashboardAsync();
    }

    partial void OnSelectedOrderChanged(StaffOrder? value)
    {
        PreparationLines = value?.Items.Select(line => new PreparationLine(line)).ToArray() ?? [];
        CanCheckPreparation = value?.Status == "preparing";
    }

    partial void OnSelectedStoreChanged(StaffStore? value)
    {
        Orders = [];
        Stock = [];
        SelectedOrder = null;
        SelectedStock = null;
        PickupToken = "";
        PickupNumber = "";
        PickupLastName = "";
        ReceiptLines = [];
        ReceiptReference = "";
        Quantity = "";
    }

    [RelayCommand]
    private Task ReloadAsync() => ExecuteAsync(RefreshDashboardAsync);

    private async Task RefreshDashboardAsync()
    {
        if (SelectedStore is not { } store)
            throw new ApiException(422, "store_required", "Choisissez un magasin autorisé.");
        var orders = await api.OrdersAsync(store.Id);
        var stock = await api.StockAsync(store.Id, Search.Trim());
        if (SelectedStore?.Id != store.Id)
            return;
        Orders = orders.Items;
        Stock = stock.Items;
        Message = $"{orders.Total} commande(s) · {stock.Total} produit(s) · {Stock.Count(item => item.Status != "in_stock")} alerte(s) sur la page";
    }

    [RelayCommand]
    private Task PrepareAsync() => ChangeOrderAsync("paid", api.PrepareAsync);

    [RelayCommand]
    private Task ReadyAsync() => ChangeOrderAsync("preparing", api.ReadyAsync, requireChecklist: true);

    private Task ChangeOrderAsync(string currentStatus, Func<Guid, Task<StaffOrder>> update, bool requireChecklist = false) => ExecuteAsync(async () =>
    {
        if (SelectedOrder is not { } order || order.Status != currentStatus)
            throw new ApiException(409, "invalid_transition", "Sélectionnez une commande au statut attendu.");
        if (requireChecklist && (PreparationLines.Count == 0 || PreparationLines.Any(line => !line.IsPrepared)))
            throw new ApiException(422, "preparation_incomplete", "Cochez tous les articles avant de marquer la commande prête.");
        await update(order.Id);
        await RefreshDashboardAsync();
        SelectedOrder = Orders.FirstOrDefault(candidate => candidate.Id == order.Id);
    });

    [RelayCommand]
    private Task PickupAsync() => ExecuteAsync(async () =>
    {
        if (SelectedStore is not { } store)
            throw new ApiException(422, "store_required", "Choisissez d’abord un magasin.");

        var token = PickupToken.Trim();
        if (token.Length == 0 && (PickupNumber.Trim().Length == 0 || PickupLastName.Trim().Length == 0))
            throw new ApiException(422, "pickup_input_required", "Scannez le QR ou saisissez le numéro et le nom.");

        await api.PickupAsync(store.Id, token.Length == 0 ? null : token,
            token.Length == 0 ? PickupNumber.Trim() : null, token.Length == 0 ? PickupLastName.Trim() : null);
        PickupToken = "";
        PickupNumber = "";
        PickupLastName = "";
        await RefreshDashboardAsync();
        Message = "Cueillette validée.";
    });

    [RelayCommand]
    private Task AddReceiptLineAsync() => ExecuteAsync(() =>
    {
        if (!CanReceive || SelectedStore is null || SelectedStock is not { } product)
            throw new ApiException(422, "receipt_input_required", "Choisissez le magasin et le produit à réceptionner.");
        if (!int.TryParse(Quantity, out var count) || count is < 1 or > 10000)
            throw new ApiException(422, "quantity_invalid", "Saisissez une quantité de 1 à 10 000.");

        var otherLines = ReceiptLines.Where(line => line.ProductId != product.ProductId).ToArray();
        if (otherLines.Length >= 100)
            throw new ApiException(422, "receipt_too_large", "Un bordereau peut contenir au maximum 100 produits.");

        ReceiptLines = [.. otherLines, new(product.ProductId, product.Sku, product.NameFr, count)];
        Quantity = "";
        return Task.CompletedTask;
    });

    [RelayCommand]
    private void RemoveReceiptLine(StaffReceiptLine? line)
    {
        if (!Working && line is not null)
            ReceiptLines = ReceiptLines.Where(item => item.ProductId != line.ProductId).ToArray();
    }

    [RelayCommand]
    private Task ReceiveAsync() => ExecuteAsync(async () =>
    {
        if (!CanReceive || SelectedStore is not { } store || ReceiptLines.Count == 0)
            throw new ApiException(422, "receipt_input_required", "Choisissez un magasin et ajoutez au moins un produit au bordereau.");

        var reference = ReceiptReference.Trim();
        await api.ReceiveAsync(store.Id, ReceiptLines, reference.Length == 0 ? null : reference);
        if (SelectedStore?.Id == store.Id)
        {
            ReceiptLines = [];
            Quantity = "";
            ReceiptReference = "";
        }
        await RefreshDashboardAsync();
        Message = "Réception enregistrée.";
    });

    [RelayCommand]
    private Task LogoutAsync() => ExecuteAsync(async () =>
    {
        SignedIn = false;
        AwaitingMfa = false;
        CanReceive = false;
        SelectedStore = null;
        Stores = [];
        MfaCode = "";
        await api.LogoutAsync();
    });

    private async Task ExecuteAsync(Func<Task> action)
    {
        if (Working) return;
        Working = true;
        Message = "Chargement…";
        try
        {
            await action();
            if (Message == "Chargement…") Message = "";
        }
        catch (ApiException error)
        {
            Message = error.Status switch
            {
                403 when error.Code != "mfa_setup_required" => "Accès refusé. Vérifiez votre rôle et l’affectation au magasin.",
                409 when error.Code != "invalid_transition" => "L’opération est déjà enregistrée ou le statut a changé. Actualisez la liste.",
                401 => "Identifiants, code ou session invalides. Reconnectez-vous.",
                _ => error.Message
            };
        }
        catch (System.Text.Json.JsonException)
        {
            Message = "La réponse de l’API ne correspond pas au contrat attendu.";
        }
        finally
        {
            Working = false;
        }
    }
}
public sealed partial class PreparationLine(StaffOrderLine line) : ObservableObject
{
    public string Name => line.Name;
    public int Quantity => line.Quantity;

    [ObservableProperty] private bool isPrepared;
}
