using System.Globalization;
using QuincaillerieLaurentienne.Desktop.I18n;

namespace QuincaillerieLaurentienne.Desktop.Models;

public sealed record StaffIdentity(Guid Id, string Role, Guid[] StoreIds, string FirstName = "", string LastName = "")
{
    public string RoleDisplay => Role switch
    {
        "clerk" => Loc.T("role.clerk"),
        "manager" => Loc.T("role.manager"),
        "admin" => Loc.T("role.admin"),
        _ => Role
    };

    public string DisplayName => $"{FirstName} {LastName}".Trim();
}

public sealed record StaffStore(Guid Id, string Name)
{
    /// <summary>« Quincaillerie Laurentienne — Saint-Jérôme » → « Saint-Jérôme ».</summary>
    public string ShortName
    {
        get
        {
            var dash = Name.LastIndexOf('—');
            return dash < 0 ? Name : Name[(dash + 1)..].Trim();
        }
    }
}

public sealed record StaffOrder(
    Guid Id,
    string Number,
    string Status,
    string Customer,
    StaffOrderLine[] Items,
    DateTimeOffset? CreatedAt = null)
{
    /// <summary>Au-delà de ce délai, une commande prête non récupérée est à signaler (A-PCK-04).</summary>
    public const int StaleAfterDays = 7;

    public string StatusDisplay => Status switch
    {
        "paid" => Loc.T("status.paid"),
        "preparing" => Loc.T("status.preparing"),
        "ready_for_pickup" => Loc.T("status.ready"),
        _ => Status
    };

    public int ItemCount => Items.Sum(line => line.Quantity);

    public string ItemsDisplay => Loc.F(ItemCount > 1 ? "items.n" : "items.1", ItemCount);

    /// <summary>Heure de la commande, « 10 h 02 » aujourd'hui, sinon « hier » ou « 3 déc. ».</summary>
    public string TimeDisplay
    {
        get
        {
            if (CreatedAt is not { } created)
                return "";
            var local = created.ToLocalTime();
            var days = AgeDays;
            if (days == 0)
                return Loc.Instance.Language == Loc.English
                    ? local.ToString("h:mm tt", Loc.Instance.Culture)
                    : $"{local.Hour} h {local.Minute:00}";
            return days == 1 ? Loc.T("time.yesterday") : local.ToString("d MMM", Loc.Instance.Culture);
        }
    }

    public string Summary =>
        CreatedAt is null ? Loc.F("order.summary", Customer, ItemsDisplay) : Loc.F("order.summaryPaid", Customer, DescribeMoment(), ItemsDisplay);

    /// <summary>Jours calendaires écoulés depuis la commande (0 = aujourd'hui).</summary>
    public int AgeDays => CreatedAt is { } created
        ? Math.Max(0, (DateTime.Today - created.ToLocalTime().Date).Days)
        : 0;

    public string AgeDisplay => AgeDays switch
    {
        0 => Loc.T("age.today"),
        > StaleAfterDays => Loc.T("age.stale"),
        1 => Loc.T("age.1"),
        var days => Loc.F("age.n", days)
    };

    /// <summary>Ton de la pastille d'ancienneté : neutral, ok, warn ou danger.</summary>
    public string AgeTone => AgeDays switch
    {
        0 => "ok",
        > StaleAfterDays => "danger",
        >= 3 => "warn",
        _ => "neutral"
    };

    public string SinceDisplay => AgeDays switch
    {
        0 => Loc.F("since.today", TimeDisplay),
        1 => Loc.T("since.yesterday"),
        var days => Loc.F("since.n", days)
    };

    public bool IsStale => Status == "ready_for_pickup" && AgeDays > StaleAfterDays;

    private string DescribeMoment() => AgeDays == 0 ? Loc.F("order.at", TimeDisplay) : TimeDisplay;
}

public sealed record StaffOrderLine(Guid ProductId, string Name, int Quantity);

public sealed record StaffReceiptLine(Guid ProductId, string Sku, string Name, int Quantity);

public sealed record StaffStock(
    Guid ProductId,
    string Sku,
    string NameFr,
    int OnHand,
    int Reserved,
    int Available,
    string Status,
    int ReorderThreshold = 0)
{
    public string StatusDisplay => Status switch
    {
        "low_stock" => Loc.T("stock.low"),
        "out_of_stock" => Loc.T("stock.out"),
        _ => Loc.T("stock.in")
    };

    /// <summary>Ton de la pastille : ok, warn ou danger.</summary>
    public string StatusTone => Status switch
    {
        "low_stock" => "warn",
        "out_of_stock" => "danger",
        _ => "ok"
    };
}

// Opérations L3 -------------------------------------------------------------------------------------
public sealed record StockAdjustment(
    Guid Id, Guid StoreId, Guid ProductId, string Sku, int Quantity, string Reason, string Note, string Status,
    bool RequiresApproval, DateTimeOffset CreatedAt)
{
    public string ReasonDisplay => Loc.T($"adjust.reason.{Reason}");
    public string QuantityDisplay => Quantity > 0 ? $"+{Quantity}" : Quantity.ToString(Loc.Instance.Culture);
}

public sealed record StockTransfer(
    Guid Id, Guid FromStoreId, Guid ToStoreId, Guid ProductId, string Sku, int Quantity, string Status,
    DateTimeOffset CreatedAt);

public sealed record OrderReturnResult(Guid Id, string OrderNumber, long RefundCents, bool Refunded)
{
    public string RefundDisplay => (RefundCents / 100m).ToString("C", Loc.Instance.Culture);
}

public sealed record StaleOrder(Guid Id, string Number, string Customer, long TotalCents, int DaysWaiting)
{
    public string Summary => Loc.F("stale.summary", Customer, DaysWaiting, (TotalCents / 100m).ToString("C", Loc.Instance.Culture));
}

/// <summary>Transfert vu depuis le magasin choisi : sortant (à confirmer) ou entrant (demandé).</summary>
public sealed record TransferRow(StockTransfer Transfer, string OtherStore, bool Outgoing)
{
    public string Summary => Loc.F(Outgoing ? "transfer.outgoing" : "transfer.incoming",
        Transfer.Quantity, Transfer.Sku, OtherStore);
}
