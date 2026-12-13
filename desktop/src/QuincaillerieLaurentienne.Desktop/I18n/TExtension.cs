using System.Windows.Data;
using System.Windows.Markup;

namespace QuincaillerieLaurentienne.Desktop.I18n;

/// <summary>Texte traduit dans le XAML : <c>Text="{i18n:T login.title}"</c>, mis à jour au changement de langue.</summary>
[MarkupExtensionReturnType(typeof(object))]
public sealed class TExtension(string key) : MarkupExtension
{
    public string Key { get; } = key;

    public override object ProvideValue(IServiceProvider serviceProvider) =>
        new Binding($"[{Key}]") { Source = Loc.Instance, Mode = BindingMode.OneWay }.ProvideValue(serviceProvider);
}
