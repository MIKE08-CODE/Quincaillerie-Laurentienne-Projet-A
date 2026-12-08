using System.Globalization;
using Avalonia.Data;
using Avalonia.Data.Converters;

namespace QuincaillerieLaurentienne.Desktop.Converters;

/// <summary>
/// Compare la valeur au paramètre. Plusieurs valeurs : « a|b ». Préfixe « ! » : inverse.
/// Pour un RadioButton, ConvertBack renvoie le paramètre quand le bouton est coché.
/// </summary>
public sealed class EqualsConverter : IValueConverter
{
    public static readonly EqualsConverter Instance = new();

    public object? Convert(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        Matches(value, parameter as string);

    public object? ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        value is true && parameter is string text ? text.TrimStart('!').Split('|')[0] : BindingOperations.DoNothing;

    internal static bool Matches(object? value, string? parameter)
    {
        if (parameter is null)
            return false;
        var negate = parameter.StartsWith('!');
        var options = parameter.TrimStart('!').Split('|');
        var match = options.Contains(System.Convert.ToString(value, CultureInfo.InvariantCulture) ?? "", StringComparer.Ordinal);
        return match != negate;
    }
}
