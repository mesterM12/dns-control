import { expect, test } from "bun:test";
import { allowsChange, app } from "../src/server";

const post = (headers: Record<string, string>) =>
  new Request("http://127.0.0.1:43173/api/toggle", { method: "POST", headers: { host: "127.0.0.1:43173", ...headers }, body: "{}" });

test("accepts changes from local clients, which send no Origin", () => {
  expect(allowsChange(post({}))).toBe(true);
});

test("accepts changes from the panel itself", () => {
  expect(allowsChange(post({ origin: "http://127.0.0.1:43173" }))).toBe(true);
  expect(allowsChange(new Request("http://[::1]:43173/api/toggle", { method: "POST", headers: { host: "[::1]:43173", origin: "http://[::1]:43173" } }))).toBe(true);
});

test("refuses changes a different website triggers in the browser", async () => {
  expect(allowsChange(post({ origin: "https://example.com" }))).toBe(false);
  expect(allowsChange(post({ origin: "null" }))).toBe(false);
  // Refused before the helper could run.
  const response = await app(post({ origin: "https://example.com" }));
  expect(response.status).toBe(403);
});

test("rejects a malformed change before running the helper", async () => {
  const response = await app(post({}));
  expect(response.status).toBe(400);
});

test("ignores requests addressed to a non-loopback host name", async () => {
  const response = await app(new Request("http://evil.test/api/status", { headers: { host: "evil.test" } }));
  expect(response.status).toBe(404);
});
