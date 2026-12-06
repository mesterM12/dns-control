import { afterEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { conditionOf, getStatus, isStatus, modeOf, resolversLabel, setEncrypted, stateLabel, stopResolver, WardRequestError, type Status } from "../src";

const encrypted: Status = {
  enabled: true,
  activeService: "Wi-Fi",
  activeInterface: "en0",
  configuredResolvers: ["127.0.0.1", "::1"],
  dnscryptRunning: true,
  lastAction: null,
  lastError: null,
};
const automatic: Status = { ...encrypted, enabled: false, configuredResolvers: [] };

test("derives the mode and condition every client shows", () => {
  expect(modeOf(encrypted)).toBe("encrypted");
  expect(modeOf(automatic)).toBe("automatic");
  expect(modeOf({ ...automatic, configuredResolvers: ["9.9.9.9"] })).toBe("custom");
  expect(conditionOf({ ...encrypted, dnscryptRunning: false })).toBe("offline");
  expect(conditionOf({ ...encrypted, activeService: null })).toBe("unavailable");
  expect(stateLabel(encrypted)).toBe("Ward active");
  expect(stateLabel({ ...encrypted, dnscryptRunning: false })).toBe("Resolver offline");
  expect(resolversLabel(encrypted)).toBe("127.0.0.1 · ::1");
  expect(resolversLabel(automatic)).toBe("Network-provided (DHCP)");
});

const fixture = (name: string): unknown => JSON.parse(readFileSync(`${import.meta.dir}/../fixtures/${name}.json`, "utf8"));

test("matches the shared fixtures the Rust menu bar app also reads", () => {
  const expected = {
    encrypted: ["encrypted", "Ward active"],
    automatic: ["automatic", "Automatic"],
    custom: ["custom", "Custom configuration"],
    offline: ["offline", "Resolver offline"],
    "no-network": ["unavailable", "No network"],
  } as const;
  for (const [name, [condition, label]] of Object.entries(expected)) {
    const status = fixture(name);
    expect(isStatus(status)).toBe(true);
    expect(conditionOf(status as Status)).toBe(condition);
    expect(stateLabel(status as Status)).toBe(label);
  }
});

test("recognizes only well-formed status replies", () => {
  expect(isStatus(encrypted)).toBe(true);
  expect(isStatus({ ...encrypted, configuredResolvers: [1] })).toBe(false);
  expect(isStatus({ ...encrypted, lastError: undefined })).toBe(false);
  expect(isStatus("Forbidden")).toBe(false);
});

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function serve(handler: (url: string, init?: RequestInit) => Response) {
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return calls;
}

test("changes DNS through the service with a JSON body and no credentials", async () => {
  const calls = serve(() => Response.json(automatic));
  expect(await setEncrypted(false)).toEqual(automatic);
  expect(calls[0].url).toBe("http://127.0.0.1:43173/api/toggle");
  expect(calls[0].init?.method).toBe("POST");
  expect(calls[0].init?.body).toBe('{"enabled":false}');
  expect(calls[0].init?.headers).toEqual({ "Content-Type": "application/json" });
});

test("reports the service's own error for a refused change", async () => {
  serve(() => Response.json({ ...encrypted, lastError: "Resolver checks failed." }, { status: 500 }));
  const error = await setEncrypted(true).catch((caught) => caught);
  expect(error).toBeInstanceOf(WardRequestError);
  expect(error.message).toBe("Resolver checks failed.");
  expect(error.status.enabled).toBe(true);
});

test("explains an unreachable service", async () => {
  globalThis.fetch = (async () => {
    throw new TypeError("fetch failed");
  }) as unknown as typeof fetch;
  await expect(getStatus()).rejects.toThrow("Ward's local service is not running.");
});

test("stops the resolver with an empty POST", async () => {
  const calls = serve(() => Response.json({ ...automatic, dnscryptRunning: false }));
  await stopResolver();
  expect(calls[0].url).toBe("http://127.0.0.1:43173/api/stop-proxy");
  expect(calls[0].init?.method).toBe("POST");
});
