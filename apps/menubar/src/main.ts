// Ward's menu bar app: a native AppKit status item compiled by Perry. It is a
// thin client of the local control service, like the panel and the extension.
import {
  alert,
  alertWithButtons,
  App,
  appSetActivationPolicy,
  appSetTimer,
  menuAddItemWithShortcut,
  menuAddSeparator,
  menuAddStandardAction,
  menuClear,
  menuCreate,
  Text,
  trayAttachMenu,
  trayCreate,
  traySetIcon,
  traySetTooltip,
} from "perry/ui";
import { dirname, join } from "node:path";
import { routes } from "@ward/api/status";
import { menuEntries, tooltip, trayIcon, type Command, type MenuState } from "./menu-model";
import { openPanel, request } from "./transport";

const icons = join(dirname(process.execPath), "..", "Resources", "assets", "tray");
const iconPath = (name: string) => join(icons, `${name}.png`);
const state: MenuState = { status: null, problem: null, busy: null };

appSetActivationPolicy("accessory");
const tray = trayCreate(iconPath("attention"));
const menu = menuCreate();
trayAttachMenu(tray, menu);

let shownIcon = "";
function render() {
  const icon = trayIcon(state);
  if (icon !== shownIcon) {
    traySetIcon(tray, iconPath(icon));
    shownIcon = icon;
  }
  traySetTooltip(tray, tooltip(state));
  menuClear(menu);
  for (const entry of menuEntries(state)) {
    if (entry.kind === "separator") menuAddSeparator(menu);
    // No responder implements this selector, so AppKit shows the row disabled.
    // Perry 0.5.1665 declares (menu, action, title, shortcut) but its macOS
    // backend reads (menu, title, action, shortcut); pass the title second.
    else if (entry.kind === "info") menuAddStandardAction(menu, entry.title, "wardInformation:", "");
    else {
      const command = entry.command;
      menuAddItemWithShortcut(menu, entry.title, entry.shortcut, () => run(command));
    }
  }
}

function refresh() {
  if (state.busy) return;
  request(routes.status, "GET", null, (reply) => {
    if (state.busy) return;
    state.status = reply ? reply.status : null;
    state.problem = null;
    render();
  });
}

function change(path: string, body: string | null, description: string, failure: string) {
  state.busy = description;
  state.problem = null;
  render();
  request(path, "POST", body, (reply) => {
    state.busy = null;
    if (reply) state.status = reply.status;
    if (!reply || !reply.ok) {
      state.problem = reply?.status.lastError ?? "Ward could not confirm the change.";
      alert(failure, state.problem);
    }
    render();
    if (!reply) refresh();
  });
}

function run(command: Command) {
  const status = state.status;
  if (command === "open") return openPanel();
  if (command === "refresh") return refresh();
  if (command === "quit") process.exit(0);
  if (!status || state.busy) return;
  if (command === "toggle") {
    const enabled = !status.enabled;
    change(
      routes.toggle,
      JSON.stringify({ enabled }),
      enabled ? "Turning on encrypted DNS…" : "Restoring automatic DNS…",
      "Could not change DNS settings",
    );
  } else if (command === "stop") {
    alertWithButtons(
      "Stop the local resolver?",
      `Ward restores automatic DNS${status.activeService ? ` on ${status.activeService}` : ""}, then stops its resolver. Turn on encrypted DNS again to restart it.`,
      ["Cancel", "Stop Resolver"],
      (index) => {
        if (index === 1) change(routes.stopResolver, null, "Stopping the resolver…", "Could not stop the resolver");
      },
    );
  }
}

render();
refresh();
appSetTimer(10_000, refresh);
// An accessory app shows no window; App() starts the AppKit event loop.
App({ title: "Ward", width: 1, height: 1, body: Text("") });
