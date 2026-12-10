// serve.mjs — a minimal static server for the built app (app/dist), mounted at the
// build's base path. Dev-only bench plumbing: no caching, no SPA tricks beyond
// serving index.html for a directory request.
import http from "node:http";
import { createReadStream, statSync } from "node:fs";
import path from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json",
  ".task": "application/octet-stream",
  ".bin": "application/octet-stream",
};

/** Serve `root` under `base` (e.g. '/Kinetic_Curator/'). Resolves { url, close }. */
export function serveStatic(root, base = "/") {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (!p.startsWith(base)) {
      res.writeHead(302, { location: base });
      res.end();
      return;
    }
    p = p.slice(base.length);
    let file = path.join(root, p);
    if (!file.startsWith(root)) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      if (statSync(file).isDirectory()) file = path.join(file, "index.html");
      statSync(file);
    } catch {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file)] || "application/octet-stream",
      "cache-control": "no-store",
    });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}${base}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}
