using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using QuincaillerieLaurentienne.Desktop.Models;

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

    private sealed record Tokens(string? AccessToken, string? RefreshToken, string? MfaToken, bool MfaSetupRequired);
    private sealed record ErrorBody(ErrorDetail? Detail);
    private sealed record ErrorDetail(string? Code);
    private sealed record ReceiptLine(Guid ProductId, int Quantity);

    public async Task<bool> BeginLoginAsync(string email, string password)
    {
        var tokens = await SendAsync<Tokens>(HttpMethod.Post, "auth/login", new { email, password, client = "native" });
        challenge = tokens.MfaToken;
        if (challenge is not null)
            return true;
        Accept(tokens);
        return false;
    }

    public async Task VerifyAsync(string code)
    {
        if (challenge is null)
            throw new ApiException(401, "mfa_challenge_missing", "Recommencez la connexion.");
        var tokens = await SendAsync<Tokens>(HttpMethod.Post, "auth/mfa/verify", new
        {
            mfaToken = challenge,
            code,
            client = "native"
        });
        Accept(tokens);
        challenge = null;
    }

    public async Task LogoutAsync()
    {
        var token = refreshToken;
        ClearSession();
        if (token is not null)
            await SendAsync<object>(HttpMethod.Post, "auth/logout", new { refreshToken = token });
    }

    private void ClearSession() => (accessToken, refreshToken, challenge) = (null, null, null);

    public Task<StaffIdentity> MeAsync() => ProtectedAsync<StaffIdentity>(HttpMethod.Get, "auth/me");
    public Task<StaffStore[]> StoresAsync() => SendAsync<StaffStore[]>(HttpMethod.Get, "stores");
    public Task<Page<StaffOrder>> OrdersAsync(Guid storeId) =>
        ProtectedAsync<Page<StaffOrder>>(HttpMethod.Get, $"staff/orders?store_id={storeId}&size=50");
    public Task<Page<StaffStock>> StockAsync(Guid storeId, string search) =>
        ProtectedAsync<Page<StaffStock>>(HttpMethod.Get,
            $"staff/inventory?store_id={storeId}&size=50" +
            (search.Length == 0 ? "" : $"&q={Uri.EscapeDataString(search)}"));

    public Task<StaffOrder> PrepareAsync(Guid orderId) =>
        ProtectedAsync<StaffOrder>(HttpMethod.Post, $"staff/orders/{orderId}/prepare");
    public Task<StaffOrder> ReadyAsync(Guid orderId) =>
        ProtectedAsync<StaffOrder>(HttpMethod.Post, $"staff/orders/{orderId}/ready");

    public Task<object> PickupAsync(Guid storeId, string? token, string? number, string? lastName) =>
        ProtectedAsync<object>(HttpMethod.Post, "staff/pickups/validate",
            new { storeId, token, orderNumber = number, lastName });

    public Task<object> ReceiveAsync(Guid storeId, Guid productId, int quantity, string? reference) =>
        ProtectedAsync<object>(HttpMethod.Post, "staff/inventory/receive",
            new { storeId, lines = new[] { new ReceiptLine(productId, quantity) }, reference });

    private void Accept(Tokens tokens)
    {
        if (tokens.MfaSetupRequired)
            throw new ApiException(403, "mfa_setup_required", "Configurez votre MFA dans le compte web avant de continuer.");
        if (tokens.AccessToken is null || tokens.RefreshToken is null)
            throw new ApiException(401, "session_incomplete", "Session native indisponible.");
        accessToken = tokens.AccessToken;
        refreshToken = tokens.RefreshToken;
    }

    private async Task<T> ProtectedAsync<T>(HttpMethod method, string path, object? body = null)
    {
        if (accessToken is null)
            throw new ApiException(401, "login_required", "Connectez-vous pour continuer.");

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
            throw new ApiException(0, "network_error", "API injoignable.");
        }
        catch (TaskCanceledException)
        {
            throw new ApiException(0, "timeout", "L’API n’a pas répondu à temps.");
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
                throw new ApiException((int)response.StatusCode, code ?? "request_failed", $"Requête refusée ({(int)response.StatusCode}).");
            }

            if ((int)response.StatusCode == 204)
                return default!;
            return await response.Content.ReadFromJsonAsync<T>(Json).ConfigureAwait(false)
                ?? throw new ApiException((int)response.StatusCode, "empty_response", "Réponse vide de l’API.");
        }
    }
}