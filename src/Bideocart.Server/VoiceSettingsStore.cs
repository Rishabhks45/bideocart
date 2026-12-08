using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Bideocart.Server;

public sealed class VoiceApiException(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}

public sealed record VoiceSettingsState(
    bool Configured,
    Dictionary<string, bool> Providers,
    Dictionary<string, bool> Saved);

public sealed partial class VoiceSettingsStore
{
    private static readonly string[] SupportedProviders = ["elevenlabs", "openai"];
    private readonly IConfiguration configuration;
    private readonly string settingsFile;
    private readonly SemaphoreSlim gate = new(1, 1);
    private Dictionary<string, string> savedKeys;

    [GeneratedRegex("^[\x21-\x7e]{8,512}$")]
    private static partial Regex ValidKeyRegex();

    public VoiceSettingsStore(IConfiguration configuration)
    {
        this.configuration = configuration;
        settingsFile = ResolveSettingsFile(configuration);
        savedKeys = LoadSavedKeys(settingsFile);
    }

    public bool AllowRemoteKeyUpdates => configuration.GetValue<bool>("VoiceProviders:AllowRemoteKeyUpdates");

    public string? GetKey(string provider)
    {
        if (!SupportedProviders.Contains(provider)) return null;
        if (savedKeys.TryGetValue(provider, out var stored) && !string.IsNullOrWhiteSpace(stored))
            return stored;
        return ReadConfiguredKey(provider);
    }

    public VoiceSettingsState GetState()
    {
        var providers = SupportedProviders.ToDictionary(p => p, p => !string.IsNullOrWhiteSpace(GetKey(p)));
        var saved = SupportedProviders.ToDictionary(p => p, p => savedKeys.ContainsKey(p));
        return new VoiceSettingsState(providers["elevenlabs"], providers, saved);
    }

    public async Task<VoiceSettingsState> UpdateAsync(string? provider, string? action, string? value, CancellationToken ct = default)
    {
        if (provider is null || !SupportedProviders.Contains(provider))
            throw new VoiceApiException(400, "Choose a supported voice provider.");
        var remove = string.Equals(action, "remove", StringComparison.Ordinal);
        if (!remove && !string.Equals(action, "save", StringComparison.Ordinal))
            throw new VoiceApiException(400, "Choose Save or Remove.");

        string? normalized = null;
        if (!remove)
        {
            normalized = value?.Trim();
            if (string.IsNullOrEmpty(normalized) || !ValidKeyRegex().IsMatch(normalized))
                throw new VoiceApiException(400, "Enter a valid API key without spaces.");
        }

        if (!await gate.WaitAsync(0, ct))
            throw new VoiceApiException(409, "Another key update is in progress. Try again.");

        var tempFile = settingsFile + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            var next = new Dictionary<string, string>(savedKeys, StringComparer.Ordinal);
            if (remove) next.Remove(provider);
            else next[provider] = normalized!;

            var dir = Path.GetDirectoryName(settingsFile);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);

            var json = JsonSerializer.Serialize(next);
            await using (var fs = new FileStream(tempFile, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            await using (var writer = new StreamWriter(fs))
            {
                await writer.WriteAsync(json);
            }
            File.Move(tempFile, settingsFile, overwrite: true);
            savedKeys = next;
            return GetState();
        }
        catch (VoiceApiException)
        {
            throw;
        }
        catch
        {
            throw new VoiceApiException(500, "Could not save the key on this computer.");
        }
        finally
        {
            try { if (File.Exists(tempFile)) File.Delete(tempFile); } catch { }
            gate.Release();
        }
    }

    private string? ReadConfiguredKey(string provider)
    {
        IEnumerable<string?> candidates = provider == "openai"
            ? [
                configuration["VoiceProviders:OpenAI:ApiKey"],
                configuration["OpenAI:ApiKey"],
                configuration["OPENAI_API_KEY"],
                Environment.GetEnvironmentVariable("OPENAI_API_KEY")
              ]
            : [
                configuration["VoiceProviders:ElevenLabs:ApiKey"],
                configuration["ElevenLabs:ApiKey"],
                configuration["ELEVENLABS_API_KEY"],
                Environment.GetEnvironmentVariable("ELEVENLABS_API_KEY")
              ];

        foreach (var candidate in candidates)
        {
            var trimmed = candidate?.Trim();
            if (!string.IsNullOrEmpty(trimmed)) return trimmed;
        }
        return null;
    }

    private static string ResolveSettingsFile(IConfiguration configuration)
    {
        var explicitPath = configuration["BIDEOCART_VOICE_SETTINGS_FILE"]
            ?? Environment.GetEnvironmentVariable("BIDEOCART_VOICE_SETTINGS_FILE");
        if (!string.IsNullOrWhiteSpace(explicitPath)) return explicitPath;

        var baseDir = OperatingSystem.IsWindows()
            ? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".bideocart");
        return OperatingSystem.IsWindows()
            ? Path.Combine(baseDir, "Bideocart", "voice-settings.json")
            : Path.Combine(baseDir, "voice-settings.json");
    }

    private static Dictionary<string, string> LoadSavedKeys(string file)
    {
        var result = new Dictionary<string, string>(StringComparer.Ordinal);
        if (!File.Exists(file)) return result;
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(file));
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return result;
            foreach (var p in SupportedProviders)
            {
                if (doc.RootElement.TryGetProperty(p, out var prop)
                    && prop.ValueKind == JsonValueKind.String)
                {
                    var val = prop.GetString()?.Trim();
                    if (!string.IsNullOrEmpty(val) && ValidKeyRegex().IsMatch(val))
                        result[p] = val;
                }
            }
        }
        catch { }
        return result;
    }
}
