import { expect, test } from "bun:test";
import { menubarAgentPlist } from "./install-menubar";

test("starts Ward.app at login and restarts it only after a crash", () => {
  const plist = menubarAgentPlist("/Users/a&b/Applications/Ward.app/Contents/MacOS/Ward");
  expect(plist).toContain("<string>/Users/a&amp;b/Applications/Ward.app/Contents/MacOS/Ward</string>");
  expect(plist).toContain("<key>RunAtLoad</key><true/>");
  expect(plist).toContain("<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>");
  const lint = Bun.spawnSync(["/usr/bin/plutil", "-lint", "-"], { stdin: new TextEncoder().encode(plist), stdout: "pipe" });
  expect(lint.exitCode).toBe(0);
});
