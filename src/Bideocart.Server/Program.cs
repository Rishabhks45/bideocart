using System.Net;
using System.Text.Json;
using Bideocart.Server;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: true);
builder.Services.AddSingleton<VoiceSettingsStore>();
builder.Services.AddSingleton<VoiceProvidersService>();
builder.Services.AddSingleton<RenderJobsService>();

var app = builder.Build();

app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Cache-Control"] = context.Request.Path.StartsWithSegments("/api") ? "no-store" : context.Response.Headers["Cache-Control"];
    if (context.Request.Path.StartsWithSegments("/api"))
    {
        try
        {
            await next();
        }
        catch (VoiceApiException ex)
        {
            if (!context.Response.HasStarted)
            {
                context.Response.StatusCode = ex.StatusCode;
                await context.Response.WriteAsJsonAsync(new { error = ex.Message });
            }
        }
        return;
    }
    await next();
});

app.MapGet("/api/voice/status", (VoiceSettingsStore store) => Results.Ok(store.GetState()));

app.MapGet("/api/voice/catalog", async (VoiceSettingsStore store, VoiceProvidersService providers, CancellationToken ct) =>
{
    var voices = await providers.ListElevenLabsVoicesAsync(store.GetKey("elevenlabs"), ct);
    return Results.Ok(new { voices });
});

app.MapPost("/api/voice/settings", async (HttpRequest req, VoiceSettingsStore store, CancellationToken ct) =>
{
    if (!store.AllowRemoteKeyUpdates && !IsLoopback(req.HttpContext.Connection.RemoteIpAddress))
        throw new VoiceApiException(403, "API keys can only be modified from localhost or server appsettings.");

    var input = await ReadJsonAsync<VoiceSettingsUpdateRequest>(req, ct);
    var state = await store.UpdateAsync(input.Provider, input.Action, input.Key, ct);
    return Results.Ok(state);
});

app.MapPost("/api/voice/test", async (VoiceSettingsStore store, VoiceProvidersService providers, CancellationToken ct) =>
{
    await providers.TestElevenLabsAsync(store.GetKey("elevenlabs"), ct);
    return Results.Ok(new { connected = true });
});

app.MapPost("/api/voice/test/openai", async (VoiceSettingsStore store, VoiceProvidersService providers, CancellationToken ct) =>
{
    await providers.TestOpenAIAsync(store.GetKey("openai"), ct);
    return Results.Ok(new { connected = true });
});

app.MapPost("/api/voice/line", async (HttpRequest req, VoiceSettingsStore store, VoiceProvidersService providers, CancellationToken ct) =>
{
    var input = await ReadJsonAsync<SynthesizeLineRequest>(req, ct);
    var provider = input.Provider ?? "elevenlabs";
    if (provider is not ("elevenlabs" or "openai"))
        throw new VoiceApiException(400, "Unknown voice provider.");

    if (provider == "openai")
    {
        var wav = await providers.SynthesizeOpenAIAsync(store.GetKey("openai"), input.VoiceId, input.Text, ct);
        return Results.File(wav, "audio/wav");
    }

    var mp3 = await providers.SynthesizeElevenLabsAsync(store.GetKey("elevenlabs"), input.VoiceId, input.Text, ct);
    return Results.File(mp3, "audio/mpeg");
});

app.MapPost("/api/render/scene-mp4", async (HttpRequest req, RenderJobsService render, CancellationToken ct) =>
{
    var webm = await render.ReadWebmAsync(req, ct);
    var mp4 = await render.EncodeSceneMp4Async(webm, ct);
    return Results.File(mp4, "video/mp4");
});

app.MapPost("/api/render/jobs", async (HttpRequest req, RenderJobsService render, CancellationToken ct) =>
{
    var input = await ReadJsonAsync<CreateRenderRequest>(req, ct);
    return Results.Created($"/api/render/jobs", render.CreateJob(input.Scenes));
});

app.MapGet("/api/render/jobs/{id}", (string id, RenderJobsService render) => Results.Ok(render.GetStatus(id)));

app.MapPost("/api/render/jobs/{id}/scene/{index:int}", async (string id, int index, HttpRequest req, RenderJobsService render, CancellationToken ct) =>
{
    var webm = await render.ReadWebmAsync(req, ct);
    return Results.Ok(await render.AppendSceneAsync(id, index, webm, ct));
});

app.MapPost("/api/render/jobs/{id}/finish", async (string id, RenderJobsService render, CancellationToken ct) =>
    Results.Ok(await render.FinishAsync(id, ct)));

app.MapPost("/api/render/jobs/{id}/cancel", (string id, RenderJobsService render) =>
{
    render.Cancel(id);
    return Results.Ok(new { cancelled = true });
});

app.MapGet("/api/render/jobs/{id}/download", (string id, RenderJobsService render) =>
{
    var (filePath, _) = render.GetDownload(id);
    return Results.File(filePath, "video/mp4", "bideocart-film-9x16.mp4");
});

app.Map("/api/{**rest}", () => Results.NotFound(new { error = "Unknown voice operation." }));

app.UseBlazorFrameworkFiles();
app.UseStaticFiles();

app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/js")
        || context.Request.Path.StartsWithSegments("/css")
        || context.Request.Path.StartsWithSegments("/_framework"))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }
    await next();
});

app.MapFallbackToFile("index.html");

app.Run();

static bool IsLoopback(IPAddress? address) => address is not null && IPAddress.IsLoopback(address);

static async Task<T> ReadJsonAsync<T>(HttpRequest req, CancellationToken ct)
{
    if (req.ContentType?.StartsWith("application/json", StringComparison.OrdinalIgnoreCase) != true)
        throw new VoiceApiException(415, "Use application/json.");
    if (req.ContentLength is > 8192)
        throw new VoiceApiException(413, "Request is too large.");

    using var ms = new MemoryStream();
    var buffer = new byte[1024];
    int read;
    while ((read = await req.Body.ReadAsync(buffer, ct)) > 0)
    {
        if (ms.Length + read > 8192) throw new VoiceApiException(413, "Request is too large.");
        ms.Write(buffer, 0, read);
    }

    try
    {
        ms.Position = 0;
        var parsed = await JsonSerializer.DeserializeAsync<T>(ms, new JsonSerializerOptions { PropertyNameCaseInsensitive = true }, ct);
        return parsed ?? throw new VoiceApiException(400, "Invalid JSON.");
    }
    catch (VoiceApiException) { throw; }
    catch { throw new VoiceApiException(400, "Invalid JSON."); }
}

sealed record VoiceSettingsUpdateRequest(string? Provider, string? Action, string? Key);
sealed record SynthesizeLineRequest(string? VoiceId, string? Text, string? Provider);
sealed record CreateRenderRequest(int Scenes);
