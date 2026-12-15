// Shared helpers for the Vercel serverless API routes.
// Mirrors server.js logic. The Clothsy API key lives ONLY in the
// CLOTHSY_API_KEY environment variable (Vercel project settings).
// Without a key the routes report demo mode, same as the local server.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export const API = "https://api.clothsyai.fabricvton.com/api/v1";
export const KEY = (process.env.CLOTHSY_API_KEY || "").trim();

export const GARMENT_SAMPLES = {
  dress: "garment-dress.jpg", blazer: "garment-blazer.jpg",
  sweater: "garment-sweater.jpg", skirt: "garment-skirt.jpg",
};

export function sendJson(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(obj));
}

export async function clothsy(method, path, { body, headers = {} } = {}) {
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

export async function uploadImage(buffer, filename, contentType) {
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

// Sample images live in public/assets/. On Vercel, public/ files are served
// as static assets but are NOT in the function bundle unless includeFiles
// (vercel.json) pulls them in — so try the filesystem first, then fall back
// to fetching the image from this deployment's own public URL. Either path
// alone can fail (tracing quirks / deployment protection); together they
// cover production reliably.
export async function readSample(req, filename) {
  try {
    return await readFile(join(process.cwd(), "public", "assets", filename));
  } catch { /* fall through to self-fetch */ }
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const proto = req.headers["x-forwarded-proto"] || "https";
  const res = await fetch(`${proto}://${host}/assets/${filename}`);
  if (!res.ok) throw new Error(`Sample image ${filename} unavailable (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

export async function resolveImage(req, spec, sampleFile, label) {
  if (spec?.sample) {
    const buf = await readSample(req, sampleFile);
    return uploadImage(buf, sampleFile, "image/jpeg");
  }
  const m = /^data:(image\/(?:jpeg|png));base64,(.+)$/.exec(spec?.dataUrl || "");
  if (!m) throw Object.assign(new Error(`Missing or unsupported ${label} image. Use JPEG or PNG.`), { status: 400 });
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 4 * 1024 * 1024) throw Object.assign(new Error(`${label} image exceeds the 4MB limit.`), { status: 400 });
  return uploadImage(buf, `${label}.${m[1] === "image/png" ? "png" : "jpg"}`, m[1]);
}

export { randomUUID };
