using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using QuincaillerieLaurentienne.Desktop.Models;
using QuincaillerieLaurentienne.Desktop.Services;
using QuincaillerieLaurentienne.Desktop.ViewModels;
using Xunit;

namespace QuincaillerieLaurentienne.Desktop.Tests;

/// <summary>Opérations L3 du poste (#192) : ajustement, retour, transfert, commande non récupérée.</summary>
public sealed class OperationsTests
{
    private static readonly Guid Store = Guid.NewGuid();
    private static readonly Guid Other = Guid.NewGuid();
    private static readonly Guid Product = Guid.NewGuid();

    private static async Task<(StaffDashboardViewModel Vm, OpsHandler Handler)> SignedInAsync(string role = "clerk")
    {
        var handler = new OpsHandler(role);
        var http = new HttpClient(handler) { BaseAddress = new Uri("https://api.example.invalid/api/v1/") };
        var vm = new StaffDashboardViewModel(new StaffApiClient(http)) { Email = "commis@example.invalid" };
        await vm.LoginAsync("Rivière-Pelle-Écrou-42");
        vm.MfaCode = "123456";
        await vm.VerifyCommand.ExecuteAsync(null);
        Assert.True(vm.SignedIn);
        vm.SelectedStock = vm.Stock.Single();
        return (vm, handler);
    }

    [Fact]
    public async Task A_large_adjustment_sends_a_signed_quantity_and_reports_pending_approval()
    {
        var (vm, handler) = await SignedInAsync();
        vm.AdjustmentQuantity = "-25";
        vm.AdjustmentReason = "loss";
        vm.AdjustmentNote = "Palette tombée";
        await vm.AdjustCommand.ExecuteAsync(null);

        var body = JsonDocument.Parse(handler.Bodies["/api/v1/staff/inventory/adjustments"]).RootElement;
        Assert.Equal(-25, body.GetProperty("quantity").GetInt32());
        Assert.Equal("loss", body.GetProperty("reason").GetString());
        Assert.Equal(Product, body.GetProperty("product_id").GetGuid());
        Assert.Contains("approbation", vm.Message);
        Assert.False(vm.MessageIsError);
    }

    [Fact]
    public async Task Adjustment_rules_are_checked_before_calling_the_api()
    {
        var (vm, handler) = await SignedInAsync();
        vm.AdjustmentQuantity = "0";
        vm.AdjustmentNote = "Correction";
        await vm.AdjustCommand.ExecuteAsync(null);
        Assert.True(vm.MessageIsError);
        vm.AdjustmentQuantity = "-2";
        vm.AdjustmentNote = " ";
        await vm.AdjustCommand.ExecuteAsync(null);
        Assert.True(vm.MessageIsError);
        Assert.False(handler.Bodies.ContainsKey("/api/v1/staff/inventory/adjustments"));
    }

    [Fact]
    public async Task A_return_reports_the_refund_and_api_errors_are_translated()
    {
        var (vm, handler) = await SignedInAsync();
        vm.ReturnOrderNumber = "ql-ab12cd34";
        vm.ReturnReason = "Article non utilisé";
        await vm.RecordReturnCommand.ExecuteAsync(null);
        var body = JsonDocument.Parse(handler.Bodies["/api/v1/staff/returns"]).RootElement;
        Assert.Equal("QL-AB12CD34", body.GetProperty("order_number").GetString());
        Assert.True(body.GetProperty("lines")[0].GetProperty("resellable").GetBoolean());
        Assert.Contains("QL-AB12CD34", vm.Message);

        handler.FailReturns = true;
        vm.ReturnOrderNumber = "QL-AB12CD34";
        vm.ReturnReason = "Article non utilisé";
        await vm.RecordReturnCommand.ExecuteAsync(null);
        Assert.True(vm.MessageIsError);
        Assert.Contains("30 jours", vm.Message);
    }

