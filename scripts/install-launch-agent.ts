import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const label = "com.local.dns-control";
const xml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// Launch through mise when it is available: a versioned Bun path (what
// process.execPath reports) disappears when mise prunes that version, while
// `mise exec` resolves the Bun pinned in the checkout's mise.toml at each start.
export function programArguments(server: string, mise: string | null, bun: string) {
  return mise ? [mise, "exec", "--", "bun", server] : [bun, server];
}

export function launchAgentPlist(root: string, mise: string | null, bun: string) {
  const logs = join(root, "logs");
  const program = programArguments(join(root, "src", "server.ts"), mise, bun);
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
  const home = process.env.HOME;
  const uid = process.getuid?.();
  if (!home || uid === undefined) throw new Error("macOS user environment is required.");

  const root = join(import.meta.dir, "..");
  const launchAgents = join(home, "Library", "LaunchAgents");
  const plistPath = join(launchAgents, `${label}.plist`);

  await mkdir(launchAgents, { recursive: true });
  await mkdir(join(root, "logs"), { recursive: true });
  await Bun.write(plistPath, launchAgentPlist(root, Bun.which("mise"), process.execPath));

  const target = `gui/${uid}/${label}`;
  Bun.spawnSync(["launchctl", "bootout", target]);
  // bootout returns before the job is gone; bootstrapping too early fails with error 5.
  for (let i = 0; i < 50 && Bun.spawnSync(["launchctl", "print", target]).exitCode === 0; i++) await Bun.sleep(100);
  const result = Bun.spawnSync(["launchctl", "bootstrap", `gui/${uid}`, plistPath]);
  if (result.exitCode !== 0) throw new Error(new TextDecoder().decode(result.stderr).trim());

  console.log(`Installed ${label}.`);
}
