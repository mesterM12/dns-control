// What the menu bar shows for a given state. Pure: the Perry entry point
// renders these entries and runs their commands, and Bun tests them.
import { conditionOf, modeOf, modeTitle, resolversLabel, stateLabel, type Status } from "@ward/api/status";

export type TrayIcon = "active" | "automatic" | "attention";
export type Command = "toggle" | "stop" | "open" | "refresh" | "quit";
export type MenuEntry =
  | { kind: "info"; title: string }
  | { kind: "action"; title: string; command: Command; shortcut: string }
  | { kind: "separator" };

export type MenuState = {
  /** The last status the service reported, if it has answered at all. */
  status: Status | null;
  /** Why the last request failed: the service is down or a change was refused. */
  problem: string | null;
  /** A change in progress, described for the menu. */
  busy: string | null;
};

export function trayIcon(state: MenuState): TrayIcon {
  const status = state.status;
  if (!status || state.problem) return "attention";
  const condition = conditionOf(status);
  if (condition === "offline" || condition === "unavailable") return "attention";
  return condition === "encrypted" ? "active" : "automatic";
}

export function tooltip(state: MenuState): string {
  if (state.busy) return `Ward: ${state.busy}`;
  if (!state.status) return "Ward: service not running";
  const status = state.status;
  return `Ward: ${modeTitle[modeOf(status)]} · ${stateLabel(status)}`;
}

const info = (title: string): MenuEntry => ({ kind: "info", title });
const action = (title: string, command: Command, shortcut = ""): MenuEntry => ({ kind: "action", title, command, shortcut });
const separator: MenuEntry = { kind: "separator" };

function headline(status: Status): string {
  const condition = conditionOf(status);
  if (condition === "unavailable") return "Not connected";
  const title = modeTitle[modeOf(status)];
  // "Ward active" and "Resolver offline" add to the title; "Automatic" would repeat it.
  return condition === "encrypted" || condition === "offline" ? `${title} — ${stateLabel(status)}` : title;
}

export function menuEntries(state: MenuState): MenuEntry[] {
  const footer = [separator, action("Open Ward Panel", "open", "cmd+o"), action("Refresh", "refresh", "cmd+r"), separator, action("Quit Ward Menu", "quit", "cmd+q")];
  const status = state.status;
  if (!status) {
    return [
      info("Ward's local service is not running"),
      info("Start it with: bun run install:agent"),
      ...footer,
    ];
  }

  const entries: MenuEntry[] = [info(headline(status))];
  if (status.activeService) {
    entries.push(info(`${status.activeService}${status.activeInterface ? ` · ${status.activeInterface}` : ""}`));
    entries.push(info(`DNS: ${resolversLabel(status)}`));
  }
  entries.push(info(`Resolver: ${status.dnscryptRunning ? "Running" : "Stopped"}`));
  const problem = state.problem ?? status.lastError;
  if (problem) entries.push(info(`⚠ ${problem}`));

  entries.push(separator);
  if (state.busy) {
    entries.push(info(state.busy));
  } else if (status.activeService) {
    entries.push(action(status.enabled ? "Use Automatic DNS" : "Turn On Encrypted DNS", "toggle", "cmd+e"));
    if (status.dnscryptRunning) entries.push(action("Stop Resolver…", "stop"));
  } else {
    entries.push(info("Connect to a network to change DNS"));
  }
  return [...entries, ...footer];
}
