/* Cielo animado: dibuja en un canvas la hora, las nubes, la lluvia, el viento y la luna reales. */
type RGB = number[];
type Point = [number, number];
export interface SkyState { el: number; x: number; cloud: number; rain: number; snow: number; storm: number; fog: number; wind: number; moon: number; flip: number; dust: number }

export function createScene(canvas: HTMLCanvasElement, onInk: (color: string) => void) {
  const ctx = canvas.getContext('2d')!;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const TAU = Math.PI * 2;
  let W = 0, H = 0, raf = 0, last = 0, time = 0, visible = true, ink = '', ready = false;
  const goal: SkyState = { el: 1, x: .5, cloud: 0, rain: 0, snow: 0, storm: 0, fog: 0, wind: 8, moon: .5, flip: 1, dust: 0 };
  const cur = { ...goal };

  const rgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => v + (b[i] - v) * t);
  const css = (c: RGB, a = 1) => `rgba(${c.map(Math.round).join()},${a})`;
  const lum = (c: RGB) => { const [r, g, b] = c.map((v) => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

  // altura del sol -> [arriba, medio, horizonte]
  const SKY = ([[-1, '#0A1430', '#16264D', '#2C4070'], [-.3, '#0E1A3C', '#22315F', '#4A4F80'], [-.06, '#1C2A5C', '#51457F', '#D67F6E'], [.1, '#7FB0DC', '#F3B88C', '#FFD79A'], [.35, '#6DB8EC', '#A3D5F3', '#DDF0F8'], [1, '#5FB2EC', '#97D0F4', '#D3ECF9']] as [number, string, string, string][])
    .map(([el, ...c]) => ({ el, c: c.map(rgb) }));
  const GREY = ['#8398AA', '#A6B7C4', '#CBD5DB'].map(rgb), DARK = ['#1A2436', '#2A364B', '#455268'].map(rgb);
  function sky() {
    let i = 1; while (i < SKY.length - 1 && cur.el > SKY[i].el) i++;
    const a = SKY[i - 1], b = SKY[i], t = clamp((cur.el - a.el) / (b.el - a.el));
    const grey = Math.max(cur.rain, cur.snow, clamp((cur.cloud - .6) / .4)) * .85, day = clamp((cur.el + .1) / .3);
    return [0, 1, 2].map((k) => mix(mix(a.c[k], b.c[k], t), mix(DARK[k], GREY[k], day), grey));
  }

  /* Elementos fijos */
  const r = rnd(77);
  const stars = Array.from({ length: 110 }, () => ({ x: r(), y: r() * .75, s: .5 + r() * 1.1, p: r() * TAU, v: .6 + r() * 1.6 }));
  const drops = Array.from({ length: 170 }, () => ({ x: r(), y: r(), z: .5 + r() * .5, p: r() * TAU }));
  const clouds = Array.from({ length: 9 }, (_, i) => ({ x: (i * .381 + .05) % 1, y: .43 + r() * .2, s: .6 + r() * .7, k: i % 3, z: .5 + r() * .7 }));
  const noise = (seed: number) => { const g = rnd(seed), v = Array.from({ length: 256 }, g); return (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return v[i & 255] * (1 - u) + v[(i + 1) & 255] * u; }; };
  const n1 = noise(11), n2 = noise(29), n3 = noise(53), n4 = noise(97);

  function puff(seed: number, color: RGB, base: RGB) {
    const c = document.createElement('canvas'); c.width = 320; c.height = 150;
    const g = c.getContext('2d')!, q = rnd(seed);
    for (let i = 0; i < 26; i++) {
      const u = q(), R = 22 + 40 * Math.sin(Math.PI * u) * (.5 + q() * .5), x = 45 + u * 230, y = 112 - R * (.35 + q() * .55);
      const d = g.createRadialGradient(x, y - R * .25, R * .1, x, y, R);
      d.addColorStop(0, css(color, .95)); d.addColorStop(.6, css(mix(color, base, .35), .7)); d.addColorStop(1, css(base, 0));
      g.fillStyle = d; g.fillRect(x - R, y - R, 2 * R, 2 * R);
    }
    return c;
  }
  const white = [3, 8, 14].map((s) => puff(s, [255, 255, 255], [214, 228, 239])), dark = [3, 8, 14].map((s) => puff(s, [122, 137, 156], [66, 80, 100]));

  let ridges: Point[][] = [], trees: { x: number; h: number; w: number; p: number; b: number }[] = [];
  function build() {
    const u = Math.max(W, 390) / 390 > 1.6 ? 1.6 : Math.max(W, 390) / 390, step = 3;
    const line = (f: (x: number) => number) => { const p: Point[] = []; for (let x = 0; x <= W + step; x += step) p.push([x, f(x / u)]); return p; };
    const peak = (n: (x: number) => number, x: number, s: number) => { const v = 1 - Math.abs(2 * n(x * s) - 1); return v * v; };
    ridges = [
      line((x) => H * (.83 - .2 * peak(n1, x + 40, .012) - .05 * n2(x * .04)) - 5 * peak(n3, x, .11) - 2.5 * n4(x * .3)),
      line((x) => H * (.88 - .1 * peak(n2, x, .014) - .02 * n1(x * .06)) - 3 * n3(x * .16)),
      line((x) => H * (.935 - .035 * n3(x * .011)) - 1.5 * n1(x * .1))
    ];
    const q = rnd(5); trees = [];
    for (let x = 14; x < W; x += 13 + q() * 12) { if (n4(x / u * .018) > .42) trees.push({ x, h: H * (.075 + q() * .065), w: 5 + q() * 3, p: q() * TAU, b: q() * .03 }); }
  }
  function area(p: Point[]) { ctx.beginPath(); ctx.moveTo(0, H); p.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.lineTo(W, H); ctx.closePath(); }

  let intro = 0;
  let bolt: { p: Point[]; a: number } | null = null, nextBolt = 2.5;
  function lightning(dt: number) {
    if (calm.matches || cur.storm < .5) { bolt = null; return; }
    nextBolt -= dt;
    if (nextBolt < 0) {
      nextBolt = 6 + Math.random() * 6; let x = W * (.2 + Math.random() * .6), y = H * .42; const p: Point[] = [[x, y]];
      while (y < H * .8) { x += (Math.random() - .5) * 26; y += 9 + Math.random() * 14; p.push([x, y]); }
      bolt = { p, a: 1 };
    }
    if (bolt && (bolt.a -= dt * 1.6) <= 0) bolt = null;
    if (!bolt) return;
    ctx.fillStyle = `rgba(225,235,255,${bolt.a * .16})`; ctx.fillRect(0, 0, W, H);
    ctx.beginPath(); bolt.p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineJoin = 'round'; ctx.strokeStyle = `rgba(190,210,255,${bolt.a * .35})`; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${bolt.a})`; ctx.lineWidth = 2; ctx.stroke();
  }

  function draw(dt: number) {
    const [top, mid, low] = sky(), day = clamp((cur.el + .1) / .3), S = Math.min(1.5, Math.max(1, W / 420));
    const nextInk = lum(mix(top, mid, .45)) > .19 ? '#0E2238' : '#FFFFFF';
    if (nextInk !== ink) { ink = nextInk; onInk(ink); }
    let g = ctx.createLinearGradient(0, 0, 0, H * .86);
    g.addColorStop(0, css(top)); g.addColorStop(.6, css(mid)); g.addColorStop(1, css(low));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    const starA = clamp((-cur.el - .05) / .3) * clamp(1.1 - cur.cloud);
    if (starA > .01) for (const s of stars) { ctx.fillStyle = `rgba(255,255,255,${starA * (.45 + .4 * Math.sin(time * s.v + s.p))})`; ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.s, 0, TAU); ctx.fill(); }

    // cada tanto, una estrella fugaz
    const fall = (time % 9) / .9, seed = Math.floor(time / 9) * 7.31;
    if (starA > .4 && fall < 1 && !calm.matches) {
      const x = W * (.35 + .55 * (seed % 1)) - fall * 130, y = H * (.12 + .25 * ((seed * 1.7) % 1)) + fall * 60;
      g = ctx.createLinearGradient(x, y, x + 60, y - 28); g.addColorStop(0, `rgba(255,255,255,${starA * Math.sin(Math.PI * fall)})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 60, y - 28); ctx.stroke();
    }

    // sol y luna
    const hide = clamp(1.25 - cur.cloud * .7 - cur.rain * .6), sunA = clamp((cur.el + .12) / .1), px = W * (.1 + .8 * cur.x), py = (e: number) => H * (.8 - .27 * e);
    if (sunA > 0) {
      const y = py(cur.el), warm = mix([255, 150, 80], [255, 236, 170], clamp(cur.el * 2.2)), R = 150 * S * (1 + .035 * Math.sin(time * .9));
      g = ctx.createRadialGradient(px, y, 8, px, y, R); g.addColorStop(0, css(warm, .85 * sunA * hide)); g.addColorStop(.3, css(warm, .28 * sunA * hide)); g.addColorStop(1, css(warm, 0));
      ctx.fillStyle = g; ctx.fillRect(px - R, y - R, 2 * R, 2 * R);
      ctx.fillStyle = css(mix([255, 176, 92], [255, 219, 88], clamp(cur.el * 3)), sunA * clamp(hide + .15)); ctx.beginPath(); ctx.arc(px, y, 23 * S, 0, TAU); ctx.fill();
    }
    const moonA = clamp((-cur.el - .05) / .15);
    if (moonA > 0) {
      const y = py(-cur.el), R = 19 * S, e = cur.moon < .5 ? cur.moon : 1 - cur.moon, k = Math.cos(TAU * e), G = R * 5;
      g = ctx.createRadialGradient(px, y, R * .6, px, y, G); g.addColorStop(0, `rgba(205,220,255,${.4 * moonA * hide})`); g.addColorStop(1, 'rgba(205,220,255,0)');
      ctx.fillStyle = g; ctx.fillRect(px - G, y - G, 2 * G, 2 * G);
      ctx.save(); ctx.translate(px, y); ctx.scale(cur.flip < 0 ? -1 : 1, 1); ctx.globalAlpha = moonA * clamp(hide + .1);
      ctx.fillStyle = 'rgba(150,170,215,.22)'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
      ctx.fillStyle = '#F1F4FB'; ctx.beginPath(); ctx.arc(0, 0, R, -Math.PI / 2, Math.PI / 2); ctx.ellipse(0, 0, Math.abs(k) * R, R, 0, Math.PI / 2, -Math.PI / 2, k > 0); ctx.fill(); ctx.restore();
    }

    // cordillera
    const night = mix([13, 23, 48], [62, 104, 146], day), dim = clamp(cur.rain * .5 + cur.fog * .6);
    area(ridges[0]); g = ctx.createLinearGradient(0, H * .55, 0, H * .88); const far = mix(night, low, .34);
    g.addColorStop(0, css(mix(far, night, .35))); g.addColorStop(1, css(mix(far, low, .5 + dim * .4))); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath(); ridges[0].forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    for (let i = ridges[0].length - 1; i >= 0; i--) { const [x, y] = ridges[0][i]; ctx.lineTo(x, y + Math.max(0, H * .755 - y) * (.18 + .75 * n4(x * .13 / S))); }
    ctx.fillStyle = css(mix(mix(low, night, .45), [255, 255, 255], .25 + day * .62), .92 - dim * .4); ctx.fill();

    // nubes
    const speed = (3 + cur.wind * .55) * dt / Math.max(W, 390), shade = clamp(Math.max(cur.rain, cur.storm, cur.cloud - .75) * 1.1 + (1 - day) * .75);
    clouds.forEach((c, i) => {
      if (!calm.matches) c.x = (c.x + speed * c.z + 1) % 1;
      const a = clamp(cur.cloud * 10 - i) * (.55 + .4 * day); if (a <= .01) return;
      const w = 210 * c.s * S, h = w * .47, x = c.x * (W + w) - w, y = c.y * H + Math.sin(time * .25 + i) * 3;
      ctx.globalAlpha = a * (1 - shade); if (shade < 1) ctx.drawImage(white[c.k], x, y, w, h);
      ctx.globalAlpha = a * shade; if (shade > 0) ctx.drawImage(dark[c.k], x, y, w, h);
    });
    ctx.globalAlpha = 1;
    lightning(dt);

    // una bandada, solo de día y con buen tiempo
    const flock = clamp((day - .5) * 3) * clamp(1 - cur.rain * 4) * clamp(1 - cur.snow * 4) * clamp((50 - cur.wind) / 15) * (1 - cur.dust);
    if (flock > .02) {
      const pass = (time / 30 + .12) % 1;
      ctx.strokeStyle = `rgba(22,44,68,${.75 * flock})`; ctx.lineWidth = 1.7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let i = 0; i < 7; i++) {
        const k = i % 2 ? 1 : -1, n = Math.ceil(i / 2), x = pass * (W + 200) - 60 - n * 15, y = H * (.56 - .05 * Math.sin(pass * Math.PI)) + k * n * 7 + Math.sin(time * 1.3 + i) * 2, w = 6.5 - n * .6, f = Math.sin(time * 7 + i * .9) * w * .55;
        ctx.beginPath(); ctx.moveTo(x - w, y - f); ctx.quadraticCurveTo(x - w * .4, y - w * .35 - f * .2, x, y); ctx.quadraticCurveTo(x + w * .4, y - w * .35 - f * .2, x + w, y - f); ctx.stroke();
      }
    }

    area(ridges[1]); g = ctx.createLinearGradient(0, H * .76, 0, H * .95); g.addColorStop(0, css(mix(night, [20, 40, 66], .35))); g.addColorStop(1, css(mix(mix(night, [20, 40, 66], .2), low, .22 + dim * .3))); ctx.fillStyle = g; ctx.fill();

    if (cur.fog > .02) { g = ctx.createLinearGradient(0, H * .35, 0, H); g.addColorStop(0, css(low, 0)); g.addColorStop(.7, css(low, .8 * cur.fog)); g.addColorStop(1, css(low, .6 * cur.fog)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }

    // álamos que se doblan con el viento
    const soil = mix([8, 16, 32], [27, 66, 72], day * (1 - cur.rain * .35));
    ctx.fillStyle = css(soil);
    for (const t of trees) {
      const y = H * (.945 + t.b), sway = (cur.wind * .16 + Math.sin(time * (1.1 + cur.wind * .035) + t.p) * (.5 + cur.wind * .11)) * t.h / 55;
      ctx.beginPath(); ctx.moveTo(t.x - t.w * .3, y); ctx.bezierCurveTo(t.x - t.w, y - t.h * .35, t.x - t.w * .7 + sway * .4, y - t.h * .75, t.x + sway, y - t.h);
      ctx.bezierCurveTo(t.x + t.w * .7 + sway * .4, y - t.h * .75, t.x + t.w, y - t.h * .35, t.x + t.w * .3, y); ctx.fill();
    }
    area(ridges[2]); ctx.fill();

    // Zonda: tierra en suspensión que cruza la pantalla
    if (cur.dust > .02) {
      const d = cur.dust, earth = mix([70, 52, 44], [214, 168, 112], day);
      g = ctx.createLinearGradient(0, H * .3, 0, H); g.addColorStop(0, css(earth, 0)); g.addColorStop(.6, css(earth, .5 * d)); g.addColorStop(1, css(earth, .72 * d)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.lineCap = 'round'; ctx.lineWidth = 1.4; ctx.strokeStyle = css(mix(earth, [255, 240, 215], .55), .6 * d); ctx.beginPath();
      for (let i = 0; i < 70; i++) { const p = drops[i], x = ((p.x + time * (.16 + p.z * .22)) % 1) * (W + 120) - 60, y = H * (.5 + p.y * .48) + Math.sin(time * 2 + p.p) * 5, l = 14 + 30 * p.z; ctx.moveTo(x, y); ctx.quadraticCurveTo(x + l / 2, y - 3 * Math.sin(p.p), x + l, y); }
      ctx.stroke();
    }

    // lluvia y nieve
    const slant = clamp(cur.wind / 60) * .55 + .06;
    if (cur.rain > .02) {
      ctx.strokeStyle = day > .5 ? 'rgba(245,250,255,.62)' : 'rgba(190,212,245,.5)'; ctx.lineWidth = 1.3; ctx.lineCap = 'round'; ctx.beginPath();
      for (let i = 0; i < drops.length * cur.rain; i++) { const d = drops[i]; if (!calm.matches) d.y = (d.y + dt * 1.5 * d.z) % 1; const y = d.y * (H + 40) - 20, x = ((d.x * W + y * slant) % W + W) % W, l = 15 * d.z; ctx.moveTo(x, y); ctx.lineTo(x + l * slant, y + l); }
      ctx.stroke();
    }
    if (cur.snow > .02) {
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      for (let i = 0; i < drops.length * cur.snow; i++) { const d = drops[i]; if (!calm.matches) d.y = (d.y + dt * .13 * d.z) % 1; const y = d.y * (H + 20) - 10, x = ((d.x * W + y * slant + Math.sin(time + d.p) * 9) % W + W) % W; ctx.beginPath(); ctx.arc(x, y, 1.1 + d.z * 1.8, 0, TAU); ctx.fill(); }
    }
  }

  function frame(now: number) {
    raf = 0; if (!W) return;
    const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; time += dt;
    const k = calm.matches ? 1 : 1 - Math.exp(-dt * (intro > 0 ? 2.4 : 5));
    intro -= dt;
    for (const key of Object.keys(goal) as (keyof SkyState)[]) cur[key] += (goal[key] - cur[key]) * k;
    draw(dt);
    if (!calm.matches) wake();
  }
  function wake() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame); }
  function resize() {
    const b = canvas.getBoundingClientRect(); if (!b.width || !b.height) return;
    const d = Math.min(2, devicePixelRatio || 1); W = b.width; H = b.height; canvas.width = Math.round(W * d); canvas.height = Math.round(H * d); ctx.setTransform(d, 0, 0, d, 0, 0);
    build(); if (ready) draw(0); wake();
  }
  const size = new ResizeObserver(resize), seen = new IntersectionObserver((e) => { visible = e[0].isIntersecting; wake(); });
  size.observe(canvas); seen.observe(canvas);
  document.addEventListener('visibilitychange', wake);
  calm.addEventListener('change', wake);

  return {
    set(next: SkyState) { Object.assign(goal, next); if (!ready) {
      Object.assign(cur, goal); ready = true;
      // Al abrir, el sol (o la luna) sube desde el horizonte hasta su lugar
      if (!calm.matches) { intro = 2; cur.el = goal.el > 0 ? .02 : -.12; cur.x = Math.max(0, goal.x - .3); cur.cloud *= .3; }
    } goal.flip = next.flip; cur.flip = next.flip; cur.moon = next.moon; if (W) wake(); },
    destroy() { cancelAnimationFrame(raf); W = 0; size.disconnect(); seen.disconnect(); document.removeEventListener('visibilitychange', wake); calm.removeEventListener('change', wake); }
  };
}
