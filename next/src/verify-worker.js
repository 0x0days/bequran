// Off-main-thread Quran text engine: loads the Uthmani text once, normalises it, answers
// "where does this word occur?" without ever blocking scroll or animation.
let verses = null; // [{s, a, text, tokens, norm}]

const DIAC = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
const norm = t => String(t || '').replace(DIAC, '').replace(/[ٱأإآءٲٳ]/g, 'ا').replace(/اا/g, 'ا').replace(/ة/g, 'ت').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
// 'ال' last among the article forms so وال/بال/فال win first; a term typed without the article (ملائكة, طين)
// still finds the definite form (ٱلْمَلَٰٓئِكَةُ), exactly as وٱلْمَلَٰٓئِكَةُ was already found through 'وال'.
const PREPS = ['وبال', 'فبال', 'ولل', 'فلل', 'وال', 'فال', 'بال', 'لل', 'كال', 'ال', 'ول', 'فل', 'وب', 'فب', 'و', 'ف', 'ب', 'ل', 'ك'];
const SUFFS = ['هما', 'كما', 'هم', 'هن', 'كم', 'كن', 'ها', 'نا', 'ه', 'ك', 'ي'];
const DAGGER = 'ٰ';
// Uthmani vocative: يَٰ written joined to the noun (يَٰعِيسَىٰٓ, وَيَٰٓـَٔادَمُ, يَٰهَٰمَٰنُ). Only this spelling is a vocative;
// a bare 'يا' prefix rule would also split verbs like يَأْكُلُ (يا+كل) or يَأْمُرُ (يا+مر), so it is not used.
const VOC = /^(?:[وف]َ?)?يَ?ٰ/;

// Readings of one Uthmani token, cheapest first. The dagger alef (ٰ) stands for a long ā that modern spelling
// writes as a full alef (هَٰمَٰن = هامان, ٱلسَّمَٰوَٰت = السماوات); over alef maqsura (عِيسَىٰ) it adds nothing;
// after a waw it often replaces that waw (ٱلْحَيَوٰة = الحياة, ٱلصَّلَوٰة = الصلاة). Accusative tanwin is written
// with a seat alef (يَوْمًا, رَجُلًا, and أَمْوَٰتًۢا where a small meem marks iqlab) that is not part of the word — but not in ـًٔا, where the hamza is the stem's (بَرِيٓـًٔا).
// The small yeh (ۧ) marks a yeh the Uthmani script leaves out: إِبْرَٰهِـۧم = إبراهيم, ٱلنَّبِيِّـۧنَ = النبيين.
function readings(raw) {
  const out = [norm(raw)];
  const tok = raw.includes('ۧ') ? raw.replace(/ـ?ۧ/g, 'ي') : raw;
  if (tok !== raw) out.push(norm(tok));
  if (tok.includes(DAGGER)) {
    const d = tok.replace(/ىٰ/g, 'ى');
    out.push(norm(d.replace(/ٰ/g, 'ا')));
    if (/وَ?ٰ/.test(d)) out.push(norm(d.replace(/وَ?ٰ/g, 'ا').replace(/ٰ/g, 'ا')));
  }
  if (/ً[ۭۢ]?ا$/.test(tok) && !/[ءأؤئٔ]ـ?ً[ۭۢ]?ا$/.test(tok)) out.push(...out.map(t => t.replace(/ا$/, '')));
  return out;
}

function matcher(arabic) {
  const target = norm(arabic).trim();
  const bare = target.startsWith('ال') ? target.slice(2) : target;
  const forms = new Set([target, target + 'ان', bare, bare + 'ان']);
  const short = bare.length <= 2;
  const check = stem => {
    if (forms.has(stem)) return true;
    for (const s of SUFFS) if (stem.length > s.length + 1 && stem.endsWith(s) && forms.has(stem.slice(0, -s.length))) return true;
    return false;
  };
  let test = t => {
    if (check(t)) return true;
    // a two-letter stem (بر, يد) is too ambiguous for the bare 'ك' clitic: كَبُرَ is not ك+بر, كَيْد is not ك+يد
    for (const p of PREPS) if (t.length > p.length + 1 && t.startsWith(p) && !(short && p === 'ك') && check(t.slice(p.length))) return true;
    return false;
  };
  if (short && target !== bare) {
    // A two-letter stem typed with the article (الله, الماء = ال+ما, البر) would otherwise match every bare لَهُ / مَا / بِرّ.
    // Keep it to definite tokens: ٱلْمَآءِ, وَٱلْبَرِّ, بِٱللَّهِ, لِلَّهِ / لِلْبَرّ (the article's alef drops after لِ).
    const def = new Set([target, 'لل' + bare, bare[0] === 'ل' ? 'ل' + bare : target]);
    test = t => { const u = /^[وف]/.test(t) && !def.has(t) ? t.slice(1) : t; return def.has(u) || (/^[بك]/.test(u) && def.has(u.slice(1))); };
  }
  const hit = tok => readings(tok).some(test);
  return tok => hit(tok) || (VOC.test(tok) && tok.replace(VOC, '').length > 1 && hit(tok.replace(VOC, '')));
}

