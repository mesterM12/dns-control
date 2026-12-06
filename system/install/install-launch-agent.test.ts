import { expect, test } from "bun:test";
import { launchAgentPlist, programArguments } from "./install-launch-agent";

test("starts the server through mise so the pinned Bun is resolved at launch", () => {
  expect(programArguments("/ward/src/server.ts", "/home/.local/bin/mise", "/mise/installs/bun/1.4.4/bin/bun"))
    .toEqual(["/home/.local/bin/mise", "exec", "--", "bun", "/ward/src/server.ts"]);
});

test("falls back to the running Bun when mise is not installed", () => {
  expect(programArguments("/ward/src/server.ts", null, "/opt/bun/bin/bun")).toEqual(["/opt/bun/bin/bun", "/ward/src/server.ts"]);
});

test("writes a valid property list from the checkout path", () => {
  const plist = launchAgentPlist("/Users/a&b/ward", "/usr/local/bin/mise", "/unused/bun");
  expect(plist).toContain("<string>/usr/local/bin/mise</string><string>exec</string><string>--</string><string>bun</string><string>/Users/a&amp;b/ward/apps/server/src/server.ts</string>");
  expect(plist).toContain("<key>WorkingDirectory</key><string>/Users/a&amp;b/ward</string>");
  const lint = Bun.spawnSync(["/usr/bin/plutil", "-lint", "-"], { stdin: new TextEncoder().encode(plist), stdout: "pipe" });
  expect(lint.exitCode).toBe(0);
});
