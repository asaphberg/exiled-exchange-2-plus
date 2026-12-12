import { Host } from "@/web/background/IPC";

/**
 * Build sites PoB2 itself imports from: link pattern -> raw code URL
 * (without https://, fetched through the app proxy).
 */
const BUILD_SITES: Array<{ match: RegExp; raw: (id: string) => string }> = [
  { match: /pobb\.in\/([\w-]+)/, raw: (id) => `pobb.in/pob/${id}` },
  {
    match: /poe2?\.ninja\/(?:poe2\/)?pob\/([\w-]+)/,
    raw: (id) => `poe.ninja/poe2/pob/raw/${id}`,
  },
  {
    match: /maxroll\.gg\/poe2\/pob\/([\w-]+)/,
    raw: (id) => `maxroll.gg/poe2/api/pob/${id}`,
  },
  { match: /pob\.codes\/b\/([\w-]+)/, raw: (id) => `api.pob.codes/${id}/raw` },
  { match: /poe2db\.tw\/pob\/([\w-]+)/, raw: (id) => `poe2db.tw/pob/${id}/raw` },
];

export function buildSiteRawUrl(input: string): string | undefined {
  for (const site of BUILD_SITES) {
    const m = site.match.exec(input);
    if (m) return site.raw(m[1]);
  }
  return undefined;
}

function base64UrlToBytes(code: string): Uint8Array {
  const b64 = code
    .trim()
    .replace(/\s+/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** PoB export code (base64url of zlib-deflated XML) -> XML text. */
export async function decodePobCode(code: string): Promise<string> {
  const bytes = base64UrlToBytes(code);
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));
  return await new Response(stream).text();
}

/**
 * Accepts a PoB code, a link to a build site, or raw XML,
 * and returns the build XML.
 */
export async function resolvePobInput(input: string): Promise<string> {
  const text = input.trim();
  if (!text) throw new Error("empty");
  if (text.startsWith("<")) return text;

  const rawUrl = /^https?:\/\//i.test(text) ? buildSiteRawUrl(text) : undefined;
  if (/^https?:\/\//i.test(text) && !rawUrl) {
    throw new Error("unsupported-link");
  }
  if (rawUrl) {
    const response = await Host.proxy(rawUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.text()).trim();
    return body.startsWith("<") ? body : await decodePobCode(body);
  }
  return await decodePobCode(text);
}
