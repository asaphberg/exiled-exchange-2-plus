import { app, safeStorage } from "electron";
import fs from "fs/promises";
import path from "path";

export type AiProvider = "anthropic" | "openai" | "google";
export const AI_PROVIDERS: AiProvider[] = ["anthropic", "openai", "google"];

/**
 * API keys for the AI analysis, kept only in the main process.
 * They are encrypted with the operating system's user key (DPAPI on Windows,
 * Keychain on macOS) through Electron's safeStorage, in a file of their own:
 * never in config.json, never sent to the renderer, never logged.
 */
function keysFile() {
  return path.join(app.getPath("userData"), "apt-data", "ai-keys.json");
}

async function readAll(): Promise<Partial<Record<AiProvider, string>>> {
  try {
    const parsed = JSON.parse(await fs.readFile(keysFile(), "utf8")) as Record<
      string,
      unknown
    >;
    const out: Partial<Record<AiProvider, string>> = {};
    for (const provider of AI_PROVIDERS) {
      const value = parsed[provider];
      if (typeof value === "string" && value) out[provider] = value;
    }
    return out;
  } catch {
    return {};
  }
}

async function writeAll(keys: Partial<Record<AiProvider, string>>) {
  await fs.mkdir(path.dirname(keysFile()), { recursive: true });
  await fs.writeFile(keysFile(), JSON.stringify(keys), { mode: 0o600 });
}

export function encryptionAvailable() {
  return safeStorage.isEncryptionAvailable();
}

export async function saveKey(provider: AiProvider, key: string) {
  // refuse rather than ever writing the key in plain text
  if (!encryptionAvailable()) throw new Error("encryption-unavailable");
  const keys = await readAll();
  keys[provider] = safeStorage.encryptString(key).toString("base64");
  await writeAll(keys);
}

export async function deleteKey(provider: AiProvider) {
  const keys = await readAll();
  await writeAll(
    Object.fromEntries(
      Object.entries(keys).filter(([name]) => name !== provider),
    ),
  );
}

export async function readKey(provider: AiProvider): Promise<string | null> {
  const stored = (await readAll())[provider];
  if (!stored || !encryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(Buffer.from(stored, "base64"));
  } catch {
    return null;
  }
}

export async function keyStatus(): Promise<Record<AiProvider, boolean>> {
  const keys = await readAll();
  return {
    anthropic: Boolean(keys.anthropic),
    openai: Boolean(keys.openai),
    google: Boolean(keys.google),
  };
}