    [Fact]
    public async Task Operations_list_pending_transfers_and_managers_cancel_stale_orders()
    {
        var (vm, handler) = await SignedInAsync("manager");
        await vm.LoadOperationsCommand.ExecuteAsync(null);
        var row = Assert.Single(vm.Transfers);
        Assert.True(row.Outgoing);
        Assert.Contains("B", row.Summary);
        Assert.Equal(Other, Assert.Single(vm.OtherStores).Id);
        var stale = Assert.Single(vm.StaleOrders);

        await vm.ConfirmTransferCommand.ExecuteAsync(row);
        Assert.Contains(handler.Calls, uri => uri.EndsWith($"/transfers/{row.Transfer.Id}/confirm"));
        await vm.CancelStaleOrderCommand.ExecuteAsync(stale);
        Assert.Contains(handler.Calls, uri => uri.EndsWith($"/staff/orders/{stale.Id}/cancel"));
        Assert.Contains(stale.Number, vm.Message);
    }

    private sealed class OpsHandler(string role) : HttpMessageHandler
    {
        public Dictionary<string, string> Bodies { get; } = [];
        public List<string> Calls { get; } = [];
        public bool FailReturns { get; set; }
        private readonly Guid transferId = Guid.NewGuid();
        private readonly Guid staleId = Guid.NewGuid();

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            var path = request.RequestUri!.AbsolutePath;
            Calls.Add(path);
            if (request.Content is not null)
                Bodies[path] = await request.Content.ReadAsStringAsync(token);
            if (path == "/api/v1/staff/returns" && FailReturns)
                return Json("""{"detail":{"code":"return_window_expired","message":"x"}}""", HttpStatusCode.UnprocessableEntity);

            var now = DateTimeOffset.UtcNow.ToString("O");
            return Json(path switch
            {
                "/api/v1/auth/login" => """{"mfa_token":"challenge"}""",
                "/api/v1/auth/mfa/verify" => """{"access_token":"a","refresh_token":"r"}""",
                "/api/v1/auth/me" => $$"""{"id":"{{Guid.NewGuid()}}","role":"{{role}}","store_ids":["{{Store}}"]}""",
                "/api/v1/stores" => $$"""[{"id":"{{Store}}","name":"Quincaillerie Laurentienne — A"},{"id":"{{Other}}","name":"Quincaillerie Laurentienne — B"}]""",
                "/api/v1/staff/orders" => """{"items":[],"page":1,"size":50,"total":0}""",
                "/api/v1/staff/inventory" =>
                    $$"""{"items":[{"product_id":"{{Product}}","sku":"VIS-100","name_fr":"Vis","on_hand":50,"reserved":0,"available":50,"status":"in_stock","reorder_threshold":3}],"page":1,"size":10,"total":1}""",
                "/api/v1/staff/inventory/adjustments" when request.Method == HttpMethod.Post =>
                    $$"""{"id":"{{Guid.NewGuid()}}","store_id":"{{Store}}","product_id":"{{Product}}","sku":"VIS-100","quantity":-25,"reason":"loss","note":"x","status":"pending","requires_approval":true,"created_at":"{{now}}"}""",
                "/api/v1/staff/inventory/adjustments" => """{"items":[],"page":1,"size":50,"total":0}""",
                "/api/v1/staff/inventory/transfers" =>
                    $$"""{"items":[{"id":"{{transferId}}","from_store_id":"{{Store}}","to_store_id":"{{Other}}","product_id":"{{Product}}","sku":"VIS-100","quantity":4,"status":"pending","created_at":"{{now}}"}],"page":1,"size":50,"total":1}""",
                "/api/v1/staff/orders/stale" =>
                    $$"""[{"id":"{{staleId}}","number":"QL-OLD00001","customer":"Alice G.","total_cents":14946,"days_waiting":9}]""",
                "/api/v1/staff/returns" =>
                    $$"""{"id":"{{Guid.NewGuid()}}","order_number":"QL-AB12CD34","refund_cents":1150,"refunded":true}""",
                _ when path.EndsWith("/confirm") =>
                    $$"""{"id":"{{transferId}}","from_store_id":"{{Store}}","to_store_id":"{{Other}}","product_id":"{{Product}}","sku":"VIS-100","quantity":4,"status":"applied","created_at":"{{now}}"}""",
                _ when path.EndsWith("/cancel") =>
                    $$"""{"id":"{{staleId}}","number":"QL-OLD00001","status":"refunded","customer":"Alice G.","items":[]}""",
                _ => throw new InvalidOperationException(path)
            });
        }

        private static HttpResponseMessage Json(string json, HttpStatusCode status = HttpStatusCode.OK) =>
            new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
    }
}
