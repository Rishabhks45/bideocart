# Bideocart

A browser-first dialogue video editor built with Blazor WebAssembly (.NET 10),
Tailwind CSS, TypeScript, SVG and Canvas. The current preview is illustrated.

## Run locally

Open `Bideocart.sln` in Visual Studio with .NET 10 support. Build the TypeScript and CSS from the repository root before running (F5), or run everything from a terminal:

```sh
npm ci
npm run build
dotnet build Bideocart.sln
dotnet run --project src/Bideocart.Web --no-build
```

## Verify

```sh
npm test
npx playwright install --with-deps chromium
npm run test:browser
```

Set `BIDEOCART_BROWSER` to an installed Chromium executable if needed. For an independent actual Chromium encoder check, run `node tests/browser/story-module-smoke.mjs` after the npm build with Chromium, ffmpeg and ffprobe installed. Optional variables: `CHROMIUM_PATH`, `STORY_EVIDENCE`. This check exercises rejected inputs, three scene/speaker states and a recorded video.

Next: native scene editing, optional voice import and speaker alignment, richer character anatomy and acting, and a repeatable side-by-side visual benchmark. No objective superiority over the reference is claimed yet.

## Character-first story prompts

In **Add story**, paste a script or import a UTF-8 `.txt` file:

```text
# Characters
Storyteller: narrator
Sudha: builtin:sudha | Hair in a bun, warm rose sari
Chander: builtin:chander | Short dark hair, ivory kurta

# Story
# Scene 1: The veranda
Storyteller: फिर सुधा बोलती है…
Sudha: चंदर, एक बात बोलें?
Chander: हाँ, बोलो।
```

Use `saved:Character Name` to reuse a saved design, or `auto | Look prompt` to
match a built-in or saved character by name. The look text describes the
design; it does not overwrite a named built-in or saved design. The cast-first
prompt is parsed after pasting. Use **Review scenes** to validate explicitly.
Older scene-only scripts also work. Import never requests speech or renders a video.

Use **Character Studio** to describe, preview and save a custom illustrated
character. The local vector generator understands named colors or hex values,
hair styles and beard descriptions. It does not produce photorealistic art.
Saved designs can be selected in **Cast & Voices** and reused across stories.
The off-screen narrator only has a voice.

## Voice providers (local)

Run the published application through the local studio server:

```powershell
npm ci
npm run build
dotnet publish src/Bideocart.Web -c Release -o dist
# Start the local server, then configure your key in Cast & Voices.
node server/local-studio.mjs dist/wwwroot
```

Open `http://127.0.0.1:17848`. In **Cast & Voices**, choose **ElevenLabs**
or **OpenAI** for each speaker. The ElevenLabs account catalogue fills the
dropdown automatically when you save the key and suggests distinct voices
when available; you can change any
assignment. Enter a voice ID manually if the key does not have catalogue
permission, or pick an
OpenAI preset. Enter the API key under **Voice providers**, click **Save**
and then **Test connection**. Saved keys stay in a local configuration
file under your operating-system user profile (not in the browser, project
or repository). Prefer environment variables `OPENAI_API_KEY` and
`ELEVENLABS_API_KEY` if you do not want the local server to write keys to disk.
A saved key takes precedence over an environment key; removing it restores
the environment fallback. Do not share the local settings file. Existing projects
with ElevenLabs voice IDs keep working. Save the project to persist the
speaker mappings and generated takes in this browser.

[OpenAI.fm](https://openai.fm/) is a voice demo, not the service called by
Studio. The OpenAI provider uses the [official Realtime API](https://developers.openai.com/api/docs/guides/realtime)
with `gpt-realtime-2.1-mini`. Delivery may differ from the demo. Use a project
API key with model access and billing enabled; keep it out of source control
and the browser. The connection test creates a session without sending dialogue
or requesting audio.

**Test voice** auditions a dialogue line without placing it on the timeline.
**Generate All Voices** processes the missing lines in script order and puts
each completed clip on its scene and speaker's track. If a provider fails,
the next click resumes missing lines without regenerating completed takes.
Per-line **Generate** and **Regenerate** still work. Providers can charge for
generation and audition; **Play** reuses the local take. Listen to generated
lines before export, as the model may not always read them exactly as written.
Disclose that generated voices are AI-generated when sharing the output.
The local server is designed for loopback only, not public hosting.

## Audio-driven scene timeline

After generating the lines, select a scene in **Scene timeline**. The actual
decoded audio lengths determine the clip positions, with a 150 ms gap between
lines. Narration and each character have separate tracks. Missing
clips are marked as pending rather than assigned guessed timings. **Play timeline**
plays the selected scene locally and does not make more voice provider requests.
The illustrated preview and MP4 export use these same timed clips.

### Illustrated cast preview

Each scene uses a 9:16 illustrated veranda backdrop and the assigned designs
for up to four on-screen characters. Timeline playback moves only the mouth of
the currently audible mapped character. Narrator-only scenes show the backdrop
with no actor. This first pass
uses actual audio loudness, not Hindi phoneme alignment or photorealistic
acting.

### Scene MP4

With FFmpeg (libx264 and AAC) on PATH, start the loopback studio as above.
Generate every line for an illustrated scene and choose
**Export scene MP4**. Keep the browser tab visible during the capture. The
browser sends its WebM capture only to the local studio, which encodes
720×1280 H.264/AAC MP4. This does not send new voice provider requests. This export
is for one illustrated scene up to 60 seconds, not the full film.

## Download audio without video

After generating all voices, click **Download MP3** in **Cast & Voices** or
**Export**. The loopback Studio encodes the saved takes in scene order, using
the existing dialogue timing. No artwork, scene review, video rendering or
additional voice API requests are needed. FFmpeg with `libmp3lame` must be
available to the local server. Each project export can be up to 30 minutes.

## Save, review and full-project rendering

**Local projects** saves the script, assignments, generated audio and review
state in this browser profile. Reload and open a saved project instead of
regenerating its audio. Closing a tab does not delete a saved project; clearing
site data does. Save with the same name to update an existing project.

Review a scene after all its dialogue is generated, then select **Mark scene
reviewed**. Changing a voice or regenerating a take revokes the relevant review.
**Render full project** becomes available only when all scenes are supported and
reviewed. The renderer captures the assigned cast for each scene. Story headings do not generate separate location artwork.
Keep the tab open and visible during capture. Encoded scene files are joined
in order by the local FFmpeg server. Temporary render links expire; save
the MP4 before closing the studio. The render queue is not resumable after a
browser or server restart.

## Studio workspace

**Studio** opens the three-column dialogue workspace: scenes on the left,
speaker-tagged editable dialogue in the center, a 9:16 preview on the right,
and a playback timeline below. **Load Hindi example** opens the illustrated
veranda draft without requiring an API key. **Projects**, **Add story**,
**Cast & Voices**, and **Export** are separate screens. The original character and storyboard
engines remain in source with their standalone tests, but their old UI is no longer shipped.
