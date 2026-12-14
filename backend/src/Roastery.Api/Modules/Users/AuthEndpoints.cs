using System.Security.Claims;
using Microsoft.AspNetCore.RateLimiting;
using Roastery.Api.Common;
using Roastery.Api.Infrastructure.RateLimiting;

namespace Roastery.Api.Modules.Users;

public static class AuthEndpoints
{
    public static RouteGroupBuilder MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/auth");

        group.MapPost("/login", async (LoginRequest request, AuthService auth, HttpContext http, CancellationToken ct) =>
        {
            var (user, error) = await auth.LoginAsync(http, request, ct);
            if (user is null)
            {
                return ApiResults.Unauthorized(error ?? "Invalid username or password.");
            }

            return Results.Ok(user);
        }).RequireRateLimiting(RateLimitingExtensions.AuthLoginPolicy);

        group.MapPost("/logout", async (AuthService auth, HttpContext http) =>
        {
            await auth.LogoutAsync(http);
            return Results.NoContent();
        }).RequireAuthorization();

        group.MapGet("/me", async (AuthService auth, ClaimsPrincipal principal, CancellationToken ct) =>
        {
            var user = await auth.GetCurrentUserAsync(principal, ct);
            return user is null ? ApiResults.Unauthorized() : Results.Ok(user);
        }).RequireAuthorization();

        return group;
    }
}
