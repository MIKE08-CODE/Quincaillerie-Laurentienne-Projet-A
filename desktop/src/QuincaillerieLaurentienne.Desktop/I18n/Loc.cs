using System.ComponentModel;
using System.Globalization;
using System.Resources;
using System.Windows.Data;

namespace QuincaillerieLaurentienne.Desktop.I18n;

/// <summary>
/// Textes de l'interface en français (par défaut, Charte de la langue française) ou en anglais (ENF-10).
/// Les textes viennent de Resources/Strings.resx et Strings.en.resx : aucune chaîne n'est codée en dur
/// dans les vues ni dans les messages des ViewModels. Un changement de langue rafraîchit les liaisons.
/// </summary>
public sealed class Loc : INotifyPropertyChanged
{
    public const string French = "fr";
    public const string English = "en";

    private static readonly ResourceManager Resources =
        new("QuincaillerieLaurentienne.Desktop.Resources.Strings", typeof(Loc).Assembly);

    public static Loc Instance { get; } = new();

    private Loc() { }

    public event PropertyChangedEventHandler? PropertyChanged;

    /// <summary>Déclenché après un changement de langue, pour recalculer les textes dérivés.</summary>
    public event EventHandler? LanguageChanged;

    public string Language { get; private set; } = French;

    public CultureInfo Culture { get; private set; } = CultureInfo.GetCultureInfo("fr-CA");

    public string this[string key] => Resources.GetString(key, Culture) ?? key;

    public static string T(string key) => Instance[key];

    public static string F(string key, params object?[] args) => string.Format(Instance.Culture, T(key), args);

    public void SetLanguage(string language)
    {
        var next = language == English ? English : French;
        if (next == Language)
            return;
        Language = next;
        Culture = CultureInfo.GetCultureInfo(next == English ? "en-CA" : "fr-CA");
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(Binding.IndexerName));
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(Language)));
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(Culture)));
        LanguageChanged?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Clés du jeu de ressources d'une langue (tests d'égalité des clés FR/EN).</summary>
    internal static IReadOnlySet<string> Keys(string language)
    {
        var culture = language == English ? CultureInfo.GetCultureInfo("en") : CultureInfo.InvariantCulture;
        var set = Resources.GetResourceSet(culture, createIfNotExists: true, tryParents: false)
            ?? throw new InvalidOperationException($"Ressources absentes : {language}");
        return set.Cast<System.Collections.DictionaryEntry>().Select(entry => (string)entry.Key).ToHashSet();
    }
}
