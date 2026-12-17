import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "0.0.0.0";
try { process.loadEnvFile(join(root, ".env")); } catch (error) { if (error.code !== "ENOENT") throw error; }

const defaultAgentId = "agent_5801m8p3c3jde7qv64em5ywrz6qd";

/* ---------- password gate ---------- */

const appPassword = process.env.APP_PASSWORD || "";
const sessionSecret = appPassword
  ? process.env.APP_SESSION_SECRET || createHash("sha256").update(`saywise session v1 ${appPassword}`).digest("hex")
  : "";
const sessionCookie = "saywise_session";
const sessionMaxAgeSeconds = 60 * 60 * 24 * 30;
const loginWindowMs = 10 * 60 * 1000;
const loginMaxFailures = 10;
const loginFailures = new Map();

function digest(value) {
  return createHash("sha256").update(String(value)).digest();
}

function sameSecret(a, b) {
  return timingSafeEqual(digest(a), digest(b));
}

function signIssuedAt(issuedAt) {
  return createHmac("sha256", sessionSecret).update(String(issuedAt)).digest("hex");
}

function issueSession() {
  const issuedAt = Date.now();
  return `${issuedAt}.${signIssuedAt(issuedAt)}`;
}

function readCookie(header, name) {
  if (!header) return "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return "";
}

function hasValidSession(req) {
  if (!sessionSecret) return false;
  const token = readCookie(req.headers.cookie, sessionCookie);
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const issuedAt = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  if (!/^\d{12,16}$/.test(issuedAt) || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (!sameSecret(signature, signIssuedAt(issuedAt))) return false;
  const age = Date.now() - Number(issuedAt);
  return age > -60000 && age < sessionMaxAgeSeconds * 1000;
}

function isHttps(req) {
  const forwarded = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  if (forwarded) return forwarded === "https";
  return Boolean(req.socket.encrypted);
}

function clientKey(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return forwarded || req.socket.remoteAddress || "unknown";
}

/* ---------- responses ---------- */

function baseHeaders(extra = {}) {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "SAMEORIGIN",
    ...extra,
  };
}

function sendJson(res, status, payload) {
  res.writeHead(status, baseHeaders({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }));
  res.end(JSON.stringify(payload));
}

