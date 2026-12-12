import { spawn } from "child_process";
import { app } from "electron";
import fs from "fs/promises";
import path from "path";

/**
 * Turns a build guide page into Markdown with crawl4ai
 * (https://github.com/unclecode/crawl4ai), the same way it was done by hand:
 * a headless browser renders the page, scrolls it all, and crawl4ai writes
 * the Markdown. crawl4ai runs from the Python installed on this PC.
 */

// The URL arrives as an argument, never inside the code.
const CRAWL_SCRIPT = String.raw`
import asyncio, json, sys
from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig, CacheMode
from crawl4ai.markdown_generation_strategy import DefaultMarkdownGenerator

URL = sys.argv[1]

async def main():
    browser = BrowserConfig(headless=True, verbose=False,
        user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")
    run = CrawlerRunConfig(
        cache_mode=CacheMode.BYPASS,
        wait_until="domcontentloaded",
        page_timeout=90000,
        delay_before_return_html=8.0,
        scan_full_page=True,
        scroll_delay=0.4,
        remove_overlay_elements=True,
        excluded_tags=["nav", "footer", "script", "style"],
        markdown_generator=DefaultMarkdownGenerator(),
        verbose=False,
    )
    async with AsyncWebCrawler(config=browser) as c:
        r = await c.arun(URL, config=run)
        md = r.markdown.raw_markdown if r.markdown else ""
        title = (r.metadata or {}).get("title") or ""
        out = {"ok": bool(r.success), "status": r.status_code,
               "error": r.error_message or "", "title": title, "markdown": md}
        sys.stdout.write("\n@@EE2@@" + json.dumps(out) + "\n")
        sys.stdout.flush()

asyncio.run(main())
`;

const TIMEOUT_MS = 180_000;
const MAX_OUTPUT = 20 * 1024 * 1024;

type PythonCommand = [string, ...string[]];
let python: PythonCommand | null | undefined;

async function run(
  cmd: PythonCommand,
  args: string[],
  opts: { input?: string; timeout: number },
) {
  return await new Promise<{ code: number | null; stdout: string; stderr: string }>(
    (resolve, reject) => {
      const child = spawn(cmd[0], [...cmd.slice(1), ...args], {
        windowsHide: true,
        env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" },
      });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error("timeout"));
      }, opts.timeout);
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (d: string) => {
        stdout += d;
        if (stdout.length > MAX_OUTPUT) child.kill();
      });
      child.stderr.on("data", (d: string) => {
        stderr = (stderr + d).slice(-4000);
      });
      child.on("error", (e) => {
        clearTimeout(timer);
        reject(e);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ code, stdout, stderr });
      });
      child.stdin.end(opts.input ?? "");
    },
  );
}

/** First Python on this PC that can import crawl4ai. */
async function findPython(): Promise<PythonCommand | null> {
  if (python !== undefined) return python;
  const candidates: PythonCommand[] =
    process.platform === "win32"
      ? [["py", "-3"], ["python"], ["python3"]]
      : [["python3"], ["python"]];
  for (const cmd of candidates) {
    try {
      const res = await run(cmd, ["-I", "-c", "import crawl4ai"], {
        timeout: 30_000,
      });
      if (res.code === 0) return (python = cmd);
    } catch {}
  }
  // not cached: the user may install it and try again
  return null;
}

export interface GuidePage {
  markdown: string;
  title: string;
  file: string;
}

function slug(url: URL) {
  const last = url.pathname.split("/").filter(Boolean).pop() ?? url.hostname;
  return last.replace(/[^a-z0-9-]+/gi, "-").slice(0, 80) || "guide";
}

/** Where generated pages are kept, one .md per guide. */
export function guidePagesDir() {
  return path.join(app.getPath("userData"), "apt-data", "guide-pages");
}

export async function crawlGuidePage(rawUrl: string): Promise<GuidePage> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("bad-url");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("bad-url");
  }

  const cmd = await findPython();
  if (!cmd) throw new Error("no-crawl4ai");

  const res = await run(cmd, ["-I", "-", url.href], {
    input: CRAWL_SCRIPT,
    timeout: TIMEOUT_MS,
  });
  const marker = res.stdout.lastIndexOf("@@EE2@@");
  if (marker === -1) {
    throw new Error(res.stderr.trim().split("\n").pop() || "crawl-failed");
  }
  const out = JSON.parse(res.stdout.slice(marker + 7).trim()) as {
    ok: boolean;
    status?: number;
    error?: string;
    title?: string;
    markdown?: string;
  };
  if (!out.ok || !out.markdown) {
    throw new Error(out.error || `HTTP ${out.status ?? "?"}`);
  }

  // keep the generated file, as running crawl4ai by hand did
  const dir = guidePagesDir();
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${slug(url)}.md`);
  await fs.writeFile(file, out.markdown, "utf8");

  return { markdown: out.markdown, title: out.title ?? "", file };
}
