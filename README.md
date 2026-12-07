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
