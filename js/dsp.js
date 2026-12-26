// Pure audio maths: no Web Audio, no DOM. Everything here is covered by test.mjs.
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------- notes ---------- */
export const NOTES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const SCALES = {
  Minor: [0, 2, 3, 5, 7, 8, 10], Major: [0, 2, 4, 5, 7, 9, 11], Dorian: [0, 2, 3, 5, 7, 9, 10],
  Phrygian: [0, 1, 3, 5, 7, 8, 10], 'Harmonic minor': [0, 2, 3, 5, 7, 8, 11],
  'Minor penta': [0, 3, 5, 7, 10], 'Major penta': [0, 2, 4, 7, 9],
};
export const noteName = m => NOTES[((m % 12) + 12) % 12];
export function degToMidi(deg, base, scale) {
  const s = SCALES[scale], n = s.length, o = Math.floor(deg / n);
  return base + s[deg - o * n] + 12 * o;
}
export const CHORDS = { Single: [0], Octave: [0, 7], Power: [0, 4], Triad: [0, 2, 4], Seventh: [0, 2, 4, 6], Ninth: [0, 2, 4, 6, 8] };
// One finger, whole chord. Upper notes fold into one register so chords move smoothly.
export function chordMidi(deg, base, scale, type) {
  const root = degToMidi(deg, base, scale), steps = CHORDS[type] || [0];
  if (steps.length === 1) return [root];
  const parent = SCALES[scale].length === 7 ? scale : scale.startsWith('Major') ? 'Major' : 'Minor';
  const pc = ((root - base) % 12 + 12) % 12, d = SCALES[parent].indexOf(pc), oct = root - pc;
  const top = root - (root - base) % 12 + 16;
  return [...new Set(steps.map((s, i) => {
    let m = degToMidi(d + s, oct, parent);
    if (i && type !== 'Octave' && type !== 'Power') while (m > top && m - 12 > root) m -= 12;
    return m;
  }))].sort((a, b) => a - b);
}

/* ---------- small tools ---------- */
const rng = (s = 7) => () => (s = (Math.imul(s, 1664525) + 1013904223) | 0) / 2147483648;
export function filt(x, sr, f, q = .7, type = 'lp') {
  const g = Math.tan(Math.PI * Math.min(f, sr * .45) / sr), k = 1 / q, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
  let i1 = 0, i2 = 0; const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const v3 = x[i] - i2, v1 = a1 * i1 + a2 * v3, v2 = i2 + a2 * i1 + a3 * v3;
    i1 = 2 * v1 - i1; i2 = 2 * v2 - i2;
    y[i] = type === 'lp' ? v2 : type === 'bp' ? v1 * k : x[i] - k * v1 - v2;
  }
  return y;
}
const make = (sr, secs, fn) => { const a = new Float32Array(sr * secs | 0); for (let i = 0; i < a.length; i++) a[i] = fn(i / sr, i); return a; };
const norm = (a, p = .9) => { let m = 1e-9; for (const v of a) m = Math.max(m, Math.abs(v)); for (let i = 0; i < a.length; i++) a[i] *= p / m; return a; };
export const mono = ch => { if (ch.length < 2) return ch[0]; const o = new Float32Array(ch[0].length); for (let i = 0; i < o.length; i++) o[i] = (ch[0][i] + ch[1][i]) / 2; return o; };

