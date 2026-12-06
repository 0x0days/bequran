# Lesson body schema (`next/content/lessons/<id>.json`)

One JSON file per lesson. `<id>` is the lesson id from `var lessons` in `../index.html`
(e.g. `ants` for `quran-ants.html`). The build merges this with index metadata
(n, hook, accent, category), `api/quran-<id>.json` (SEO + FAQs) and
`tools/prediction-configs.json` (predict step), so do NOT copy those here.

Rules
- Copy text VERBATIM from the source page. Never invent facts, numbers, verses or sources.
  Light copy-editing (typos, double spaces) is fine. Keep Arabic exactly as written (all diacritics).
- Inline HTML allowed in text fields: `<strong>`, `<em>`, `<mark>` (highlight, replaces `<span class="hl">`),
  `<span lang="ar" dir="rtl">`, `<br>`, `<sub>`, `<sup>`. Nothing else (no inline styles, no classes).
- Omit a field rather than leaving it empty. Output valid JSON (UTF-8, no comments).

```jsonc
{
  "id": "ants",
  "eyebrow": "Zoology · Insect Societies",          // .lesson-eyebrow
  "title": "Ants",                                   // h1.lesson-title
  "subtitle": "The Quran described ...",             // .lesson-sub
  "verses": [                                         // every .verse-block in the intro stage (usually 1-3)
    { "ref": "27:18", "surah": "An-Naml",
      "ar": "حَتَّىٰ إِذَا أَتَوْا ... <mark>قَالَتْ نَمْلَةٌ</mark> ...",
      "en": "\"Until, when they came ... <mark>a female ant said</mark> ...\"" }
  ],
  "claim": { "label": "The Discovery", "html": "The Quran used the female form ..." },  // .claim-box

  // The two multiple-choice stages (normally s1 and s3), in page order.
  // "explain" = the text passed to showOk(...) when the correct answer is picked.
  "questions": [
    { "prompt": "What detail did ...?",
      "options": [ { "text": "The ant was described as a flying male", "sub": "Male ants usually have wings" },
                   { "text": "Worker ants outside the nest are females", "sub": "...", "correct": true } ],
      "explain": "Worker ants outside the nest are females. ..." }
  ],

  // The interactive simulation stage (normally s2). Re-express it as ONE of the lab kinds below,
  // using only numbers/labels that appear on the page (stage text, panels, result box, JS constants).
  "lab": {
    "kind": "count | equation | timeline | scale | stages | layers | orbit | facts",
    "prompt": "Let's trigger the colony simulation.",          // the stage's .prompt
    "caption": "Worker ants leave the nest ...",               // helper line under the prompt, if any
    "params": { ... see kinds ... },
    "result": { "title": "Worker ants are female", "html": "The ant in the verse ..." }   // .ex-result
  },

  "verdict": {                                               // final stage
    "title": "The Quran identified the ant correctly.",
    "html": "The verse describes ...",                       // .verdict-sub
    "stats": [ { "value": 1400, "prefix": "", "suffix": "", "decimals": 0, "label": "years before discovery" } ],
    "table": { "head": ["Statement in Quran", "Modern zoology confirms"],
               "rows": [ ["The ant outside warns the colony", "Worker ants perform foraging ..."] ] },
    "takeaway": { "title": "A wingless worker ant ...", "html": "Scientists only recently ..." }  // .gold-box
  },

  // The exact object passed to QuranValidator.attach(...) on the page, converted to JSON
  // (keep groups/occurrences/mode/title/subtitle/colors). Omit if the page has none.
  "validator": { "mode": "count", "title": "...", "subtitle": "...", "groups": [ ... ] },
  // Optional per group (added for the live verifier, not on the source page):
  //   "forms": ["مَلَك", "شياطين"]  other single-word forms the lesson's count includes; a token matching any of them
  //            lights up. Vowels/tanwin written in a form are required (مَلَك ≠ مَلِك ≠ مُلْك); write it bare to accept any.
  //   "whole": true   the claim is about the listed verses themselves (e.g. Al-Fatiha's 7 verses): every word lights up.

  // Any extra content blocks on the page that don't fit above (images, extra boxes, sources, notes).
  "extras": [ { "kind": "image", "src": "embryo-mudgha-gum.png", "alt": "...", "caption": "..." },
              { "kind": "note", "title": "...", "html": "..." },
              { "kind": "sources", "items": [ { "label": "...", "url": "..." } ] } ]
}
```

## Lab kinds and `params`

Pick the kind that best conveys what the original simulation demonstrated.

- `count` — word counts compared. `{ "items": [ {"label":"Sea","ar":"البحر","value":32,"color":"#0ea5e9"}, ... ],
  "mode": "ratio" | "equal" | "total", "target": {"label":"Earth's ocean surface","values":[71.1, 28.9],"unit":"%"} }`
  (`target` optional: the real-world figure the counts are compared against.)
- `equation` — a step-by-step calculation landing on a number. `{ "steps": [ {"label":"Surah number","value":57}, {"label":"…","value":26,"op":"−"} ],
  "result": {"value":26,"label":"Atomic number of iron"}, "science": {"value":26,"label":"Iron (Fe)","unit":""} }`
- `timeline` — dates. `{ "unit":"CE", "events": [ {"year":610,"label":"Quran revealed","side":"quran"}, {"year":1929,"label":"Hubble","side":"science"} ] }`
- `scale` — magnitudes to compare (use `"log": true` for huge ranges). `{ "unit":"°C", "log": false,
  "items": [ {"label":"Silver melts","value":961.8,"color":"#cbd5e1"}, ... ], "marker": {"value":…, "label":"…"} }`
- `stages` — an ordered sequence. `{ "stages": [ {"ar":"نُطْفَة","name":"Nutfah","en":"Drop","html":"…","image":"file.png"} ] }`
- `layers` — stacked structure (atmosphere, sea darkness, brain, mountain roots). `{ "direction":"up"|"down",
  "layers": [ {"label":"Troposphere","value":"0–12 km","html":"…","color":"#…"} ] }`
- `orbit` — bodies moving on paths. `{ "bodies": [ {"label":"Sun","radius":0,"period":0,"color":"#fbbf24","size":14}, {"label":"Earth","radius":120,"period":10,"size":6} ] }`
- `facts` — fallback: key/value reveal cards. `{ "items": [ {"label":"…","value":"…","html":"…"} ] }`
