// GET /api/credits — remaining Clothsy credits, or demo mode when no key.
import { KEY, sendJson, clothsy } from "./_lib/clothsy.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed." });
  if (!KEY) return sendJson(res, 200, { demo: true, credits: null });
  const { status, data } = await clothsy("GET", "/account");
  if (status !== 200) return sendJson(res, 502, { error: "Could not read credits." });
  sendJson(res, 200, { demo: false, credits: data.credits });
}
