using System.Net;
using System.Text;
using QuincaillerieLaurentienne.Desktop.Models;

namespace QuincaillerieLaurentienne.Desktop.Services;

/// <summary>
/// Bon de préparation (A.8.3) : page HTML autonome, ouverte dans le navigateur qui lance aussitôt
/// la boîte d'impression. Même rendu sous Windows, macOS et Linux, sans pilote propre à l'application.
/// </summary>
public static class PreparationSlip
{
    public static string Html(StaffOrder order, string store)
    {
        static string E(string text) => WebUtility.HtmlEncode(text);
        var rows = new StringBuilder();
        foreach (var line in order.Items)
            rows.Append($"<tr><td class=\"box\"></td><td>{E(line.Name)}</td><td class=\"qty\">{line.Quantity}</td></tr>");

        var place = store.Length > 0 ? $" · {E(store)}" : "";
        return $$"""
            <!DOCTYPE html>
            <html lang="fr-CA"><head><meta charset="utf-8"><title>Bon {{E(order.Number)}}</title>
            <style>
              body { font: 13px/1.45 system-ui, sans-serif; color: #16191a; margin: 40px; }
              .eyebrow { color: #69716d; font-size: 11px; margin: 0 0 6px; }
              h1 { font: 600 24px ui-monospace, "Cascadia Mono", Menlo, monospace; margin: 0; }
              .meta { color: #69716d; margin: 4px 0 22px; }
              table { width: 100%; border-collapse: collapse; }
              th { text-align: left; color: #69716d; font-weight: 500; font-size: 12px; }
              th, td { padding: 9px 0; border-bottom: 1px solid #d9ddd6; }
              .box { width: 34px; } td.box::before { content: ""; display: inline-block; width: 14px; height: 14px; border: 1.5px solid #3a413e; border-radius: 3px; }
              .qty { width: 60px; text-align: right; font-weight: 600; }
              .sign { margin-top: 28px; color: #69716d; }
            </style></head>
            <body onload="window.print()">
              <p class="eyebrow">Quincaillerie Laurentienne · Bon de préparation</p>
              <h1>{{E(order.Number)}}</h1>
              <p class="meta">{{E(order.Summary)}}{{place}}</p>
              <table><thead><tr><th></th><th>Article</th><th class="qty">Qté</th></tr></thead><tbody>{{rows}}</tbody></table>
              <p class="sign">{{E(order.ItemsDisplay)}} · préparé par : ______________________</p>
            </body></html>
            """;
    }

    /// <summary>Écrit le bon dans le dossier temporaire et renvoie son chemin.</summary>
    public static FileInfo Write(StaffOrder order, string store)
    {
        var folder = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "quincaillerie-laurentienne"));
        var file = new FileInfo(Path.Combine(folder.FullName, $"bon-{order.Number}.html"));
        File.WriteAllText(file.FullName, Html(order, store), Encoding.UTF8);
        return file;
    }
}
