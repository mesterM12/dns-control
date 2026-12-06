// The contract every Ward client shares with the local control service.
// Pure data and functions only, so the panel bundles it without Node
// built-ins. The Rust menu bar app (apps/menubar) mirrors `Status` and the
// labels; both test suites read ../fixtures so the two copies stay in step.

export const controlPort = 43173;
export const controlPageUrl = `http://127.0.0.1:${controlPort}`;

export const routes = {
  status: "/api/status",
  toggle: "/api/toggle",
  stopResolver: "/api/stop-proxy",
} as const;

export type Status = {
  /** Local encrypted DNS (127.0.0.1 and ::1) is selected on the active service. */
  enabled: boolean;
  activeService: string | null;
  activeInterface: string | null;
  configuredResolvers: string[];
  dnscryptRunning: boolean;
  lastAction: string | null;
  lastError: string | null;
};

export type ToggleRequest = { enabled: boolean };

export type Mode = "encrypted" | "automatic" | "custom";

/** What every client shows: the selected mode, adjusted for the network and resolver. */
export type Condition = Mode | "unavailable" | "offline";

export function modeOf(status: Status): Mode {
  if (status.enabled) return "encrypted";
  return status.configuredResolvers.length ? "custom" : "automatic";
}

export function conditionOf(status: Status): Condition {
  if (!status.activeService) return "unavailable";
  if (status.enabled && !status.dnscryptRunning) return "offline";
  return modeOf(status);
}

export const modeTitle: Record<Mode, string> = {
  encrypted: "Encrypted DNS",
  automatic: "Automatic DNS",
  custom: "Custom DNS",
};

export function stateLabel(status: Status): string {
  switch (conditionOf(status)) {
    case "unavailable":
      return "No network";
    case "offline":
      return "Resolver offline";
    case "encrypted":
      return "Ward active";
    case "automatic":
      return "Automatic";
    case "custom":
      return "Custom configuration";
  }
}

export function resolversLabel(status: Status): string {
  return status.configuredResolvers.join(" · ") || "Network-provided (DHCP)";
}

export function isStatus(value: unknown): value is Status {
  if (!value || typeof value !== "object") return false;
  const status = value as Record<string, unknown>;
  const nullableString = (key: string) => status[key] === null || typeof status[key] === "string";
  return (
    typeof status.enabled === "boolean" &&
    typeof status.dnscryptRunning === "boolean" &&
    Array.isArray(status.configuredResolvers) &&
    status.configuredResolvers.every((entry) => typeof entry === "string") &&
    ["activeService", "activeInterface", "lastAction", "lastError"].every(nullableString)
  );
}
