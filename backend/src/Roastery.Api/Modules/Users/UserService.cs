using Roastery.Api.Infrastructure.Database;

namespace Roastery.Api.Modules.Users;

public sealed class UserService(IDbConnectionFactory db, UserRepository users)
{
    public async Task<IReadOnlyList<UserDto>> ListAsync(CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        return await users.ListAsync(connection, ct);
    }

    public async Task<(UserDto? User, string? Error)> CreateAsync(
        CreateUserRequest request,
        Guid? actorId,
        CancellationToken ct = default)
    {
        var validationError = ValidateCreate(request);
        if (validationError is not null)
        {
            return (null, validationError);
        }

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);

        var roleId = await users.GetRoleIdByCodeAsync(connection, request.RoleCode, ct);
        if (roleId is null)
        {
            return (null, "Unknown role.");
        }

        var existing = await users.GetByUsernameAsync(connection, request.Username, ct);
        if (existing is not null)
        {
            return (null, "Username is already taken.");
        }

        var hash = BCrypt.Net.BCrypt.HashPassword(request.Password, workFactor: 12);
        var id = await users.CreateAsync(
            connection,
            tx,
            request.Username,
            request.DisplayName,
            hash,
            roleId.Value,
            actorId,
            ct);

        await tx.CommitAsync(ct);

        var created = await users.GetByIdAsync(connection, id, ct);
        if (created is null)
        {
            return (null, "Failed to load created user.");
        }

        var permissions = await users.GetPermissionsAsync(connection, created.RoleId, ct);
        return (new UserDto(created.Id, created.Username, created.DisplayName, created.RoleCode, created.RoleName, created.IsActive, permissions), null);
    }

    public async Task<(UserDto? User, string? Error)> UpdateAsync(
        Guid id,
        UpdateUserRequest request,
        Guid? actorId,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.DisplayName))
        {
            return (null, "Display name is required.");
        }

        if (request.Password is { Length: > 0 and < 8 })
        {
            return (null, "Password must be at least 8 characters.");
        }

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);

        var existing = await users.GetByIdAsync(connection, id, ct);
        if (existing is null)
        {
            return (null, "User not found.");
        }

        var roleId = await users.GetRoleIdByCodeAsync(connection, request.RoleCode, ct);
        if (roleId is null)
        {
            return (null, "Unknown role.");
        }

        string? hash = null;
        if (!string.IsNullOrWhiteSpace(request.Password))
        {
            hash = BCrypt.Net.BCrypt.HashPassword(request.Password, workFactor: 12);
        }

        await users.UpdateAsync(
            connection,
            tx,
            id,
            request.DisplayName,
            hash,
            roleId.Value,
            request.IsActive,
            actorId,
            ct);

        await tx.CommitAsync(ct);

        var updated = await users.GetByIdAsync(connection, id, ct);
        if (updated is null)
        {
            return (null, "Failed to load updated user.");
        }

        var permissions = await users.GetPermissionsAsync(connection, updated.RoleId, ct);
        return (new UserDto(updated.Id, updated.Username, updated.DisplayName, updated.RoleCode, updated.RoleName, updated.IsActive, permissions), null);
    }

    private static string? ValidateCreate(CreateUserRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Username) || request.Username.Trim().Length < 3)
        {
            return "Username must be at least 3 characters.";
        }

        if (string.IsNullOrWhiteSpace(request.DisplayName))
        {
            return "Display name is required.";
        }

        if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 8)
        {
            return "Password must be at least 8 characters.";
        }

        if (string.IsNullOrWhiteSpace(request.RoleCode))
        {
            return "Role is required.";
        }

        return null;
    }
}
