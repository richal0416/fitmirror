// GET /api/tryon/:id — poll a try-on until status is "success".
import { KEY, sendJson, clothsy } from "../_lib/clothsy.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed." });
  if (!KEY) return sendJson(res, 503, { error: "Demo mode.", demo: true });
  const id = req.query?.id || decodeURIComponent(new URL(req.url, "http://localhost").pathname.split("/").pop());
  const { status, data } = await clothsy("GET", `/tryons/${encodeURIComponent(id)}`);
  if (status !== 200) return sendJson(res, 502, { error: data.error || "Could not check try-on status." });
  sendJson(res, 200, { id: data.id, status: data.status, resultUrl: data.resultUrl || null });
}
