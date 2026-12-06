// Build Ward.app, copy it to ~/Applications and start it at login. The app is
// only a client of the panel service (install:agent), which it needs running.
import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { hasSigningIdentity, signingIdentity } from "./create-signing-identity";
import { installLaunchAgent, userDomain, xml } from "./launchd";

const label = "com.local.ward-menubar";

export function menubarAgentPlist(executable: string) {
  // KeepAlive restarts the app after a crash but not after Quit Ward Menu (exit 0).
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array><string>${xml(executable)}</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
  <key>ProcessType</key><string>Interactive</string>
</dict></plist>
`;
}

if (import.meta.main) {
  const { home } = userDomain();
  const root = join(import.meta.dir, "..", "..");
  const built = join(root, "apps", "menubar", "src-tauri", "target", "release", "bundle", "macos", "Ward.app");
  const installed = join(home, "Applications", "Ward.app");

  // Tauri signs with APPLE_SIGNING_IDENTITY; without it the app is ad-hoc signed,
  // which macOS 27 menu bar managers cannot show or hide (see create-signing-identity.ts).
  const signed = hasSigningIdentity();
  if (!signed) console.warn(`No "${signingIdentity}" identity; Ward.app will be ad-hoc signed. Run bun run setup:signing first.`);
  const env = signed ? { ...process.env, APPLE_SIGNING_IDENTITY: signingIdentity } : process.env;
  const build = Bun.spawnSync([process.execPath, "run", "build"], { cwd: join(root, "apps", "menubar"), env, stdout: "inherit", stderr: "inherit" });
  if (build.exitCode !== 0) throw new Error("Ward.app did not build.");

  const plistPath = join(home, "Library", "LaunchAgents", `${label}.plist`);
  await installLaunchAgent(label, plistPath, menubarAgentPlist(join(installed, "Contents", "MacOS", "Ward")), async () => {
    // The previous copy has stopped, so it can be replaced.
    await rm(installed, { recursive: true, force: true });
    await cp(built, installed, { recursive: true, verbatimSymlinks: true });
  });
  console.log(`Installed ${installed} and ${label}; Ward is in the menu bar.`);
}
