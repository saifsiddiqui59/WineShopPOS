import {getEnvironment} from "../config/environment";

export default function EnvironmentBadge() {
  const environment = getEnvironment();
  if (!environment.qa || environment.production) return null;
  const label = "QA / DEV · V5 · NOT PROD";
  return (
    <div
      className="environment-preview-badge"
      data-environment-badge="QA-DEV-V5"
      data-environment-visible="true"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <strong>QA / DEV</strong>
      <span>V5</span>
      <span>NOT PROD</span>
    </div>
  );
}
