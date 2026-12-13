using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using QuincaillerieLaurentienne.Desktop.Models;
using QuincaillerieLaurentienne.Desktop.I18n;

namespace QuincaillerieLaurentienne.Desktop.Services;

public sealed class StaffApiClient(HttpClient http)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private string? accessToken;
    private string? refreshToken;
    private string? challenge;
    // Jeton limité de la première connexion (A-AUTH-06) : il ne sert qu'à /mfa/setup et /mfa/enable,
    // n'ouvre aucune route du magasin et n'est gardé qu'en mémoire (A.8.3).
    private string? setupToken;

    private sealed record Tokens(string? AccessToken, string? RefreshToken, string? MfaToken, bool MfaSetupRequired);
    private sealed record ErrorBody(ErrorDetail? Detail);
    private sealed record ErrorDetail(string? Code);

    /// <summary>
    /// Première étape de connexion (docs/architecture/authentification.md §2.3) : courriel et mot de
    /// passe. Indique l'étape suivante : code MFA, première configuration de la MFA, ou rien.
    /// </summary>
    public async Task<LoginStep> BeginLoginAsync(string email, string password)
    {
        ClearSession();
        var tokens = await SendAsync<Tokens>(HttpMethod.Post, "auth/login", new { email, password, client = "native" });
        if (tokens.MfaToken is not null)
        {
            challenge = tokens.MfaToken;
            return LoginStep.MfaRequired;
        }
        if (tokens.MfaSetupRequired)
        {
            setupToken = tokens.AccessToken
                ?? throw new ApiException(401, "session_incomplete", Loc.T("api.sessionIncomplete"));
            return LoginStep.MfaSetupRequired;
        }
        Accept(tokens);
        return LoginStep.SignedIn;
    }

    public async Task VerifyAsync(string code)
    {
        if (challenge is null)
            throw new ApiException(401, "mfa_challenge_missing", Loc.T("api.restartLogin"));
        var tokens = await SendAsync<Tokens>(HttpMethod.Post, "auth/mfa/verify", new
        {
            mfaToken = challenge,
            code,
            client = "native"
        });
        Accept(tokens);
        challenge = null;
    }

    /// <summary>Première connexion : l'API génère la clé TOTP à afficher en code QR (POST /auth/mfa/setup).</summary>
    public Task<MfaEnrollment> StartMfaSetupAsync()
    {
        if (setupToken is null)
            throw new ApiException(401, "mfa_setup_missing", Loc.T("api.restartLogin"));
        return SendAsync<MfaEnrollment>(HttpMethod.Post, "auth/mfa/setup", token: setupToken);
    }

    /// <summary>Premier code de l'application : active la MFA et ouvre la session complète (POST /auth/mfa/enable).</summary>
    public async Task EnableMfaAsync(string code)
    {
        if (setupToken is null)
            throw new ApiException(401, "mfa_setup_missing", Loc.T("api.restartLogin"));
        var tokens = await SendAsync<Tokens>(HttpMethod.Post, "auth/mfa/enable", new { code, client = "native" }, setupToken);
        Accept(tokens);
        setupToken = null;
    }

    /// <summary>Abandon d'une connexion en cours (« Utiliser un autre compte ») : jetons limités oubliés.</summary>
    public void AbandonLogin() => (challenge, setupToken) = (null, null);

    public async Task LogoutAsync()
    {
        var token = refreshToken;
        ClearSession();
        if (token is not null)
            await SendAsync<object>(HttpMethod.Post, "auth/logout", new { refreshToken = token });
    }

    private void ClearSession() => (accessToken, refreshToken, challenge, setupToken) = (null, null, null, null);

    public Task<StaffIdentity> MeAsync() => ProtectedAsync<StaffIdentity>(HttpMethod.Get, "auth/me");
    public Task<StaffStore[]> StoresAsync() => SendAsync<StaffStore[]>(HttpMethod.Get, "stores");
    public Task<Page<StaffOrder>> OrdersAsync(Guid storeId) =>
        ProtectedAsync<Page<StaffOrder>>(HttpMethod.Get, $"staff/orders?store_id={storeId}&size=50");
    public Task<Page<StaffStock>> StockAsync(Guid storeId, string search, string? status = null, int size = 50, int page = 1) =>
        ProtectedAsync<Page<StaffStock>>(HttpMethod.Get,
            $"staff/inventory?store_id={storeId}&size={size}" + (page > 1 ? $"&page={page}" : "") +
            (search.Length == 0 ? "" : $"&q={Uri.EscapeDataString(search)}") +
            // Le paramètre de l'API se nomme « status » (alias de stock_status côté FastAPI).
            (status is null ? "" : $"&status={Uri.EscapeDataString(status)}"));

    public Task<StaffOrder> PrepareAsync(Guid orderId) =>
        ProtectedAsync<StaffOrder>(HttpMethod.Post, $"staff/orders/{orderId}/prepare");
    public Task<StaffOrder> ReadyAsync(Guid orderId) =>
        ProtectedAsync<StaffOrder>(HttpMethod.Post, $"staff/orders/{orderId}/ready");

    public Task<object> PickupAsync(Guid storeId, string? token, string? number, string? lastName) =>
        ProtectedAsync<object>(HttpMethod.Post, "staff/pickups/validate",
            new { storeId, token, orderNumber = number, lastName });

    public Task<object> ReceiveAsync(Guid storeId, IReadOnlyList<StaffReceiptLine> lines, string? reference) =>
        ProtectedAsync<object>(HttpMethod.Post, "staff/inventory/receive",
            new { storeId, lines = lines.Select(line => new { line.ProductId, line.Quantity }), reference });

    // Opérations L3 (A-INV-03, 04, 06, 07; A-PCK-04) ---------------------------------------------
    public Task<StockAdjustment> AdjustAsync(Guid storeId, Guid productId, int quantity, string reason, string note) =>
        ProtectedAsync<StockAdjustment>(HttpMethod.Post, "staff/inventory/adjustments",
            new { storeId, productId, quantity, reason, note });
    public Task<Page<StockAdjustment>> AdjustmentsAsync(Guid storeId, string status) =>
        ProtectedAsync<Page<StockAdjustment>>(HttpMethod.Get,
            $"staff/inventory/adjustments?store_id={storeId}&status={Uri.EscapeDataString(status)}&size=50");
    public Task<StockAdjustment> DecideAdjustmentAsync(Guid adjustmentId, bool approve) =>
        ProtectedAsync<StockAdjustment>(HttpMethod.Post,
            $"staff/inventory/adjustments/{adjustmentId}/{(approve ? "approve" : "reject")}");
    public Task<StockTransfer> RequestTransferAsync(Guid fromStoreId, Guid toStoreId, Guid productId, int quantity) =>
        ProtectedAsync<StockTransfer>(HttpMethod.Post, "staff/inventory/transfers",
            new { fromStoreId, toStoreId, productId, quantity });
    public Task<Page<StockTransfer>> TransfersAsync(Guid storeId) =>
        ProtectedAsync<Page<StockTransfer>>(HttpMethod.Get,
            $"staff/inventory/transfers?store_id={storeId}&status=pending&size=50");
    public Task<StockTransfer> DecideTransferAsync(Guid transferId, string decision) =>
        ProtectedAsync<StockTransfer>(HttpMethod.Post, $"staff/inventory/transfers/{transferId}/{decision}");
    public Task<OrderReturnResult> ReturnAsync(Guid storeId, string orderNumber, Guid productId, int quantity,
        bool resellable, string reason) =>
        ProtectedAsync<OrderReturnResult>(HttpMethod.Post, "staff/returns",
            new { storeId, orderNumber, reason, lines = new[] { new { productId, quantity, resellable } } });
    public Task<StaleOrder[]> StaleOrdersAsync(Guid storeId) =>
        ProtectedAsync<StaleOrder[]>(HttpMethod.Get, $"staff/orders/stale?store_id={storeId}");
    public Task<StaffOrder> CancelOrderAsync(Guid orderId) =>
        ProtectedAsync<StaffOrder>(HttpMethod.Post, $"staff/orders/{orderId}/cancel");
    /// <summary>CSV du stock faible (A-INV-04), tel que produit par l'API (UTF-8 avec BOM).</summary>
    public Task<string> LowStockCsvAsync(Guid storeId) =>
        ProtectedAsync<string>(HttpMethod.Get, $"staff/inventory/low-stock.csv?store_id={storeId}");

    private void Accept(Tokens tokens)
    {
        // Un jeton limité n'ouvre jamais le poste : la MFA doit d'abord être activée (A-AUTH-06).
        if (tokens.MfaSetupRequired)
            throw new ApiException(403, "mfa_setup_required", Loc.T("api.mfaSetupRequired"));
        if (tokens.AccessToken is null || tokens.RefreshToken is null)
            throw new ApiException(401, "session_incomplete", Loc.T("api.sessionIncomplete"));
        accessToken = tokens.AccessToken;
        refreshToken = tokens.RefreshToken;
    }

    private async Task<T> ProtectedAsync<T>(HttpMethod method, string path, object? body = null)
    {
        if (accessToken is null)
            throw new ApiException(401, "login_required", Loc.T("api.loginRequired"));

        try
        {
            return await SendAsync<T>(method, path, body, accessToken);
        }
        catch (ApiException ex) when (ex.Status == 401 && refreshToken is not null)
        {
            var tokens = await SendAsync<Tokens>(HttpMethod.Post, "auth/refresh", new { refreshToken });
            Accept(tokens);
            return await SendAsync<T>(method, path, body, accessToken);
        }
    }

    private async Task<T> SendAsync<T>(HttpMethod method, string path, object? body = null, string? token = null)
    {
        using var request = new HttpRequestMessage(method, path);
        if (body is not null)
            request.Content = JsonContent.Create(body, options: Json);
        if (token is not null)
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        HttpResponseMessage response;
        try
        {
            response = await http.SendAsync(request).ConfigureAwait(false);
        }
        catch (HttpRequestException)
        {
            throw new ApiException(0, "network_error", Loc.T("api.unreachable"));
        }
        catch (TaskCanceledException)
        {
            throw new ApiException(0, "timeout", Loc.T("api.timeout"));
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                string? code = null;
                try
                {
                    code = (await response.Content.ReadFromJsonAsync<ErrorBody>(Json).ConfigureAwait(false))?.Detail?.Code;
                }
                catch (JsonException) { }
                throw new ApiException((int)response.StatusCode, code ?? "request_failed", Loc.F("api.refused", (int)response.StatusCode));
            }

            if ((int)response.StatusCode == 204)
                return default!;
            if (typeof(T) == typeof(string))
                return (T)(object)await response.Content.ReadAsStringAsync().ConfigureAwait(false);
            return await response.Content.ReadFromJsonAsync<T>(Json).ConfigureAwait(false)
                ?? throw new ApiException((int)response.StatusCode, "empty_response", Loc.T("api.empty"));
        }
    }
}

/// <summary>Étape suivante après le courriel et le mot de passe.</summary>
public enum LoginStep
{
    SignedIn,
    MfaRequired,
    MfaSetupRequired
}

/// <summary>Clé TOTP de la première configuration : affichée une seule fois, jamais enregistrée sur le poste.</summary>
public sealed record MfaEnrollment(string Secret, string OtpauthUri);
