import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";

export const xml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function userDomain() {
  const uid = process.getuid?.();
  if (!process.env.HOME || uid === undefined) throw new Error("macOS user environment is required.");
  return { home: process.env.HOME, domain: `gui/${uid}` };
}

/** Unload any previous copy of the agent, then write and load the new property list. */
export async function installLaunchAgent(label: string, plistPath: string, plist: string, beforeLoad?: () => Promise<void>) {
  const { domain } = userDomain();
  const target = `${domain}/${label}`;
  Bun.spawnSync(["launchctl", "bootout", target]);
  // bootout returns before the job is gone; bootstrapping too early fails with error 5.
  for (let i = 0; i < 50 && Bun.spawnSync(["launchctl", "print", target]).exitCode === 0; i++) await Bun.sleep(100);
  await beforeLoad?.();
  await mkdir(dirname(plistPath), { recursive: true });
  await Bun.write(plistPath, plist);
  const result = Bun.spawnSync(["launchctl", "bootstrap", domain, plistPath], { stderr: "pipe" });
  if (result.exitCode !== 0) throw new Error(new TextDecoder().decode(result.stderr).trim());
}