function sendText(res, status, text) {
  res.writeHead(status, baseHeaders({ "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }));
  res.end(text);
}

function redirect(res, location, status = 302) {
  res.writeHead(status, baseHeaders({ Location: location, "Cache-Control": "no-store" }));
  res.end();
}

function wantsHtml(req) {
  return String(req.headers.accept || "").includes("text/html");
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/* ---------- files ---------- */

const publicFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/login", ["login.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/premium.css", ["premium.css", "text/css; charset=utf-8"]],
  ["/mobile.css", ["mobile.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/pwa.js", ["pwa.js", "text/javascript; charset=utf-8"]],
  ["/sw.js", ["sw.js", "text/javascript; charset=utf-8"]],
  ["/manifest.webmanifest", ["manifest.webmanifest", "application/manifest+json; charset=utf-8"]],
  ["/icons/icon-192.png", ["icons/icon-192.png", "image/png"]],
  ["/icons/icon-512.png", ["icons/icon-512.png", "image/png"]],
  ["/icons/icon-192-maskable.png", ["icons/icon-192-maskable.png", "image/png"]],
  ["/icons/icon-512-maskable.png", ["icons/icon-512-maskable.png", "image/png"]],
  ["/icons/apple-touch-icon.png", ["icons/apple-touch-icon.png", "image/png"]],
  ["/icons/favicon-32.png", ["icons/favicon-32.png", "image/png"]],
  ["/favicon.ico", ["icons/favicon-32.png", "image/png"]],
]);
const publicAssetPaths = new Set([
  "/manifest.webmanifest",
  "/favicon.ico",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-192-maskable.png",
  "/icons/icon-512-maskable.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon-32.png",
]);
const noStoreTypes = ["text/html", "text/css", "text/javascript", "application/manifest+json"];

async function serveFile(res, pathname, method) {
  const entry = publicFiles.get(pathname);
  if (!entry) {
    sendText(res, 404, "Not found");
    return;
  }
  try {
    const body = await readFile(join(root, entry[0]));
    const cacheControl = noStoreTypes.some((type) => entry[1].startsWith(type)) ? "no-store" : "public, max-age=86400";
    res.writeHead(200, baseHeaders({ "Content-Type": entry[1], "Cache-Control": cacheControl, "Content-Length": String(body.length) }));
    res.end(method === "HEAD" ? undefined : body);
  } catch {
    sendText(res, 404, "Not found");
  }
}

/* ---------- login ---------- */

async function handleLogin(req, res) {
  if (req.method !== "POST") {
    redirect(res, "/login");
    return;
  }
  if (!appPassword) {
    sendText(res, 503, "Saywise is not configured yet. Set APP_PASSWORD in the server environment, then restart.");
    return;
  }
  const key = clientKey(req);
  const now = Date.now();
  const record = loginFailures.get(key);
  if (record && record.resetAt > now && record.count >= loginMaxFailures) {
    redirect(res, "/login?e=2", 303);
    return;
  }
  let body = "";
  try {
    body = await readBody(req, 4096);
  } catch {
    sendText(res, 413, "Request too large.");
    return;
  }
  const submitted = new URLSearchParams(body).get("password") || "";
  if (submitted && sameSecret(submitted, appPassword)) {
    loginFailures.delete(key);
    const secure = isHttps(req) ? "; Secure" : "";
    res.writeHead(303, baseHeaders({
      Location: "/",
      "Set-Cookie": `${sessionCookie}=${issueSession()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sessionMaxAgeSeconds}${secure}`,
      "Cache-Control": "no-store",
    }));
    res.end();
    return;
  }
  const next = record && record.resetAt > now
    ? { count: record.count + 1, resetAt: record.resetAt }
    : { count: 1, resetAt: now + loginWindowMs };
  loginFailures.set(key, next);
  if (loginFailures.size > 2000) {
    for (const [entryKey, entry] of loginFailures) {
      if (entry.resetAt <= now) loginFailures.delete(entryKey);
    }
  }
  redirect(res, "/login?e=1", 303);
}

/* ---------- ElevenLabs signed URL ---------- */

async function handleSignedUrl(req, res) {
  if (req.method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    sendJson(res, 503, { error: "Voice sessions are not set up yet. Add ELEVENLABS_API_KEY to the server environment, then restart." });
    return;
  }
  try {
    const url = new URL("https://api.elevenlabs.io/v1/convai/conversation/get-signed-url");
    url.searchParams.set("agent_id", process.env.ELEVENLABS_AGENT_ID || defaultAgentId);
    const response = await fetch(url, { headers: { "xi-api-key": apiKey } });
    const payload = await response.json();
    if (!response.ok || !payload.signed_url) {
      sendJson(res, 502, { error: "ElevenLabs could not start a session. Check the API key, agent ID, and account access." });
      return;
    }
    sendJson(res, 200, { signedUrl: payload.signed_url });
  } catch {
    sendJson(res, 502, { error: "Could not reach ElevenLabs. Check your internet connection and try again." });
  }
}

/* ---------- server ---------- */

const server = createServer(async (req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    sendText(res, 400, "Bad request");
    return;
  }

  if (pathname === "/login") {
    if (req.method === "POST") {
      await handleLogin(req, res);
      return;
    }
    if (req.method === "GET" || req.method === "HEAD") {
      await serveFile(res, "/login", req.method);
      return;
    }
    sendText(res, 405, "Method not allowed");
    return;
  }

  if (pathname === "/logout") {
    res.writeHead(303, baseHeaders({
      Location: "/login",
      "Set-Cookie": `${sessionCookie}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
      "Cache-Control": "no-store",
    }));
    res.end();
    return;
  }

  if ((req.method === "GET" || req.method === "HEAD") && publicAssetPaths.has(pathname)) {
    await serveFile(res, pathname, req.method);
    return;
  }

  if (!hasValidSession(req)) {
    if (pathname.startsWith("/api/")) {
      sendJson(res, 401, { error: "Your Saywise session has ended. Reload the page and sign in again." });
      return;
    }
    if (wantsHtml(req)) {
      redirect(res, "/login");
      return;
    }
    sendText(res, 401, "Sign in to use Saywise.");
    return;
  }

  if (pathname === "/api/signed-url") {
    await handleSignedUrl(req, res);
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    sendText(res, 405, "Method not allowed");
    return;
  }

  await serveFile(res, pathname, req.method);
});

server.listen(port, host, () => {
  console.log(`Saywise is ready at http://localhost:${port}`);
  if (!appPassword) console.log("APP_PASSWORD is not set: the app cannot be unlocked until it is.");
  if (!process.env.ELEVENLABS_API_KEY) console.log("ELEVENLABS_API_KEY is not set: voice sessions will return a 503 until it is.");
});
