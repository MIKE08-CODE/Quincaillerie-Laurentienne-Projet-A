using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using QuincaillerieLaurentienne.Desktop.Models;
using QuincaillerieLaurentienne.Desktop.Services;
using QuincaillerieLaurentienne.Desktop.ViewModels;
using Xunit;

namespace QuincaillerieLaurentienne.Desktop.Tests;

public sealed class StaffDashboardTests
{
    [Fact]
    public async Task Session_mfa_lists_only_the_assigned_store()
    {
        var assigned = Guid.NewGuid();
        var other = Guid.NewGuid();
        var handler = new StaffHandler(assigned, other);
        using var http = new HttpClient(handler) { BaseAddress = new Uri("https://api.example.invalid/api/v1/") };
        var viewModel = new StaffDashboardViewModel(new StaffApiClient(http)) { Email = "commis@example.invalid" };

        await viewModel.LoginAsync(Guid.NewGuid().ToString());
        Assert.True(viewModel.AwaitingMfa);
        Assert.False(viewModel.SignedIn);

        viewModel.MfaCode = "123456";
        await viewModel.VerifyCommand.ExecuteAsync(null);

        Assert.True(viewModel.SignedIn);
        Assert.False(viewModel.CanReceive);
        Assert.Equal(assigned, Assert.Single(viewModel.Stores).Id);
        Assert.Equal(assigned, viewModel.SelectedStore?.Id);
        Assert.All(handler.ProtectedCalls, uri => Assert.DoesNotContain(other.ToString(), uri));
        // Profil, commandes, stock et décompte du stock faible : rien d'autre, rien d'un autre magasin.
        Assert.Equal(4, handler.ProtectedCalls.Count);
    }

    [Fact]
    public async Task First_login_sets_up_mfa_in_the_desktop_with_a_qr_code()
    {
        var assigned = Guid.NewGuid();
        var handler = new StaffHandler(assigned, Guid.NewGuid()) { FirstLogin = true };
        using var http = new HttpClient(handler) { BaseAddress = new Uri("https://api.example.invalid/api/v1/") };
        var viewModel = new StaffDashboardViewModel(new StaffApiClient(http)) { Email = "commis@example.invalid" };

        await viewModel.LoginAsync(Guid.NewGuid().ToString());

        // Ni renvoi vers le web, ni accès au poste : l'écran d'activation s'affiche (A-AUTH-06).
        Assert.True(viewModel.SettingUpMfa);
        Assert.False(viewModel.SignedIn);
        Assert.False(viewModel.IsPasswordStep);
        Assert.Equal("", viewModel.Message);
        Assert.StartsWith("otpauth://totp/", viewModel.MfaSetupUri);
        Assert.Equal("JBSW Y3DP EHPK 3PXP", viewModel.MfaSetupKey);
        Assert.Empty(handler.ProtectedCalls);
        Assert.Equal("Bearer limited", handler.SetupAuthorization);

        viewModel.MfaCode = "12345";
        await viewModel.EnableMfaCommand.ExecuteAsync(null);
        Assert.Contains("6 chiffres", viewModel.Message);
        Assert.Null(handler.EnableBody);

        viewModel.MfaCode = "123456";
        await viewModel.EnableMfaCommand.ExecuteAsync(null);

        Assert.Contains("\"client\":\"native\"", handler.EnableBody);
        Assert.Equal("Bearer limited", handler.EnableAuthorization);
        Assert.True(viewModel.SignedIn);
        Assert.False(viewModel.SettingUpMfa);
        Assert.Equal("", viewModel.MfaSetupUri); // la clé ne reste pas en mémoire après l'activation
        Assert.Equal("", viewModel.MfaSetupKey);
        Assert.False(viewModel.MessageIsError);
        Assert.Contains("activée", viewModel.Message);
        Assert.Equal(assigned, viewModel.SelectedStore?.Id);
    }

    [Fact]
    public async Task Leaving_mfa_setup_forgets_the_key_and_the_limited_token()
    {
        var handler = new StaffHandler(Guid.NewGuid(), Guid.NewGuid()) { FirstLogin = true };
        using var http = new HttpClient(handler) { BaseAddress = new Uri("https://api.example.invalid/api/v1/") };
        var viewModel = new StaffDashboardViewModel(new StaffApiClient(http)) { Email = "commis@example.invalid" };
        await viewModel.LoginAsync(Guid.NewGuid().ToString());

        viewModel.CancelMfaCommand.Execute(null);
        Assert.True(viewModel.IsPasswordStep);
        Assert.Equal("", viewModel.MfaSetupKey);

        viewModel.MfaCode = "123456";
        await viewModel.EnableMfaCommand.ExecuteAsync(null);
        Assert.Null(handler.EnableBody); // plus de jeton limité : rien n'est envoyé
        Assert.False(viewModel.SignedIn);
    }

