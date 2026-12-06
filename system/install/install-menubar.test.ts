import { expect, test } from "bun:test";
import { installedApp, menubarAgentPlist } from "./install-menubar";

test("installs where macOS 27 tracks the menu bar item by bundle identifier", () => {
  expect(installedApp).toBe("/Applications/Ward.app");
});

test("opens Ward.app through LaunchServices once per login", () => {
  const plist = menubarAgentPlist("/Applications/W&rd.app");
  expect(plist).toContain("<array><string>/usr/bin/open</string><string>-a</string><string>/Applications/W&amp;rd.app</string></array>");
  expect(plist).toContain("<key>RunAtLoad</key><true/>");
  // launchd would only track `open`, which exits at once; Quit Ward Menu should stay quit.
  expect(plist).not.toContain("KeepAlive");
  const lint = Bun.spawnSync(["/usr/bin/plutil", "-lint", "-"], { stdin: new TextEncoder().encode(plist), stdout: "pipe" });
  expect(lint.exitCode).toBe(0);
});