/* ---------- drums, made from sine waves and noise ---------- */
export const DRUMS = ['Kick', 'Long kick', 'Snare', 'Clap', 'Hat', 'Open hat', 'Shaker', 'Rim', 'Low tom', 'High tom', 'Bell', 'Block', 'Crash', 'Riser', 'Zap', 'Crackle'];
export const KITS = {
  'Eight-oh': { top: 150, low: 47, sweep: .035, kd: .32, drive: 1.3, sn: 185, snap: .75, sd: .16, hat: 1, hd: .045 },
  Dust: { top: 190, low: 55, sweep: .028, kd: .2, drive: 2.4, sn: 210, snap: .65, sd: .13, hat: .8, hd: .035, dust: 1 },
  Club: { top: 260, low: 50, sweep: .022, kd: .26, drive: 3, sn: 200, snap: .95, sd: .2, hat: 1.15, hd: .05 },
  Tin: { top: 420, low: 62, sweep: .018, kd: .16, drive: 1.8, sn: 320, snap: .5, sd: .09, hat: 1.5, hd: .025, dust: .4 },
};
export function drumKit(name, sr) {
  const k = KITS[name], n = rng(), T = Math.tanh, X = Math.exp, S = p => Math.sin(2 * Math.PI * p);
  const kick = (len, dec, low = k.low) => { let p = 0; return make(sr, len, t => { p += (low + (k.top - low) * X(-t / k.sweep)) / sr; return T(S(p) * X(-t / dec) * k.drive) + n() * .25 * X(-t / .002); }); };
  const tom = f => { let p = 0; return make(sr, .6, t => { p += f * (1 + .6 * X(-t / .04)) / sr; return S(p) * X(-t / .15) + n() * .05 * X(-t / .02); }); };
  const metal = (len, dec) => { const f = [205.3, 304.4, 369.6, 522.7, 540, 800].map(v => v * 1.6 * k.hat); return filt(make(sr, len, t => (f.reduce((s, v) => s + (S(v * t) > 0 ? 1 : -1), 0) / 6 * .7 + n() * .5) * X(-t / dec)), sr, 7200, .8, 'hp'); };
  const mix = (...a) => a[0].map((v, i) => a.reduce((s, b) => s + (b[i] || 0), 0));
  const burst = t => (t < .03 ? X(-(t % .01) / .004) : X(-(t - .03) / .09));
  let zp = 0;
  const kit = [
    kick(.7, k.kd), kick(1.8, .75, k.low * .92),
    mix(make(sr, .5, t => (S(k.sn * t) + .6 * S(k.sn * 1.78 * t)) * X(-t / .07) * .7), filt(make(sr, .5, t => n() * X(-t / k.sd) * k.snap), sr, 1700, .6, 'hp')),
    filt(make(sr, .5, t => n() * burst(t)), sr, 1250, 1.3, 'bp'),
    metal(.15, k.hd), metal(.7, .22),
    filt(make(sr, .16, t => n() * Math.min(1, t / .018) * X(-t / .04)), sr, 5200, 1, 'bp'),
    filt(make(sr, .1, t => (S(1720 * t) + S(480 * t) + n() * .5) * X(-t / .012)), sr, 900, .7, 'hp'),
    tom(92), tom(148),
    filt(make(sr, .5, t => ((S(562 * t) > 0 ? 1 : -1) + (S(845 * t) > 0 ? 1 : -1)) * (X(-t / .02) + .4 * X(-t / .13))), sr, 1400, 1.2, 'bp'),
    make(sr, .2, t => S(980 * t * (1 + .1 * X(-t / .01))) * X(-t / .03)),
    mix(metal(2.4, .7), filt(make(sr, 2.4, t => n() * X(-t / .5) * .4), sr, 4000, .7, 'hp')),
    make(sr, 2, t => n() * (t / 2) ** 2.5 + .4 * S(180 * 2 ** (t * 1.6) / 1.6 / Math.LN2) * (t / 2) ** 2),
    make(sr, .4, t => { zp += (55 + 2400 * X(-t / .03)) / sr; return S(zp) * X(-t / .11); }),
    filt(make(sr, 2, () => (Math.abs(n()) > .9994 ? n() * 9 : 0) + n() * .035), sr, 3200, .7, 'lp'),
  ];
  return kit.map((a, i) => {
    if (k.dust) { let h = 0; a = filt(a.map((v, j) => (j % 3 ? h : (h = Math.round(T(v * 1.6) * 40) / 40))), sr, 8500 - 2500 * k.dust); }
    norm(a, i === 15 ? .3 : .92);
    const f = Math.min(a.length, sr * .008 | 0); for (let j = 0; j < f; j++) a[a.length - 1 - j] *= j / f;
    return a;
  });
}

