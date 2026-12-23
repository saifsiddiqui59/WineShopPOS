# Luna AI Feature Authorisation — DEV preview

Customer-facing title: **AI Feature Authorisation**. Optional consent, explicit provider account approval and disconnect/revoke controls. Do not conceal the provider's identity or billing terms. No passwords, OTP collection or automatic third-party registrations.

This standalone Windows x64 executable is a preview, not an installer for the POS runtime. It requests a short-lived user-authorised OpenRouter credential using a browser and PKCE, validates the callback state, and stores the credential protected by Windows CurrentUser DPAPI under local app data. It does not copy the credential to Supabase, call inference, start a gateway, alter normal billing or verify shop identity. Expiry is requested in the provider UI and can be changed there. Disconnect removes the local credential; the owner can separately revoke it upstream. One Windows user account is the credential boundary of this preview; do not share it across shops. No real provider request in CI.

Next gates before enabling for shops: authenticated shop binding, consent and revocation audit, secure runtime credential transfer, explicit free-only model and price policies, data eligibility, end-to-end tests on a Windows shop PC, signed distribution and upgrade/uninstall plan. Do not enable paid inference, new provider registration automation or production deployment. Existing provider keys remain unchanged. CCTV stays outside current scope.

## Combined setup distribution

The Inno Setup definition packages the preview app with a DEV POS website shortcut and an uninstall entry into one Luna-Setup-DEV.exe. AI approval is optional and not launched during unattended installs. The agreement screen and Account About share the same DEV-admin-only download component; the link is enabled only by a build that includes the installer. Existing agreement acceptance is unchanged. The installer is unsigned; no real provider, OmniRoute runtime or live shop binding has been activated. Uninstall removes local stored credentials but upstream revocation remains separate.
