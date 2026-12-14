using System.Data;
using Dapper;

namespace Roastery.Api.Modules.Users;

public sealed class UserRepository
{
    public async Task<UserRecord?> GetByUsernameAsync(IDbConnection connection, string username, CancellationToken ct = default)
    {
        const string sql = """
            SELECT u.id, u.username, u.display_name AS DisplayName, u.password_hash AS PasswordHash,
                   u.role_id AS RoleId, r.code AS RoleCode, r.name AS RoleName, u.is_active AS IsActive
            FROM users u
            INNER JOIN roles r ON r.id = u.role_id
            WHERE u.username = @Username
            """;

        return await connection.QuerySingleOrDefaultAsync<UserRecord>(
            new CommandDefinition(sql, new { Username = username.Trim().ToLowerInvariant() }, cancellationToken: ct));
    }

    public async Task<UserRecord?> GetByIdAsync(IDbConnection connection, Guid id, CancellationToken ct = default)
    {
        const string sql = """
            SELECT u.id, u.username, u.display_name AS DisplayName, u.password_hash AS PasswordHash,
                   u.role_id AS RoleId, r.code AS RoleCode, r.name AS RoleName, u.is_active AS IsActive
            FROM users u
            INNER JOIN roles r ON r.id = u.role_id
            WHERE u.id = @Id
            """;

        return await connection.QuerySingleOrDefaultAsync<UserRecord>(
            new CommandDefinition(sql, new { Id = id }, cancellationToken: ct));
    }

    public async Task<IReadOnlyList<string>> GetPermissionsAsync(IDbConnection connection, Guid roleId, CancellationToken ct = default)
    {
        const string sql = """
            SELECT p.code
            FROM role_permissions rp
            INNER JOIN permissions p ON p.id = rp.permission_id
            WHERE rp.role_id = @RoleId
            ORDER BY p.code
            """;

        var rows = await connection.QueryAsync<string>(
            new CommandDefinition(sql, new { RoleId = roleId }, cancellationToken: ct));
        return rows.AsList();
    }

    public async Task<IReadOnlyList<UserDto>> ListAsync(IDbConnection connection, CancellationToken ct = default)
    {
        const string sql = """
            SELECT u.id, u.username, u.display_name AS DisplayName,
                   r.code AS RoleCode, r.name AS RoleName, u.is_active AS IsActive,
                   COALESCE(
                       (SELECT array_agg(p.code ORDER BY p.code)
                        FROM role_permissions rp
                        INNER JOIN permissions p ON p.id = rp.permission_id
                        WHERE rp.role_id = u.role_id),
                       ARRAY[]::text[]
                   ) AS Permissions
            FROM users u
            INNER JOIN roles r ON r.id = u.role_id
            ORDER BY u.username
            """;

        var rows = await connection.QueryAsync<UserDtoRow>(new CommandDefinition(sql, cancellationToken: ct));
        return rows.Select(r => new UserDto(
            r.Id,
            r.Username,
            r.DisplayName,
            r.RoleCode,
            r.RoleName,
            r.IsActive,
            r.Permissions ?? Array.Empty<string>())).ToList();
    }

    public async Task<Guid?> GetRoleIdByCodeAsync(IDbConnection connection, string roleCode, CancellationToken ct = default)
    {
        const string sql = "SELECT id FROM roles WHERE code = @Code";
        return await connection.QuerySingleOrDefaultAsync<Guid?>(
            new CommandDefinition(sql, new { Code = roleCode }, cancellationToken: ct));
    }

    public async Task<Guid> CreateAsync(
        IDbConnection connection,
        IDbTransaction transaction,
        string username,
        string displayName,
        string passwordHash,
        Guid roleId,
        Guid? createdBy,
        CancellationToken ct = default)
    {
        const string sql = """
            INSERT INTO users (username, display_name, password_hash, role_id, created_by, updated_by)
            VALUES (@Username, @DisplayName, @PasswordHash, @RoleId, @CreatedBy, @CreatedBy)
            RETURNING id
            """;

        return await connection.ExecuteScalarAsync<Guid>(
            new CommandDefinition(
                sql,
                new
                {
                    Username = username.Trim().ToLowerInvariant(),
                    DisplayName = displayName.Trim(),
                    PasswordHash = passwordHash,
                    RoleId = roleId,
                    CreatedBy = createdBy
                },
                transaction,
                cancellationToken: ct));
    }

    public async Task UpdateAsync(
        IDbConnection connection,
        IDbTransaction transaction,
        Guid id,
        string displayName,
        string? passwordHash,
        Guid roleId,
        bool isActive,
        Guid? updatedBy,
        CancellationToken ct = default)
    {
        const string sql = """
            UPDATE users
            SET display_name = @DisplayName,
                password_hash = COALESCE(@PasswordHash, password_hash),
                role_id = @RoleId,
                is_active = @IsActive,
                updated_at = (NOW() AT TIME ZONE 'utc'),
                updated_by = @UpdatedBy
            WHERE id = @Id
            """;

        await connection.ExecuteAsync(
            new CommandDefinition(
                sql,
                new
                {
                    Id = id,
                    DisplayName = displayName.Trim(),
                    PasswordHash = passwordHash,
                    RoleId = roleId,
                    IsActive = isActive,
                    UpdatedBy = updatedBy
                },
                transaction,
                cancellationToken: ct));
    }

    public async Task EnsureDefaultAdminAsync(IDbConnection connection, string passwordHash, CancellationToken ct = default)
    {
        const string existsSql = "SELECT EXISTS(SELECT 1 FROM users WHERE username = 'admin')";
        var exists = await connection.ExecuteScalarAsync<bool>(new CommandDefinition(existsSql, cancellationToken: ct));
        if (exists)
        {
            return;
        }

        const string sql = """
            INSERT INTO users (id, username, display_name, password_hash, role_id, is_active)
            VALUES (
                'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
                'admin',
                'Administrator',
                @PasswordHash,
                '11111111-1111-1111-1111-111111111111',
                TRUE
            )
            """;

        await connection.ExecuteAsync(new CommandDefinition(sql, new { PasswordHash = passwordHash }, cancellationToken: ct));
    }

    private sealed class UserDtoRow
    {
        public Guid Id { get; init; }
        public string Username { get; init; } = "";
        public string DisplayName { get; init; } = "";
        public string RoleCode { get; init; } = "";
        public string RoleName { get; init; } = "";
        public bool IsActive { get; init; }
        public string[]? Permissions { get; init; }
    }
}