    [Fact]
    public void Qr_code_is_a_square_matrix_with_its_quiet_zone()
    {
        var matrix = QuincaillerieLaurentienne.Desktop.Views.QrCodeView.Encode(
            "otpauth://totp/Quincaillerie%20Laurentienne:commis%40example.invalid?secret=JBSWY3DPEHPK3PXP&issuer=Quincaillerie%20Laurentienne");
        Assert.NotNull(matrix);
        var size = matrix.Count;
        Assert.Equal(0, (size - 8 - 21) % 4); // version QR valide + 4 modules de marge de chaque côté
        Assert.All(matrix, row => Assert.Equal(size, row.Length));
        Assert.All(matrix.Take(4), row => Assert.DoesNotContain(true, row.Cast<bool>())); // marge blanche
        Assert.Null(QuincaillerieLaurentienne.Desktop.Views.QrCodeView.Encode(""));
    }

    [Theory]
    [InlineData("jbswy3dpehpk3pxp", "JBSW Y3DP EHPK 3PXP")]
    [InlineData("ABCDEF", "ABCD EF")]
    public void Setup_key_is_grouped_for_manual_entry(string secret, string expected) =>
        Assert.Equal(expected, StaffDashboardViewModel.GroupKey(secret));

    [Fact]
    public async Task Ready_requires_all_order_lines_to_be_checked()
    {
        var store = Guid.NewGuid();
        var handler = new StaffHandler(store, Guid.NewGuid());
        using var http = new HttpClient(handler) { BaseAddress = new Uri("https://api.example.invalid/api/v1/") };
        var viewModel = new StaffDashboardViewModel(new StaffApiClient(http)) { Email = "commis@example.invalid" };
        await viewModel.LoginAsync(Guid.NewGuid().ToString());
        viewModel.MfaCode = "123456";
        await viewModel.VerifyCommand.ExecuteAsync(null);
        var order = new StaffOrder(Guid.NewGuid(), "QL-TEST", "preparing", "Client de recette",
            [new(Guid.NewGuid(), "Premier article", 2), new(Guid.NewGuid(), "Second article", 1)]);
        viewModel.SelectedOrder = order;
        viewModel.PreparationLines[0].IsPrepared = true;

        await viewModel.ReadyCommand.ExecuteAsync(null);
        Assert.Contains("Cochez tous les articles", viewModel.Message);
        Assert.DoesNotContain(handler.ProtectedCalls, uri => uri.EndsWith("/ready"));

        viewModel.PreparationLines[1].IsPrepared = true;
        await viewModel.ReadyCommand.ExecuteAsync(null);
        Assert.Single(handler.ProtectedCalls, uri => uri.EndsWith("/ready"));

        viewModel.SelectedOrder = order with { Id = Guid.NewGuid() };
        Assert.All(viewModel.PreparationLines, item => Assert.False(item.IsPrepared));
    }

