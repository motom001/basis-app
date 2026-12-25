import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import type { Handler } from "./node.js";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
};

export interface SiteFilesOptions {
  /** The built page, e.g. the `dist` folder of Vite. */
  folder: string;
  /** Paths that are never a page and stay without an answer here; default `/api/`. */
  notPages?: readonly string[];
}

/**
 * The built page of an app: files as they are, every other path gets `index.html`, because the router in
 * the browser takes over there. Files below `/assets/` carry their hash in the name and are kept for a year.
 */
export function siteFiles(options: SiteFilesOptions): Handler {
  const root = resolve(options.folder);
  const notPages = options.notPages ?? ["/api/"];
  return async (request) => {
    if (request.method !== "GET" && request.method !== "HEAD") return null;
    let path: string;
    try {
      path = decodeURIComponent(new URL(request.url).pathname);
    } catch {
      return null;
    }
    if (path.includes("\0") || notPages.some((start) => path.startsWith(start))) return null;
    const file = join(root, path);
    const found =
      file.startsWith(root + sep) && (await stat(file).catch(() => null))?.isFile() === true;
    // A missing file of an older build is missing, not a page.
    if (!found && path.startsWith("/assets/")) return null;
    const target = found ? file : join(root, "index.html");
    return new Response(await readFile(target), {
      headers: {
        "content-type": TYPES[extname(target).toLowerCase()] ?? "application/octet-stream",
        "cache-control":
          found && path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
        "x-content-type-options": "nosniff",
      },
    });
  };
}
