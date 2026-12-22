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
