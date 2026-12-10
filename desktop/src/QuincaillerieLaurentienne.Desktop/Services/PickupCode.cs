using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace QuincaillerieLaurentienne.Desktop.Services;

/// <summary>
/// Lecture de ce que le commis scanne ou tape au comptoir de cueillette (A-PCK-02).
/// Le code QR contient un jeton signé « charge.signature » dont la charge (JSON en base64url)
/// donne l'identifiant de la commande : le poste s'en sert seulement pour afficher la commande
/// avant la remise. La signature, l'expiration et le magasin sont vérifiés par l'API à la
/// confirmation; rien ici ne remplace cette vérification.
/// </summary>
public static partial class PickupCode
{
    [GeneratedRegex(@"^QL-[A-Z0-9]{4,16}$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex OrderNumberPattern();

    public static bool IsOrderNumber(string input) => OrderNumberPattern().IsMatch(input.Trim());

    public static bool LooksLikeToken(string input)
    {
        var value = input.Trim();
        return value.Length >= 10 && value.Length <= 512 && value.Count(c => c == '.') == 1;
    }

    /// <summary>Identifiant de commande lu dans le jeton, sans vérifier la signature.</summary>
    public static bool TryReadOrderId(string token, out Guid orderId)
    {
        orderId = Guid.Empty;
        if (!LooksLikeToken(token))
            return false;
        try
        {
            var payload = token.Trim().Split('.')[0].Replace('-', '+').Replace('_', '/');
            payload = payload.PadRight(payload.Length + (4 - payload.Length % 4) % 4, '=');
            using var json = JsonDocument.Parse(Encoding.UTF8.GetString(Convert.FromBase64String(payload)));
            return json.RootElement.TryGetProperty("o", out var id) && Guid.TryParse(id.GetString(), out orderId);
        }
        catch (Exception ex) when (ex is FormatException or JsonException or InvalidOperationException)
        {
            return false;
        }
    }
}