    [Fact]
    public async Task Manager_submits_multiple_products_in_one_receipt()
    {
        var store = Guid.NewGuid();
        var handler = new StaffHandler(store, Guid.NewGuid(), "manager");
        using var http = new HttpClient(handler) { BaseAddress = new Uri("https://api.example.invalid/api/v1/") };
        var viewModel = new StaffDashboardViewModel(new StaffApiClient(http)) { Email = "commis@example.invalid" };
        await viewModel.LoginAsync(Guid.NewGuid().ToString());
        viewModel.MfaCode = "123456";
        await viewModel.VerifyCommand.ExecuteAsync(null);
        Assert.True(viewModel.CanReceive);

        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        viewModel.SelectedStock = new(first, "TEST-1", "Premier article", 0, 0, 0, "out_of_stock");
        viewModel.Quantity = "2";
        await viewModel.AddReceiptLineCommand.ExecuteAsync(null);
        viewModel.SelectedStock = new(second, "TEST-2", "Second article", 0, 0, 0, "out_of_stock");
        viewModel.Quantity = "5";
        await viewModel.AddReceiptLineCommand.ExecuteAsync(null);
        viewModel.ReceiptReference = "BL-RECETTE";

        await viewModel.ReceiveCommand.ExecuteAsync(null);

        Assert.Single(handler.ProtectedCalls, uri => uri.EndsWith("/inventory/receive"));
        using var body = JsonDocument.Parse(Assert.IsType<string>(handler.ReceiptBody));
        Assert.Equal(store, body.RootElement.GetProperty("store_id").GetGuid());
        Assert.Equal("BL-RECETTE", body.RootElement.GetProperty("reference").GetString());
        var lines = body.RootElement.GetProperty("lines").EnumerateArray()
            .ToDictionary(line => line.GetProperty("product_id").GetGuid(), line => line.GetProperty("quantity").GetInt32());
        Assert.Equal(2, lines.Count);
        Assert.Equal(2, lines[first]);
        Assert.Equal(5, lines[second]);
        Assert.Empty(viewModel.ReceiptLines);
    }

    [Fact]
    public async Task Pickup_shows_the_order_first_then_confirms_with_the_scanned_token()
    {
        var store = Guid.NewGuid();
        var orderId = Guid.NewGuid();
        var handler = new StaffHandler(store, Guid.NewGuid())
        {
            OrdersJson = $$"""{"items":[{"id":"{{orderId}}","number":"QL-0A1B2C3D","status":"ready_for_pickup","customer":"Marie G.","items":[{"product_id":"{{Guid.NewGuid()}}","name":"Niveau 24 po","quantity":1}],"created_at":"2026-12-01T15:00:00Z"}],"page":1,"size":50,"total":1}"""
        };
        using var http = new HttpClient(handler) { BaseAddress = new Uri("https://api.example.invalid/api/v1/") };
        var viewModel = new StaffDashboardViewModel(new StaffApiClient(http)) { Email = "commis@example.invalid" };
        await viewModel.LoginAsync(Guid.NewGuid().ToString());
        viewModel.MfaCode = "123456";
        await viewModel.VerifyCommand.ExecuteAsync(null);

        var token = Token(orderId, store);
        viewModel.PickupInput = token;
        viewModel.FindPickupCommand.Execute(null);

        // Étape 1 : la commande s'affiche, rien n'est encore envoyé à l'API.
        Assert.Equal("found", viewModel.PickupState);
        Assert.Equal("QL-0A1B2C3D", viewModel.PickupMatch?.Number);
        Assert.Null(handler.PickupBody);

        await viewModel.ConfirmPickupCommand.ExecuteAsync(null);

        using var body = JsonDocument.Parse(Assert.IsType<string>(handler.PickupBody));
        Assert.Equal(token, body.RootElement.GetProperty("token").GetString());
        Assert.False(body.RootElement.TryGetProperty("order_number", out _));
        Assert.Equal("done", viewModel.PickupState);
        Assert.Equal("QL-0A1B2C3D", viewModel.PickupDoneNumber);
        Assert.Equal("", viewModel.PickupInput);
    }

    [Fact]
    public async Task Pickup_without_code_requires_the_last_name()
    {
        var store = Guid.NewGuid();
        var handler = new StaffHandler(store, Guid.NewGuid());
        using var http = new HttpClient(handler) { BaseAddress = new Uri("https://api.example.invalid/api/v1/") };
        var viewModel = new StaffDashboardViewModel(new StaffApiClient(http)) { Email = "commis@example.invalid" };
        await viewModel.LoginAsync(Guid.NewGuid().ToString());
        viewModel.MfaCode = "123456";
        await viewModel.VerifyCommand.ExecuteAsync(null);

        viewModel.PickupInput = "ql-0a1b2c3d";
        Assert.True(viewModel.PickupNeedsLastName);
        await viewModel.ConfirmPickupCommand.ExecuteAsync(null);
        Assert.Contains("nom de famille", viewModel.Message);
        Assert.Null(handler.PickupBody);

        viewModel.PickupLastName = "Gagnon";
        await viewModel.ConfirmPickupCommand.ExecuteAsync(null);
        using var body = JsonDocument.Parse(Assert.IsType<string>(handler.PickupBody));
        Assert.Equal("QL-0A1B2C3D", body.RootElement.GetProperty("order_number").GetString());
        Assert.Equal("Gagnon", body.RootElement.GetProperty("last_name").GetString());
    }

