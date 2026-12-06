# BeQuran

Interactive lessons on scientific and numerical patterns in the Quran: **predict, read, verify**.
It's a static site deployed on Netlify at <https://bequran.netlify.app>. **The live site is the v2 rebuild in [`next/`](next/README.md)**: one engine plus 52 lesson data files, prerendered into `next/dist` (see `netlify.toml`).

## Where things live

| Path | Role |
| --- | --- |
| `next/content/lessons/<id>.json` | **Lesson content.** Edit lessons here (schema: `next/content/SCHEMA.md`). |
| `next/src/` | The engine: design system, lesson journey, labs, live verifier, home page. |
| `next/scripts/` | `build.mjs` (→ `next/dist`), `serve.mjs`, `smoke.mjs`. |
| `index.html` `var lessons` | Lesson order, hook, Arabic title, accent and category (read by the build). |
| `api/`, `tools/prediction-configs.json`, `review-data.js` | FAQs/SEO titles, predict step, daily recall (read by the build). |
| `quran-*.html` (root) | **v1 pages, no longer published.** The build only reads their `<!-- seo:start -->` head block. |
| `book/`, `og/`, `pics/`, images | Copied into the build as-is. |

## Commands

```bash
npm install          # dev tooling only (puppeteer-core)
npm run build        # build the site into next/dist
npm run serve        # build + preview at http://localhost:8090
npm test             # build + load every page and play every lesson in headless Chrome (needs CHROME=...)
npm run build:data   # regenerate v1 SEO blocks, sitemap, _redirects, api index, llms.txt
npm run og           # regenerate og/*.jpg share images (needs CHROME=...)
```

Headless Chrome for tests and OG images:

```bash
npx @puppeteer/browsers install chrome-headless-shell@stable
export CHROME=$PWD/chrome-headless-shell/<platform>/chrome-headless-shell
```

## Adding a lesson

1. Add an entry to `var lessons` in `index.html`. Its `n` sets the lesson's position.
2. Create `api/quran-<slug>.json` (title, description, FAQs) and a predict entry in `tools/prediction-configs.json`.
3. Write `next/content/lessons/<id>.json` following `next/content/SCHEMA.md`.
4. For SEO tags, add a `quran-<slug>.html` with a `<!-- seo:start --><!-- seo:end -->` head block, then run `npm run build:data`.
5. Run `npm test`.
