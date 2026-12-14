using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Roastery.Api.Infrastructure.Database;

namespace Roastery.Api.Modules.Users;

public sealed class AuthService(IDbConnectionFactory db, UserRepository users)
{
    public const string PermissionClaimType = "permission";

    public async Task<(UserDto? User, string? Error)> LoginAsync(
        HttpContext httpContext,
        LoginRequest request,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrWhiteSpace(request.Password))
        {
            return (null, "Username and password are required.");
        }

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var user = await users.GetByUsernameAsync(connection, request.Username, ct);
        if (user is null || !user.IsActive || !BCrypt.Net.BCrypt.Verify(request.Password, user.PasswordHash))
        {
            return (null, "Invalid username or password.");
        }

        var permissions = await users.GetPermissionsAsync(connection, user.RoleId, ct);
        var dto = ToDto(user, permissions);
        await SignInAsync(httpContext, dto);
        return (dto, null);
    }

    public async Task LogoutAsync(HttpContext httpContext)
    {
        await httpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
    }

    public async Task<UserDto?> GetCurrentUserAsync(ClaimsPrincipal principal, CancellationToken ct = default)
    {
        var idValue = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(idValue, out var userId))
        {
            return null;
        }

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var user = await users.GetByIdAsync(connection, userId, ct);
        if (user is null || !user.IsActive)
        {
            return null;
        }

        var permissions = await users.GetPermissionsAsync(connection, user.RoleId, ct);
        return ToDto(user, permissions);
    }

    public static bool HasPermission(ClaimsPrincipal principal, string permission)
        => principal.HasClaim(PermissionClaimType, permission);

    private static async Task SignInAsync(HttpContext httpContext, UserDto user)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.Username),
            new(ClaimTypes.GivenName, user.DisplayName),
            new(ClaimTypes.Role, user.RoleCode)
        };

        claims.AddRange(user.Permissions.Select(p => new Claim(PermissionClaimType, p)));

        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        var principal = new ClaimsPrincipal(identity);

        await httpContext.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            principal,
            new AuthenticationProperties
            {
                IsPersistent = true,
                IssuedUtc = DateTimeOffset.UtcNow,
                ExpiresUtc = DateTimeOffset.UtcNow.AddHours(12),
                AllowRefresh = true
            });
    }

    private static UserDto ToDto(UserRecord user, IReadOnlyList<string> permissions)
        => new(user.Id, user.Username, user.DisplayName, user.RoleCode, user.RoleName, user.IsActive, permissions);
}
