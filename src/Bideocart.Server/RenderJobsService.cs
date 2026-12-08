using System.Collections.Concurrent;
using System.ComponentModel;
using System.Diagnostics;

namespace Bideocart.Server;

public sealed record RenderJobState(string Id, int Total, int Done, string State);

public sealed class RenderJobsService
{
    private const int MaxUploadBytes = 32 * 1024 * 1024;
    private const int MaxJobs = 3;
    private static readonly TimeSpan Expiry = TimeSpan.FromHours(2);

    private sealed class Job
    {
        public required string Id { get; init; }
        public required string Dir { get; init; }
        public required int Total { get; init; }
        public int Done { get; set; }
        public bool Busy { get; set; }
        public string State { get; set; } = "queued";
        public DateTimeOffset Changed { get; set; } = DateTimeOffset.UtcNow;
        public string ClipPath(int index) => Path.Combine(Dir, $"scene-{index}.mp4");
        public string OutputFile => Path.Combine(Dir, "film.mp4");
        public RenderJobState ToState() => new(Id, Total, Done, State);
    }

    private readonly ConcurrentDictionary<string, Job> jobs = new(StringComparer.Ordinal);
    private readonly SemaphoreSlim encodeGate = new(1, 1);

    public async Task<byte[]> ReadWebmAsync(HttpRequest request, CancellationToken ct)
    {
        var contentType = request.ContentType?.Split(';')[0].Trim();
        if (!string.Equals(contentType, "video/webm", StringComparison.OrdinalIgnoreCase))
            throw new VoiceApiException(415, "Expected a browser WebM capture.");
        if (request.ContentLength is > MaxUploadBytes)
            throw new VoiceApiException(413, "Capture is larger than 32 MB.");

        using var ms = new MemoryStream();
        var buffer = new byte[64 * 1024];
        int read;
        while ((read = await request.Body.ReadAsync(buffer, ct)) > 0)
        {
            if (ms.Length + read > MaxUploadBytes)
                throw new VoiceApiException(413, "Capture is larger than 32 MB.");
            ms.Write(buffer, 0, read);
        }

        var data = ms.ToArray();
        if (data.Length < 4 || data[0] != 0x1a || data[1] != 0x45 || data[2] != 0xdf || data[3] != 0xa3)
            throw new VoiceApiException(400, "Invalid WebM capture.");
        return data;
    }

    public async Task<byte[]> EncodeSceneMp4Async(byte[] webm, CancellationToken ct)
    {
        if (!await encodeGate.WaitAsync(0, ct))
            throw new VoiceApiException(429, "Another scene is encoding.");

        var dir = Directory.CreateTempSubdirectory("bideocart-scene-").FullName;
        try
        {
            var input = Path.Combine(dir, "scene.webm");
            var output = Path.Combine(dir, "scene.mp4");
            await File.WriteAllBytesAsync(input, webm, ct);
            await RunFfmpegAsync([
                "-nostdin", "-v", "error", "-threads", "2", "-protocol_whitelist", "file", "-f", "matroska", "-i", input,
                "-map", "0:v:0", "-map", "0:a:0", "-t", "61",
                "-vf", "scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1",
                "-r", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", "-threads", "2",
                "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-y", output
            ], "FFmpeg could not encode both the video and audio tracks.", ct);
            return await File.ReadAllBytesAsync(output, ct);
        }
        finally
        {
            encodeGate.Release();
            try { Directory.Delete(dir, true); } catch { }
        }
    }

    public RenderJobState CreateJob(int total)
    {
        PurgeExpired();
        if (total is < 1 or > 60)
            throw new VoiceApiException(400, "Choose between 1 and 60 reviewed scenes.");
        if (jobs.Count >= MaxJobs)
            throw new VoiceApiException(429, "Finish downloading or cancel an existing render first.");

        var id = Guid.NewGuid().ToString("D");
        var dir = Directory.CreateTempSubdirectory("bideocart-film-").FullName;
        var job = new Job { Id = id, Dir = dir, Total = total };
        jobs[id] = job;
        return job.ToState();
    }

    public RenderJobState GetStatus(string id) => GetJob(id).ToState();

