import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { installLaunchAgent, userDomain, xml } from "./launchd";

const label = "com.local.dns-control";

// Launch through mise when it is available: a versioned Bun path (what
// process.execPath reports) disappears when mise prunes that version, while
// `mise exec` resolves the Bun pinned in the checkout's mise.toml at each start.
export function programArguments(server: string, mise: string | null, bun: string) {
  return mise ? [mise, "exec", "--", "bun", server] : [bun, server];
}

export function launchAgentPlist(root: string, mise: string | null, bun: string) {
  const logs = join(root, "logs");
  const program = programArguments(join(root, "apps", "server", "src", "server.ts"), mise, bun);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array>${program.map((value) => `<string>${xml(value)}</string>`).join("")}</array>
  <key>WorkingDirectory</key><string>${xml(root)}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>${xml(join(logs, "launchd.out.log"))}</string>
  <key>StandardErrorPath</key><string>${xml(join(logs, "launchd.err.log"))}</string>
</dict></plist>
`;
}

if (import.meta.main) {
  const { home } = userDomain();
  const root = join(import.meta.dir, "..", "..");
  await mkdir(join(root, "logs"), { recursive: true });
  const plistPath = join(home, "Library", "LaunchAgents", `${label}.plist`);
  await installLaunchAgent(label, plistPath, launchAgentPlist(root, Bun.which("mise"), process.execPath));
  console.log(`Installed ${label}.`);
}
