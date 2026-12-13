using System.ComponentModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using QuincaillerieLaurentienne.Desktop.Models;
using QuincaillerieLaurentienne.Desktop.Services;
using QuincaillerieLaurentienne.Desktop.I18n;

namespace QuincaillerieLaurentienne.Desktop.ViewModels;

/// <summary>
/// Poste du personnel (A.8.3) : connexion avec MFA, puis quatre espaces de travail liés au magasin
/// de l'employé : commandes à préparer, cueillette, stocks et réception (gérant).
/// </summary>
public sealed partial class StaffDashboardViewModel(StaffApiClient api) : ObservableObject
{
    /// <summary>Catalogue public (L1) : consultable sans connexion.</summary>
    public const string CatalogSection = "catalog";
    public const string OrdersSection = "orders";
    public const string PickupSection = "pickup";
    public const string StockSection = "stock";
    public const string ReceiveSection = "receive";

    // Connexion -------------------------------------------------------------------------------
    [ObservableProperty] private string email = "";
    [ObservableProperty] private string mfaCode = "";
    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(IsPasswordStep))]
    private bool awaitingMfa;
    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(IsPasswordStep), nameof(ShowLogin), nameof(ShowOrders), nameof(ShowPickup),
        nameof(ShowStock), nameof(ShowReceive), nameof(ShowReceiveNotice), nameof(ShowOperations))]
    private bool signedIn;
    /// <summary>Première connexion : la MFA doit être activée avant d'ouvrir le poste (A-AUTH-06).</summary>
    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(IsPasswordStep))]
    private bool settingUpMfa;
    /// <summary>Adresse otpauth:// affichée en code QR; effacée dès l'activation ou l'abandon.</summary>
    [ObservableProperty] private string mfaSetupUri = "";
    /// <summary>Même clé en groupes de 4, pour la saisie manuelle si le code QR ne peut pas être lu.</summary>
    [ObservableProperty] private string mfaSetupKey = "";
    [ObservableProperty] private StaffIdentity? identity;

    // État général ----------------------------------------------------------------------------
    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(ShowReceive), nameof(ShowReceiveNotice))]
    private bool canReceive;
    [ObservableProperty] private bool working;
    [ObservableProperty] private bool apiOnline = true;
    [ObservableProperty] private string message = "";
    [ObservableProperty] private bool messageIsError;
    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(ShowCatalog), nameof(ShowLogin), nameof(ShowOrders), nameof(ShowPickup),
        nameof(ShowStock), nameof(ShowReceive), nameof(ShowReceiveNotice), nameof(ShowOperations))]
    private string section = OrdersSection;

    // Affichage des sections : le catalogue reste public, les autres exigent une connexion du personnel.
    public bool ShowCatalog => Section == CatalogSection;
    public bool ShowLogin => !SignedIn && Section != CatalogSection;
    public bool ShowOrders => SignedIn && Section == OrdersSection;
    public bool ShowPickup => SignedIn && Section == PickupSection;
    public bool ShowStock => SignedIn && Section == StockSection;
    public bool ShowReceive => SignedIn && Section == ReceiveSection && CanReceive;
    public bool ShowReceiveNotice => SignedIn && Section == ReceiveSection && !CanReceive;
    [ObservableProperty] private StaffStore[] stores = [];
    [ObservableProperty] private StaffStore? selectedStore;

    // Commandes -------------------------------------------------------------------------------
    [ObservableProperty] private IReadOnlyList<StaffOrder> orders = [];
    [ObservableProperty] private string orderFilter = "paid";
    [ObservableProperty] private StaffOrder? selectedOrder;
    [ObservableProperty] private IReadOnlyList<PreparationLine> preparationLines = [];
    [ObservableProperty] private bool canCheckPreparation;
    [ObservableProperty] private int lowStockCount;

    // Cueillette ------------------------------------------------------------------------------
    [ObservableProperty] private string pickupInput = "";
    [ObservableProperty] private string pickupLastName = "";
    /// <summary>idle, found, unknown ou done.</summary>
    [ObservableProperty] private string pickupState = "idle";
    [ObservableProperty] private StaffOrder? pickupMatch;
    [ObservableProperty] private string pickupDoneNumber = "";
    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(PickupFoundTitle))]
    private bool pickupByCode;

    /// <summary>Titre de la maquette pour un code QR lu; variante pour un numéro tapé.</summary>
    public string PickupFoundTitle => Loc.T(PickupByCode ? "pickup.found.code" : "pickup.found.number");

    // Stocks et réception ---------------------------------------------------------------------
    [ObservableProperty] private string search = "";
    [ObservableProperty] private string stockFilter = "all";
    [ObservableProperty] private IReadOnlyList<StaffStock> stock = [];
    [ObservableProperty] private int stockTotal;
    [ObservableProperty] private int stockPage = 1;

    /// <summary>Présentation des stocks : « list » (tableau) ou « grid » (cartes), comme les produits de l'administration.</summary>
    [ObservableProperty] private string stockViewMode = ProductListViewModel.ListView;
    [ObservableProperty] private StaffStock? selectedStock;
    [ObservableProperty] private string quantity = "";
    [ObservableProperty] private string receiptReference = "";
    [ObservableProperty] private IReadOnlyList<StaffReceiptLine> receiptLines = [];

    // Valeurs dérivées ------------------------------------------------------------------------
    public IReadOnlyList<StaffOrder> VisibleOrders =>
        Orders.Where(order => order.Status == OrderFilter).OrderBy(order => order.CreatedAt).ToArray();

    public bool HasVisibleOrders => VisibleOrders.Count > 0;

    public string EmptyOrdersText => OrderFilter switch
    {
        "paid" => Loc.T("orders.empty.paid"),
        "preparing" => Loc.T("orders.empty.preparing"),
        _ => Loc.T("orders.empty.ready")
    };

    public bool HasReadyOrders => ReadyOrders.Count > 0;

    public IReadOnlyList<StaffOrder> ReadyOrders =>
        // Maquette : la plus récente en haut, les commandes à signaler en bas.
        Orders.Where(order => order.Status == "ready_for_pickup").OrderByDescending(order => order.CreatedAt).ToArray();

    public int ToPrepareCount => Orders.Count(order => order.Status == "paid");
    public int PreparingCount => Orders.Count(order => order.Status == "preparing");
    public int ReadyCount => Orders.Count(order => order.Status == "ready_for_pickup");
    public int StaleCount => Orders.Count(order => order.IsStale);

    public int RemainingLines => PreparationLines.Count(line => !line.IsPrepared);
    public int PreparedLines => PreparationLines.Count - RemainingLines;

    public string PreparationProgress => SelectedOrder?.Status switch
    {
        "preparing" => Loc.F("prep.progress", PreparedLines, PreparationLines.Count),
        "paid" => Loc.T("status.paid"),
        "ready_for_pickup" => Loc.T("status.ready"),
        _ => ""
    };

    public string ReadyLabel => RemainingLines switch
    {
        0 => Loc.T("ready.label.0"),
        1 => Loc.T("ready.label.1"),
        var count => Loc.F("ready.label.n", count)
    };

    public bool CanStartPreparation => SelectedOrder?.Status == "paid";
    public bool CanMarkReady => SelectedOrder?.Status == "preparing";
    public bool IsAwaitingCustomer => SelectedOrder?.Status == "ready_for_pickup";

    public bool PickupNeedsLastName => PickupCode.IsOrderNumber(PickupInput);

    public string PickupHint => PickupNeedsLastName
        ? Loc.T("pickup.hint.number")
        : Loc.T("pickup.hint.default");

    public string UserLine => Identity is null
        ? ""
        : Loc.F("user.line", SelectedStore?.ShortName ?? Loc.T("user.noStore"), Identity.DisplayName, Identity.RoleDisplay);

    public string StockSummary => StockTotal switch
    {
        0 => Loc.T("stock.summary.0"),
        1 => Loc.T("stock.summary.1"),
        var total => Loc.F("stock.summary.n", total)
    };

    /// <summary>Stocks par pages de 10, comme la liste des produits de l'administration.</summary>
    public const int StockPageSize = 10;

    public int StockPageCount => Math.Max(1, (int)Math.Ceiling(StockTotal / (double)StockPageSize));

    public string StockPageText => Loc.F("paging.page", StockPage, StockPageCount);

    public string StockRangeText => StockTotal == 0
        ? Loc.T("stock.summary.0")
        : Loc.F("paging.range", (StockPage - 1) * StockPageSize + 1, Math.Min(StockPage * StockPageSize, StockTotal), StockTotal);

    public bool IsStockList => StockViewMode != ProductListViewModel.GridView;

    public bool IsStockGrid => StockViewMode == ProductListViewModel.GridView;

    public bool HasMultipleStores => Stores.Length > 1;

    /// <summary>Étape courriel et mot de passe : seule étape où Entrée lance la connexion.</summary>
    public bool IsPasswordStep => !SignedIn && !AwaitingMfa && !SettingUpMfa;

    // Connexion -------------------------------------------------------------------------------
    public Task LoginAsync(string password) => ExecuteAsync(async () =>
    {
        if (Email.Trim().Length == 0 || password.Length == 0)
            throw new ApiException(422, "credentials_required", Loc.T("err.credentialsRequired"));
        switch (await api.BeginLoginAsync(Email.Trim(), password))
        {
            case LoginStep.MfaRequired:
                AwaitingMfa = true;
                break;
            case LoginStep.MfaSetupRequired:
                // Parcours prévu (authentification.md §2.3) : setup → code QR → enable, sans passer par le web.
                var enrollment = await api.StartMfaSetupAsync();
                MfaSetupUri = enrollment.OtpauthUri;
                MfaSetupKey = GroupKey(enrollment.Secret);
                MfaCode = "";
                SettingUpMfa = true;
                break;
            default:
                await EnterDashboardAsync();
                break;
        }
    });

    [RelayCommand]
    private Task EnableMfaAsync() => ExecuteAsync(async () =>
    {
        var code = MfaCode.Trim();
        if (code.Length != 6 || !code.All(char.IsAsciiDigit))
            throw new ApiException(422, "mfa_code_invalid", Loc.T("err.mfaCodeInvalid"));
        await api.EnableMfaAsync(code);
        ForgetMfaSetup();
        await EnterDashboardAsync();
        if (Message.Length == 0) // sinon, le message d'affectation au magasin reste prioritaire
            Report(Loc.T("msg.mfaEnabled"));
    });

    /// <summary>« ABCDEFGH… » devient « ABCD EFGH … » : plus facile à recopier sans erreur.</summary>
    internal static string GroupKey(string secret) =>
        string.Join(' ', secret.Replace(" ", "").ToUpperInvariant().Chunk(4).Select(part => new string(part)));

    private void ForgetMfaSetup()
    {
        SettingUpMfa = false;
        MfaSetupUri = "";
        MfaSetupKey = "";
        MfaCode = "";
    }

    [RelayCommand]
    private Task VerifyAsync() => ExecuteAsync(async () =>
    {
        var code = MfaCode.Trim();
        if (code.Length != 6 || !code.All(char.IsAsciiDigit))
            throw new ApiException(422, "mfa_code_invalid", Loc.T("err.mfaCodeInvalid"));
        await api.VerifyAsync(code);
        MfaCode = "";
        AwaitingMfa = false;
        await EnterDashboardAsync();
    });

    [RelayCommand]
    private void CancelMfa()
    {
        api.AbandonLogin();
        AwaitingMfa = false;
        ForgetMfaSetup();
        Message = "";
    }

    private async Task EnterDashboardAsync()
    {
        var staff = await api.MeAsync();
        if (staff.Role is not ("clerk" or "manager" or "admin"))
        {
            await api.LogoutAsync();
            throw new ApiException(403, "insufficient_role", Loc.T("err.insufficientRole"));
        }

        Identity = staff;
        CanReceive = staff.Role is "manager" or "admin";
        AllStores = await api.StoresAsync();
        Stores = AllStores.Where(store => staff.Role == "admin" || staff.StoreIds.Contains(store.Id)).ToArray();
        SelectedStore = Stores.FirstOrDefault();
        Section = OrdersSection;
        SignedIn = true;
        if (SelectedStore is not null)
            await RefreshDashboardAsync();
        else
            Report(Loc.T("err.noStoreAssigned"), error: true);
    }

    [RelayCommand]
    private Task LogoutAsync() => ExecuteAsync(async () =>
    {
        SignedIn = false;
        AwaitingMfa = false;
        ForgetMfaSetup();
        CanReceive = false;
        Identity = null;
        SelectedStore = null;
        Stores = [];
        AllStores = [];
        MfaCode = "";
        await api.LogoutAsync();
    });

    // Navigation et magasin -------------------------------------------------------------------
    [RelayCommand]
    private void ShowSection(string? name)
    {
        // Réception : le commis voit l'écran, qui lui explique qu'elle est réservée au gérant (A-INV-02).
        Section = name ?? OrdersSection;
    }

    partial void OnSectionChanged(string value)
    {
        if ((value is StockSection || value is ReceiveSection && CanReceive) && SignedIn && Stock.Count == 0 && SelectedStore is not null)
            _ = ExecuteAsync(RefreshStockAsync);
        if (value is OperationsSection && SignedIn && SelectedStore is not null)
            _ = ExecuteAsync(RefreshOperationsAsync);
    }

    partial void OnSelectedStoreChanged(StaffStore? value)
    {
        Orders = [];
        Stock = [];
        StockTotal = 0;
        StockPage = 1;
        LowStockCount = 0;
        SelectedOrder = null;
        SelectedStock = null;
        ResetPickup();
        ReceiptLines = [];
        ReceiptReference = "";
        Quantity = "";
        PendingAdjustments = [];
        Transfers = [];
        StaleOrders = [];
        TransferSource = null;
        OnPropertyChanged(nameof(OtherStores));
        OnPropertyChanged(nameof(UserLine));
    }

    partial void OnIdentityChanged(StaffIdentity? value) => OnPropertyChanged(nameof(UserLine));

    [RelayCommand]
    private Task ReloadAsync() => ExecuteAsync(RefreshDashboardAsync);

    private async Task RefreshDashboardAsync()
    {
        if (SelectedStore is not { } store)
            throw new ApiException(422, "store_required", Loc.T("err.storeRequired"));
        var orders = await api.OrdersAsync(store.Id);
        var stock = await api.StockAsync(store.Id, Search.Trim(), StockStatusFilter, StockPageSize, StockPage);
        var low = await api.StockAsync(store.Id, "", "low_stock", size: 1);
        if (SelectedStore?.Id != store.Id)
            return;
        Orders = orders.Items;
        Stock = stock.Items;
        StockTotal = stock.Total;
        LowStockCount = low.Total;
    }

    // Commandes -------------------------------------------------------------------------------
    partial void OnOrdersChanged(IReadOnlyList<StaffOrder> value)
    {
        OnPropertyChanged(nameof(VisibleOrders));
        OnPropertyChanged(nameof(HasVisibleOrders));
        OnPropertyChanged(nameof(ReadyOrders));
        OnPropertyChanged(nameof(HasReadyOrders));
        OnPropertyChanged(nameof(ToPrepareCount));
        OnPropertyChanged(nameof(PreparingCount));
        OnPropertyChanged(nameof(ReadyCount));
        OnPropertyChanged(nameof(StaleCount));
        KeepSelectionVisible();
    }

    partial void OnOrderFilterChanged(string value)
    {
        OnPropertyChanged(nameof(VisibleOrders));
        OnPropertyChanged(nameof(HasVisibleOrders));
        OnPropertyChanged(nameof(EmptyOrdersText));
        KeepSelectionVisible();
    }

    /// <summary>La commande ouverte reste celle d'un onglet visible; sinon, la première de la liste.</summary>
    private void KeepSelectionVisible()
    {
        var visible = VisibleOrders;
        if (SelectedOrder is { } current && visible.FirstOrDefault(order => order.Id == current.Id) is { } same)
        {
            if (!ReferenceEquals(same, current) && same != current)
                SelectedOrder = same;
            return;
        }
        SelectedOrder = visible.FirstOrDefault();
    }

    partial void OnSelectedOrderChanged(StaffOrder? oldValue, StaffOrder? newValue)
    {
        // Même commande rafraîchie : les cases déjà cochées sont conservées.
        var keep = oldValue is not null && newValue is not null && oldValue.Id == newValue.Id;
        var previous = keep ? PreparationLines.Where(line => line.IsPrepared).Select(line => line.ProductId).ToHashSet() : [];
        foreach (var line in PreparationLines)
            line.PropertyChanged -= OnLineChanged;
        PreparationLines = newValue?.Items.Select(line => new PreparationLine(line) { IsPrepared = previous.Contains(line.ProductId) }).ToArray() ?? [];
        foreach (var line in PreparationLines)
            line.PropertyChanged += OnLineChanged;
        CanCheckPreparation = newValue?.Status == "preparing";
        NotifyPreparation();
        OnPropertyChanged(nameof(CanStartPreparation));
        OnPropertyChanged(nameof(CanMarkReady));
        OnPropertyChanged(nameof(IsAwaitingCustomer));
    }

    private void OnLineChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(PreparationLine.IsPrepared))
            NotifyPreparation();
    }

    private void NotifyPreparation()
    {
        // Maquette : pendant la préparation, le prochain article à prélever est mis en évidence.
        var next = CanCheckPreparation ? PreparationLines.FirstOrDefault(line => !line.IsPrepared) : null;
        foreach (var line in PreparationLines)
            line.IsNext = ReferenceEquals(line, next);
        OnPropertyChanged(nameof(RemainingLines));
        OnPropertyChanged(nameof(PreparedLines));
        OnPropertyChanged(nameof(PreparationProgress));
        OnPropertyChanged(nameof(ReadyLabel));
    }

    [RelayCommand]
    private Task PrepareAsync() => ChangeOrderAsync("paid", api.PrepareAsync, "preparing");

    [RelayCommand]
    private Task ReadyAsync() => ChangeOrderAsync("preparing", api.ReadyAsync, "ready_for_pickup", requireChecklist: true);

    private Task ChangeOrderAsync(string currentStatus, Func<Guid, Task<StaffOrder>> update, string nextStatus,
        bool requireChecklist = false) => ExecuteAsync(async () =>
    {
        if (SelectedOrder is not { } order || order.Status != currentStatus)
            throw new ApiException(409, "invalid_transition", Loc.T("err.invalidTransition"));
        if (requireChecklist && (PreparationLines.Count == 0 || PreparationLines.Any(line => !line.IsPrepared)))
            throw new ApiException(422, "preparation_incomplete", Loc.T("err.preparationIncomplete"));
        await update(order.Id);
        await RefreshDashboardAsync();
        // On suit la commande dans son nouvel onglet : le commis voit le résultat de son geste.
        if (Orders.FirstOrDefault(candidate => candidate.Id == order.Id) is { } updated)
        {
            OrderFilter = updated.Status;
            SelectedOrder = updated;
        }
        if (nextStatus == "ready_for_pickup")
            Report(Loc.F("msg.orderReady", order.Number));
    });

    // Cueillette ------------------------------------------------------------------------------
    partial void OnPickupInputChanged(string value)
    {
        OnPropertyChanged(nameof(PickupNeedsLastName));
        OnPropertyChanged(nameof(PickupHint));
        if (PickupState is "found" or "unknown")
        {
            PickupState = "idle";
            PickupMatch = null;
        }
    }

    /// <summary>Étape 1 (Entrée dans le champ) : retrouver la commande avant de la remettre.</summary>
    [RelayCommand]
    private void FindPickup()
    {
        var input = PickupInput.Trim();
        PickupDoneNumber = "";
        if (input.Length == 0)
        {
            Report(Loc.T("err.pickupEmpty"), error: true);
            return;
        }

        StaffOrder? match = null;
        PickupByCode = !PickupCode.IsOrderNumber(input);
        if (!PickupByCode)
            match = Orders.FirstOrDefault(order => string.Equals(order.Number, input, StringComparison.OrdinalIgnoreCase));
        else if (PickupCode.TryReadOrderId(input, out var orderId))
            match = Orders.FirstOrDefault(order => order.Id == orderId);
        else
        {
            Report(Loc.T("err.pickupUnreadable"), error: true);
            return;
        }

        Message = "";
        PickupMatch = match;
        PickupState = match?.Status == "ready_for_pickup" ? "found" : "unknown";
    }

    [RelayCommand]
    private void PickReady(StaffOrder? order)
    {
        if (order is null)
            return;
        PickupInput = order.Number;
        PickupLastName = "";
        PickupMatch = order;
        PickupState = "found";
        PickupDoneNumber = "";
    }

    /// <summary>Étape 2 : la remise. L'API vérifie le jeton (ou le nom), le magasin et le statut.</summary>
    [RelayCommand]
    private Task ConfirmPickupAsync() => ExecuteAsync(async () =>
    {
        if (SelectedStore is not { } store)
            throw new ApiException(422, "store_required", Loc.T("err.storeRequiredFirst"));

        var input = PickupInput.Trim();
        var byNumber = PickupCode.IsOrderNumber(input);
        if (byNumber && PickupLastName.Trim().Length == 0)
            throw new ApiException(422, "pickup_input_required", Loc.T("err.pickupLastName"));
        if (!byNumber && !PickupCode.LooksLikeToken(input))
            throw new ApiException(422, "pickup_input_required", Loc.T("err.pickupInput"));

        await api.PickupAsync(store.Id, byNumber ? null : input,
            byNumber ? input.ToUpperInvariant() : null, byNumber ? PickupLastName.Trim() : null);
        var number = PickupMatch?.Number ?? (byNumber ? input.ToUpperInvariant() : Loc.T("pickup.orderFallback"));
        ResetPickup();
        PickupDoneNumber = number;
        PickupState = "done";
        await RefreshDashboardAsync();
    });

    [RelayCommand]
    private void CancelPickup()
    {
        ResetPickup();
        Message = "";
    }

    private void ResetPickup()
    {
        PickupInput = "";
        PickupLastName = "";
        PickupMatch = null;
        PickupState = "idle";
        PickupDoneNumber = "";
    }

    // Stocks ----------------------------------------------------------------------------------
    private string? StockStatusFilter => StockFilter is "low_stock" or "out_of_stock" ? StockFilter : null;

    partial void OnStockFilterChanged(string value)
    {
        StockPage = 1;
        if (SignedIn && SelectedStore is not null)
            _ = ExecuteAsync(RefreshStockAsync);
    }

    public bool HasStock => Stock.Count > 0;

    partial void OnStockChanged(IReadOnlyList<StaffStock> value)
    {
        OnPropertyChanged(nameof(StockSummary));
        OnPropertyChanged(nameof(HasStock));
    }

    partial void OnStockTotalChanged(int value)
    {
        OnPropertyChanged(nameof(StockSummary));
        NotifyStockPaging();
    }

    partial void OnStockPageChanged(int value) => NotifyStockPaging();

    partial void OnStockViewModeChanged(string value)
    {
        OnPropertyChanged(nameof(IsStockList));
        OnPropertyChanged(nameof(IsStockGrid));
    }

    private void NotifyStockPaging()
    {
        OnPropertyChanged(nameof(StockPageCount));
        OnPropertyChanged(nameof(StockPageText));
        OnPropertyChanged(nameof(StockRangeText));
        NextStockPageCommand.NotifyCanExecuteChanged();
        PreviousStockPageCommand.NotifyCanExecuteChanged();
    }

    [RelayCommand]
    private Task SearchStockAsync()
    {
        StockPage = 1;
        return ExecuteAsync(RefreshStockAsync);
    }

    [RelayCommand(CanExecute = nameof(CanGoNextStockPage))]
    private Task NextStockPageAsync() => GoToStockPageAsync(StockPage + 1);

    [RelayCommand(CanExecute = nameof(CanGoPreviousStockPage))]
    private Task PreviousStockPageAsync() => GoToStockPageAsync(StockPage - 1);

    private bool CanGoNextStockPage() => StockPage < StockPageCount;

    private bool CanGoPreviousStockPage() => StockPage > 1;

    private Task GoToStockPageAsync(int page)
    {
        StockPage = Math.Clamp(page, 1, StockPageCount);
        SelectedStock = null;
        return ExecuteAsync(RefreshStockAsync);
    }

    [RelayCommand]
    private void ShowLowStock()
    {
        Section = StockSection;
        StockFilter = "low_stock";
    }

    private async Task RefreshStockAsync()
    {
        if (SelectedStore is not { } store)
            return;
        var stock = await api.StockAsync(store.Id, Search.Trim(), StockStatusFilter, StockPageSize, StockPage);
        if (SelectedStore?.Id != store.Id)
            return;
        Stock = stock.Items;
        StockTotal = stock.Total;
    }

    // Réception (gérant) ----------------------------------------------------------------------
    [RelayCommand]
    private Task AddReceiptLineAsync() => ExecuteAsync(() =>
    {
        if (!CanReceive || SelectedStore is null || SelectedStock is not { } product)
            throw new ApiException(422, "receipt_input_required", Loc.T("err.receiptProduct"));
        if (!int.TryParse(Quantity, out var count) || count is < 1 or > 10000)
            throw new ApiException(422, "quantity_invalid", Loc.T("err.quantity"));

        var otherLines = ReceiptLines.Where(line => line.ProductId != product.ProductId).ToArray();
        if (otherLines.Length >= 100)
            throw new ApiException(422, "receipt_too_large", Loc.T("err.receiptTooLarge"));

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

    public int ReceiptUnits => ReceiptLines.Sum(line => line.Quantity);

    public bool HasReceiptLines => ReceiptLines.Count > 0;

    partial void OnReceiptLinesChanged(IReadOnlyList<StaffReceiptLine> value)
    {
        OnPropertyChanged(nameof(ReceiptUnits));
        OnPropertyChanged(nameof(HasReceiptLines));
    }

    [RelayCommand]
    private Task ReceiveAsync() => ExecuteAsync(async () =>
    {
        if (!CanReceive || SelectedStore is not { } store || ReceiptLines.Count == 0)
            throw new ApiException(422, "receipt_input_required", Loc.T("err.receiptEmpty"));

        var reference = ReceiptReference.Trim();
        var units = ReceiptUnits;
        await api.ReceiveAsync(store.Id, ReceiptLines, reference.Length == 0 ? null : reference);
        if (SelectedStore?.Id == store.Id)
        {
            ReceiptLines = [];
            Quantity = "";
            ReceiptReference = "";
        }
        await RefreshDashboardAsync();
        Report(Loc.F("msg.received", units));
    });

    // Langue -----------------------------------------------------------------------------------
    /// <summary>Après un changement de langue : textes dérivés et lignes des listes recalculés.</summary>
    public void RefreshTexts()
    {
        Orders = Orders.ToArray();
        Stock = Stock.ToArray();
        OnPropertyChanged(string.Empty);
    }

    // Exécution et messages -------------------------------------------------------------------
    [RelayCommand]
    private void DismissMessage() => Message = "";

    private void Report(string text, bool error = false)
    {
        MessageIsError = error;
        Message = text;
    }

    private async Task ExecuteAsync(Func<Task> action)
    {
        if (Working) return;
        Working = true;
        Message = "";
        try
        {
            await action();
            ApiOnline = true;
        }
        catch (ApiException error)
        {
            ApiOnline = error.Status != 0;
            Report(error.Status switch
            {
                0 => Loc.T("err.network"),
                403 when error.Code is "insufficient_role" => error.Message,
                403 when error.Code != "mfa_setup_required" => Loc.T("err.forbidden"),
                409 when error.Code != "invalid_transition" => Loc.T("err.conflict"),
                401 when SettingUpMfa && error.Code is "invalid_mfa_code" =>
                    Loc.T("err.mfaSetupCode"),
                401 when SettingUpMfa => Loc.T("err.mfaSetupExpired"),
                401 => SignedIn ? Loc.T("err.sessionExpired") : Loc.T("err.badCredentials"),
                423 => Loc.T("err.locked"),
                _ => DescribeCode(error)
            }, error: true);
            if (error.Status == 409 && error.Code != "invalid_transition" && SelectedStore is not null)
                await TryRefreshAsync();
        }
        catch (System.Text.Json.JsonException)
        {
            Report(Loc.T("err.contract"), error: true);
        }
        finally
        {
            Working = false;
        }
    }

    private async Task TryRefreshAsync()
    {
        try
        {
            await RefreshDashboardAsync();
        }
        catch (ApiException)
        {
            // Le message d'origine reste affiché.
        }
    }
}

public sealed partial class PreparationLine(StaffOrderLine line) : ObservableObject
{
    public Guid ProductId => line.ProductId;
    public string Name => line.Name;
    public int Quantity => line.Quantity;

    [ObservableProperty] private bool isPrepared;
    /// <summary>Premier article encore à prélever : surligné à l'écran.</summary>
    [ObservableProperty] private bool isNext;
}
