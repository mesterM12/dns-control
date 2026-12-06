// HTTP to Ward's local service through /usr/bin/curl.
//
// Perry 0.5.1665 compiles fetch and node:http, but inside a perry/ui app a
// fetch never settles and node:http fails with ENOTSUP. An asynchronous
// child process works and keeps the menu responsive. Swap this module for
// fetch once Perry's UI event loop drives network I/O.
import { execFile } from "node:child_process";
import { controlPageUrl, isStatus, type Status } from "@ward/api/status";

export type Reply = { ok: boolean; status: Status };

export function parseReply(output: string): Reply | null {
  const split = output.lastIndexOf("\n");
  if (split < 0) return null;
  const code = Number(output.slice(split + 1).trim());
  let body: unknown;
  try {
    body = JSON.parse(output.slice(0, split));
  } catch {
    return null;
  }
  return isStatus(body) ? { ok: code >= 200 && code < 300, status: body } : null;
}

export function curlArguments(path: string, method: "GET" | "POST", body: string | null): string[] {
  // GET is quick; a change waits for the helper's resolver checks (up to 30 s).
  const args = ["--silent", "--show-error", "--max-time", method === "GET" ? "8" : "60", "--request", method, "--write-out", "\n%{http_code}"];
  if (body !== null) args.push("--header", "Content-Type: application/json", "--data", body);
  args.push(`${controlPageUrl}${path}`);
  return args;
}

export function request(path: string, method: "GET" | "POST", body: string | null, done: (reply: Reply | null) => void) {
  execFile("/usr/bin/curl", curlArguments(path, method, body), (error, stdout) => {
    done(error ? null : parseReply(String(stdout)));
  });
}

export function openPanel() {
  execFile("/usr/bin/open", [controlPageUrl], () => {});
}
