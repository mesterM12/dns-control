import { expect, test } from "bun:test";
import type { Status } from "@ward/api/status";
import { menuEntries, tooltip, trayIcon, type MenuEntry, type MenuState } from "../src/menu-model";
import { curlArguments, parseReply } from "../src/transport";

const encrypted: Status = {
  enabled: true,
  activeService: "Wi-Fi",
  activeInterface: "en0",
  configuredResolvers: ["127.0.0.1", "::1"],
  dnscryptRunning: true,
  lastAction: "Enabled DNS proxy on Wi-Fi",
  lastError: null,
};
const automatic: Status = { ...encrypted, enabled: false, configuredResolvers: [] };
const state = (status: Status | null, extra: Partial<MenuState> = {}): MenuState => ({ status, problem: null, busy: null, ...extra });
const titles = (entries: MenuEntry[]) => entries.map((entry) => (entry.kind === "separator" ? "—" : entry.kind === "info" ? `[${entry.title}]` : entry.title));

test("lights the sigil only while encrypted DNS is selected and running", () => {
  expect(trayIcon(state(encrypted))).toBe("active");
  expect(trayIcon(state(automatic))).toBe("automatic");
  expect(trayIcon(state({ ...encrypted, dnscryptRunning: false }))).toBe("attention");
  expect(trayIcon(state({ ...automatic, activeService: null }))).toBe("attention");
  expect(trayIcon(state(null))).toBe("attention");
  expect(trayIcon(state(encrypted, { problem: "Refused" }))).toBe("attention");
});

test("shows encrypted status with the switch to automatic and a stop action", () => {
  expect(titles(menuEntries(state(encrypted)))).toEqual([
    "[Encrypted DNS — Ward active]",
    "[Wi-Fi · en0]",
    "[DNS: 127.0.0.1 · ::1]",
    "[Resolver: Running]",
    "—",
    "Use Automatic DNS",
    "Stop Resolver…",
    "—",
    "Open Ward Panel",
    "Refresh",
    "—",
    "Quit Ward Menu",
  ]);
});

test("offers encrypted DNS from automatic mode, and no stop once the resolver is stopped", () => {
  const entries = titles(menuEntries(state({ ...automatic, dnscryptRunning: false })));
  expect(entries[0]).toBe("[Automatic DNS]");
  expect(entries).toContain("Turn On Encrypted DNS");
  expect(entries).toContain("[DNS: Network-provided (DHCP)]");
  expect(entries).not.toContain("Stop Resolver…");
});

test("replaces actions with progress while a change runs", () => {
  const entries = titles(menuEntries(state(encrypted, { busy: "Restoring automatic DNS…" })));
  expect(entries).toContain("[Restoring automatic DNS…]");
  expect(entries).not.toContain("Use Automatic DNS");
  expect(tooltip(state(encrypted, { busy: "Restoring automatic DNS…" }))).toBe("Ward: Restoring automatic DNS…");
});

test("names an offline resolver in the headline", () => {
  expect(titles(menuEntries(state({ ...encrypted, dnscryptRunning: false })))[0]).toBe("[Encrypted DNS — Resolver offline]");
});

test("surfaces the service's last error", () => {
  expect(titles(menuEntries(state({ ...encrypted, lastError: "Resolver checks failed." })))).toContain("[⚠ Resolver checks failed.]");
});

test("explains a stopped service instead of offering changes", () => {
  const entries = titles(menuEntries(state(null)));
  expect(entries.slice(0, 2)).toEqual(["[Ward's local service is not running]", "[Start it with: bun run install:agent]"]);
  expect(entries).not.toContain("Use Automatic DNS");
  expect(entries).toContain("Quit Ward Menu");
});

test("needs a network before offering a change", () => {
  const entries = titles(menuEntries(state({ ...automatic, activeService: null, activeInterface: null })));
  expect(entries[0]).toBe("[Not connected]");
  expect(entries).toContain("[Connect to a network to change DNS]");
});

test("reads curl's body and appended status code", () => {
  expect(parseReply(`${JSON.stringify(encrypted)}\n200`)).toEqual({ ok: true, status: encrypted });
  expect(parseReply(`${JSON.stringify({ ...encrypted, lastError: "x" })}\n500`)?.ok).toBe(false);
  expect(parseReply("Forbidden\n403")).toBeNull();
  expect(parseReply("")).toBeNull();
});

test("sends changes as JSON without credentials or an Origin header", () => {
  const args = curlArguments("/api/toggle", "POST", '{"enabled":true}');
  expect(args).toContain("--data");
  expect(args).toContain("Content-Type: application/json");
  expect(args.join(" ")).not.toMatch(/origin|authorization|--user/i);
  expect(args.at(-1)).toBe("http://127.0.0.1:43173/api/toggle");
  expect(curlArguments("/api/status", "GET", null)).not.toContain("--data");
});
