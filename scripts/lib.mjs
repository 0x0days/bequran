/* Shared helpers for build scripts. The lesson list in index.html is the single source of truth. */
import { readFileSync } from 'fs';
import vm from 'vm';

export const SITE = 'https://bequran.netlify.app';

export function loadLessons() {
  const html = readFileSync('index.html', 'utf8');
  const m = html.match(/var lessons = \[([\s\S]*?)\n\];/);
  if (!m) throw new Error('Could not find `var lessons = [...]` in index.html');
  const arr = vm.runInNewContext('[' + m[1] + ']');
  return arr.map(l => ({ ...l, slug: l.url.replace(/\.html$/, '') })).sort((a, b) => a.n - b.n);
}

export const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* "Iron - Quran 57:25" when `title` is a verse reference, otherwise just the hook. */
export const lessonLabel = l => /^\d+:\d+/.test(l.title || '') ? `${l.hook} - Quran ${l.title}` : l.hook;
