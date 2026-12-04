namespace QuincaillerieLaurentienne.Desktop.Models;

public sealed record StaffIdentity(Guid Id, string Role, Guid[] StoreIds);
public sealed record StaffStore(Guid Id, string Name);
public sealed record StaffOrder(Guid Id, string Number, string Status, string Customer, StaffOrderLine[] Items)
{
    public string StatusDisplay => Status switch
    {
        "paid" => "À préparer",
        "preparing" => "En préparation",
        "ready_for_pickup" => "Prête",
        _ => Status
    };
}
public sealed record StaffOrderLine(Guid ProductId, string Name, int Quantity);
public sealed record StaffReceiptLine(Guid ProductId, string Sku, string Name, int Quantity);
public sealed record StaffStock(Guid ProductId, string Sku, string NameFr, int OnHand, int Reserved, int Available, string Status)
{
    public string StatusDisplay => Status switch
    {
        "low_stock" => "Stock faible",
        "out_of_stock" => "Rupture",
        _ => "En stock"
    };
}
