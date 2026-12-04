// The page's files (the React build): read from web/dist on disk when run from source, or from the copies embedded in
// the binary.
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { extname, join, posix, sep } from "node:path";

// os.path.basename: "js/" has the empty name, so it falls back to the page like any path without a dot.
const pyBasename = (p: string) => p.slice(p.lastIndexOf("/") + 1);

export interface StaticFiles {
  /** The file's bytes for a path's `rel` (no leading slash), applying the original server's rules, or null for 404. */
  resolve(rel: string): { data: Uint8Array; name: string } | null;
  read(rel: string): string | null;
}

/** The embedded build sets this before main runs: path under web/dist -> file path inside the executable. */
declare global {
  var __RELYK_EMBED: Record<string, string> | undefined;
}

export const isFile = (p: string) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};

export function diskFiles(root: string): StaticFiles {
  return {
    resolve(relIn) {
      const rel = relIn || "index.html";
      let full: string | null = join(root, rel);
      let real: string | null = null;
      try {
        real = realpathSync(full);
      } catch {
        // realpath of a missing file is the joined path itself in the original server; it then fails isfile
      }
      const base = existsSync(root) ? realpathSync(root) : root;
      if (real === null || !real.startsWith(base + sep) || !isFile(real)) {
        full = pyBasename(rel).includes(".") ? null : join(root, "index.html");
      } else full = real;
      if (!full || !isFile(full)) return null;
      return { data: readFileSync(full), name: full };
    },
    read(rel) {
      try {
        return readFileSync(join(root, rel), "utf-8");
      } catch {
        return null;
      }
    },
  };
}

export function embeddedFiles(map: Record<string, string>): StaticFiles {
  const files = new Map<string, Uint8Array>();
  for (const [rel, path] of Object.entries(map)) files.set(rel, readFileSync(path));
  return {
    resolve(relIn) {
      const rel = relIn || "index.html";
      const norm = posix.normalize(rel.replace(/\\/g, "/"));
      let key: string | null = norm.startsWith("../") || norm === ".." || norm.startsWith("/") ? null : norm;
      if (key === null || !files.has(key)) key = pyBasename(rel).includes(".") ? null : "index.html";
      const data = key ? files.get(key) : undefined;
      return data ? { data, name: key! } : null;
    },
    read(rel) {
      const b = files.get(rel);
      return b ? new TextDecoder().decode(b) : null;
    },
  };
}

// mimetypes.guess_type for what the page ships, with .js and .css pinned as the original server pinned them.
const TYPES: Record<string, string> = {
  ".html": "text/html", ".htm": "text/html", ".css": "text/css", ".js": "application/javascript", ".mjs": "text/javascript",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".ico": "image/vnd.microsoft.icon", ".webp": "image/webp", ".txt": "text/plain", ".csv": "text/csv",
  ".md": "text/markdown", ".xml": "text/xml", ".pdf": "application/pdf", ".wasm": "application/wasm", ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export function contentType(name: string): string {
  let ctype = TYPES[extname(name).toLowerCase()] ?? "application/octet-stream";
  if (ctype.startsWith("text/") || ctype === "application/javascript" || ctype === "application/json") ctype += "; charset=utf-8";
  return ctype;
}
