// FitMirror server — zero-dependency Node.js (>=18, uses global fetch/FormData/Blob).
// The Clothsy API key lives ONLY in the CLOTHSY_API_KEY environment variable
// on the server. It is never sent to the browser and never committed to git.
// Without a key the app still runs in demo mode (bundled sample result).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const ROOT = fileURLToPath(new URL("./public", import.meta.url));
const PORT = process.env.PORT || 3000;
const API = "https://api.clothsyai.fabricvton.com/api/v1";
const KEY = (process.env.CLOTHSY_API_KEY || "").trim();
const MAX_BODY = 12 * 1024 * 1024; // two images, each <= 4MB per Clothsy limit

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error("payload too large")); req.destroy(); }
      else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function clothsy(method, path, { body, headers = {} } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, ...headers },
    body,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: res.status, data };
}

async function uploadImage(buffer, filename, contentType) {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: contentType }), filename);
  const { status, data } = await clothsy("POST", "/images", { body: form });
  if (status !== 201 || !data.id) {
    const err = new Error(data.error || `image upload failed (${status})`);
    err.status = status; err.code = data.code;
    throw err;
  }
  return data.id;
}

// POST /api/tryon  { person: {dataUrl} | {sample:true}, garment: {dataUrl} | {sample:"dress"} }
// Returns { id, status } immediately; the client polls GET /api/tryon/:id.
async function handleTryon(req, res) {
  if (!KEY) return sendJson(res, 503, { error: "Demo mode: no CLOTHSY_API_KEY configured on the server.", demo: true });
  let payload;
  try { payload = JSON.parse((await readBody(req)).toString("utf8")); }
  catch { return sendJson(res, 400, { error: "Invalid JSON body." }); }

  async function resolveImage(spec, sampleFile, label) {
    if (spec?.sample) {
      const buf = await readFile(join(ROOT, "assets", sampleFile));
      return uploadImage(buf, sampleFile, "image/jpeg");
    }
    const m = /^data:(image\/(?:jpeg|png));base64,(.+)$/.exec(spec?.dataUrl || "");
    if (!m) throw Object.assign(new Error(`Missing or unsupported ${label} image. Use JPEG or PNG.`), { status: 400 });
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > 4 * 1024 * 1024) throw Object.assign(new Error(`${label} image exceeds the 4MB limit.`), { status: 400 });
    return uploadImage(buf, `${label}.${m[1] === "image/png" ? "png" : "jpg"}`, m[1]);
  }

  try {
    const garmentSamples = {
      dress: "garment-dress.jpg", blazer: "garment-blazer.jpg",
      sweater: "garment-sweater.jpg", skirt: "garment-skirt.jpg",
    };
    const personId = await resolveImage(payload.person, "sample-person.jpg", "person");
    const garmentFile = garmentSamples[payload.garment?.sample] || "garment-dress.jpg";
    const garmentId = await resolveImage(payload.garment, garmentFile, "garment");
    const { status, data } = await clothsy("POST", "/tryons", {
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({ personImageId: personId, garmentImageId: garmentId, consent: true }),
    });
    if (status !== 202 || !data.id) {
      return sendJson(res, status === 422 ? 422 : 502, {
        error: data.error || `Try-on could not be started (${status}).`,
        code: data.code,
      });
    }
    sendJson(res, 202, { id: data.id, status: data.status || "pending" });
  } catch (e) {
    sendJson(res, e.status || 502, { error: e.message, code: e.code });
  }
}

async function handlePoll(res, id) {
  if (!KEY) return sendJson(res, 503, { error: "Demo mode.", demo: true });
  const { status, data } = await clothsy("GET", `/tryons/${encodeURIComponent(id)}`);
  if (status !== 200) return sendJson(res, 502, { error: data.error || "Could not check try-on status." });
  sendJson(res, 200, { id: data.id, status: data.status, resultUrl: data.resultUrl || null });
}

async function handleCredits(res) {
  if (!KEY) return sendJson(res, 200, { demo: true, credits: null });
  const { status, data } = await clothsy("GET", "/account");
  if (status !== 200) return sendJson(res, 502, { error: "Could not read credits." });
  sendJson(res, 200, { demo: false, credits: data.credits });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (req.method === "POST" && url.pathname === "/api/tryon") return await handleTryon(req, res);
    if (req.method === "GET" && url.pathname.startsWith("/api/tryon/")) return await handlePoll(res, url.pathname.slice(11));
    if (req.method === "GET" && url.pathname === "/api/credits") return await handleCredits(res);
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed." });

    const rel = url.pathname === "/" ? "index.html" : normalize(url.pathname).replace(/^[/\\]+/, "");
    if (rel.startsWith("..")) return sendJson(res, 403, { error: "Forbidden." });
    const file = join(ROOT, rel);
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": MIME[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch (e) {
    if (e.code === "ENOENT") return sendJson(res, 404, { error: "Not found." });
    sendJson(res, 500, { error: "Server error." });
  }
});

server.listen(PORT, () => {
  console.log(`FitMirror running at http://localhost:${PORT} (${KEY ? "live mode" : "demo mode — set CLOTHSY_API_KEY for live try-ons"})`);
});
