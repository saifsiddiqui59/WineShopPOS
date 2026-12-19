import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildCameraSource, isValidStreamName, liveSocketUrl, maskSource, snapshotUrl } from "../src/lib/vision/go2rtcClient.js";
import { clampZone, isLoopbackRelay, normalizeRelayUrl } from "../src/lib/vision/cameraConfig.js";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("brand templates build standard RTSP/ONVIF addresses and encode passwords", () => {
  assert.equal(buildCameraSource({ templateId: "cpplus", host: "192.168.1.108", username: "admin", password: "p@ss:1#", channel: 3 }),
    "rtsp://admin:p%40ss%3A1%23@192.168.1.108:554/cam/realmonitor?channel=3&subtype=0");
  assert.equal(buildCameraSource({ templateId: "hikvision", host: "192.168.1.64", username: "admin", password: "x", channel: 2, quality: "sub" }),
    "rtsp://admin:x@192.168.1.64:554/Streaming/Channels/202");
  assert.equal(buildCameraSource({ templateId: "tapo", host: "http://192.168.0.20/", username: "cam", password: "y" }), "rtsp://cam:y@192.168.0.20:554/stream1");
  assert.equal(buildCameraSource({ templateId: "onvif", host: "192.168.1.70", port: "8000", username: "admin", password: "w" }), "onvif://admin:w@192.168.1.70:8000");
  assert.equal(buildCameraSource({ templateId: "cpplus", host: "" }), "");
});

test("passwords are masked before display and stream names are strict", () => {
  assert.equal(maskSource("rtsp://admin:secret@1.2.3.4:554/x"), "rtsp://admin:••••@1.2.3.4:554/x");
  assert.ok(isValidStreamName("counter-2"));
  assert.ok(!isValidStreamName("Counter"));
  assert.ok(!isValidStreamName("a/b"));
});

test("relay URLs and counter zones are normalised", () => {
  assert.equal(normalizeRelayUrl(""), "http://127.0.0.1:1984");
  assert.equal(normalizeRelayUrl("127.0.0.1:1984/"), "http://127.0.0.1:1984");
  assert.ok(isLoopbackRelay("http://localhost:1984"));
  assert.ok(!isLoopbackRelay("http://192.168.1.5:1984"));
  assert.equal(liveSocketUrl("http://127.0.0.1:1984", "counter"), "ws://127.0.0.1:1984/api/ws?src=counter");
  assert.equal(snapshotUrl("http://127.0.0.1:1984", "counter"), "http://127.0.0.1:1984/api/frame.jpeg?src=counter");
  assert.deepEqual(clampZone({ x: 0.9, y: 0.9, w: 0.5, h: 0.5 }), { x: 0.9, y: 0.9, w: 0.1, h: 0.1 });
  assert.equal(clampZone({ x: 0, y: 0, w: 0.01, h: 0.5 }), null, "tiny accidental drags are ignored");
  assert.equal(clampZone({ x: "a" }), null);
});

test("billing screen only mounts the camera slot, guarded and lazy", () => {
  const pos = read("src/pages/POS.jsx");
  assert.equal((pos.match(/^import CounterCameraSlot /gm) || []).length, 1);
  assert.equal((pos.match(/<CounterCameraSlot /g) || []).length, 1, "mounted once");
  const slot = read("src/components/vision/CounterCameraSlot.jsx");
  assert.match(slot, /lazy\(\(\) => import\("\.\/CounterWatch"\)\)/);
  assert.match(slot, /getDerivedStateFromError/);
  assert.match(slot, /if \(!enabled\.watch && !enabled\.photo\) return null;/);
  const dock = read("src/components/vision/CounterWatch.jsx");
  assert.match(dock, /onMouseDown=\{\(e\) => e\.preventDefault\(\)\}/, "dock never steals focus from the barcode box");
});

test("relay config stays private to the PC and video-only", () => {
  const yaml = read("public/vision-relay/go2rtc.yaml");
  assert.match(yaml, /listen: "127\.0\.0\.1:1984"/);
  assert.match(yaml, /rtsp:\n  listen: ""/);
  for (const path of ["/api/streams", "/api/ws", "/api/frame.jpeg", "/api/onvif"]) assert.ok(yaml.includes(`- ${path}`));
  assert.ok(!/^streams: \{\}/m.test(yaml), "go2rtc cannot add cameras under an empty flow map");
  const player = read("src/lib/vision/liveStreamPlayer.js");
  assert.ok(!/addTransceiver\("audio"/.test(player) && !/mp4a|opus/.test(player), "no audio is requested");
  const setup = read("public/vision-relay/WineShopPOS_Camera_Relay_Setup.cmd");
  assert.match(setup, /RELAY_SHA256=[0-9a-f]{64}/);
  assert.match(setup, /Get-FileHash -Algorithm SHA256/);
});

test("PROD deploy publishes the camera-relay setup files the app links to", () => {
  const deploy = read("scripts/ops/wsp-prod-login-deploy.sh");
  assert.match(deploy, /assets\/\*\|login-brands\/\*\|vision-relay\/\*\)/);
  assert.match(deploy, /find dist\/assets dist\/login-brands dist\/vision-relay -type f/);
  assert.match(read("src/pages/VisionCameras.jsx"), /"\/vision-relay\/WineShopPOS_Camera_Relay_Setup\.cmd"/);
});

test("camera wall: grid sizes, route and per-device hidden list", async () => {
  const { wallColumns } = await import("../src/lib/vision/cameraWall.js");
  assert.deepEqual([1, 2, 4, 5, 9, 10, 16].map(wallColumns), [1, 2, 2, 3, 3, 4, 4]);
  const app = read("src/App.jsx");
  assert.match(app, /<Route path="hardware\/camera-wall" element=\{<VisionCameraWall\/>\}\/>/);
  const wall = read("src/pages/VisionCameraWall.jsx");
  assert.match(wall, /visibilitychange/, "streams stop while the window is in the background");
  assert.match(read("src/lib/vision/cameraConfig.js"), /wallHidden: Array\.isArray\(saved\.wallHidden\)/);
  assert.match(read("src/pages/VisionCameras.jsx"), /quality: "sub"/, "bulk DVR channels use the sub-stream");
});