    public async Task<RenderJobState> AppendSceneAsync(string id, int index, byte[] webm, CancellationToken ct)
    {
        var job = GetJob(id);
        if (job.Busy || job.State == "complete" || index != job.Done || index >= job.Total)
            throw new VoiceApiException(409, "Upload the next expected scene.");

        job.Busy = true;
        job.State = "rendering";
        try
        {
            var mp4 = await EncodeSceneMp4Async(webm, ct);
            await File.WriteAllBytesAsync(job.ClipPath(index), mp4, ct);
            job.Done++;
            return job.ToState();
        }
        finally
        {
            job.Busy = false;
            job.Changed = DateTimeOffset.UtcNow;
        }
    }

    public async Task<RenderJobState> FinishAsync(string id, CancellationToken ct)
    {
        var job = GetJob(id);
        if (job.Busy || job.Done != job.Total)
            throw new VoiceApiException(409, "Wait for all scenes to render.");
        if (job.State == "complete") return job.ToState();

        job.Busy = true;
        job.State = "joining";
        try
        {
            var list = Path.Combine(job.Dir, "scenes.txt");
            var lines = Enumerable.Range(0, job.Total).Select(i => $"file 'scene-{i}.mp4'");
            await File.WriteAllTextAsync(list, string.Join('\n', lines) + '\n', ct);
            await RunFfmpegAsync([
                "-nostdin", "-v", "error", "-protocol_whitelist", "file", "-f", "concat", "-safe", "1", "-i", list,
                "-map", "0:v:0", "-map", "0:a:0", "-c", "copy", "-movflags", "+faststart", "-y", job.OutputFile
            ], "FFmpeg could not join the scenes.", ct);

            job.State = "complete";
            for (var i = 0; i < job.Total; i++)
            {
                try { File.Delete(job.ClipPath(i)); } catch { }
            }
            return job.ToState();
        }
        catch
        {
            job.State = "rendering";
            throw;
        }
        finally
        {
            job.Busy = false;
            job.Changed = DateTimeOffset.UtcNow;
        }
    }

    public (string FilePath, long Length) GetDownload(string id)
    {
        var job = GetJob(id);
        if (job.State != "complete" || !File.Exists(job.OutputFile))
            throw new VoiceApiException(409, "The film is not ready.");
        var info = new FileInfo(job.OutputFile);
        return (job.OutputFile, info.Length);
    }

    public void Cancel(string id)
    {
        var job = GetJob(id);
        if (job.Busy)
            throw new VoiceApiException(409, "A scene is being encoded; wait for it to finish.");
        jobs.TryRemove(id, out _);
        try { Directory.Delete(job.Dir, true); } catch { }
    }

    private Job GetJob(string id)
    {
        if (!jobs.TryGetValue(id, out var job))
            throw new VoiceApiException(404, "Render job expired or was not found.");
        job.Changed = DateTimeOffset.UtcNow;
        return job;
    }

    private void PurgeExpired()
    {
        var threshold = DateTimeOffset.UtcNow - Expiry;
        foreach (var (id, job) in jobs)
        {
            if (!job.Busy && job.Changed < threshold && jobs.TryRemove(id, out _))
            {
                try { Directory.Delete(job.Dir, true); } catch { }
            }
        }
    }

    private static async Task RunFfmpegAsync(string[] args, string failureMessage, CancellationToken ct)
    {
        var psi = new ProcessStartInfo("ffmpeg")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = false,
            RedirectStandardOutput = false,
            RedirectStandardError = false,
        };
        foreach (var arg in args) psi.ArgumentList.Add(arg);

        Process? process;
        try
        {
            process = Process.Start(psi);
        }
        catch (Win32Exception)
        {
            throw new VoiceApiException(503, "Install FFmpeg with libx264 and add it to PATH.");
        }
        catch
        {
            throw new VoiceApiException(503, "Could not start the local FFmpeg encoder.");
        }

        if (process is null)
            throw new VoiceApiException(503, "Could not start the local FFmpeg encoder.");

        using (process)
        using (var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct))
        {
            timeout.CancelAfter(TimeSpan.FromSeconds(85));
            try
            {
                await process.WaitForExitAsync(timeout.Token);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                try { process.Kill(entireProcessTree: true); } catch { }
                throw new VoiceApiException(504, "Local MP4 encoding timed out.");
            }
            if (process.ExitCode != 0)
                throw new VoiceApiException(422, failureMessage);
        }
    }
}
