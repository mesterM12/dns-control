// Every change goes through Ward's local service, the same backend the panel
// and menu bar app use, so it records the last action and error for all of them.
export {
  controlPageUrl,
  getStatus,
  setEncrypted as setEnabled,
  type Status as DnsStatus,
} from "@ward/api";