    [Theory]
    [InlineData(0, "Aujourd’hui", "ok")]
    [InlineData(1, "1 jour", "neutral")]
    [InlineData(4, "4 jours", "warn")]
    [InlineData(8, "À signaler", "danger")]
    public void Ready_orders_show_their_age(int days, string label, string tone)
    {
        var order = new StaffOrder(Guid.NewGuid(), "QL-AGE", "ready_for_pickup", "Client", [],
            new DateTimeOffset(DateTime.Today.AddDays(-days).AddHours(10)));
        Assert.Equal(label, order.AgeDisplay);
        Assert.Equal(tone, order.AgeTone);
        Assert.Equal(days > StaffOrder.StaleAfterDays, order.IsStale);
    }

    [Fact]
    public async Task Stock_filter_sends_the_status_the_api_expects()
    {
        var assigned = Guid.NewGuid();
        var handler = new StaffHandler(assigned, Guid.NewGuid());
        using var http = new HttpClient(handler) { BaseAddress = new Uri("https://api.example.invalid/api/v1/") };
        var viewModel = new StaffDashboardViewModel(new StaffApiClient(http)) { Email = "commis@example.invalid" };
        await viewModel.LoginAsync(Guid.NewGuid().ToString());
        viewModel.MfaCode = "123456";
        await viewModel.VerifyCommand.ExecuteAsync(null);

        // Le décompte du tableau de bord demande bien le stock faible, pas tout le stock.
        Assert.Contains(handler.ProtectedCalls, uri => uri.Contains("/staff/inventory?") && uri.Contains("&status=low_stock"));
        Assert.DoesNotContain(handler.ProtectedCalls, uri => uri.Contains("stock_status="));

        handler.ProtectedCalls.Clear();
        viewModel.StockFilter = "out_of_stock";
        await viewModel.SearchStockCommand.ExecuteAsync(null);
        Assert.All(handler.ProtectedCalls.Where(uri => uri.Contains("/staff/inventory?")),
            uri => Assert.Contains("&status=out_of_stock", uri));

        handler.ProtectedCalls.Clear();
        viewModel.StockFilter = "all";
        await viewModel.SearchStockCommand.ExecuteAsync(null);
        Assert.NotEmpty(handler.ProtectedCalls);
        Assert.All(handler.ProtectedCalls, uri => Assert.DoesNotContain("status=", uri));
    }

    [Fact]
    public async Task Stock_is_paged_ten_at_a_time_and_can_be_shown_as_cards()
    {
        var assigned = Guid.NewGuid();
        var handler = new StaffHandler(assigned, Guid.NewGuid())
        {
            InventoryJson = """{"items":[],"page":1,"size":10,"total":23}""",
        };
        using var http = new HttpClient(handler) { BaseAddress = new Uri("https://api.example.invalid/api/v1/") };
        var viewModel = new StaffDashboardViewModel(new StaffApiClient(http)) { Email = "commis@example.invalid" };
        await viewModel.LoginAsync(Guid.NewGuid().ToString());
        viewModel.MfaCode = "123456";
        await viewModel.VerifyCommand.ExecuteAsync(null);

        Assert.Contains(handler.ProtectedCalls, uri => uri.Contains("/staff/inventory?") && uri.Contains("&size=10"));
        Assert.Equal(3, viewModel.StockPageCount);
        Assert.Equal("1–10 sur 23", viewModel.StockRangeText);
        Assert.False(viewModel.PreviousStockPageCommand.CanExecute(null));

        handler.ProtectedCalls.Clear();
        await viewModel.NextStockPageCommand.ExecuteAsync(null);
        Assert.Equal(2, viewModel.StockPage);
        Assert.Contains(handler.ProtectedCalls, uri => uri.Contains("&page=2"));
        Assert.Equal("11–20 sur 23", viewModel.StockRangeText);

        // Une nouvelle recherche repart de la première page.
        await viewModel.SearchStockCommand.ExecuteAsync(null);
        Assert.Equal(1, viewModel.StockPage);

        Assert.True(viewModel.IsStockList);
        viewModel.StockViewMode = ProductListViewModel.GridView;
        Assert.True(viewModel.IsStockGrid);
        Assert.False(viewModel.IsStockList);
    }

