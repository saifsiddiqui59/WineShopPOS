# SAKSH runway motion lab (DEV research only)

This isolated Vite dev-server page is not linked from the POS, not part of a release build, and does not call billing, AI, camera, microphone or database services. No external models are fetched by the page. Use an existing local DEV checkout with its approved DEV configuration and installed dependencies.

## Run locally

Check out this feature branch, run the project's normal `npm run dev`, and open `/tools/saksh-runway/index.html` on the Vite development server. Obtain a self-contained GLB from a source that permits evaluation. Choose the local file in the lab. Press Play, select the clip, scrub or switch front/side/back views. No new npm packages are required. Never use production environment values.

## Candidate evidence, 2026-12-23

- Upstream: https://github.com/bandinopla/three-simplecloth/blob/main/public/catwalk.glb
- Git blob: bfc8af56b7cfaff4b690370e6bcd3cd8a8c56f37
- 5,556,480 bytes, GLB 2.0, 10 meshes, one skin, one catwalk clip, 195 animation channels, approximately 15.13 seconds.
- KHR_draco_mesh_compression required. No external images/buffers. Local Three.js decoder configured in lab.
- Hip position changes substantially during seconds 0–5, less during 6–8, and changes direction around 8–9. Rotation also changes. This supports a possible walk/pause/turn sequence but is not visual confirmation of a pose or gait.
- Upstream MIT software license does not resolve the independently sourced character/clothing/motion rights; no third-party model copied into this repository.
- The exact committed GLB inspector accepted the actual upstream binary and rejected malformed, external-resource and static test fixtures (JavaScript isolate with TextDecoder shim). Function-body syntax checked, imports excluded.
- Browser WebGL rendering, Draco decode in the Vite browser, visual UAT and shop PC performance are NOT yet verified. Upstream cloth physics is not reproduced by this lab.

## Release gate

Do not deploy or merge into main. Obtain confirmed asset rights, visually inspect a real walk, pause/pose, turn and exit, ensure the full body stays in frame and assess shop-PC frame rate. Only then design optional SAKSH integration and execute normal DEV acceptance, including regression checks for billing/voice. No paid assets or cloud provisioning without approval.

## 2026-12-23: commercial candidate switch

The dress and shoes of the old Three.js demo are CC BY. A November 25, 2026 third-party public metadata sample for the exact patrix Sci-Fi Girl model reports CC BY-NC-SA: https://apify.com/logiover/sketchfab-scraper . The original listing was inaccessible during review. Treat the complete old model as commercially blocked unless separate creator permission is obtained; reference only, not deployed.

Replacement: Ara 3D Gen (https://github.com/olatunde85/3d-gen), source MIT, character data CC0, CMU motion capture permitted inside commercial products (do not resell the motion data itself). Source license: https://github.com/olatunde85/3d-gen/blob/main/scripts/ASSETS_LICENSE.txt . Give CMU acknowledgement in release credits and retain licenses. The Gala Guest is an adult fashion preset. The source defines model_walk, idle, and turn_360; model walk is a modified captured walk, not confirmed to match a professional runway gait. No manual rigging.

Local export with published pinned CLI (first use downloads character data; no AI service):
```sh
npx --yes ara3d@0.31.0 export --preset "The Gala Guest" --detail low --formats glb --animations idle,model_walk,turn_360 --out ./saksh-avatar
```
The generated model and actual animation quality are still pending qualification. The feature branch's one-shot workflow triggers only on changes to its own workflow file on this branch. It exports a real candidate, then runs a local Chromium WebGL test with the POS dependencies. It makes no database calls or deployments and uploads no artifacts. A technical pass does not constitute visual UAT or prove the required sassy posing.

## Verified browser evidence

Run: https://github.com/saifsiddiqui59/WineShopPOS/actions/runs/51172701049 (success; tested commit 11db3402044d4cb8f9f2258d490f40b68d8fd4ba).
- Pinned Ara CLI exported The Gala Guest in GLB format: 4,435,624 bytes, 35,756 triangles, one skin, clips Idle, Model walk (catwalk), Full turn 360°.
- Chromium software WebGL: model loaded, actual walk advanced, canvas pixels changed across a timeline scrub, full turn advanced, model unloaded and no page errors.
- Environment Isolation CI passed on the tested commit.
- No artifact/model uploaded, no cloud deployments or provider calls.
- Visual quality and real shop-PC performance still require review; not a finished SAKSH production asset. A dedicated hands-on-hips pose is not part of this export.

## Wine Concierge V2
The wine-shop-specific concept uses the existing adult Gala Guest preset with a black gown and shoes, dark brunette hair, and a burgundy/gold preview stage. The character recipe is stored in concierge.json. Its exported clips are idle, model_walk, turn_360 and wave. The preview's explicit concierge sequence blends these in order: entrance, full turn, welcome, relaxed idle. Wave is a temporary greeting substitute, NOT a dedicated fashion pose. No cat ears, custom skeletal rig, or licensed third-party character asset has been added.

The one-shot qualification workflow now tests the updated sequence and records actual browser frames and a WebM video. Short-lived visual evidence has a one-day retention period; no recurring schedule. The previous unmodified Gala Guest technical test remains separate evidence. Do not deploy until visual quality and shop-PC performance are accepted; the lab is not connected to real POS state yet.

## Fashion pose V3
The new fashion-pose.mjs module retains the Ara character rig and solves a single arm toward the waist. The generated clip eases in for 0.65 seconds, holds until 3.2 seconds and returns to the idle position by 3.8 seconds. It is a procedural pose, not captured runway choreography. The browser qualification checks numerical wrist-to-target error, wrist travel, rendered image change and the five-stage sequence. Dedicated screenshot and pose-evidence JSON are included in a short-lived preview on success. Commercial asset terms and no-production-change rules remain unchanged. Current test: https://github.com/saifsiddiqui59/WineShopPOS/actions/runs/51181599829 .

## Integration boundary
Current DEV page already exposes active thread, emptyHome, listening, liveBilling and thread.pending state. The eventual optional avatar should mount once for the active home view, suspend motion during live billing or pending commands, and avoid triggering any new microphone, LLM, network or billing operations. Keep reduced-motion, page visibility and renderer cleanup behavior. Do not overwrite DEV while other SAKSH work advances; rebase or selectively port only these new files into the latest DEV baseline after visual approval.
