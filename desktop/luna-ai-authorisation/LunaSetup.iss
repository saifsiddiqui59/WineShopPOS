#ifndef PreviewDir
  #error PreviewDir is required
#endif
#ifndef OutputDir
  #error OutputDir is required
#endif
#define DevSite "https://wspv5qa3a5e8018.z29.web.core.windows.net/"

[Setup]
AppId=LunaPOS-DEV-Setup
AppName=Luna POS (DEV Preview)
AppVersion=0.1.0
AppPublisher=Luna
DefaultDirName={localappdata}\Programs\Luna POS DEV
DefaultGroupName=Luna POS DEV
OutputDir={#OutputDir}
OutputBaseFilename=Luna-Setup-DEV
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
Uninstallable=yes
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
CloseApplications=yes

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"

[Files]
Source: "{#PreviewDir}\Luna-AI-Feature-Authorisation.exe"; DestDir: "{app}"; Flags: ignoreversion

[INI]
Filename: "{app}\Luna-POS-DEV.url"; Section: "InternetShortcut"; Key: "URL"; String: "{#DevSite}"

[Icons]
Name: "{group}\Luna POS DEV"; Filename: "{app}\Luna-POS-DEV.url"
Name: "{group}\AI Feature Authorisation"; Filename: "{app}\Luna-AI-Feature-Authorisation.exe"
Name: "{autodesktop}\Luna POS DEV"; Filename: "{app}\Luna-POS-DEV.url"; Tasks: desktopicon

[Run]
Filename: "{app}\Luna-POS-DEV.url"; Description: "Open Luna POS"; Flags: shellexec postinstall skipifsilent unchecked
Filename: "{app}\Luna-AI-Feature-Authorisation.exe"; Description: "Optional: open AI Feature Authorisation (provider approval required)"; Flags: postinstall skipifsilent unchecked nowait

[UninstallDelete]
Type: files; Name: "{app}\Luna-POS-DEV.url"
Type: files; Name: "{localappdata}\Luna\AI-Authorisation-DEV\credential.dpapi"
Type: dirifempty; Name: "{localappdata}\Luna\AI-Authorisation-DEV"
