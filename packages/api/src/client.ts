import { controlPageUrl, isStatus, routes, type Status } from "./status";

/** A change the service refused or could not apply; `status` is the state it reported. */
export class WardRequestError extends Error {
  constructor(
    message: string,
    readonly status?: Status,
  ) {
    super(message);
    this.name = "WardRequestError";
  }
}

async function request(path: string, init: RequestInit, baseUrl: string): Promise<Status> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, { cache: "no-store", ...init });
  } catch {
    throw new WardRequestError("Ward's local service is not running.");
  }
  const body: unknown = await response.json().catch(() => undefined);
  const status = isStatus(body) ? body : undefined;
  if (!response.ok || !status) {
    throw new WardRequestError(status?.lastError ?? `Ward returned ${response.status}.`, status);
  }
  return status;
}

export function getStatus(baseUrl = controlPageUrl): Promise<Status> {
  return request(routes.status, {}, baseUrl);
}

/** Select local encrypted DNS (`true`) or automatic DNS (`false`) through the service. */
export function setEncrypted(enabled: boolean, baseUrl = controlPageUrl): Promise<Status> {
  return request(
    routes.toggle,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }) },
    baseUrl,
  );
}

/** Restore automatic DNS and stop the dedicated resolver. */
export function stopResolver(baseUrl = controlPageUrl): Promise<Status> {
  return request(routes.stopResolver, { method: "POST" }, baseUrl);
}
