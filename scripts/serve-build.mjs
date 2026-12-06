// Serves the Vercel build output (.vercel/output) locally, the way the platform
// does: static files first, everything else through the server function. Used
// by the end-to-end and performance runs and by the Docker image; run `pnpm build` first.
//   node --env-file=.env scripts/serve-build.mjs [port]
// HOST picks the listening address (127.0.0.1 by default; 0.0.0.0 inside a container).
// Behind a local reverse proxy (the published port is bound to 127.0.0.1), the
// proxy's X-Forwarded-Proto and X-Forwarded-For give the public scheme and client.
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { Readable } from "node:stream";

const root = new URL("../.vercel/output/", import.meta.url).pathname;
const staticRoot = join(root, "static");
const port = Number(process.argv[2] ?? 4330);
const host = process.env.HOST ?? "127.0.0.1";
const { default: entry } = await import(join(root, "functions/_render.func/dist/server/entry.mjs"));

const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
};

function staticFile(pathname) {
  const relative = normalize(decodeURIComponent(pathname)).replace(/^[/\\]+/, "");
  const path = join(staticRoot, relative);
  if (!path.startsWith(staticRoot + sep)) return null;
  try {
    return statSync(path).isFile() ? path : null;
  } catch {
    return null;
  }
}

async function handle(request, response) {
  const scheme = request.headers["x-forwarded-proto"] === "https" ? "https" : "http";
  const url = new URL(request.url ?? "/", `${scheme}://${request.headers.host}`);
  const file = request.method === "GET" || request.method === "HEAD" ? staticFile(url.pathname) : null;
  if (file) {
    const immutable = url.pathname.startsWith("/_astro/") || url.pathname.startsWith("/images/");
    response.writeHead(200, {
      "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
      "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "public, max-age=0, must-revalidate",
    });
    if (request.method === "HEAD") return response.end();
    return createReadStream(file).pipe(response);
  }
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) if (typeof value === "string") headers.set(key, value);
  const forwardedFor = request.headers["x-forwarded-for"];
  // The proxy appends the address it saw, so the last entry is the one a client cannot forge.
  const client = typeof forwardedFor === "string" ? forwardedFor.split(",").at(-1)?.trim() : undefined;
  headers.set("x-forwarded-for", client || (request.socket.remoteAddress ?? "127.0.0.1"));
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const result = await entry.fetch(
    new Request(url, { method: request.method, headers, body: hasBody ? Readable.toWeb(request) : undefined, duplex: hasBody ? "half" : undefined }),
  );
  const outgoing = {};
  result.headers.forEach((value, key) => {
    if (key !== "set-cookie") outgoing[key] = value;
  });
  const cookies = result.headers.getSetCookie();
  if (cookies.length) outgoing["set-cookie"] = cookies;
  response.writeHead(result.status, outgoing);
  if (result.body) Readable.fromWeb(result.body).pipe(response);
  else response.end();
}

createServer((request, response) => {
  handle(request, response).catch((error) => {
    // A malformed URL or Host is the client's fault; anything else is ours. Either way the server stays up.
    const badRequest = error instanceof URIError || error instanceof TypeError;
    if (!badRequest) console.error(error);
    if (response.headersSent) response.destroy();
    else response.writeHead(badRequest ? 400 : 500).end();
  });
}).listen(port, host, () => console.log(`Build served at http://${host}:${port}`));
