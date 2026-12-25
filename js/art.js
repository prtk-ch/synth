// What the screen draws. Colours match the four knobs, so you can see which knob changes what.
import * as D from './dsp.js';
import { S, E, SMP, TRACKS, FX, kitBufs, baseOf } from './engine.js';
export const K = ['#4c82ff', '#ffc21a', '#f4f5ef', '#ff5238'], DIM = '#4a5650', MID = '#93a099';
const time = new Float32Array(2048), freq = new Uint8Array(1024), TAU = Math.PI * 2;
const text = (g, s, x, y, c = MID, size = 12, align = 'left', w = 500) => { g.fillStyle = c; g.font = `${w} ${size}px Archivo, sans-serif`; g.textAlign = align; g.fillText(s, x, y); };
const line = (g, pts, c, w = 2) => { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
const dot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const wave = (g, pk, x, y, w, h, c, from = 0, to = 1) => { g.fillStyle = c; const n = Math.floor(w / 3); for (let i = 0; i < n; i++) { const a = Math.floor((from + (to - from) * i / n) * pk.length), b = Math.max(a + 1, Math.floor((from + (to - from) * (i + 1) / n) * pk.length)); let m = 0; for (let j = a; j < b; j++) m = Math.max(m, pk[j] || 0); const v = Math.max(1, m * h / 2); g.fillRect(x + i * 3, y - v, 2, v * 2); } };
const scope = (g, w, h, an, c, amp = .45) => { an.getFloatTimeDomainData(time.subarray(0, an.fftSize)); const n = an.fftSize; let z = 0; for (let i = 1; i < n / 2; i++) if (time[i - 1] < 0 && time[i] >= 0) { z = i; break; } line(g, Array.from({ length: 121 }, (_, i) => [i * w / 120, h / 2 - D.clamp(time[z + (i * (n / 2 - 1) / 120 | 0)], -1, 1) * h * amp * 1.6]), c, 1.5); };
const cache = new Map(), peaksOf = (key, buf, n = 400) => { let p = cache.get(key); if (!p || p.buf !== buf) cache.set(key, p = { buf, pk: D.peaks(buf.getChannelData(0), Math.max(1, buf.length / n | 0)) }); return p.pk; };
export const samplePeaks = id => { const s = SMP.get(id); return s?.buf ? peaksOf(id, s.buf, 1600) : null; };
const shape = { sine: Math.sin, triangle: p => 2 / Math.PI * Math.asin(Math.sin(p)), sawtooth: p => 2 * ((p / TAU + .5) % 1) - 1, square: p => Math.sin(p) >= 0 ? .8 : -.8, organ: p => (Math.sin(p) + .8 * Math.sin(2 * p) + .5 * Math.sin(3 * p) + .45 * Math.sin(4 * p)) / 2, voice: p => (Math.sin(p) + .55 * Math.sin(2 * p) + .4 * Math.sin(3 * p) + .62 * Math.sin(4 * p) + .5 * Math.sin(5 * p)) / 2.2 };
const patchOf = U => S.tracks[U.trk].patch;

// The bit of video that belongs to the pad you just heard. Effects change the picture as well as the sound.
const tiny = document.createElement('canvas'); tiny.width = tiny.height = 20;
export function film(g, w, h, U, alpha = 1) {
  const v = U.vid, fr = v && SMP.get(v.p.smp)?.frames; if (!fr?.length) return false;
  const { p } = v, a = Math.min(p.a, p.b), b = Math.max(p.a, p.b), run = Math.max(0, E.ctx.currentTime - v.t) * v.rate / SMP.get(p.smp).buf.duration, len = b - a, f = p.play === 'Loop' && run > len ? run % len : Math.min(run, len), at = p.dir === 'Backward' ? b - f : a + f;
  let img = fr[Math.min(fr.length - 1, Math.floor(at * fr.length))]; const fx = U.fx, s = Math.max(w, h);
  if (fx.has(15) || (fx.has(12) && Math.floor(E.ctx.currentTime * 12) % 2)) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); return true; }
  g.save(); g.globalAlpha = alpha; if (fx.has(11)) { tiny.getContext('2d').drawImage(img, 0, 0, 20, 20); img = tiny; g.imageSmoothingEnabled = false; }
  if (fx.has(5)) { g.translate(w, 0); g.scale(-1, 1); } g.drawImage(img, (w - s) / 2, (h - s) / 2, s, s);
  const tint = fx.has(8) ? '#1f4fd0' : fx.has(9) ? '#8a8a8a' : p.deg != null ? ['#4c82ff', '#ffc21a', '#ff8fb0', '#ff5238', '#38c98b', '#b07cff', '#ffffff'][p.deg % 7] : null;
  if (tint) { g.globalCompositeOperation = fx.has(9) ? 'saturation' : 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, w, h); } g.restore(); return true;
}