// A group's extra `forms` may carry short vowels (or tanwin), and those are then required in the text: مَلَك (angel) must not
// light up مَلِك (king) or مُلْك (kingdom), which share the same three letters. A form written without vowels accepts any.
const VOWELS = new Set(['\u064B', '\u064C', '\u064D', '\u064E', '\u064F', '\u0650', '\u0652']); // tanwin ×3, fatha, damma, kasra, sukun
const MARK = new RegExp(DIAC.source);
// a word as letters, each with the marks written on it (the Uthmani small sukun counts as a sukun)
const units = raw => {
  const u = [];
  for (const ch of String(raw)) {
    if (MARK.test(ch)) { if (u.length) u[u.length - 1].v.add(ch === '\u06E1' ? '\u0652' : ch); }
    else u.push({ c: norm(ch), v: new Set() });
  }
  return u;
};
function vowelled(form) {
  const m = matcher(form), f = units(form.trim());
  if (!f.some(x => [...x.v].some(v => VOWELS.has(v)))) return m;
  return tok => {
    if (!m(tok)) return false;
    const t = units(tok);
    for (let i = 0; i + f.length <= t.length; i++)
      if (f.every((x, k) => x.c === t[i + k].c && [...x.v].every(v => !VOWELS.has(v) || t[i + k].v.has(v)))) return true;
    return false;
  };
}

async function load(url) {
  if (verses) return;
  const txt = await (await fetch(url)).text();
  verses = [];
  for (const ln of txt.split('\n')) {
    const [s, a, text] = ln.split('|');
    if (!text) continue;
    const tokens = text.trim().split(/\s+/);
    verses.push({ s: +s, a: +a, text: text.trim(), tokens });
  }
}
const find = (s, a) => verses.find(v => v.s === s && v.a === a);

// A term may be a phrase (الْحَمْدُ لِلَّهِ, سِتَّةِ أَيَّامٍ): its words must match consecutive tokens of one verse.
// Returns { hits: token indices to light up, n: occurrences of the whole term }.
function finder(term, forms, strict) {
  if (forms?.length) {
    // headline word plus the group's other forms (single words): each matching token counts once
    const fs = [finder(term), ...forms.map(f => finder(f, null, true))];
    return toks => { const hits = [...new Set(fs.flatMap(f => f(toks).hits))].sort((a, b) => a - b); return { hits, n: hits.length }; };
  }
  const ms = String(term || '').trim().split(/\s+/).filter(Boolean).map(strict ? vowelled : matcher);
  if (ms.length < 2) { const m = ms[0] || (() => false); return toks => { const hits = []; toks.forEach((t, i) => m(t) && hits.push(i)); return { hits, n: hits.length }; }; }
  return toks => {
    const hits = []; let n = 0;
    for (let i = 0; i + ms.length <= toks.length; i++) if (ms.every((m, k) => m(toks[i + k]))) { n++; for (let k = 0; k < ms.length; k++) hits.push(i + k); i += ms.length - 1; }
    return { hits, n };
  };
}

self.onmessage = async ({ data }) => {
  const { id, op } = data;
  try {
    await load(data.url);
    if (op === 'group') {
      // a `whole` group checks the listed verses themselves (Al-Fatiha's 7 verses): every word lights up
      const f = data.whole ? toks => ({ hits: toks.map((_, i) => i) }) : finder(data.arabic, data.forms);
      const out = data.occurrences.map(([s, a]) => {
        const v = find(+s, +a);
        if (!v) return { s, a, missing: true };
        return { s, a, tokens: v.tokens, hits: f(v.tokens).hits };
      });
      self.postMessage({ id, out });
    } else if (op === 'search') {
      const f = finder(data.term, data.forms);
      let words = 0, nv = 0; const list = []; const surahs = new Set();
      for (const v of verses) {
        const { hits, n } = f(v.tokens);
        if (n) { words += n; nv++; surahs.add(v.s); if (list.length < 60) list.push({ s: v.s, a: v.a, tokens: v.tokens, hits }); }
      }
      self.postMessage({ id, out: { words, verses: nv, surahs: surahs.size, list } });
    } else if (op === 'positions') {
      // every verse index (0..6235) containing the term, with hit counts — for whole-book maps
      const f = finder(data.term); const idx = []; let words = 0; const surahs = new Set();
      verses.forEach((v, i) => { const { n } = f(v.tokens); if (n) { idx.push(i, n); words += n; surahs.add(v.s); } });
      self.postMessage({ id, out: { idx, words, verses: idx.length / 2, surahs: surahs.size } });
    } else if (op === 'verse') {
      const v = verses[data.i]; const f = data.term ? finder(data.term) : null;
      self.postMessage({ id, out: v && { s: v.s, a: v.a, tokens: v.tokens, hits: f ? f(v.tokens).hits : [] } });
    } else if (op === 'stats') {
      self.postMessage({ id, out: { verses: verses.length, surahs: new Set(verses.map(v => v.s)).size } });
    }
  } catch (e) { self.postMessage({ id, error: String(e) }); }
};