    [Fact]
    public void Pickup_code_reads_the_order_but_rejects_garbage()
    {
        var orderId = Guid.NewGuid();
        Assert.True(PickupCode.TryReadOrderId(Token(orderId, Guid.NewGuid()), out var read));
        Assert.Equal(orderId, read);
        Assert.False(PickupCode.TryReadOrderId("pas.un-jeton", out _));
        Assert.False(PickupCode.TryReadOrderId("QL-0A1B2C3D", out _));
        Assert.True(PickupCode.IsOrderNumber("ql-0a1b2c3d"));
        Assert.False(PickupCode.IsOrderNumber("QL-"));
    }

    /// <summary>Jeton au format de l'API (charge base64url + signature); la signature n'est pas vérifiée ici.</summary>
    private static string Token(Guid orderId, Guid storeId)
    {
        var payload = Encoding.UTF8.GetBytes($$"""{"o":"{{orderId}}","s":"{{storeId}}","e":4102444800}""");
        static string B64(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        return $"{B64(payload)}.{B64(new byte[32])}";
    }

    private sealed class StaffHandler(Guid assigned, Guid other, string role = "clerk") : HttpMessageHandler
    {
        public List<string> ProtectedCalls { get; } = [];
        public string? ReceiptBody { get; private set; }
        public string? PickupBody { get; private set; }
        public bool FirstLogin { get; init; }
        public string? SetupAuthorization { get; private set; }
        public string? EnableAuthorization { get; private set; }
        public string? EnableBody { get; private set; }
        public string OrdersJson { get; init; } = """{"items":[],"page":1,"size":50,"total":0}""";
        public string InventoryJson { get; init; } = """{"items":[],"page":1,"size":10,"total":0}""";

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            var path = request.RequestUri!.AbsolutePath;
            if (path.EndsWith("/auth/me") || path.Contains("/staff/"))
            {
                Assert.Equal("Bearer", request.Headers.Authorization?.Scheme);
                ProtectedCalls.Add(request.RequestUri.ToString());
            }
            if (path.EndsWith("/inventory/receive"))
                ReceiptBody = await request.Content!.ReadAsStringAsync(token);
            if (path.EndsWith("/pickups/validate"))
                PickupBody = await request.Content!.ReadAsStringAsync(token);
            if (path.EndsWith("/mfa/setup"))
                SetupAuthorization = request.Headers.Authorization?.ToString();
            if (path.EndsWith("/mfa/enable"))
            {
                EnableAuthorization = request.Headers.Authorization?.ToString();
                EnableBody = await request.Content!.ReadAsStringAsync(token);
            }

            var access = Guid.NewGuid();
            var refresh = Guid.NewGuid();
            var json = path switch
            {
                "/api/v1/auth/login" when FirstLogin =>
                    """{"access_token":"limited","token_type":"bearer","expires_in":900,"mfa_setup_required":true}""",
                "/api/v1/auth/login" => """{"mfa_token":"challenge"}""",
                "/api/v1/auth/mfa/setup" =>
                    """{"secret":"JBSWY3DPEHPK3PXP","otpauth_uri":"otpauth://totp/Quincaillerie%20Laurentienne:commis%40example.invalid?secret=JBSWY3DPEHPK3PXP&issuer=Quincaillerie%20Laurentienne"}""",
                "/api/v1/auth/mfa/enable" => $$"""{"access_token":"{{access}}","refresh_token":"{{refresh}}"}""",
                "/api/v1/auth/mfa/verify" => $$"""{"access_token":"{{access}}","refresh_token":"{{refresh}}"}""",
                "/api/v1/auth/me" => $$"""{"id":"{{Guid.NewGuid()}}","role":"{{role}}","store_ids":["{{assigned}}"]}""",
                "/api/v1/stores" => $$"""[{"id":"{{assigned}}","name":"A"},{"id":"{{other}}","name":"B"}]""",
                "/api/v1/staff/orders" => OrdersJson,
                "/api/v1/staff/inventory" => InventoryJson,
                "/api/v1/staff/pickups/validate" => "{}",
                "/api/v1/staff/inventory/receive" => "{}",
                _ when path.EndsWith("/ready") => $$"""{"id":"{{Guid.NewGuid()}}","number":"QL-TEST","status":"ready_for_pickup","customer":"Client","items":[]}""",
                _ => throw new InvalidOperationException(path)
            };

            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json")
            };
        }
    }
}
