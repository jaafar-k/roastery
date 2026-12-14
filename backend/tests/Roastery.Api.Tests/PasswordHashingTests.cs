namespace Roastery.Api.Tests;

public class PasswordHashingTests
{
    [Fact]
    public void BCrypt_round_trips_password()
    {
        var hash = BCrypt.Net.BCrypt.HashPassword("Admin123!", workFactor: 12);
        Assert.True(BCrypt.Net.BCrypt.Verify("Admin123!", hash));
        Assert.False(BCrypt.Net.BCrypt.Verify("wrong-password", hash));
    }
}
