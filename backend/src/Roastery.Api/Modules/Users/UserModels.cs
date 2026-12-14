namespace Roastery.Api.Modules.Users;

public sealed class UserRecord
{
    public Guid Id { get; init; }
    public string Username { get; init; } = "";
    public string DisplayName { get; init; } = "";
    public string PasswordHash { get; init; } = "";
    public Guid RoleId { get; init; }
    public string RoleCode { get; init; } = "";
    public string RoleName { get; init; } = "";
    public bool IsActive { get; init; }
}

public sealed record UserDto(
    Guid Id,
    string Username,
    string DisplayName,
    string RoleCode,
    string RoleName,
    bool IsActive,
    IReadOnlyList<string> Permissions);

public sealed record LoginRequest(string Username, string Password);

public sealed record CreateUserRequest(
    string Username,
    string DisplayName,
    string Password,
    string RoleCode);

public sealed record UpdateUserRequest(
    string DisplayName,
    string? Password,
    string RoleCode,
    bool IsActive);
