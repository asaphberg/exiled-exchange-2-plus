import type { Server } from "http";
import { app, BrowserWindow, dialog, shell } from "electron";
import { isTrusted } from "../local-guard";
import fs from "fs/promises";
import { watch, type FSWatcher } from "fs";
import path from "path";
import type { ServerEvents } from "../server";

/**
 * Read-only access to Path of Building (PoE2) build files:
 *   GET /pob/list[?dir=...]          -> { dir, exists, files }
 *   GET /pob/file?path=...[&dir=...] -> build XML
 *   GET /pob/status                  -> { installed }
 *   POST /pob/open                   -> starts Path of Building
 *   POST /pob/pick-api-file          -> file dialog in PoB's folder, then
 *                                       { mtime, character } of the chosen file
 * Only .xml files inside the builds folder are served.
 */
export function registerPobBuilds(server: Server) {
  server.addListener("request", (req, res) => {
    if (!req.url?.startsWith("/pob/")) return;
    // PoB rewrites these files, always read them fresh
    res.setHeader("cache-control", "no-store");
    const url = new URL(req.url, "http://localhost");
    const customDir = url.searchParams.get("dir") || undefined;

    // actions: only from this app's own pages
    if (url.pathname === "/pob/open" || url.pathname === "/pob/pick-api-file") {
      if (req.method !== "POST" || !isTrusted(req)) {
        res.statusCode = 403;
        res.end();
        return;
      }
      const action = url.pathname === "/pob/open" ? openPob() : pickApiFile();
      action
        .then((body) => {
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(body));
        })
        .catch(() => {
          res.statusCode = 500;
          res.end();
        });
      return;
    }

    const handle = async () => {
      const dir = customDir ?? (await defaultBuildsDir());
      if (url.pathname === "/pob/list") {
        const files = await listBuildFiles(dir);
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify({ dir, exists: files !== null, files: files ?? [] }),
        );
        return;
      }
      if (url.pathname === "/pob/status") {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ installed: await exists(pobExe()) }));
        return;
      }
      if (url.pathname === "/pob/api-character") {
        // the last character PoB downloaded from the official API
        const file = path.join(pobInstallDir(), API_RESPONSE_FILE);
        try {
          const [text, stat] = await Promise.all([
            fs.readFile(file, "utf8"),
            fs.stat(file),
          ]);
          const body = JSON.parse(text) as { character?: unknown };
          if (!body.character) throw new Error("no character");
          res.setHeader("content-type", "application/json");
          res.end(
            JSON.stringify({ mtime: stat.mtimeMs, character: body.character }),
          );
        } catch {
          res.statusCode = 404;
          res.end();
        }
        return;
      }
      if (url.pathname === "/pob/gem-names") {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(await gemNames()));
        return;
      }
      if (url.pathname === "/pob/tree-ids") {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(await treeIds()));
        return;
      }
      if (url.pathname === "/pob/file") {
        const rel = url.searchParams.get("path") ?? "";
        const full = path.resolve(dir, rel);
        const inside =
          full.startsWith(path.resolve(dir) + path.sep) &&
          full.toLowerCase().endsWith(".xml");
        if (!inside) {
          res.statusCode = 403;
          res.end();
          return;
        }
        const text = await fs.readFile(full, "utf8");
        res.setHeader("content-type", "text/xml; charset=utf-8");
        res.end(text);
        return;
      }
      res.statusCode = 404;
      res.end();
    };

    handle().catch(() => {
      res.statusCode = 500;
      res.end();
    });
  });
}

/** Documents/Path of Building (PoE2)/Builds, or the folder set in PoB's settings. */
async function defaultBuildsDir(): Promise<string> {
  const userPath = path.join(
    app.getPath("documents"),
    "Path of Building (PoE2)",
  );
  try {
    const settings = await fs.readFile(
      path.join(userPath, "Settings.xml"),
      "utf8",
    );
    const custom = /buildPath="([^"]+)"/.exec(settings)?.[1];
    if (custom) return custom;
  } catch {}
  return path.join(userPath, "Builds");
}

async function listBuildFiles(
  dir: string,
): Promise<Array<{ path: string; name: string; mtime: number }> | null> {
  try {
    await fs.access(dir);
  } catch {
    return null;
  }
  const out: Array<{ path: string; name: string; mtime: number }> = [];
  async function walk(current: string, depth: number) {
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory() && depth < 3) {
        await walk(full, depth + 1);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".xml")) {
        const stat = await fs.stat(full);
        out.push({
          path: path.relative(dir, full),
          name: entry.name.replace(/\.xml$/i, ""),
          mtime: stat.mtimeMs,
        });
      }
    }
  }
  await walk(dir, 0);
  return out.sort((a, b) => b.mtime - a.mtime).slice(0, 200);
}

/**
 * Tells the clients when PoB saves a build, so the Build tab refreshes
 * without a click. Waits for the folder to exist (PoB creates it on first run).
 */
