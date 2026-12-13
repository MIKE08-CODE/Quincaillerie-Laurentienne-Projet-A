using System.IO;

namespace QuincaillerieLaurentienne.Desktop.I18n;

/// <summary>
/// Langue choisie sur ce poste, gardée dans le profil Windows de l'employé
/// (%LOCALAPPDATA%\QuincaillerieLaurentienne\Bureau\langue.txt). Ne contient que « fr » ou « en ».
/// </summary>
public sealed class LanguageStore(string? folder = null)
{
    private readonly string path = Path.Combine(
        folder ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "QuincaillerieLaurentienne", "Bureau"),
        "langue.txt");

    public string Load()
    {
        try
        {
            return File.Exists(path) && File.ReadAllText(path).Trim() == Loc.English ? Loc.English : Loc.French;
        }
        catch (IOException)
        {
            return Loc.French;
        }
        catch (UnauthorizedAccessException)
        {
            return Loc.French;
        }
    }

    public void Save(string language)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, language == Loc.English ? Loc.English : Loc.French);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            // Préférence non enregistrée : l'application reste utilisable dans la langue choisie.
        }
    }
}
