using Roastery.Api.Modules.Users;

namespace Roastery.Api.Tests;

public class UserValidationTests
{
    [Fact]
    public async Task Create_rejects_short_password()
    {
        var service = new UserService(new FakeDb(), new UserRepository());
        var (user, error) = await service.CreateAsync(
            new CreateUserRequest("cashier1", "Cashier", "short", "cashier"),
            null);

        Assert.Null(user);
        Assert.Equal("Password must be at least 8 characters.", error);
    }

    private sealed class FakeDb : Roastery.Api.Infrastructure.Database.IDbConnectionFactory
    {
        public Task<Npgsql.NpgsqlConnection> CreateOpenConnectionAsync(CancellationToken cancellationToken = default)
            => throw new InvalidOperationException("Database should not be called for validation failures.");
    }
}