export function watchPobBuilds(events: ServerEvents) {
  let watcher: FSWatcher | undefined;
  let watchedDir = "";
  let timer: NodeJS.Timeout | undefined;

  const notify = (file: string | null) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      events.sendEventTo("broadcast", {
        name: "MAIN->CLIENT::pob-builds-changed",
        payload: { file },
      });
    }, 800);
  };

  const ensureWatching = async () => {
    const dir = await defaultBuildsDir();
    if (watcher && watchedDir === dir) return;
    try {
      await fs.access(dir);
    } catch {
      return;
    }
    watcher?.close();
    watcher = watch(dir, { recursive: true }, (_event, filename) => {
      const name = filename ? String(filename) : "";
      if (name.toLowerCase().endsWith(".xml")) notify(name);
    });
    watcher.on("error", () => {
      watcher?.close();
      watcher = undefined;
    });
    watchedDir = dir;
    notify(null);
  };

  // PoB rewrites the API response on every import: refresh without a save
  let apiWatcher: FSWatcher | undefined;
  const ensureApiWatching = async () => {
    if (apiWatcher) return;
    try {
      await fs.access(pobInstallDir());
    } catch {
      return;
    }
    apiWatcher = watch(pobInstallDir(), (_event, filename) => {
      if (String(filename ?? "") === API_RESPONSE_FILE) notify(API_EVENT_FILE);
    });
    apiWatcher.on("error", () => {
      apiWatcher?.close();
      apiWatcher = undefined;
    });
  };

  void ensureWatching();
  void ensureApiWatching();
  setInterval(() => {
    void ensureWatching();
    void ensureApiWatching();
  }, 15_000);
}

/** "file" value of pob-builds-changed when the API response changed. */
const API_EVENT_FILE = "::api-character";

/** PoB writes every official API response it downloads to this file. */
const API_RESPONSE_FILE = "poe_api_response.json";

/** Where the PoB2 installer puts the program (and its data files). */
function pobInstallDir() {
  return path.join(app.getPath("appData"), "Path of Building Community (PoE2)");
}

function pobExe() {
  return path.join(pobInstallDir(), "Path of Building-PoE2.exe");
}

async function exists(file: string) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

async function openPob() {
  if (!(await exists(pobExe()))) return { ok: false, error: "not-installed" };
  // openPath starts the program like a double click; "" means it worked
  const error = await shell.openPath(pobExe());
  return { ok: !error, error: error || undefined };
}

/** The user picks the API response file; the dialog starts in PoB's folder. */
async function pickApiFile() {
  const parent = BrowserWindow.getFocusedWindow();
  const options: Electron.OpenDialogOptions = {
    defaultPath: path.join(pobInstallDir(), API_RESPONSE_FILE),
    filters: [{ name: "JSON", extensions: ["json"] }],
    properties: ["openFile"],
  };
  const picked = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options);
  const file = picked.filePaths[0];
  if (picked.canceled || !file) return { canceled: true };
  try {
    const [text, stat] = await Promise.all([
      fs.readFile(file, "utf8"),
      fs.stat(file),
    ]);
    const body = JSON.parse(text) as { character?: unknown };
    if (!body.character) return { error: "no-character" };
    return { mtime: stat.mtimeMs, character: body.character };
  } catch {
    return { error: "no-character" };
  }
}

let gemNamesCache: Record<string, string> | undefined;
/**
 * Gem game ids ("SupportGemPrimalArmamentTwo", last path segment) -> display
 * name ("Elemental Armament II"), from PoB2's Data/Gems.lua.
 */
async function gemNames(): Promise<Record<string, string>> {
  if (gemNamesCache) return gemNamesCache;
  const out: Record<string, string> = {};
  try {
    const lua = await fs.readFile(
      path.join(pobInstallDir(), "Data", "Gems.lua"),
      "utf8",
    );
    const re = /name = "([^"]+)",\s+gameId = "([^"]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(lua))) {
      const id = m[2].split("/").pop()!;
      if (!(id in out)) out[id] = m[1];
    }
    gemNamesCache = out;
  } catch {}
  return out;
}

let treeIdsCache:
  | { ids: Record<string, number>; names: Record<string, string> }
  | undefined;
/**
 * Passive tree lookups from PoB2's TreeData: internal ids ("attack_speed25")
 * -> node hash, and node hash -> name (newest tree wins).
 */
async function treeIds() {
  if (treeIdsCache) return treeIdsCache;
  const ids: Record<string, number> = {};
  const names: Record<string, string> = {};
  try {
    const treeDir = path.join(pobInstallDir(), "TreeData");
    const versions = (await fs.readdir(treeDir, { withFileTypes: true }))
      .filter((e) => e.isDirectory() && /^\d+_\d+$/.test(e.name))
      .map((e) => e.name)
      .sort((a, b) => {
        const [a1, a2] = a.split("_").map(Number);
        const [b1, b2] = b.split("_").map(Number);
        return a1 - b1 || a2 - b2;
      });
    for (const version of versions) {
      let lua: string;
      try {
        lua = await fs.readFile(
          path.join(treeDir, version, "tree.lua"),
          "utf8",
        );
      } catch {
        continue;
      }
      // one chunk per node: "[12345]={ ... }"
      for (const chunk of lua.split(/\r?\n\s*\[\d+\]=\{\r?\n/)) {
        const skill = /\n\s*skill=(\d+),/.exec(chunk);
        if (!skill) continue;
        const hash = Number(skill[1]);
        const name = /\n\s*name="([^"]*)",/.exec(chunk);
        if (name) names[hash] = name[1];
        const stringId = /\n\s*stringId="([^"\s]+)"/.exec(chunk);
        if (stringId) ids[stringId[1]] = hash;
      }
    }
    treeIdsCache = { ids, names };
  } catch {}
  return { ids, names };
}
