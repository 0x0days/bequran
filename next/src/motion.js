// Motion layer: Lenis smooth scroll + GSAP ScrollTrigger/SplitText choreography shared by every page.
// Titles assemble letter by letter, the hero sinks into depth as you scroll away, cards tilt in 3D under
// the cursor, primary buttons are magnetic. Everything degrades to static when reduced motion is on.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger, SplitText);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(pointer: fine)').matches;

export function initMotion() {
  if (still) return;

  /* smooth scroll, synced to GSAP's ticker so scroll-linked scenes never jitter */
  const lenis = new Lenis({ duration: 1.15, easing: t => 1 - Math.pow(1 - t, 4), smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0);
  // in-page anchors glide instead of jumping
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const el = document.querySelector(a.getAttribute('href')); if (!el) return;
    e.preventDefault(); lenis.scrollTo(el, { offset: -70, duration: 1.6 });
  });
  window.__lenis = lenis;

  /* hero: title letters rise out of blur; scrolling away pushes the hero back into depth */
  const hero = document.querySelector('.hero, .home-hero');
  if (hero) {
    const h1 = hero.querySelector('h1');
    if (h1) {
      h1.style.animation = 'none';
      const split = SplitText.create(h1, { type: 'chars,words', charsClass: 'ch' });
      gsap.from(split.chars, { yPercent: 110, rotateX: -80, opacity: 0, filter: 'blur(10px)', duration: 1.3, ease: 'expo.out', stagger: 0.025, delay: 0.25, transformOrigin: '50% 100% -20px' });
    }
    const inner = hero.querySelector('.hero-inner, .inner');
    gsap.to(inner, { yPercent: 28, opacity: 0, scale: 0.94, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
    const back = hero.querySelector('.hero3d, canvas.sky');
    if (back) gsap.to(back, { scale: 1.18, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
  }

  /* chapter titles: words climb in as they enter */
  document.querySelectorAll('h2.ch-title, .verdict-head h2, .section-head h2, .atlas-cta h2').forEach(h => {
    const s = SplitText.create(h, { type: 'words', wordsClass: 'wd', mask: 'words' });
    gsap.from(s.words, { yPercent: 105, duration: 1.1, ease: 'expo.out', stagger: 0.06, scrollTrigger: { trigger: h, start: 'top 85%', once: true } });
  });

  /* 3D stages swing into place */
  document.querySelectorAll('.stage3d').forEach(s => {
    gsap.fromTo(s, { rotateX: 14, y: 80, transformPerspective: 1400 }, { rotateX: 0, y: 0, ease: 'none', scrollTrigger: { trigger: s, start: 'top bottom', end: 'top 30%', scrub: 0.6 } });
  });

  /* stats + verse frames drift with parallax */
  document.querySelectorAll('.verse, .takeaway').forEach(el => gsap.fromTo(el, { y: 40 }, { y: -20, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } }));

  if (fine) {
    /* magnetic primary buttons */
    document.querySelectorAll('.btn:not(.ghost)').forEach(b => {
      const xTo = gsap.quickTo(b, 'x', { duration: .5, ease: 'power3' }), yTo = gsap.quickTo(b, 'y', { duration: .5, ease: 'power3' });
      b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); xTo((e.clientX - r.left - r.width / 2) * .25); yTo((e.clientY - r.top - r.height / 2) * .35); });
      b.addEventListener('pointerleave', () => { xTo(0); yTo(0); });
    });
    /* cards tilt toward the cursor */
    document.querySelectorAll('.card, .next-card, .atlas-cta').forEach(c => {
      c.style.transformStyle = 'preserve-3d';
      const rx = gsap.quickTo(c, 'rotateX', { duration: .6, ease: 'power3' }), ry = gsap.quickTo(c, 'rotateY', { duration: .6, ease: 'power3' });
      gsap.set(c, { transformPerspective: 900 });
      c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect(); ry(((e.clientX - r.left) / r.width - .5) * 10); rx(-((e.clientY - r.top) / r.height - .5) * 8); });
      c.addEventListener('pointerleave', () => { rx(0); ry(0); });
    });
  }

  /* home grid: cards cascade in */
  const cards = document.querySelectorAll('.grid .card');
  if (cards.length) ScrollTrigger.batch(cards, { start: 'top 92%', once: true, onEnter: b => gsap.from(b, { y: 70, opacity: 0, rotateX: -12, duration: 1.1, ease: 'expo.out', stagger: .07, transformPerspective: 900 }) });

  // chapters unlocked later change page height
  addEventListener('chapterunlock', () => ScrollTrigger.refresh());
}

export { gsap, ScrollTrigger };
