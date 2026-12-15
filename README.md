# FitMirror — See it on you, before you buy

A virtual fitting room for online shoppers, built for **HackTheFashion Global'26**
(E-commerce Integration track). Upload one photo, pick a garment from the rail
(or upload a product photo), and FitMirror renders a realistic try-on in about
30 seconds — with a before/after comparison slider, fit notes, size guidance,
a multi-look fitting session, and a downloadable share card.

Powered by the [Clothsy AI](https://clothsyai.fabricvton.com) virtual try-on API.

## Run it

Requires Node.js 18+. No dependencies to install.

```bash
# Live mode (real try-ons). The key stays on the server — never in the browser, never in git.
CLOTHSY_API_KEY=your_key_here npm start
# → http://localhost:3000

# Demo mode (no key): bundled sample result, everything else works.
npm start
```

Each successful try-on costs 1 Clothsy credit; failed try-ons are refunded by
the API. The header shows remaining credits in live mode.

## How it works

```
Browser (public/index.html, vanilla JS)
   │  POST /api/tryon { person, garment }   (data URLs or sample ids)
   ▼
server.js — zero-dependency Node proxy, holds CLOTHSY_API_KEY
   │  POST /images (multipart) ×2  →  POST /tryons (Idempotency-Key, consent)
   ▼
Clothsy API → poll GET /tryons/{id} → resultUrl (~30s)
```

- **Photo quality guidance** before you spend a credit: resolution/aspect
  checks plus posing tips; the API's single-person rejection is surfaced in
  plain language.
- **Catalog + bring-your-own garment**: four sample garments with per-item fit
  notes, or upload any product photo.
- **Comparison slider** (drag), **fit notes + size picker** per garment,
  **session rail** of every look tried (photo remembered across garments),
  **download** and a canvas-generated **share card**.
- **Demo mode**: with no key configured the server reports `demo:true` and the
  UI shows a bundled sample result, so judges can explore the full experience
  without credits.

## Deploy (free options)

The app is one Node process serving static files + the API proxy, so any host
that runs Node and lets you set an environment variable works:

| Host | How | Notes |
|---|---|---|
| **Render** (free web service) | New Web Service → connect repo → Build: *(none)*, Start: `npm start` → add env `CLOTHSY_API_KEY` | Free tier sleeps when idle; first load ~30–60s. Set `PORT` is automatic. |
| **Railway** | New Project → Deploy from repo → add env `CLOTHSY_API_KEY` | Trial credits; always-on while credits last. |
| **Fly.io** | `fly launch` (Node detected) → `fly secrets set CLOTHSY_API_KEY=...` | Small free allowance; needs a card on file. |
| **Vercel / Netlify** | Static `public/` + port `server.js` handlers to a serverless function | More moving parts; Render/Railway are simpler for this shape. |

Whichever host: **set `CLOTHSY_API_KEY` as a server-side environment variable
only.** Never put it in frontend code, a public repo, or a `.env` you commit
(`.env` is gitignored here).

## Project layout

```
fitmirror/
├── server.js            # static server + Clothsy proxy (key from env)
├── public/
│   ├── index.html       # full UI (vanilla JS/CSS, no build step)
│   └── assets/          # sample model, 4 sample garments, demo result
└── docs/
    ├── devpost-draft.md       # submission copy draft
    └── video-script.md        # 1–3 min demo video script + screenshot list
```

Sample model/garment imagery is AI-generated for demonstration. The demo
result image is a real Clothsy try-on output from the sample inputs.
