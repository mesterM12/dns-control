// Build build/Ward.app: Perry compiles src/main.ts (and @ward/api) to a native
// AppKit binary and bundle, copying assets/ into Resources. This script then
// adds what Perry's compile step does not: the app icon, menu-bar-only launch
// (LSUIElement) and an ad-hoc signature over the finished bundle.
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const build = join(root, "build");
const app = join(build, "Ward.app");
const plist = join(app, "Contents", "Info.plist");

function run(command: string[], cwd = root) {
  const result = Bun.spawnSync(command, { cwd, stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) {
    const output = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
    throw new Error(`${command[0]} failed:\n${output.trim().split("\n").slice(-15).join("\n")}`);
  }
}

await rm(build, { recursive: true, force: true });
await mkdir(build);
run([join(root, "node_modules", ".bin", "perry"), "compile", "src/main.ts", "-o", join(build, "Ward")]);

// App icon: an .iconset rendered from the 512 px source, compiled to .icns.
const work = await mkdtemp(join(tmpdir(), "ward-icon-"));
try {
  const iconset = join(work, "AppIcon.iconset");
  await mkdir(iconset);
  for (const size of [16, 32, 128, 256]) {
    run(["/usr/bin/sips", "-z", `${size}`, `${size}`, "icon/AppIcon.png", "--out", join(iconset, `icon_${size}x${size}.png`)]);
    run(["/usr/bin/sips", "-z", `${size * 2}`, `${size * 2}`, "icon/AppIcon.png", "--out", join(iconset, `icon_${size}x${size}@2x.png`)]);
  }
  run(["/usr/bin/iconutil", "-c", "icns", iconset, "-o", join(app, "Contents", "Resources", "AppIcon.icns")]);
} finally {
  await rm(work, { recursive: true, force: true });
}

const plistBuddy = (command: string) => run(["/usr/libexec/PlistBuddy", "-c", command, plist]);
plistBuddy("Add :CFBundleIconFile string AppIcon");
plistBuddy("Add :LSUIElement bool true");
plistBuddy("Add :LSMinimumSystemVersion string 13.0");
// Perry's default template asks for camera and microphone; Ward uses neither.
plistBuddy("Delete :NSCameraUsageDescription");
plistBuddy("Delete :NSMicrophoneUsageDescription");
await rm(join(build, "Ward"), { force: true });

run(["/usr/bin/codesign", "--force", "--sign", "-", "--timestamp=none", app]);
run(["/usr/bin/codesign", "--verify", "--strict", app]);
console.log(`Built ${app}`);
