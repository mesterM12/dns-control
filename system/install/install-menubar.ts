// Build and sign Ward.app, install it in /Applications and open it at login.
// The app is only a client of the panel service (install:agent).
//
// On macOS 27, MenuBarAgent identifies a menu bar item by its app's bundle
// identifier only when the app is properly signed (not ad-hoc) and installed
// in /Applications; otherwise it uses the app's name, and menu bar managers
// such as Ice 2 can neither show, hide nor open the item. Both are needed:
// each on its own was tested and failed on macOS 27.2.1.
import { access, constants, cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { hasSigningIdentity, signingIdentity } from "./create-signing-identity";
import { installLaunchAgent, userDomain, xml } from "./launchd";

const label = "com.local.ward-menubar";
export const installedApp = "/Applications/Ward.app";

export function menubarAgentPlist(app: string) {
  // Opened through LaunchServices like any other app, once per login. Quit Ward Menu stays quit.
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array><string>/usr/bin/open</string><string>-a</string><string>${xml(app)}</string></array>
  <key>RunAtLoad</key><true/>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
  <key>ProcessType</key><string>Interactive</string>
</dict></plist>
`;
}

// SIGTERM rather than a quit Apple event: Ward declines window-less exit requests to stay in the menu bar.
async function quitRunningWard() {
  const ward = ["-f", "/Ward\\.app/Contents/MacOS/Ward$"];
  Bun.spawnSync(["/usr/bin/pkill", "-TERM", ...ward]);
  for (let i = 0; i < 50 && Bun.spawnSync(["/usr/bin/pgrep", ...ward]).exitCode === 0; i++) await Bun.sleep(100);
}

if (import.meta.main) {
  const { home } = userDomain();
  const root = join(import.meta.dir, "..", "..");
  const built = join(root, "apps", "menubar", "src-tauri", "target", "release", "bundle", "macos", "Ward.app");

  if (!hasSigningIdentity()) throw new Error(`Run bun run setup:signing first: Ward.app must be signed with "${signingIdentity}" to show in the macOS 27 menu bar.`);
  await access("/Applications", constants.W_OK).catch(() => {
    throw new Error("Your account can't write to /Applications; use an administrator account.");
  });

  // Tauri signs the bundle with APPLE_SIGNING_IDENTITY.
  const env = { ...process.env, APPLE_SIGNING_IDENTITY: signingIdentity };
  const build = Bun.spawnSync([process.execPath, "run", "build"], { cwd: join(root, "apps", "menubar"), env, stdout: "inherit", stderr: "inherit" });
  if (build.exitCode !== 0) throw new Error("Ward.app did not build.");

  const plistPath = join(home, "Library", "LaunchAgents", `${label}.plist`);
  await installLaunchAgent(label, plistPath, menubarAgentPlist(installedApp), async () => {
    await quitRunningWard();
    await rm(installedApp, { recursive: true, force: true });
    await cp(built, installedApp, { recursive: true, verbatimSymlinks: true });
    // Earlier versions installed to ~/Applications, where the menu bar item can't be managed.
    await rm(join(home, "Applications", "Ward.app"), { recursive: true, force: true });
  });
  console.log(`Installed ${installedApp}; it opens at login (${label}).`);
}
