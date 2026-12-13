using System;
using System.Globalization;
using System.Windows;
using Xunit;
using QuincaillerieLaurentienne.Desktop.Converters;

namespace QuincaillerieLaurentienne.Desktop.Tests;

public class ConvertersTests
{
    [Theory]
    [InlineData("found", "found", Visibility.Visible)]
    [InlineData("unknown", "unknown", Visibility.Visible)]
    [InlineData("done", "done", Visibility.Visible)]
    [InlineData("found", "done", Visibility.Collapsed)]
    [InlineData("unknown", "found", Visibility.Collapsed)]
    [InlineData("FOUND", "found", Visibility.Collapsed)]
    [InlineData(null, "found", Visibility.Collapsed)]
    [InlineData("", "found", Visibility.Collapsed)]
    public void EqualsToVisibility_ReturnsExpectedVisibility(
        string? value, string parameter, Visibility expected)
    {
        var result = EqualsToVisibilityConverter.Instance.Convert(
            value,
            typeof(Visibility),
            parameter,
            CultureInfo.InvariantCulture);

        Assert.Equal(expected, Assert.IsType<Visibility>(result));
    }

    [Fact]
    public void EqualsToVisibility_ConvertBack_IsNotSupported()
    {
        Assert.Throws<NotSupportedException>(() =>
            EqualsToVisibilityConverter.Instance.ConvertBack(
                Visibility.Visible,
                typeof(string),
                "found",
                CultureInfo.InvariantCulture));
    }

    [Theory]
    [InlineData(true, null, Visibility.Visible)]
    [InlineData(false, null, Visibility.Collapsed)]
    [InlineData(true, "inverse", Visibility.Collapsed)]
    [InlineData(false, "inverse", Visibility.Visible)]
    public void BoolToVisibility_ReturnsExpectedVisibility(
        bool value, string? parameter, Visibility expected)
    {
        var result = BoolToVisibilityConverter.Instance.Convert(
            value,
            typeof(Visibility),
            parameter,
            CultureInfo.InvariantCulture);

        Assert.Equal(expected, Assert.IsType<Visibility>(result));
    }

    [Theory]
    [InlineData("catalog", "catalog", true)]
    [InlineData("catalog", "orders", false)]
    public void EqualsConverter_ReturnsBoolean(
        string value, string parameter, bool expected)
    {
        var result = EqualsConverter.Instance.Convert(
            value,
            typeof(bool),
            parameter,
            CultureInfo.InvariantCulture);

        Assert.Equal(expected, Assert.IsType<bool>(result));
    }
}