export const ART = {
  osc(g, w, h, U) {
    const p = patchOf(U), f = shape[p.wave], y = h / 2, a = h * .3, N = 200, T = performance.now() / 1000;
    const pts = (fn, c, lw) => line(g, Array.from({ length: N + 1 }, (_, i) => [i / N * w, y - fn(i / N * TAU * 3) * a]), c, lw);
    if (p.sub > .01) pts(x => Math.sin(x / 2) * p.sub * 1.2, K[2], 1.5);
    if (p.detune > .5) pts(x => f(x * (1 + p.detune / 300) + T % TAU) * .9, K[1], 1.5);
    pts(x => f(x + p.fm * 3 * Math.sin(x * p.ratio)), p.fm > .01 ? K[3] : K[0], 3);
  },
  filter(g, w, h, U) {
    const p = patchOf(U); U.an.getByteFrequencyData(freq); g.fillStyle = '#26302b'; const X = f => Math.log(f / 40) / Math.log(18000 / 40) * w;
    for (let i = 0; i < 64; i++) { const f = 40 * 450 ** (i / 64), v = freq[Math.min(1023, Math.round(f / (E.ctx.sampleRate / 2048)))] / 255; g.fillRect(i * w / 64, h - v * h * .9, w / 64 - 2, v * h * .9); }
    const resp = (fc, c, lw, dash) => { g.setLineDash(dash || []); line(g, Array.from({ length: 101 }, (_, i) => { const f = 40 * 450 ** (i / 100), r = f / fc, Q = 10 ** (p.reso / 20), m = 1 / Math.hypot(1 - r * r, r / Q); return [i * w / 100, h * .55 - D.clamp(20 * Math.log10(m + 1e-6), -40, 20) * h / 62]; }), c, lw); g.setLineDash([]); };
    if (p.env > .05) resp(Math.min(18000, p.cutoff * 2 ** p.env), K[2], 1.5, [4, 6]); resp(p.cutoff, K[0], 3); const Q = 20 * Math.log10(10 ** (p.reso / 20)); dot(g, X(p.cutoff), h * .55 - D.clamp(Q, -40, 20) * h / 62, 5, K[1]);
    text(g, 'low', 8, h - 6); text(g, 'high', w - 8, h - 6, MID, 12, 'right');
  },
  env(g, w, h, U) {
    const p = patchOf(U), q = x => Math.sqrt(x), sc = (w - 30) / (q(3) + q(4) + .9 + q(5)), y0 = h - 20, top = 12, H = y0 - top, x1 = 14 + q(p.a) * sc, x2 = x1 + q(p.d) * sc, x3 = x2 + .9 * sc, x4 = x3 + q(p.r) * sc, ys = y0 - H * p.s;
    line(g, [[14, y0], [x1, top]], K[0], 3); line(g, [[x1, top], [x1 + (x2 - x1) * .35, top + (ys - top) * .75], [x2, ys]], K[1], 3); line(g, [[x2, ys], [x3, ys]], K[2], 3); line(g, [[x3, ys], [x3 + (x4 - x3) * .35, ys + (y0 - ys) * .75], [x4, y0]], K[3], 3);
    [[x1, top], [x2, ys], [x3, ys], [x4, y0]].forEach(([x, y], i) => dot(g, x, y, 5, K[i])); text(g, 'press', 14, h - 4); text(g, 'let go', x3, h - 4, MID, 12, 'center');
  },
  lfo(g, w, h, U) {
    const p = patchOf(U), y = h / 2, a = h * .38 * Math.max(.02, p.depth), T = performance.now() / 1000, f = x => y - Math.sin(x) * a, cyc = Math.max(1, p.rate * 1.5);
    line(g, Array.from({ length: 161 }, (_, i) => [i / 160 * w, f(i / 160 * TAU * cyc)]), K[0], 2.5); const x = (T * p.rate / cyc) % 1; dot(g, x * w, f(x * TAU * cyc), 7, K[1]);
    text(g, { Tone: 'brighter', Pitch: 'higher', Level: 'louder' }[p.dest], 10, 16); text(g, { Tone: 'darker', Pitch: 'lower', Level: 'quieter' }[p.dest], 10, h - 6);
  },
  keys(g, w, h, U) {
    const base = baseOf(U.trk), lo = Math.floor(base / 12) * 12, inKey = m => D.SCALES[S.scale].includes(((m - S.key) % 12 + 12) % 12), black = m => [1, 3, 6, 8, 10].includes(m % 12), whites = []; for (let m = lo; m < lo + 36; m++) if (!black(m)) whites.push(m);
    const kw = w / whites.length, top = 4, H = h - 8;
    const col = (m, b) => U.held.has(m) ? K[3] : inKey(m) ? (m % 12 === S.key ? K[1] : b ? '#9aa8ff' : '#fff') : b ? '#1a201d' : '#545f59';
    whites.forEach((m, i) => { g.fillStyle = col(m); g.fillRect(i * kw + 1, top, kw - 2, H); }); whites.forEach((m, i) => { if (black(m + 1) && m + 1 < lo + 36) { g.fillStyle = '#000'; g.fillRect((i + 1) * kw - kw * .36, top, kw * .72, H * .62); g.fillStyle = col(m + 1, 1); g.fillRect((i + 1) * kw - kw * .28, top, kw * .56, H * .58); } });
  },
  drum(g, w, h, U) {
    const i = U.sel[U.trk], p = S.tracks[U.trk].pads[i], b = kitBufs(S.tracks[U.trk].kit)[i], pk = peaksOf(S.tracks[U.trk].kit + i, b, 300), r = 2 ** (p.tune / 12), n = Math.floor(w / 4), dur = b.duration;
    for (let k = 0; k < n; k++) { const t = k / n, src = t * r; if (src > 1) break; const env = p.decay > .99 ? 1 : Math.exp(-t * dur / Math.max(.008, dur / r * p.decay ** 1.7 / 3)), v = Math.min(1, (pk[Math.floor(src * pk.length)] || 0) * (1 + p.drive * 2) * env) * p.level * h * .55; g.fillStyle = k < 3 ? K[0] : p.drive > .02 && k % 2 ? K[3] : env < .5 ? K[1] : K[2]; g.globalAlpha = .35 + .65 * p.tone; g.fillRect(k * 4, h / 2 - Math.max(1, v), 3, Math.max(2, v * 2)); } g.globalAlpha = 1;
    text(g, D.DRUMS[i], w - 10, 16, '#fff', 14, 'right', 700);
  },
  cut(g, w, h, U) {
    const p = S.tracks[U.trk].pads[U.sel[U.trk]]; if (!p || !SMP.get(p.smp)?.buf) { text(g, 'Nothing on this pad yet.', w / 2, h / 2 - 4, '#fff', 15, 'center', 600); text(g, 'Cut something from a song in Tape.', w / 2, h / 2 + 16, MID, 13, 'center'); return; }
    film(g, w, h, U, .55); const pk = samplePeaks(p.smp), a = Math.min(p.a, p.b), b = Math.max(p.a, p.b), pad = Math.max(.02, (b - a) * .35), v0 = Math.max(0, a - pad), v1 = Math.min(1, b + pad), X = f => (f - v0) / (v1 - v0) * w;
    wave(g, pk, 0, h / 2, w, h * .8, DIM, v0, v1); g.save(); g.beginPath(); g.rect(X(a), 0, X(b) - X(a), h); g.clip(); wave(g, pk, 0, h / 2, w, h * .8, K[2], v0, v1); g.restore();
    line(g, [[X(a), 0], [X(a), h]], K[0], 3); line(g, [[X(b), 0], [X(b), h]], K[1], 3); text(g, SMP.get(p.smp).name, w - 8, 15, '#fff', 12, 'right', 600); if (p.dir === 'Backward') text(g, 'backward', w - 8, h - 6, K[0], 12, 'right');
  },
  roll(g, w, h, U) {
    const pt = S.patterns[E.pat], n = pt.bars * 16, ty = TRACKS[U.trk].type, cw = w / n, rh = h / 16, y = p => ty === 'synth' ? h - (p + 1) * rh : p * rh, sel = U.sel[U.trk];
    g.fillStyle = '#1b231f'; g.fillRect(0, y(sel), w, rh); if (pt.bars > 1) { g.fillStyle = '#ffffff12'; g.fillRect(U.bar * 16 * cw, 0, 16 * cw, h); } for (let s = 0; s < n; s += 4) { g.fillStyle = s % 16 ? '#222b26' : '#4a5650'; g.fillRect(s * cw, 0, 1, h); }
    for (const e of pt.ev[U.trk]) { const x = (e.s + e.n) * cw, on = e === U.step, L = ty === 'drum' ? 1 : Math.min(e.l, n - e.s), r = e.r || 1; g.globalAlpha = .35 + .65 * e.v; g.fillStyle = on ? K[1] : e.p === sel ? K[2] : MID; for (let k = 0; k < r; k++) g.fillRect(x + 1 + k * L * cw / r, y(e.p) + 1, Math.max(2, L * cw / r - 2), rh - 2); if (e.c < 1) { g.fillStyle = '#000'; g.fillRect(x + 1, y(e.p) + 1, Math.max(2, L * cw - 2) * (1 - e.c), rh / 2); } } g.globalAlpha = 1;
    if (E.playing && U.pos != null) { g.fillStyle = K[3]; g.fillRect((U.pos % n) * cw, 0, 2, h); }
  },
  mix(g, w, h, U) {
    const cw = w / 5; TRACKS.forEach((t, i) => {
      const m = S.tracks[i].mix, x = i * cw, on = i === U.trk && U.page.mix < 2, top = 8, H = h - 28, off = m.mute || (E.solo !== null && E.solo !== i); g.fillStyle = '#1b231f'; g.fillRect(x + cw / 2 - 11, top, 22, H);
      const lv = D.clamp(U.meter[i], 0, 1); g.fillStyle = off ? '#333' : lv > .9 ? K[3] : '#5f7268'; g.fillRect(x + cw / 2 - 11, top + H * (1 - lv), 22, H * lv); g.fillStyle = on ? K[0] : off ? '#555' : K[2]; g.fillRect(x + cw / 2 - 18, top + H * (1 - m.level) - 3, 36, 7);
      if (m.pump > .02) { const d = 1 - E.ch[i].duck.gain.value; g.fillStyle = K[1]; g.fillRect(x + cw / 2 + 14, top, 3, H * d); } text(g, t.name, x + cw / 2, h - 5, off ? '#555' : on ? '#fff' : MID, 12, 'center', on ? 700 : 500);
    });
  },
  fx(g, w, h, U) {
    film(g, w, h, U); scope(g, w, h, E.out, U.fx.size ? K[3] : K[2]); const names = [...U.fx].map(i => FX[i]); if (names.length) text(g, names.join(' + '), w / 2, h / 2 + 12, '#fff', names.length > 1 ? 20 : 36, 'center', 700); else if (!E.playing) text(g, 'Press play, then hold the pads', w / 2, h - 10, MID, 13, 'center');
  },
  song(g, w, h, U) {
    if (!S.song.length) { text(g, 'Your song is empty.', w / 2, h / 2 - 6, '#fff', 15, 'center', 600); text(g, 'Pick a pattern below, then Add to song.', w / 2, h / 2 + 15, MID, 13, 'center'); return; }
    const per = 8, bw = w / per, rows = Math.ceil(S.song.length / per), bh = Math.min(44, h / Math.max(2, rows)); S.song.forEach((p, i) => { const x = i % per * bw, y = Math.floor(i / per) * bh, cur = E.songOn && i === E.songPos; g.fillStyle = cur ? K[3] : E.songOn ? K[2] : '#5d6963'; g.fillRect(x + 2, y + 2, bw - 4, bh - 4); text(g, p.p + 1, x + bw / 2, y + bh / 2 + 6, '#000', 17, 'center', 700); });
    const bars = S.song.reduce((s, x) => s + S.patterns[x.p].bars, 0), sec = bars * 240 / S.bpm; text(g, `${bars} bars, ${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`, w - 8, h - 6, MID, 12, 'right');
  },
  tape(g, w, h, U) {
    if (U.live) { const c = U.live.cam; if (c?.videoWidth) { const k = Math.max(w / c.videoWidth, h / c.videoHeight); g.globalAlpha = .8; g.drawImage(c, (w - c.videoWidth * k) / 2, (h - c.videoHeight * k) / 2, c.videoWidth * k, c.videoHeight * k); g.globalAlpha = 1; } U.live.an.getFloatTimeDomainData(time.subarray(0, 512)); let m = 0; for (let i = 0; i < 512; i++) m = Math.max(m, Math.abs(time[i])); U.live.hist.push(m); while (U.live.hist.length > w / 3) U.live.hist.shift(); U.live.hist.forEach((v, i) => { g.fillStyle = v > .97 ? K[1] : K[3]; const y = Math.max(1, v * h * .42); g.fillRect(i * 3, h / 2 - y, 2, y * 2); }); const s = (performance.now() - U.live.t0) / 1000; text(g, `Listening ${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, 10, 18, '#fff', 14, 'left', 700); return; }
    const t = U.tape; if (!t) return; const dur = t.buf.duration, X = s => (s - t.v0) / (t.v1 - t.v0) * w, top = 14, H = h - top - 20, y = top + H / 2, a = X(t.start), b = X(t.end);
    if (U.page.tape > 2) { // what your cut looks like after bending
      if (U.bent) { wave(g, U.bent, 0, h / 2, w, h * .82, K[2]); g.fillStyle = K[1]; for (let i = 1; i < t.bars * 4; i++) g.fillRect(w * i / (t.bars * 4), h - 6, 1.5, 6); } else text(g, 'Bending…', w / 2, h / 2, MID, 13, 'center');
      if (U.head != null) { g.fillStyle = K[3]; g.fillRect((U.head - t.start) / (t.end - t.start) * w - 1, 0, 2.5, h); } text(g, 'After', 8, 14, MID, 12); return;
    }
    // the whole song as a strip, with the part you are looking at
    g.fillStyle = '#26302b'; g.fillRect(0, 4, w, 5); g.fillStyle = MID; g.fillRect(t.v0 / dur * w, 4, Math.max(4, (t.v1 - t.v0) / dur * w), 5); g.fillStyle = K[2]; g.fillRect(t.start / dur * w, 2, Math.max(3, (t.end - t.start) / dur * w), 9);
    wave(g, t.pk, 0, y, w, H, DIM, t.v0 / dur, t.v1 / dur); g.save(); g.beginPath(); g.rect(a, top, b - a, H); g.clip(); g.fillStyle = '#18211d'; g.fillRect(a, top, b - a, H); wave(g, t.pk, 0, y, w, H, K[2], t.v0 / dur, t.v1 / dur); g.restore();
    const len = t.end - t.start; if (U.page.tape === 1) for (let i = 1; i < t.bars * 4; i++) { g.fillStyle = i % 4 ? '#ffc21a44' : K[1]; g.fillRect(a + (b - a) * i / (t.bars * 4), top, i % 4 ? 1 : 2, H); }
    if (U.page.tape === 2) U.slices().forEach((f, i) => { const x = a + (b - a) * f; g.fillStyle = K[1]; g.fillRect(x, top, 1.5, H); if ((b - a) / t.count > 13) text(g, (t.first + i - 1) % 16 + 1, x + 4, top + 12, K[1], 11, 'left', 700); });
    [[a, K[0], 1], [b, K[1], -1]].forEach(([x, c, d]) => { g.fillStyle = c; g.fillRect(x - 1.5, top, 3, H); g.beginPath(); g.moveTo(x, top + H - 18); g.lineTo(x + d * 16, top + H - 9); g.lineTo(x, top + H); g.fill(); });
    if (U.head != null) { g.fillStyle = K[3]; g.fillRect(X(U.head) - 1, top, 2.5, H); }
    text(g, `${len.toFixed(2)} s`, 8, h - 5, '#fff', 12, 'left', 600); text(g, t.bpm ? `${(len * t.bpm / 240).toFixed(2)} bars at ${t.bpm.toFixed(1)}` : 'tempo not found', w / 2, h - 5, MID, 12, 'center'); text(g, t.key ? `${D.NOTES[t.key.key]} ${t.key.scale}` : '', w - 8, h - 5, MID, 12, 'right');
  },
};
