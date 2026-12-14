using Microsoft.AspNetCore.Antiforgery;

namespace Roastery.Api.Infrastructure.Authentication;

public static class AntiforgeryEndpoints
{
    public static RouteGroupBuilder MapAntiforgeryEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/auth");

        group.MapGet("/csrf", (IAntiforgery antiforgery, HttpContext http) =>
        {
            var tokens = antiforgery.GetAndStoreTokens(http);
            return Results.Ok(new { token = tokens.RequestToken });
        });

        return group;
    }
}
