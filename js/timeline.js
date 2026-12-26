// The arrangement view: the whole song left to right, one lane per track, plus filter and effects.
import { S, E, SMP, TRACKS, FX, section, cutRate } from './engine.js';
import { K, DIM, MID, samplePeaks } from './art.js';

const GUT = 56, NAMES = 24, RULER = 46, MINB = 12, MAXB = 400, HOLD = 380;
const COL = [K[2], K[0], K[1], K[3], MID], LANES = [...TRACKS.map(t => t.name), 'Filter', 'Effects'], WEIGHT = [1.15, 1, 1, 1.15, 1.15, 1, .7];
const TAGS = ['', 'Intro', 'Verse', 'Build', 'Drop', 'Break', 'Outro'], LENS = [[0, 'Whole'], [4, '1 beat'], [8, '2 beats'], [16, '1 bar']];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function timeline(root, h) {
  let sel = 0, ppb = 40, sx = 0, fitted = true, W = 0, H = 0, dpr = 1, dirty = true, starts = [0], tops = [], userAt = -1e9, shownPlay = null, lastTap = null, g2 = null, drop = null, hot = null; // hot: [block, lane] a lesson points at, lane -1 is the block's name
  const slow = matchMedia('(prefers-reduced-motion: reduce)');
  const cache = el('canvas'), cg = cache.getContext('2d'); let c0 = 0, cw = 0;

  /* ---------- DOM ---------- */
  root.classList.add('tl-root');
  const btn = (text, fn, cls = '') => { const b = el('button', 'tl-btn ' + cls, text); b.type = 'button'; b.onclick = fn; return b; };
  const bar = el('div', 'tl-bar'), screen = el('div', 'tl-screen'), cv = el('canvas', 'tl-cv'), g = cv.getContext('2d'), empty = el('div', 'tl-empty'), insp = el('div', 'tl-insp'), live = el('p', 'tl-sr');
  cv.tabIndex = 0; cv.setAttribute('role', 'application'); live.setAttribute('aria-live', 'polite');
  const play = btn('Play', () => { if (!E.playing && !E.songOn && S.song.length) h.seek(Math.max(0, sel)); h.toggle(); frame(); }, 'tl-play');
  const loop = btn('Loop section', () => { E.loopSec = !E.loopSec; if (E.loopSec && S.song.length && (E.songPos !== sel || !E.songOn)) h.seek(sel); sync(); });
  bar.append(play, loop, btn('Fit', () => { fit(); }), btn('Close', () => h.close(), 'tl-close'));
  empty.append(el('p', '', 'Your song is empty.'), el('p', 'tl-dim', 'Line up patterns here to make a whole track.'), btn('Add this pattern', () => edit(() => { S.song.push(section(E.pat)); sel = S.song.length - 1; fitted = true; }), 'tl-hot'));
  screen.append(cv, empty);

  const stepper = (label, prev, next) => { const box = el('div', 'tl-step'), a = btn('‹', prev), b = btn('›', next), v = el('span'); a.ariaLabel = 'Previous ' + label; b.ariaLabel = 'Next ' + label; v.append(el('small', '', label), el('b')); box.append(a, v, b); return { box, val: v.lastChild }; };
  const cur = () => S.song[sel];
  const move = d => { const to = sel + d; if (to < 0 || to >= S.song.length) return; edit(() => reorder(sel, to)); reveal(); };
  const reorder = (from, to) => { const [x] = S.song.splice(from, 1); S.song.splice(to, 0, x); if (E.songPos === from) E.songPos = to; else if (from < E.songPos && to >= E.songPos) E.songPos--; else if (from > E.songPos && to <= E.songPos) E.songPos++; sel = to; };
  const insert = x => edit(() => { S.song.splice(sel + 1, 0, x); if (E.songPos > sel) E.songPos++; sel++; });
  const del = () => { if (!cur()) return; edit(() => { S.song.splice(sel, 1); if (E.songPos > sel) E.songPos--; E.songPos = clamp(E.songPos, 0, Math.max(0, S.song.length - 1)); sel = Math.min(sel, S.song.length - 1); }); };
  const toggle = (i, t) => { sel = i; edit(() => { S.song[i].off[t] = !S.song[i].off[t]; }); };
  const stepPat = d => edit(() => { cur().p = (cur().p + d + 16) % 16; });
  const stepFx = d => edit(() => { const n = FX.length + 1, v = ((cur().fx ?? -1) + 1 + d + n) % n - 1; cur().fx = v < 0 ? null : v; });
  const name = btn('', () => edit(() => { cur().tag = TAGS[(TAGS.indexOf(cur().tag) + 1) % TAGS.length]; }), 'tl-two tl-name');
  name.append(el('small', '', 'Name'), el('b'));
  const pat = stepper('Pattern', () => stepPat(-1), () => stepPat(1)), fx = stepper('Effect', () => stepFx(-1), () => stepFx(1)); pat.box.classList.add('tl-pat'); fx.box.classList.add('tl-fx');
  const len = btn('', () => edit(() => { const i = LENS.findIndex(l => l[0] === cur().fxLen); cur().fxLen = LENS[(i + 1) % LENS.length][0]; }), 'tl-two tl-len');
  len.append(el('small', '', 'Effect length'), el('b'));
  const left = btn('Move left', () => move(-1), 'tl-move'), right = btn('Move right', () => move(1), 'tl-move');
  const build = btn('Make a build', () => { edit(() => { const s = cur(); Object.assign(s, { tag: 'Build', f0: 0, f1: .75, fx: 2, fxLen: 4 }); s.off[0] = false; s.off[1] = true; }); h.toast('Build made: the filter rises, bass drops out, then a roll.'); }, 'tl-hot tl-build');
  insp.append(name, pat.box, fx.box, len, build, btn('Duplicate', () => insert(structuredClone(cur())), 'tl-move'), btn('Add after', () => insert(section(E.pat)), 'tl-move'), left, right, btn('Delete', del, 'tl-del'));
  root.replaceChildren(bar, screen, insp, live);

  /* ---------- state ---------- */
  function edit(fn) { h.snap(); fn(); h.changed(); render(); }
  function layout() {
    starts = [0]; for (const s of S.song) starts.push(starts.at(-1) + S.patterns[s.p].bars);
    const total = WEIGHT.reduce((a, b) => a + b); let y = RULER; tops = WEIGHT.map(w => { const t = y; y += (H - RULER) * w / total; return t; }); tops.push(H);
  }
  const bars = () => starts.at(-1), vw = () => Math.max(1, W - GUT), maxX = () => Math.max(0, bars() * ppb - vw());
  const scrollTo = x => { sx = clamp(x, 0, maxX()); };
  const X = bar => GUT + bar * ppb - sx, barAt = x => (x - GUT + sx) / ppb;
  const secAt = bar => { let i = 0; while (i < S.song.length - 1 && bar >= starts[i + 1]) i++; return i; };
  function fit() { fitted = true; layout(); if (bars()) ppb = clamp((vw() - 2) / bars(), MINB, MAXB); sx = 0; dirty = true; frame(); }
  function zoom(to, x) { const at = barAt(x); ppb = clamp(to, MINB, MAXB); fitted = false; scrollTo(at * ppb - (x - GUT)); dirty = true; userAt = performance.now(); }
  function reveal() { if (sel < 0) return; const a = starts[sel] * ppb, b = starts[sel + 1] * ppb; if (a < sx) scrollTo(a); else if (b > sx + vw()) scrollTo(Math.min(a, b - vw())); }
  function describe(i) { const s = S.song[i]; if (!s) return 'No section selected'; const off = TRACKS.filter((_, t) => s.off[t]).map(t => t.name); return `Section ${i + 1} of ${S.song.length}${s.tag ? ', ' + s.tag : ''}, pattern ${s.p + 1}, ${off.length ? 'silent: ' + off.join(', ') : 'all tracks playing'}${s.fx !== null ? ', effect ' + FX[s.fx] : ''}`; }
  let said = '';
  function sync() {
    const s = cur(); empty.hidden = !!S.song.length; insp.hidden = !s;
    loop.setAttribute('aria-pressed', E.loopSec);
    cv.setAttribute('aria-label', `Timeline, ${S.song.length} sections, ${bars()} bars, ${clock(bars() * 240 / S.bpm)}. Left and right pick a section, 1 to 5 switch its tracks, Delete removes it.`);
    const d = describe(sel); if (d !== said) live.textContent = said = d;
    if (!s) return;
    name.lastChild.textContent = s.tag || 'None'; pat.val.textContent = s.p + 1; fx.val.textContent = s.fx === null ? 'None' : FX[s.fx];
    len.lastChild.textContent = (LENS.find(l => l[0] === s.fxLen) || [0, s.fxLen + ' steps'])[1]; len.disabled = s.fx === null;
    left.disabled = sel === 0; right.disabled = sel === S.song.length - 1;
  }
  function render() {
    sel = S.song.length ? clamp(sel, 0, S.song.length - 1) : -1; layout();
    if (fitted && W && bars()) ppb = clamp((vw() - 2) / bars(), MINB, MAXB);
    scrollTo(sx); dirty = true; sync(); frame();
  }

  /* ---------- drawing ---------- */
  const font = (c, size, w = 600) => { c.font = `${w} ${size}px Archivo, system-ui, sans-serif`; };
  const firstFit = (c, list, w) => list.find(t => c.measureText(t).width <= w);
  const cuts = name => [name, name[0]];
  const filterY = v => { const top = tops[5] + 6, bot = tops[6] - 6; return (top + bot) / 2 - v * (bot - top) / 2; };
  const handleX = (i, end) => end ? X(starts[i + 1]) - 8 : X(starts[i]) + 8;

  // ranges are song-wide, so the same note sits at the same height in every section
  function ranges() {
    return TRACKS.map((_, t) => {
      const used = new Set(); for (const s of S.song) for (const e of S.patterns[s.p].ev[t]) used.add(e.p);
      const list = [...used].sort((a, b) => a - b); return { list, lo: list[0] ?? 0, hi: list.at(-1) ?? 0 };
    });
  }
  function content(c, t, sec, x, w, y, hh, range) {
    const s = S.song[sec], pt = S.patterns[s.p], n = pt.bars * 16, st = w / n, off = s.off[t], type = TRACKS[t].type, evs = [...pt.ev[t]].sort((a, b) => a.s - b.s);
    c.fillStyle = c.strokeStyle = COL[t]; c.lineWidth = 1;
    const box = (bx, by, bw, bh, alpha) => { if (off) { c.globalAlpha = .38; if (bw > 3 && bh > 3) c.strokeRect(bx + .5, by + .5, bw - 1, bh - 1); else c.fillRect(bx, by, 1, bh); } else { c.globalAlpha = alpha; c.fillRect(bx, by, bw, bh); } };
    evs.forEach((e, k) => {
      const ex = x + (e.s + (e.n || 0)) * st, v = clamp(e.v, 0, 1), rolls = e.r || 1;
      if (type === 'drum') {
        const rows = Math.max(1, range.list.length), rh = (hh - 8) / rows, row = range.list.indexOf(e.p);
        for (let r = 0; r < rolls; r++) box(ex + r * st / rolls, y + 4 + row * rh, Math.max(1.5, Math.min(st / rolls - 1, 9)), Math.max(2, rh - 1), .35 + .65 * v);
      } else if (type === 'synth') {
        const span = Math.max(7, range.hi - range.lo), mid = (range.hi + range.lo) / 2, nh = clamp((hh - 8) / (span + 1), 3, 8), ny = y + hh / 2 - (e.p - mid) / span * (hh - 8 - nh) - nh / 2, L = Math.min(e.l, n - e.s) * st / rolls;
        for (let r = 0; r < rolls; r++) box(ex + r * L, ny, Math.max(2, L - 1), nh, .55 + .45 * v);
      } else {
        const p = S.tracks[t].pads[e.p], smp = p && SMP.get(p.smp), pk = smp?.buf && samplePeaks(p.smp);
        const a = p ? Math.min(p.a, p.b) : 0, b = p ? Math.max(p.a, p.b) : 0, next = evs.find(o => o.s > e.s)?.s ?? n;
        let L = next - e.s, natural = L;
        if (pk) { natural = (b - a) * smp.buf.duration / cutRate(p) / (60 / S.bpm / 4); if (p.play !== 'Loop') L = Math.min(L, natural); if (p.play === 'Hold') L = Math.min(L, e.l); }
        const bw = Math.max(2, L * st - 1), mid = y + hh / 2;
        if (off || !pk) return box(ex, y + 5, bw, hh - 10, .25);
        c.globalAlpha = .18; c.fillRect(ex, y + 3, bw, hh - 6); c.globalAlpha = .5 + .5 * v; c.fillRect(ex, y + 3, 1, hh - 6);
        const from = Math.max(0, Math.floor(-ex)), to = Math.min(bw, cw - ex); // only the columns that land on the canvas
        for (let px = from; px < to; px += 2) {
          let f = (px / st % natural) / natural; if (p.dir === 'Backward') f = 1 - f;
          const i0 = Math.floor((a + (b - a) * f) * pk.length), i1 = Math.floor((a + (b - a) * clamp(f + (p.dir === 'Backward' ? -1 : 1) * 2 / st / natural, 0, 1)) * pk.length); let m = 0;
          for (let j = Math.min(i0, i1); j <= Math.max(i0, i1); j++) m = Math.max(m, pk[j] || 0);
          const half = Math.max(.5, Math.min(1, m * 1.2) * (hh - 8) / 2); c.fillRect(ex + px, mid - half, 1.5, half * 2);
        }
      }
    });
    c.globalAlpha = 1;
  }

  function paint() {
    const vis = vw(), total = Math.max(vis, bars() * ppb);
    cw = Math.min(total, Math.max(vis, Math.min(vis * 3, 4000 / dpr)));
    c0 = clamp(sx - (cw - vis) / 2, 0, total - cw); dirty = false;
    cache.width = Math.ceil(cw * dpr); cache.height = Math.ceil(H * dpr);
    const c = cg; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.textBaseline = 'middle';
    const range = ranges(), X0 = bar => bar * ppb - c0;
    // ruler: thin bar lines through the graph, a number and a time wherever there is room
    let every = 1; while (every * ppb < 46) every *= 2;
    c.fillStyle = '#0d1210'; c.fillRect(0, NAMES, cw, RULER - NAMES - 2);
    for (let b = Math.max(0, Math.floor(c0 / ppb) - every); b < bars() && X0(b) < cw; b++) {
      const x = X0(b); c.fillStyle = b % every ? '#26302b' : DIM; c.fillRect(x, b % every ? RULER - 7 : NAMES, 1, b % every ? 5 : RULER - NAMES - 2);
      if (b % every === 0 && b * ppb + 24 <= total) {
        font(c, 11); c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(b + 1, x + 4, NAMES + 11);
        const nw = c.measureText(b + 1).width, t = clock(b * 240 / S.bpm); font(c, 10, 500); c.fillStyle = MID; if (nw + c.measureText(t).width + 14 <= every * ppb) c.fillText(t, x + nw + 9, NAMES + 11);
      }
    }
    S.song.forEach((s, i) => {
      const x = X0(starts[i]), w = (starts[i + 1] - starts[i]) * ppb; if (x > cw || x + w < 0) return;
      const on = i === sel;
      for (let l = 0; l < 7; l++) { c.fillStyle = l < 5 && s.off[l] ? '#070908' : on ? '#202a25' : '#111614'; c.fillRect(x + 1, tops[l] + 1, w - 2, tops[l + 1] - tops[l] - 2); }
      for (let b = 1; b < S.patterns[s.p].bars; b++) { c.fillStyle = '#ffffff10'; c.fillRect(x + b * ppb, RULER, 1, H - RULER); }
      // name: stays in view while any of the block is
      c.fillStyle = on ? '#fff' : '#26302b'; c.beginPath(); c.roundRect(x + 1, 2, w - 2, NAMES - 4, 4); c.fill();
      const lx = Math.max(x, sx - c0), lw = x + w - lx; font(c, 11, 700); c.textAlign = 'left'; c.fillStyle = on ? '#000' : s.tag ? '#fff' : MID;
      const t = firstFit(c, s.tag ? cuts(s.tag) : ['Pattern ' + (s.p + 1), 'P' + (s.p + 1), String(s.p + 1)], lw - 6); if (t) c.fillText(t, lx + Math.min(5, Math.max(1, (lw - c.measureText(t).width) / 2)), NAMES / 2 + 1);
      for (let t = 0; t < 5; t++) { c.save(); c.beginPath(); c.rect(x + 1, tops[t] + 1, w - 2, tops[t + 1] - tops[t] - 2); c.clip(); content(c, t, i, x, w, tops[t], tops[t + 1] - tops[t], range[t]); c.restore(); }
      // filter
      const ya = filterY(s.f0), yb = filterY(s.f1), xa = x + 8, xb = x + w - 8, moved = s.f0 || s.f1;
      c.fillStyle = DIM; for (let px = x + 3; px < x + w - 3; px += 7) c.fillRect(px, filterY(0), 3, 1);
      c.strokeStyle = moved ? K[2] : MID; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 1, ya); c.lineTo(xa, ya); c.lineTo(xb, yb); c.lineTo(x + w - 1, yb); c.stroke();
      for (const [hx, hy] of [[xa, ya], [xb, yb]]) { c.fillStyle = moved ? K[2] : MID; c.beginPath(); c.arc(hx, hy, on ? 5 : 3.5, 0, 7); c.fill(); }
      // effect over the last steps
      if (s.fx !== null) {
        const n = S.patterns[s.p].bars * 16, part = s.fxLen ? Math.min(s.fxLen, n) / n : 1, bw = Math.max(4, w * part - 2), bx = x + w - 1 - bw, y = tops[6] + 3, hh = H - tops[6] - 6, full = FX[s.fx], list = [full, full.replace('Repeat ', 'R'), full.slice(0, 4)];
        c.fillStyle = K[1]; c.beginPath(); c.roundRect(bx, y, bw, hh, 3); c.fill(); font(c, 11, 700);
        const inside = firstFit(c, list, bw - 8);
        if (inside) { c.fillStyle = '#000'; c.fillText(inside, bx + 4, y + hh / 2 + 1); } else { const t = firstFit(c, list, w - bw - 8); if (t) { c.fillStyle = K[1]; c.textAlign = 'right'; c.fillText(t, bx - 4, y + hh / 2 + 1); } }
      }
    });
  }

  function frame() {
    const playing = E.playing; if (playing !== shownPlay) { shownPlay = playing; play.textContent = playing ? 'Stop' : 'Play'; play.classList.toggle('on', playing); }
    if (!W || !H) return;
    const pos = playing ? h.pos() : null, at = pos && pos.sec != null && S.song[pos.sec] ? starts[pos.sec] + pos.step / 16 : null;
    if (at !== null && !g2 && performance.now() - userAt > 3000) {
      const px = at * ppb - sx, vis = vw();
      if (slow.matches ? px > vis * .75 || px < 0 : px < 0) scrollTo(at * ppb - vis * .1); else if (px > vis * .75) scrollTo(at * ppb - vis * .75);
    }
    if (g2?.mode === 'move') { const edge = g2.x > W - 30 ? 7 : g2.x < GUT + 24 ? -7 : 0; if (edge) { scrollTo(sx + edge); aim(g2.x); } }
    if (dirty || sx < c0 - .5 || sx + Math.min(vw(), cw) > c0 + cw + .5) paint();
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
    if (!S.song.length) return;
    g.drawImage(cache, Math.round((sx - c0) * dpr), 0, Math.round(vw() * dpr), cache.height, Math.round(GUT * dpr), 0, Math.round(vw() * dpr), cache.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.textBaseline = 'middle'; g.textAlign = 'left';
    // where it is, or where Play will start
    const mark = at ?? (!playing && E.songOn ? starts[Math.min(E.songPos, S.song.length - 1)] : null);
    if (mark !== null) { const x = X(mark); if (x >= GUT - 1 && x <= W) { g.fillStyle = K[3]; g.globalAlpha = at === null ? .65 : 1; g.fillRect(x - 1, NAMES, 2, H - NAMES); g.beginPath(); g.moveTo(x - 6, NAMES); g.lineTo(x + 6, NAMES); g.lineTo(x, NAMES + 8); g.fill(); g.globalAlpha = 1; } }
    if (drop !== null) { const x = clamp(X(starts[drop > g2.i ? drop + 1 : drop]), GUT + 2, W - 3); g.fillStyle = K[1]; g.fillRect(x - 2, 0, 4, H); }
    if (hot && S.song[hot[0]]) {
      const [i, l] = hot, x = Math.max(GUT, X(starts[i])), y = l < 0 ? 0 : tops[l], w = Math.min(W, X(starts[i + 1])) - x, hh = (l < 0 ? NAMES : tops[l + 1]) - y;
      g.strokeStyle = K[3]; g.lineWidth = 4; g.globalAlpha = slow.matches ? 1 : .65 + .35 * Math.sin(performance.now() / 175); if (w > 8) g.strokeRect(x + 2, y + 2, w - 4, hh - 4); g.globalAlpha = 1;
    }
    // lane names, pinned
    g.fillStyle = '#000'; g.fillRect(0, 0, GUT - 1, H); g.fillStyle = '#26302b'; g.fillRect(GUT - 1, 0, 1, H);
    const meter = h.meter();
    font(g, 10, 500); g.fillStyle = MID; g.fillText('Bar', 6, NAMES + 11);
    LANES.forEach((n, l) => {
      const y = (tops[l] + tops[l + 1]) / 2; font(g, 11, 700); g.fillStyle = l < 5 ? COL[l] : '#fff'; g.fillText(n, 6, l < 5 ? y - 3 : y);
      if (l < 5) { g.fillStyle = '#1b231f'; g.fillRect(6, y + 7, GUT - 14, 3); g.fillStyle = COL[l]; g.fillRect(6, y + 7, (GUT - 14) * clamp(meter[l] || 0, 0, 1), 3); }
    });
  }

  /* ---------- gestures ---------- */
  const pts = new Map(), at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  const laneAt = y => { let l = 0; while (l < 6 && y >= tops[l + 1]) l++; return l; };
  function aim(x) { drop = secAt(clamp(barAt(x), 0, bars() - .001)); }
  function seekTo(x) { const i = secAt(clamp(barAt(x), 0, bars() - .001)); if (i !== g2.last) { g2.last = i; h.seek(i); dirty = true; } }
  const end = () => { clearTimeout(g2?.timer); g2 = null; drop = null; };
  cv.onpointerdown = e => {
    if (e.button > 0 || !S.song.length) return;
    cv.setPointerCapture(e.pointerId); const p = at(e); pts.set(e.pointerId, p);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; end(); g2 = { mode: 'pinch', d: Math.max(20, Math.abs(a.x - b.x), Math.hypot(a.x - b.x, a.y - b.y)), ppb, bar: barAt((a.x + b.x) / 2) }; return; }
    if (pts.size > 2) return;
    const bar = barAt(p.x), inSong = p.x >= GUT && bar >= 0 && bar < bars(), i = secAt(bar);
    g2 = { mode: 'tap', x: p.x, y: p.y, x0: p.x, y0: p.y, sx, i, inSong, lane: p.y >= RULER ? laneAt(p.y) : -1, id: e.pointerId };
    if (p.x < GUT) return;
    if (p.y >= NAMES && p.y < RULER) { g2.mode = 'seek'; userAt = -1e9; seekTo(p.x); return; }
    if (p.y < NAMES && inSong) g2.timer = setTimeout(() => { if (g2?.mode !== 'tap') return; g2.mode = 'move'; sel = g2.i; drop = g2.i; dirty = true; sync(); navigator.vibrate?.(12); }, HOLD);
    if (g2.lane === 5) {
      let best = 20; S.song.forEach((s, j) => [0, 1].forEach(k => { const d = Math.hypot(p.x - handleX(j, k), p.y - filterY(k ? s.f1 : s.f0)); if (d < best) { best = d; Object.assign(g2, { mode: 'filter', i: j, key: k ? 'f1' : 'f0', snapped: false }); } }));
      if (g2.mode === 'filter') { sel = g2.i; dirty = true; sync(); }
    }
  };
  cv.onpointermove = e => {
    if (!pts.has(e.pointerId) || !g2) return;
    const p = at(e); pts.set(e.pointerId, p);
    if (g2.mode === 'pinch') { if (pts.size < 2) return; const [a, b] = [...pts.values()]; ppb = clamp(g2.ppb * Math.hypot(a.x - b.x, a.y - b.y) / g2.d, MINB, MAXB); fitted = false; scrollTo(g2.bar * ppb - ((a.x + b.x) / 2 - GUT)); userAt = performance.now(); dirty = true; return; }
    if (e.pointerId !== g2.id) return;
    g2.x = p.x; g2.y = p.y; const far = Math.hypot(p.x - g2.x0, p.y - g2.y0) > 8;
    if (g2.mode === 'tap' && far) { clearTimeout(g2.timer); g2.mode = 'scroll'; }
    if (g2.mode === 'scroll') { scrollTo(g2.sx - (p.x - g2.x0)); userAt = performance.now(); }
    else if (g2.mode === 'seek') seekTo(p.x);
    else if (g2.mode === 'move') aim(p.x);
    else if (g2.mode === 'filter' && (g2.snapped || Math.abs(p.y - g2.y0) > 3)) {
      if (!g2.snapped) { h.snap(); g2.snapped = true; }
      let v = clamp((filterY(0) - p.y) / (filterY(0) - filterY(1)), -1, 1); if (Math.abs(v) < .14) v = 0;
      S.song[g2.i][g2.key] = Math.round(v * 100) / 100; dirty = true;
    }
  };
  cv.onpointerup = cv.onpointercancel = e => {
    if (!pts.delete(e.pointerId) || !g2) return;
    if (g2.mode === 'pinch') { if (!pts.size) end(); return; }
    if (e.pointerId !== g2.id) return;
    const { mode, i, lane, inSong, snapped, x, y } = g2, to = drop; end();
    if (e.type === 'pointercancel') { if (snapped) { h.changed(); render(); } return; }
    if (mode === 'filter' && snapped) { h.changed(); render(); }
    else if (mode === 'move') { if (to !== null && to !== i) edit(() => reorder(i, to)); else dirty = true; }
    else if (mode === 'tap' && inSong) tapped(i, lane, x, y);
  };
  function tapped(i, lane, x, y) {
    const t = performance.now(), dbl = lastTap && t - lastTap.t < 320 && lastTap.i === i && lastTap.lane === lane && lane >= 0 && lane < 5;
    lastTap = dbl ? null : { t, i, lane }; sel = i;
    if (lane < 0 || lane > 4) { dirty = true; sync(); return; }
    // the first tap already flipped it, so a double tap flips it back and opens the editor
    // ponytail: that leaves one do-nothing undo step behind; delaying every tap to avoid it would feel slow
    if (dbl) { S.song[i].off[lane] = !S.song[i].off[lane]; h.changed(); render(); h.open(lane, S.song[i].p); } else toggle(i, lane);
  }
  cv.addEventListener('wheel', e => {
    e.preventDefault(); if (!S.song.length) return; const u = e.deltaMode === 1 ? 16 : 1;
    if (e.ctrlKey || e.metaKey) zoom(ppb * Math.exp(-clamp(e.deltaY * u, -60, 60) * .01), Math.max(GUT, at(e).x));
    else { scrollTo(sx + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * u); userAt = performance.now(); }
    frame();
  }, { passive: false });
  cv.onkeydown = e => {
    if (e.metaKey || e.ctrlKey || e.altKey || !S.song.length) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { sel = clamp(sel + (e.key === 'ArrowLeft' ? -1 : 1), 0, S.song.length - 1); reveal(); dirty = true; sync(); frame(); }
    else if (/^[1-5]$/.test(e.key)) toggle(sel, e.key - 1);
    else if (e.key === 'Delete' || e.key === 'Backspace') del();
    else return;
    e.preventDefault(); e.stopPropagation();
  };

  new ResizeObserver(() => {
    root.classList.toggle('tl-short', root.clientHeight > 0 && root.clientHeight < 500);
    W = screen.clientWidth; H = screen.clientHeight; dpr = window.devicePixelRatio || 1;
    if (!W || !H) return;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); render();
  }).observe(screen);
  new ResizeObserver(() => root.classList.toggle('tl-short', root.clientHeight > 0 && root.clientHeight < 500)).observe(root);
  document.fonts?.ready.then(() => { dirty = true; });
  render();
  return { render, frame, get sel() { return sel; }, set hot(v) { hot = v; } };
}
