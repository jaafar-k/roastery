using System.Reflection;

namespace Roastery.Api.Infrastructure;

public static class VersionEndpoints
{
    public static IEndpointRouteBuilder MapVersionEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/version", () =>
        {
            var assembly = typeof(VersionEndpoints).Assembly;
            var informational = assembly
                .GetCustomAttribute<AssemblyInformationalVersionAttribute>()
                ?.InformationalVersion
                ?? assembly.GetName().Version?.ToString()
                ?? "0.0.0";

            // Strip optional git metadata appended by some SDK builds.
            var version = informational.Split('+', 2)[0];

            return Results.Ok(new
            {
                name = "Roastery",
                version,
                environment = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") ?? "Production",
                utc = DateTimeOffset.UtcNow,
            });
        })
        .AllowAnonymous()
        .WithName("GetVersion");

        return app;
    }
}
