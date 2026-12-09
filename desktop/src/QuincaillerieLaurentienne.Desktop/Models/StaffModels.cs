using System.Globalization;

namespace QuincaillerieLaurentienne.Desktop.Models;

public sealed record StaffIdentity(Guid Id, string Role, Guid[] StoreIds, string FirstName = "", string LastName = "")
{
    public string RoleDisplay => Role switch
    {
        "clerk" => "commis",
        "manager" => "gérant",
        "admin" => "administrateur",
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
    private static readonly CultureInfo French = CultureInfo.GetCultureInfo("fr-CA");

    /// <summary>Au-delà de ce délai, une commande prête non récupérée est à signaler (A-PCK-04).</summary>
    public const int StaleAfterDays = 7;

    public string StatusDisplay => Status switch
    {
        "paid" => "À préparer",
        "preparing" => "En préparation",
        "ready_for_pickup" => "Prête",
        _ => Status
    };

    public int ItemCount => Items.Sum(line => line.Quantity);

    public string ItemsDisplay => ItemCount > 1 ? $"{ItemCount} articles" : $"{ItemCount} article";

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
                return $"{local.Hour} h {local.Minute:00}";
            return days == 1 ? "hier" : local.ToString("d MMM", French);
        }
    }

    public string Summary =>
        CreatedAt is null ? $"{Customer} · {ItemsDisplay}" : $"{Customer} · payée {DescribeMoment()} · {ItemsDisplay}";

    /// <summary>Jours calendaires écoulés depuis la commande (0 = aujourd'hui).</summary>
    public int AgeDays => CreatedAt is { } created
        ? Math.Max(0, (DateTime.Today - created.ToLocalTime().Date).Days)
        : 0;

    public string AgeDisplay => AgeDays switch
    {
        0 => "Aujourd’hui",
        > StaleAfterDays => "À signaler",
        1 => "1 jour",
        var days => $"{days} jours"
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
        0 => $"Commandée à {TimeDisplay}",
        1 => "Commandée hier",
        var days => $"Commandée il y a {days} jours"
    };

    public bool IsStale => Status == "ready_for_pickup" && AgeDays > StaleAfterDays;

    private string DescribeMoment() => AgeDays == 0 ? $"à {TimeDisplay}" : TimeDisplay;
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
        "low_stock" => "Stock faible",
        "out_of_stock" => "Rupture",
        _ => "En stock"
    };

    /// <summary>Ton de la pastille : ok, warn ou danger.</summary>
    public string StatusTone => Status switch
    {
        "low_stock" => "warn",
        "out_of_stock" => "danger",
        _ => "ok"
    };
}
