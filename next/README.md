# BeQuran Next

A ground-up rebuild of BeQuran. It has the same 52 lessons, URLs, SEO and progress keys as v1, on a different architecture.

| v1 | Next |
| --- | --- |
| 52 hand-written ~50 KB pages, each with its own copy of the CSS and JS | 52 **data files** (`content/lessons/*.json`) + **one** engine |
| Stage carousel (`go(n)`) | One scrolling "journey" whose chapters unlock as you answer: predict → verse → question → lab → question → verdict → verify → next |
| 52 bespoke canvas sims | 8 parametric **labs** (`count`, `equation`, `timeline`, `scale`, `stages`, `layers`, `orbit`, `facts`) chosen per lesson in data |
| Validator UI injected per page | Live **verifier** in a Web Worker: every listed verse is pulled from `book/quran-uthmani.txt`, the word lit up and its position plotted across all 114 surahs. The reader can also count any Arabic word |
| `?v=` cache-busters bumped by hand | Content-hashed `/a/<hash>/` assets, cached forever, plus a network-first offline service worker |
| Inline scripts (`'unsafe-inline'` CSP) | No inline JS apart from one hashed theme line; CSP drops `'unsafe-inline'` for scripts |
| Content only after JS | Every chapter is **prerendered**, so it's readable and crawlable without JS. JS adds gating and interaction |

## Commands (run from the repo root)

```bash
node next/scripts/build.mjs                # -> next/dist
node next/scripts/serve.mjs 8090           # preview at http://localhost:8090
CHROME=/path/to/chrome-headless-shell node next/scripts/smoke.mjs all   # load every page + play every lesson
```

## Inputs

The build reads these, and never writes to them:
- `next/content/lessons/<id>.json`: lesson body (schema: `content/SCHEMA.md`)
- `index.html` `var lessons`: order, hook, Arabic title, accent, category
- `api/quran-<id>.json`: FAQs and title
- `tools/prediction-configs.json`: the predict step
- `review-data.js`: daily recall questions
- the original page's `<!-- seo:start -->` block, so meta tags, OG images and JSON-LD carry over unchanged

## Deploy

Point Netlify's publish directory at `next/dist` (build command `node next/scripts/build.mjs`). URLs are identical to v1 (`/quran-<slug>.html`, clean URLs through the copied `_redirects`), so links and search rankings carry over.
