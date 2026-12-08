# Bideocart

Original browser-first procedural mythology animation studio. Blazor WebAssembly (.NET 10), Tailwind CSS, TypeScript, SVG and Canvas. No ZedKing or Clipres code or artwork is used.

## Studio

- Character workshop with Krishna, Rama and Shiva variants, a reusable SVG rig, customizable colors, pose and expressions.
- Storyboard JSON with named cast, stable actor IDs, timed dialogues, scene durations and shot placement. Invalid references, dialogue overlap and out-of-scene cues identify the offending field; valid previews are preserved after a rejected import.
- An original Hindi demo, **यमुना किनारे का दीप**, using two consistent characters across three shots. This is mythology-inspired fiction, not a quotation from a scripture.
- 9:16 preview, playback, position slider, scene jumps and browser export. Where available the browser exports H.264 MP4. Compatible WebM is used when H.264 is not supported.
- The four-step studio supports a style palette, pasted or uploaded storyboard JSON, an optional local recording, and 9:16, 4:5, 1:1 or 16:9 export. Recordings stay in the browser and are included in supported MP4/WebM exports. Adding a recording scales scene and caption timing to its duration; mouth motion follows audio level during dialogue, not individual phonemes. No provider keys or live AI are required.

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

## Dialogue script review

In **Add story**, paste a chapter or import a UTF-8 .txt file:

    # Scene 1: The veranda
    Storyteller: फिर सुधा बोलती है…
    Sudha: चंदर, एक बात बोलें?
    Chander: हाँ, बोलो।

The review shows scenes, speakers and dialogue without replacing the JSON storyboard preview. Narrator aliases map to one off-screen narrator. Review does not generate audio or video.

## Voice providers (local)

Run the published application through the local studio server:

```powershell
npm ci
npm run build
dotnet publish src/Bideocart.Web -c Release -o dist
# Configure ELEVENLABS_API_KEY and/or OPENAI_API_KEY in the server environment.
node server/local-studio.mjs dist/wwwroot
```

Open `http://127.0.0.1:17848`. In **Cast & Voices**, choose **ElevenLabs**
or **OpenAI** for each speaker. Enter the ElevenLabs voice ID or pick an
OpenAI preset, then use the corresponding connection test. Existing projects
with ElevenLabs voice IDs keep working. Save the project to persist the
speaker mappings and generated takes in this browser.

[OpenAI.fm](https://openai.fm/) is a voice demo, not the service called by
Studio. The OpenAI provider uses the [official Realtime API](https://developers.openai.com/api/docs/guides/realtime)
with `gpt-realtime-2.1-mini`. Delivery may differ from the demo. Use a project
API key with model access and billing enabled; keep it out of source control
and the browser. The connection test creates a session without sending dialogue
or requesting audio.

**Generate** and **Regenerate** send just that line to its assigned provider
and can use API credits. **Play** reuses the local take. Listen to generated
lines before export, as the model may not always read them exactly as written.
Disclose that generated voices are AI-generated when sharing the output.
The local server is designed for loopback only, not public hosting.

## Audio-driven scene timeline

After generating the lines, select a scene in **Scene timeline**. The actual
decoded audio lengths determine the clip positions, with a 150 ms gap between
lines. Narration and character dialogue display on separate tracks. Missing
clips are marked as pending rather than assigned guessed timings. **Play timeline**
plays the selected scene locally and does not make more voice provider requests.
This is an audio timeline; the V1 character renderer and export are not driven
by these clips yet.

### Illustrated Sudha and Chander preview

A scene containing both Sudha and Chander shows its 9:16 illustrated veranda.
The two characters reuse the same vector designs. Timeline playback moves only
the mouth of the currently audible mapped character. The off-screen narrator,
other speakers, and inter-line gaps leave both mouths closed. This first pass
uses actual audio loudness, not Hindi phoneme alignment or photorealistic
acting. It does not replace the existing JSON renderer. The separate test export is below.

### Veranda test scene MP4

With FFmpeg (libx264 and AAC) on PATH, start the loopback studio as above.
Generate every line for the illustrated Sudha–Chander scene and choose
**Export scene MP4**. Keep the browser tab visible during the capture. The
browser sends its WebM capture only to the local studio, which encodes
720×1280 H.264/AAC MP4. This does not send new voice provider requests. This export
is for one illustrated scene up to 60 seconds, not the full film.

## Save, review and full-project rendering

**Local projects** saves the script, assignments, generated audio and review
state in this browser profile. Reload and open a saved project instead of
regenerating its audio. Closing a tab does not delete a saved project; clearing
site data does. Save with the same name to update an existing project.

Review a scene after all its dialogue is generated, then select **Mark scene
reviewed**. Changing a voice or regenerating a take revokes the relevant review.
**Render full project** becomes available only when all scenes are supported and
reviewed. This renderer uses the illustrated veranda with Sudha, Chander and
off-screen narration; it does not invent new artwork for different locations.
Keep the tab open and visible during capture. Encoded scene files are joined
in order by the local FFmpeg server and are not subject to the old browser
renderer’s two-minute single-story limit. Temporary render links expire; save
the MP4 before closing the studio. The render queue is not resumable after a
browser or server restart.

## Studio workspace

**Studio** opens the three-column dialogue workspace: scenes on the left,
speaker-tagged editable dialogue in the center, a 9:16 preview on the right,
and a playback timeline below. **Load Hindi example** opens the illustrated
veranda draft without requiring an API key. **Projects**, **Add story**,
**Cast & Voices**, and **Export** are separate screens. The old JSON animation
workflow remains available under **Legacy JSON renderer**.
