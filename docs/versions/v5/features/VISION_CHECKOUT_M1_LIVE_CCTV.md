# WineShopPOS Vision Checkout · Milestone 1: live CCTV in the app

Status: built on `feature/vision-checkout-live-cctv`, tested against a simulated RTSP camera. Not yet tested with the shop's real camera.

Scope (from the Vision Checkout problem statement): R01 connect existing CCTV over shop Wi-Fi, R02 show live CCTV inside the app, R03 select the billing-counter area. No recognition model is chosen or bundled; detection/recognition (R04+) start after we benchmark models on real counter footage recorded through this relay.

## How it works

```
CCTV camera / DVR / NVR ──RTSP or ONVIF over shop Wi-Fi──▶ go2rtc relay on the billing PC (127.0.0.1:1984)
                                                              │  MSE (fMP4 over WebSocket) · WebRTC · JPEG stills
                                                              ▼
                                         WineShopPOS in Edge/Chrome on the same PC
```

* Relay: go2rtc v1.11.0, MIT licence, single 21 MB exe, no GPU, no cloud, no paid service. Installed per Windows user by `public/vision-relay/WineShopPOS_Camera_Relay_Setup.cmd` (served by the app at `/vision-relay/…`). The script pins the release and checks its SHA256 before installing, writes `go2rtc.yaml` to `%LocalAppData%\WineShopPOS\CameraRelay`, adds a Startup shortcut and starts it. `WineShopPOS_Camera_Relay_Remove.cmd` undoes everything.
* Relay hardening (`public/vision-relay/go2rtc.yaml`): API on 127.0.0.1 only; `allow_paths` limits the API to `/api/streams`, `/api/ws`, `/api/frame.jpeg`, `/api/onvif` (no web console, no config/exit API); RTSP re-sharing off. WebRTC media listens on `:8555` because browsers ignore loopback ICE candidates; a WebRTC session can only be started through the loopback API.
* Why the relay must be on the billing PC: the app is served over https. Browsers allow an https page to call `http://127.0.0.1` but block plain-http calls to other LAN machines (mixed content). Chrome/Edge may show a one-time "local network access" prompt: choose Allow.
* Browser player (`src/lib/vision/liveStreamPlayer.js`): video only (audio is never requested). Automatic mode tries MSE → WebRTC → stills, reconnects after relay restarts, camera power cuts or frozen pictures, and keeps the picture within about a second of live.

## Screens

* **Settings & Admin → Hardware → CCTV Cameras** (`/admin/hardware/cameras`, ADMIN): relay status and setup download; add a camera by brand template (CP Plus/Dahua/Imou, Hikvision/Prama/EZVIZ, Uniview/Godrej, TP-Link Tapo, any ONVIF), ONVIF search, or pasted RTSP URL; live view; draw/move/resize the billing-counter rectangle; "counter only" preview; switch for the billing-screen camera.
* **Billing** (`/pos`): when "Show counter camera on the billing screen" is ON for that PC, a small collapsible "Counter camera" box appears bottom-right. By default it shows only the counter area (no faces). It never takes keyboard focus from the barcode box, is hidden in print, and lives behind its own error boundary and lazy chunk: if the camera, relay or chunk fails, it shows nothing and billing carries on. With the switch OFF (the default) the billing screen renders exactly as before.

## Data and privacy

* Stored in the browser of that PC only (`localStorage`, key `wineshop_vision_camera_v1_<shop_id>`): relay address, camera name, video mode, counter rectangle (fractions 0..1 of the frame), billing-screen switch. Per shop id, so shops never share settings.
* Camera usernames/passwords are sent only to the relay on 127.0.0.1, which saves them in `go2rtc.yaml` on that PC. They are never stored in Supabase or sent to WineShopPOS cloud. The page masks passwords when it shows camera addresses.
* No database migration, no edge function, no new paid resource.

## Known limits / next steps

* Snapshot mode needs FFmpeg on the PC for H.264/H.265 cameras; MSE and WebRTC do not.
* H.265/H.265+ cameras (common CP Plus/Hikvision default) play only where the browser can hardware-decode HEVC. If the live view stays black, set the camera's stream to H.264 in its app or DVR menu.
* `origin: "*"` lets any website opened on the billing PC talk to the loopback relay; Chrome/Edge's local-network-access prompt is the guard today. Phase 6 (multi-shop rollout) should add relay credentials or a paired token, and move camera settings to a shop-scoped Supabase table with RLS.
* Cloud/P2P-only cameras without RTSP or ONVIF (some Xiaomi/Qubo models) cannot be connected this way.
* Next milestone: record short counter clips through the relay (local only) to benchmark detection/recognition models on real shop footage.

## Camera wall (owner monitoring, added after M1)

* **Settings & Admin → Hardware → Camera Wall** (`/admin/hardware/camera-wall`, ADMIN): every camera on this PC's relay in a 1/2×2/3×3/4-column grid. Click a tile to enlarge (Esc returns), full-screen button, "Choose cameras" hides cameras on this device (`wallHidden` in the same localStorage entry). Streams stop while the window is in the background and the page retries the relay every 15 s if it is down. Live only, nothing is recorded.
* Camera setup has **Add all channels** for Hikvision / CP Plus / Uniview DVR/NVRs: it adds `ch1…chN` using each channel's sub-stream so a full wall stays light on Wi-Fi and the PC.
