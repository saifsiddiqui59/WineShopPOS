import { Download, Monitor } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function LunaSetupDownload() {
  const { profile, offlineAuth } = useAuth();
  // Only enabled in a DEV build that includes the qualified installer.
  if (import.meta.env.VITE_ENV_BADGE !== "QA / DEV" ||
      import.meta.env.VITE_LUNA_AI_SETUP_PREVIEW !== "true" ||
      profile?.role !== "ADMIN" || offlineAuth) return null;
  return (
    <section className="panel" aria-label="Luna Windows setup">
      <h3><Monitor size={18} aria-hidden="true"/> Luna for Windows</h3>
      <p>Install the desktop shortcut and optional AI Feature Authorisation on your shop computer.</p>
      <p className="muted-text">Windows 64-bit · DEV preview · Optional. Normal billing is unaffected. AI features are not activated by installing this preview. If you choose to authorise, your AI provider will show its own approval screen. The preview is unsigned.</p>
      <p><a className="secondary-button" href="/downloads/Luna-Setup-DEV.exe" download="Luna-Setup-DEV.exe"><Download size={16} aria-hidden="true"/> Download Luna Setup (.exe)</a></p>
    </section>
  );
}
