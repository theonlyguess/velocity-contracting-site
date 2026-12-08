// Velocity parallax preview: every transform is a pure function of scroll progress p.
(() => {
  const qs = new URLSearchParams(location.search);
  const SHOT = qs.get('screenshot') === '1';
  const REDUCED = qs.get('reducedMotion') === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FINE = matchMedia('(pointer: fine)').matches && !REDUCED;

  // Transition windows between consecutive scenes; rests fill the gaps.
  const T = [[0.13, 0.19], [0.31, 0.37], [0.49, 0.55], [0.67, 0.73], [0.85, 0.91]];
  const K = { scene: 1, mid: 1.22, near: 1.55, copy: 1.1, cover: 1.15 }; // transition speed, viewport heights
  const D = { scene: 2, mid: 4.5, near: 9, copy: 3, cover: 7 };        // in-scene drift during a rest, vh
  const PX = { scene: 6, mid: -14, near: -30, copy: 0, cover: -4 };    // pointer parallax, px

  const scenes = [...document.querySelectorAll('.scene')].map((el, i) => ({
    el, i,
    scene: el.querySelector('.l-scene'), mid: el.querySelector('.l-mid'), near: el.querySelector('.l-near'),
    copy: el.querySelector('.copy'), cover: el.querySelector('.cover'),
    enter: i > 0 ? T[i - 1] : null, exit: T[i] || null,
  }));
  if (SHOT) document.body.classList.add('shot');
  const hdr = document.getElementById('hdr');
  const loader = document.getElementById('stage-loader');

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - innerHeight);

  let target = 0, cur = 0, mx = 0, my = 0, tmx = 0, tmy = 0, raf = 0;

  function phase(s, p) {
    if (s.enter && p < s.enter[0]) return { vis: false };
    if (s.exit && p > s.exit[1]) return { vis: false };
    if (s.enter && p <= s.enter[1]) return { vis: true, mode: 'enter', t: ease((p - s.enter[0]) / (s.enter[1] - s.enter[0])) };
    if (s.exit && p >= s.exit[0]) return { vis: true, mode: 'exit', t: ease((p - s.exit[0]) / (s.exit[1] - s.exit[0])) };
    const rs = s.enter ? s.enter[1] : 0, re = s.exit ? s.exit[0] : 1;
    return { vis: true, mode: 'rest', d: clamp((p - rs) / (re - rs)) };
  }

  function reducedVisible(s, p) {
    const from = s.enter ? (s.enter[0] + s.enter[1]) / 2 : -1;
    const to = s.exit ? (s.exit[0] + s.exit[1]) / 2 : 2;
    return p >= from && p < to;
  }

  function place(el, kind, ph, vh) {
    if (!el) return;
    let y = 0, scale = 1, op = 1, blur = 0;
    if (ph.mode === 'enter') {
      y = (1 - ph.t) * 100 * K[kind];
      if (kind === 'copy') op = clamp((ph.t - 0.35) / 0.5);
    } else if (ph.mode === 'exit') {
      y = -D[kind] - ph.t * 100 * K[kind];
      if (kind === 'copy' || kind === 'cover') op = clamp(1 - ph.t * 1.6);
      if (kind === 'near') blur = ph.t * 10;
      if (kind === 'near') scale = 1.04 + ph.t * 0.08;
    } else {
      y = -ph.d * D[kind];
      if (kind === 'near') scale = 1 + ph.d * 0.04;
    }
    const px = FINE ? mx * PX[kind] : 0, py = FINE ? my * PX[kind] * 0.5 : 0;
    el.style.transform = `translate3d(${px.toFixed(2)}px, ${(y * vh / 100 + py).toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    el.style.opacity = op < 0.999 ? op.toFixed(3) : '';
    el.style.filter = blur > 0.25 ? `blur(${blur.toFixed(2)}px)` : 'none';
  }

  function render() {
    const p = cur, vh = innerHeight;
    let themeScene = scenes[0];
    for (const s of scenes) {
      if (REDUCED) {
        const on = reducedVisible(s, p);
        s.el.classList.toggle('on', on);
        s.el.style.clipPath = '';
        for (const k of ['scene', 'mid', 'near', 'copy', 'cover']) if (s[k]) { s[k].style.transform = ''; s[k].style.opacity = ''; s[k].style.filter = 'none'; }
        if (on) themeScene = s;
        continue;
      }
      const ph = phase(s, p);
      s.el.classList.toggle('on', ph.vis);
      if (!ph.vis) { s.el.style.clipPath = ''; continue; }
      s.el.style.clipPath = ph.mode === 'enter' ? `inset(${((1 - ph.t) * vh).toFixed(2)}px 0 0 0)` : '';
      for (const k of ['scene', 'mid', 'near', 'copy', 'cover']) place(s[k], k, ph, vh);
      if (ph.mode === 'rest' || (ph.mode === 'enter' && ph.t > 0.9) || (ph.mode === 'exit' && ph.t < 0.9)) themeScene = s;
    }
    const show = p > 0.015;
    hdr.classList.toggle('show', show);
    hdr.inert = !show;
    hdr.dataset.theme = themeScene.el.classList.contains('light') ? 'light' : 'dark';
  }

  function tick() {
    raf = 0;
    const smooth = !(SHOT || REDUCED);
    cur = smooth ? cur + (target - cur) * 0.14 : target;
    if (Math.abs(target - cur) < 1e-5) cur = target;
    mx += (tmx - mx) * 0.08; my += (tmy - my) * 0.08;
    render();
    if (cur !== target || Math.abs(tmx - mx) > 1e-3 || Math.abs(tmy - my) > 1e-3) raf = requestAnimationFrame(tick);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  addEventListener('scroll', () => { target = clamp(scrollY / maxScroll()); kick(); }, { passive: true });
  addEventListener('resize', () => { target = clamp(scrollY / maxScroll()); cur = target; render(); });
  if (FINE) addEventListener('pointermove', (e) => { tmx = (e.clientX / innerWidth) * 2 - 1; tmy = (e.clientY / innerHeight) * 2 - 1; kick(); }, { passive: true });

  // Buttons: every visible control does something real.
  document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => document.getElementById(b.dataset.open).showModal()));
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));

  // Contact form: no server on a static host, so it opens a filled-in email to contact@.
  const form = document.getElementById('contact-form');
  if (form) form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(form), v = (k) => String(f.get(k) || '').trim();
    const subject = `Solicitation inquiry from ${v('name')}${v('org') ? ', ' + v('org') : ''}`;
    const body = [
      `Name: ${v('name')}`, `Organization: ${v('org')}`, `Email: ${v('email')}`, `Phone: ${v('phone')}`, '',
      v('msg'),
    ].join('\n');
    const url = `mailto:contact@velocitycontractingllc.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.__lastMailto = url; // read by the form test
    location.href = url;
  });

  document.getElementById('brand').addEventListener('click', (e) => { e.preventDefault(); scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' }); });

  // Boot: start at ?p= if given, gate the loader on the visible plates actually decoding.
  const p0 = qs.has('p') ? clamp(parseFloat(qs.get('p')) || 0) : 0;
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  scrollTo(0, p0 * maxScroll());
  target = cur = p0;
  render();

  const ready = (img) => new Promise((res) => {
    if (img.complete && img.naturalWidth > 0) return res();
    const done = () => res();
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
    setTimeout(done, 10000);
  });
  const visibleImgs = [...document.querySelectorAll('.scene.on img')];
  Promise.all([...visibleImgs.map(ready), document.fonts ? document.fonts.ready : null]).then(() => {
    if (SHOT) {
      loader.style.display = 'none';
      requestAnimationFrame(() => requestAnimationFrame(() => { document.body.id = 'screenshot-ready'; }));
    } else {
      loader.classList.add('gone');
      setTimeout(() => { loader.style.display = 'none'; }, 600);
    }
    // Warm-decode the remaining plates so later scenes never flash blank.
    document.querySelectorAll('.scene:not(.on) img').forEach((img) => img.decode && img.decode().catch(() => {}));
  });
})();
