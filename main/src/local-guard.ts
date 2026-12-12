import type { IncomingMessage } from "http";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function hostnameOf(value: string) {
  try {
    return new URL(value.includes("://") ? value : `http://${value}`).hostname;
  } catch {
    return "";
  }
}

/**
 * Only this app may call these endpoints. The Host check stops DNS
 * rebinding, the Origin check stops other websites open in a browser, and
 * requiring JSON makes browsers ask first (CORS), which this server never
 * allows.
 */
export function isTrusted(req: IncomingMessage) {
  if (!LOCAL_HOSTS.has(hostnameOf(req.headers.host ?? ""))) return false;
  const origin = req.headers.origin;
  if (origin && !LOCAL_HOSTS.has(hostnameOf(origin))) return false;
  if (
    req.method !== "GET" &&
    !String(req.headers["content-type"] ?? "").startsWith("application/json")
  ) {
    return false;
  }
  return true;
}
