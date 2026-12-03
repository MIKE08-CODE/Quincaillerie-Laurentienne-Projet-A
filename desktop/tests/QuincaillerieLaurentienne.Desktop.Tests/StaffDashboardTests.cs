using System.Net;
using System.Net.Http;
using System.Text;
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
        Assert.Equal(3, handler.ProtectedCalls.Count);
    }

    [Fact]
    public async Task Ready_requires_all_order_lines_to_be_checked()
    {
        var store = Guid.NewGuid();
        var handler = new StaffHandler(store, Guid.NewGuid());
        using var http = new HttpClient(handler) { BaseAddress = new Uri("https://api.example.invalid/api/v1/") };
        var viewModel = new StaffDashboardViewModel(new StaffApiClient(http));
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

    private sealed class StaffHandler(Guid assigned, Guid other) : HttpMessageHandler
    {
        public List<string> ProtectedCalls { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            var path = request.RequestUri!.AbsolutePath;
            if (path.EndsWith("/auth/me") || path.Contains("/staff/"))
            {
                Assert.Equal("Bearer", request.Headers.Authorization?.Scheme);
                ProtectedCalls.Add(request.RequestUri.ToString());
            }

            var access = Guid.NewGuid();
            var refresh = Guid.NewGuid();
            var json = path switch
            {
                "/api/v1/auth/login" => """{"mfa_token":"challenge"}""",
                "/api/v1/auth/mfa/verify" => $$"""{"access_token":"{{access}}","refresh_token":"{{refresh}}"}""",
                "/api/v1/auth/me" => $$"""{"id":"{{Guid.NewGuid()}}","role":"clerk","store_ids":["{{assigned}}"]}""",
                "/api/v1/stores" => $$"""[{"id":"{{assigned}}","name":"A"},{"id":"{{other}}","name":"B"}]""",
                "/api/v1/staff/orders" or "/api/v1/staff/inventory" => """{"items":[],"page":1,"size":50,"total":0}""",
                _ when path.EndsWith("/ready") => $$"""{"id":"{{Guid.NewGuid()}}","number":"QL-TEST","status":"ready_for_pickup","customer":"Client","items":[]}""",
                _ => throw new InvalidOperationException(path)
            };

            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json")
            });
        }
    }
}