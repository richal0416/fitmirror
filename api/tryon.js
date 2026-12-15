// POST /api/tryon  { person: {dataUrl} | {sample:true}, garment: {dataUrl} | {sample:"dress"} }
// Returns { id, status } immediately; the client polls GET /api/tryon/:id.
// Note: Vercel caps function request bodies at ~4.5MB, so the frontend
// downscales uploads before sending (see readImage in public/index.html).
import { KEY, GARMENT_SAMPLES, sendJson, clothsy, resolveImage, randomUUID } from "./_lib/clothsy.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed." });
  if (!KEY) return sendJson(res, 503, { error: "Demo mode: no CLOTHSY_API_KEY configured on the server.", demo: true });

  // Vercel parses JSON bodies into req.body; accept a raw string too (local tests).
  let payload = req.body;
  if (typeof payload === "string") {
    try { payload = JSON.parse(payload); }
    catch { return sendJson(res, 400, { error: "Invalid JSON body." }); }
  }
  if (!payload || typeof payload !== "object") return sendJson(res, 400, { error: "Invalid JSON body." });

  try {
    const personId = await resolveImage(req, payload.person, "sample-person.jpg", "person");
    const garmentFile = GARMENT_SAMPLES[payload.garment?.sample] || "garment-dress.jpg";
    const garmentId = await resolveImage(req, payload.garment, garmentFile, "garment");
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
