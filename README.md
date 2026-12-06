# Bideocart

Browser-first procedural mythology animation studio.

## Character milestone
Blazor WebAssembly (.NET 10), Tailwind CSS, TypeScript and SVG. No raster character assets. This initial prototype supports Krishna, Rama and Shiva presets sharing a reusable rig, skin and costume colors, expressions, idle/talk/gesture motion, pause and validated JSON controls.

## Run
```sh
npm install
npm run build
dotnet run --project src/Bideocart.Web
```
Run `npm test` for engine tests. CI publishes the WASM app and runs Chromium visual/interaction smoke tests; screenshots are uploaded as artifacts. Visual quality is not yet benchmarked against ZedKing.

Not implemented: scene editing, audio, phoneme lip sync, video encoding, full anatomical rigging or alternative viewpoints.