/* ---------- listening: tempo, key, hits ---------- */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, c = Math.cos(-2 * Math.PI / len), s = Math.sin(-2 * Math.PI / len);
    for (let i = 0; i < n; i += len) for (let k = 0, wr = 1, wi = 0; k < h; k++) {
      const a = i + k, b = a + h, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      const w = wr * c - wi * s; wi = wr * s + wi * c; wr = w;
    }
  }
}
function flux(x, sr, N = 1024, H = 512) {
  const win = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), out = [], re = new Float64Array(N), im = new Float64Array(N);
  let prev = new Float32Array(N / 2);
  for (let p = 0; p + N <= x.length; p += H) {
    for (let i = 0; i < N; i++) { re[i] = x[p + i] * win[i]; im[i] = 0; }
    fft(re, im); const cur = new Float32Array(N / 2); let s = 0;
    for (let i = 1; i < N / 2; i++) { cur[i] = Math.log1p(20 * Math.hypot(re[i], im[i])); s += Math.max(0, cur[i] - prev[i]); }
    out.push(out.length ? s : 0); prev = cur;
  }
  return out;
}
export function detectBpm(x, sr) {
  const H = 512, f = flux(x, sr, 1024, H), n = f.length, rate = sr / H; if (n < rate * 3) return null;
  const w = rate * .4 | 0; let sum = 0; const o = f.map((v, i) => { sum += v; if (i >= w) sum -= f[i - w]; return Math.max(0, v - sum / Math.min(i + 1, w)); });
  const ac = l => { const a = Math.floor(l), fr = l - a; let s = 0; for (let i = a + 1; i < n; i++) s += o[i] * (o[i - a] * (1 - fr) + o[i - a - 1] * fr); return s / (n - a); };
  let best = 0, bpm = 0;
  for (let b = 60; b < 180; b += .25) { const l = 60 * rate / b, s = (ac(l) + .5 * ac(2 * l) + .5 * ac(4 * l) + .25 * ac(l / 2)) * Math.exp(-.5 * (Math.log2(b / 100) / .7) ** 2); if (s > best) { best = s; bpm = b; } }
  if (!bpm) return null;
  // Same beat measured over 8 beats instead of 1, which sharpens the answer.
  let fine = bpm, fb = 0; for (let b = bpm - 1.5; b <= bpm + 1.5; b += .05) { const l = 60 * rate / b, s = l * 8 < n * .7 ? ac(l * 8) + ac(l * 4) : ac(l * 2) + ac(l); if (s > fb) { fb = s; fine = b; } }
  return Math.round(fine * 10) / 10;
}
const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
export function detectKey(x, sr) {
  const q = Math.max(1, Math.round(sr / 11025)), lp = filt(x, sr, 2200), y = new Float32Array(lp.length / q | 0); for (let i = 0; i < y.length; i++) y[i] = lp[i * q];
  const N = 4096, r = sr / q, ch = new Float64Array(12), re = new Float64Array(N), im = new Float64Array(N);
  if (y.length < N) return null;
  for (let p = 0; p + N <= y.length; p += N) {
    for (let i = 0; i < N; i++) { re[i] = y[p + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; }
    fft(re, im);
    for (let i = 2; i < N / 2; i++) { const f = i * r / N; if (f < 60 || f > 2000) continue; ch[((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12] += Math.sqrt(Math.hypot(re[i], im[i])) / Math.sqrt(f); }
  }
  const corr = (p, k) => { const mc = ch.reduce((a, b) => a + b) / 12, mp = p.reduce((a, b) => a + b) / 12; let a = 0, b = 0, c = 0; for (let i = 0; i < 12; i++) { const u = ch[(i + k) % 12] - mc, v = p[i] - mp; a += u * v; b += u * u; c += v * v; } return a / Math.sqrt(b * c || 1); };
  let best = { s: -2 }; for (let k = 0; k < 12; k++) for (const [scale, p] of [['Minor', MIN], ['Major', MAJ]]) { const s = corr(p, k); if (s > best.s) best = { s, key: k, scale }; }
  return best.s > .3 ? best : null;
}
// Where sounds start, strongest first, as seconds.
export function detectHits(x, sr) {
  const H = 256, f = flux(x, sr, 1024, H), out = [];
  for (let i = 2; i < f.length - 2; i++) {
    let m = 0, c = 0; for (let j = Math.max(0, i - 16); j < Math.min(f.length, i + 16); j++) { m += f[j]; c++; }
    if (f[i] > 1.5 * m / c && f[i] >= f[i - 1] && f[i] > f[i + 1] && f[i] >= f[i - 2] && f[i] >= f[i + 2]) out.push({ t: Math.max(0, (i * H + 640) / sr - .008), s: f[i] });
  }
  return out.sort((a, b) => b.s - a.s);
}
// Where a song holds its breath: the stretches where the low end goes missing for a beat or more while something still sounds.
// Each has `from`, `to` (the low end is back: the drop) and `rise`, how hard it lands in dB (0 if the recording ends first).
export function findBreaths(x, sr, bpm) {
  const H = Math.round(sr * .02), lo = filt(filt(x, sr, 120, .7, 'lp'), sr, 120, .7, 'lp'), n = Math.floor(x.length / H), beat = Math.round(60 / (bpm || 100) / .02), sum = y => { const e = new Float64Array(n + 1); for (let i = 0; i < n; i++) { let s = 0; for (let j = i * H; j < (i + 1) * H; j++) s += y[j] * y[j]; e[i + 1] = e[i] + s / H; } return e; };
  const el = sum(lo), ea = sum(x), db = (e, a, b) => 10 * Math.log10((e[Math.min(n, b)] - e[Math.max(0, a)]) / Math.max(1, Math.min(n, b) - Math.max(0, a)) + 1e-9), L = Array.from({ length: n }, (_, i) => db(el, i - 2, i + 3)), thin = L.slice().sort((a, b) => a - b)[n * .75 | 0] - 9, out = [];
  for (let i = 0, a = -1, gap = 0; i <= n; i++) {
    if (i < n && L[i] < thin) { if (a < 0) a = i; gap = 0; } else if (a >= 0 && (i === n || ++gap > 5)) {
      const b = i - gap + 1; if (b - a >= beat * .7 && db(ea, a, b) > -50) out.push({ from: a * H / sr, to: b * H / sr, rise: i < n ? db(el, b + 2, b + 2 + beat) - db(el, b - beat, b - 2) : 0 }); a = -1; gap = 0;
    }
  }
  return out;
}
export function sliceByHits(x, sr, count) {
  const len = x.length / sr, pick = [0];
  for (const h of detectHits(x, sr)) { if (pick.length >= count) break; if (h.t < len - .05 && pick.every(p => Math.abs(p - h.t) > .08)) pick.push(h.t); }
  return pick.sort((a, b) => a - b).map(t => t / len);
}

// The note a sound is singing, as a (fractional) midi number, or null if it has no clear note.
export function detectPitch(x, sr) {
  const N = 2048, lo = Math.floor(sr / 1400), hi = Math.min(N, Math.ceil(sr / 60)), found = []; let top = 0; const lev = [];
  for (let p = 0; p + N + hi < x.length; p += N) { let e = 0; for (let i = 0; i < N; i++) e += x[p + i] ** 2; lev.push([e, p]); top = Math.max(top, e); }
  for (const [e, p] of lev.filter(l => l[0] > top * .15).sort((a, b) => b[0] - a[0]).slice(0, 12)) {
    const r = new Float32Array(hi + 2); let best = 0;
    for (let l = lo; l <= hi; l++) { let s = 0, b = 0; for (let i = 0; i < N; i += 2) { s += x[p + i] * x[p + i + l]; b += x[p + i + l] ** 2; } r[l] = s / Math.sqrt(e / 2 * b + 1e-12); // e covers every sample, s and b every other one
      best = Math.max(best, r[l]); }
    if (best < .75) continue; let l = lo + 1; while (l < hi && !(r[l] > best * .93 && r[l] >= r[l - 1] && r[l] >= r[l + 1])) l++; if (l >= hi) continue;
    const d = r[l - 1] - 2 * r[l] + r[l + 1], f = d ? (r[l - 1] - r[l + 1]) / (2 * d) : 0; found.push(69 + 12 * Math.log2(sr / (l + f) / 440));
  }
  return found.length ? found.sort((a, b) => a - b)[found.length >> 1] : null;
}

/* ---------- changing speed and pitch ---------- */
// WSOLA: overlap small windows, nudging each one to where it lines up best with the last.
export function stretch(ch, ratio, sr = 44100) {
  if (Math.abs(ratio - 1) < 1e-4) return ch.map(c => c.slice());
  const N = Math.round(sr * .05) & ~1, H = N / 2, R = Math.round(sr * .012), m = mono(ch), inL = m.length, outL = Math.round(inL * ratio);
  const win = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), out = ch.map(() => new Float32Array(outL + N)), at = i => m[i] || 0;
  let prev = 0;
  for (let o = 0; o < outL; o += H) {
    const want = Math.round(o / ratio); let pos = want;
    if (o) {
      const t = prev + H; let best = -Infinity;
      const score = d => { let s = 0, e = 1e-6; for (let i = 0; i < H; i += 6) { const b = at(want + d + i); s += at(t + i) * b; e += b * b; } return s / Math.sqrt(e); };
      let bd = 0; for (let d = -R; d <= R; d += 6) { const s = score(d); if (s > best) { best = s; bd = d; } }
      for (let d = bd - 5, c = bd; d <= c + 5; d++) { const s = score(d); if (s > best) { best = s; bd = d; } }
      pos = want + bd;
    }
    ch.forEach((c, k) => { const y = out[k]; for (let i = 0; i < N; i++) { const v = c[pos + i]; if (v) y[o + i] += v * (o || i >= H ? win[i] : 1); } });
    prev = pos;
  }
  return out.map(y => y.slice(0, outL));
}
export function resample(ch, rate) {
  const n = Math.max(1, Math.round(ch[0].length / rate));
  return ch.map(c => { const o = new Float32Array(n), L = c.length - 1; for (let i = 0; i < n; i++) { const p = i * rate, a = Math.floor(p), f = p - a; o[i] = (c[Math.min(a, L)] || 0) * (1 - f) + (c[Math.min(a + 1, L)] || 0) * f; } return o; });
}
// secs = wanted length (or null to keep it). mode: 'Stretch' keeps pitch, 'Repitch' is like slowing vinyl.
export function processCut(ch, sr, { secs, mode = 'Off', pitch = 0 }) {
  const len = ch[0].length / sr, ratio = mode === 'Off' || !secs ? 1 : secs / len;
  if (mode === 'Repitch') return resample(ch, 1 / ratio);
  const r = 2 ** (pitch / 12), out = pitch ? resample(stretch(ch, ratio * r, sr), r) : stretch(ch, ratio, sr), n = Math.round(len * ratio * sr);
  return out.map(c => { if (c.length === n) return c; const o = new Float32Array(n); o.set(c.subarray(0, n)); return o; });
}

/* ---------- waveform peaks and wav files ---------- */
export function peaks(x, size = 256) { const n = Math.ceil(x.length / size), o = new Float32Array(n); for (let i = 0; i < n; i++) { let m = 0; for (let j = i * size, e = Math.min(x.length, j + size); j < e; j++) { const v = Math.abs(x[j]); if (v > m) m = v; } o[i] = m; } return o; }
// Cut the silence off both ends, leaving a breath before the first sound. Null if there is no sound at all.
export function trim(ch, sr, floor = .004) {
  const n = ch[0].length, loud = i => ch.some(c => Math.abs(c[i]) >= floor); let a = 0, b = n - 1; while (a < n && !loud(a)) a++; if (a === n) return null; while (!loud(b)) b--;
  a = Math.max(0, a - Math.round(sr * .08)); b = Math.min(n, b + Math.round(sr * .3)); return ch.map(c => c.slice(a, b));
}
export function wav(ch, sr) {
  const n = ch[0].length, c = ch.length, v = new DataView(new ArrayBuffer(44 + n * c * 2)), str = (o, s) => [...s].forEach((x, i) => v.setUint8(o + i, x.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * c * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * c * 2, true);
  for (let i = 0, o = 44; i < n; i++) for (let k = 0; k < c; k++, o += 2) v.setInt16(o, clamp(ch[k][i], -1, 1) * 32767, true);
  return v.buffer;
}
