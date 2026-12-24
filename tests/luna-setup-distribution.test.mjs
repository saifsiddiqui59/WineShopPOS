import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../"+p, import.meta.url), "utf8");

test("one DEV setup download shared by agreement and Account About", () => {
  const ui = read("src/components/LunaSetupDownload.jsx");
  const agreement = read("src/components/LegalNoticeBoundary.jsx");
  const account = read("src/pages/Account.jsx");
  assert.match(ui, /href="\/downloads\/Luna-Setup-DEV\.exe"/);
  assert.match(ui, /VITE_ENV_BADGE !== "QA \/ DEV"/);
  assert.match(ui, /VITE_LUNA_AI_SETUP_PREVIEW !== "true"/);
  assert.match(ui, /profile\?\.role !== "ADMIN"/);
  assert.match(ui, /offlineAuth\) return null/);
  assert.match(agreement, /<LunaSetupDownload\/>/);
  assert.match(account, /tab === "about" \? <LunaSetupDownload\/>/);
  assert.match(account, /!combinedSetup &&/);
});

test("agreement acceptance is independent from optional AI authorisation", () => {
  const agreement = read("src/components/LegalNoticeBoundary.jsx");
  const ui = read("src/components/LunaSetupDownload.jsx");
  const installer = read("desktop/luna-ai-authorisation/LunaSetup.iss");
  assert.match(agreement, /disabled=\{!checked \|\| busy\}/);
  assert.match(agreement, /if \(!checked \|\| !state\.notice\?\.document_id\) return/);
  assert.match(ui, /Normal billing is unaffected/);
  assert.match(ui, /AI features are not activated/);
  assert.match(installer, /Optional: open AI Feature Authorisation[^;\r\n]*; Flags: postinstall skipifsilent unchecked nowait/);
  assert.match(installer, /PrivilegesRequired=lowest/);
  assert.match(installer, /https:\/\/wspv5qa3a5e8018\.z29\.web\.core\.windows\.net\//);
  assert.doesNotMatch(installer, /https:\/\/wineshoppos\.z29\.web\.core\.windows\.net\//);
});

test("DEV release requires the tested installer artifact and verifies hosted bytes", () => {
  const release = read(".github/workflows/wineshoppos-dev-release.yml");
  assert.match(release, /needs: luna-setup/);
  assert.match(release, /name: Luna-Setup-DEV-win-x64/);
  assert.match(release, /path: public\/downloads/);
  assert.match(release, /VITE_LUNA_AI_SETUP_PREVIEW: 'true'/);
  assert.match(release, /cmp public\/downloads\/Luna-Setup-DEV\.exe dist\/downloads\/Luna-Setup-DEV\.exe/);
  assert.match(release, /cmp dist\/downloads\/Luna-Setup-DEV\.exe "\$RUNNER_TEMP\/luna-hosted-setup\.exe"/);
});
