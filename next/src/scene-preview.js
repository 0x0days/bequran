// Dev harness: /_scene.html?id=<lessonId> renders that lesson's 3D scene in lab and hero modes.
// Optional &scene=<name> overrides the configured scene.
import { $, initChrome } from './core.js';
import { mountScene } from './engine3d.js';

initChrome();
const q = new URLSearchParams(location.search), all = JSON.parse($('#scene-data').textContent);
const cfg = all[q.get('id')] || { scene: q.get('scene') || 'calligraphy', params: {}, accent: '#7dd3fc' };
if (q.get('scene')) cfg.scene = q.get('scene');
document.documentElement.style.setProperty('--accent', cfg.accent);
window.__scene = { lab: null, hero: null, errors: [] };
addEventListener('error', e => window.__scene.errors.push(String(e.message)));
mountScene($('[data-stage3d]'), { ...cfg, mode: 'lab', onDone: () => (window.__scene.done = true) }).then(s => { window.__scene.lab = !!s; $('[data-stage3d]').classList.add('on'); });
mountScene($('[data-hero3d]'), { ...cfg, mode: 'hero' }).then(s => { window.__scene.hero = !!s; $('[data-hero3d]').classList.add('on'); });
