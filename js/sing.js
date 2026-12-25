// Puts one voice, sung or spoken, onto the notes of your key, and builds a choir out of it. Pure maths, like dsp.js.
// ch: Float32Array per channel. Returns the same length; two channels as soon as choir is above 0.
import { SCALES, filt, mono, clamp } from './dsp.js';

const copy = ch => ch.map(c => c.slice());
const toMidi = f => 69 + 12 * Math.log2(f / 440), toHz = m => 440 * 2 ** ((m - 69) / 12);
const mid = a => a.sort((x, y) => x - y)[a.length >> 1];
// Average of each value with its neighbours, r to each side.
const blur = (a, r) => a.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++, n++) s += a[j]; return s / n; });
// Top of a parabola through three points, as an offset from the middle one.
const bump = (a, b, c) => { const d = a - 2 * b + c; return d ? clamp((a - c) / (2 * d), -1, 1) : 0; };

/* ---------- notes of the key ---------- */
const inKey = (n, key, scale) => SCALES[scale].includes((((n - key) % 12) + 12) % 12);
function nearest(m, key, scale, min = -Infinity) {
  let best = null;
  for (let n = Math.floor(m) - 7; n <= m + 7; n++) if (n >= min && inKey(n, key, scale) && (best === null || Math.abs(n - m) < Math.abs(best - m))) best = n;
  return best;
}
// Third, fifth, octave up, octave down above a note of the key.
export function harmonies(n, key, scale) {
  let third = n + 3; while (!inKey(third, key, scale)) third++;
  return [third, nearest(n + 7, key, scale, n + 5), n + 12, n - 12];
}

/* ---------- listening: pitch every 10 ms (YIN) on a small low-passed copy ---------- */
function track(x, sr) {
  const q = Math.max(1, Math.round(sr / 12000)), r = sr / q, lp = filt(filt(x, sr, 1500), sr, 2500);
  const y = new Float32Array(Math.ceil(x.length / q)); for (let i = 0; i < y.length; i++) y[i] = lp[i * q];
  const H = Math.round(r * .01), W = Math.round(r * .025), lo = Math.floor(r / 900), hi = Math.ceil(r / 70), n = Math.floor(y.length / H) + 1;
  const f0 = new Float32Array(n), ap = new Float32Array(n).fill(1), en = new Float32Array(n), d = new Float64Array(hi + 2), c = new Float64Array(hi + 2);
  const buf = new Float32Array(y.length + 2 * (W + hi)); buf.set(y, W + hi);
  let top = 0;
  for (let i = 0; i < n; i++) { let e = 0; for (let j = 0, p = i * H + hi + (W >> 1); j < W; j++) e += buf[p + j] ** 2; en[i] = e / W; top = Math.max(top, en[i]); }
  for (let i = 0; i < n; i++) {
    if (!(en[i] > top * .002 && en[i] > 1e-8)) continue; // too quiet, next to the loudest part
    let sum = 0;
    for (let t = 1; t <= hi + 1; t++) {
      const p = i * H + W + hi - ((W + t) >> 1); let s = 0;
      for (let j = p, e = p + W; j < e; j++) { const v = buf[j] - buf[j + t]; s += v * v; }
      d[t] = s; sum += s; c[t] = s * t / (sum || 1);
    }
    let t = lo; while (t <= hi && c[t] > .15) t++;
    if (t > hi) { t = lo; for (let l = lo + 1; l <= hi; l++) if (c[l] < c[t]) t = l; }
    while (t < hi && c[t + 1] < c[t]) t++;
    ap[i] = c[t]; if (c[t] < .35) f0[i] = r / (t + bump(-d[t - 1], -d[t], -d[t + 1]));
  }
  // octave jumps: fold back towards what the neighbours are singing
  const raw = f0.slice();
  for (let i = 0; i < n; i++) if (raw[i]) {
    const near = []; for (let j = Math.max(0, i - 10); j <= Math.min(n - 1, i + 10); j++) if (raw[j]) near.push(Math.log2(raw[j]));
    const off = Math.log2(raw[i]) - mid(near);
    if (Math.abs(Math.abs(off) - 1) < .2) f0[i] = raw[i] / 2 ** Math.sign(off);
  }
  const fixed = f0.slice();
  for (let i = 0; i < n; i++) if (fixed[i]) { const near = []; for (let j = i - 2; j <= i + 2; j++) if (fixed[j]) near.push(fixed[j]); f0[i] = mid(near); }
  for (let i = 1; i < n - 1; i++) if (!f0[i] && f0[i - 1] && f0[i + 1]) f0[i] = (f0[i - 1] + f0[i + 1]) / 2;
  // stretches of voice; blips under 40 ms are not voice
  const runs = [];
  for (let i = 0; i < n; i++) if (f0[i]) { let j = i; while (j < n && f0[j]) j++; if (j - i >= 4) runs.push([i, j]); else f0.fill(0, i, j); i = j; }
  const clear = runs.some(([a, b]) => { let k = 0; for (let i = a; i < b; i++) if (ap[i] < .2) k++; return k >= 8; });
  return { q, r, y, H, f0, en, runs, clear };
}
export function pitchTrack(x, sr) { const t = track(x, sr); return { hop: t.H / t.r, f0: t.f0 }; }

/* ---------- pitch marks: one per period, each found by matching the one before ---------- */
function marks({ y, H, r, f0, en, q }, [a, b], F) {
  const period = p => r / f0[clamp(Math.round(p / H), a, b - 1)];
  let loud = a; for (let i = a; i < b; i++) if (en[i] > en[loud]) loud = i;
  let start = loud * H; for (let i = start, e = i + period(i); i < e; i++) if (Math.abs(y[i] || 0) > Math.abs(y[start] || 0)) start = i;
  const step = (m, dir) => {
    const T = period(m), h = Math.round(T / 2), c = Math.round(m), from = Math.round(T * .8), to = Math.round(T * 1.2), s = [];
    for (let l = from - 1; l <= to + 1; l++) {
      let xy = 0, e = 1e-12; for (let i = -h; i <= h; i++) { const v = y[c + dir * l + i] || 0; xy += v * (y[c + i] || 0); e += v * v; }
      s.push(xy / Math.sqrt(e));
    }
    let k = 1; for (let i = 2; i < s.length - 1; i++) if (s[i] > s[k]) k = i;
    return m + dir * (from - 1 + k + bump(s[k - 1], s[k], s[k + 1]));
  };
  const first = a * H - F / q, last = b * H + F / q, out = [start];
  for (let m = start; m > first;) out.unshift(m = step(m, -1));
  for (let m = start; m < last;) out.push(m = step(m, 1));
  return out.map(m => m * q);
}

/* ---------- TD-PSOLA: two-period grains, re-spaced to the wanted pitch. The vowel stays put. ---------- */
const HANN = Float32Array.from({ length: 2049 }, (_, i) => .5 - .5 * Math.cos(Math.PI * i / 1024));
function psola(x, sr, voiced, pitch, hop) {
  const n = x.length, out = new Float32Array(n);
  voiced.forEach(({ run: [a, b], m, from, to }, v) => {
    const p = pitch[v];
    for (let s = m.find(t => t >= from) ?? from, j = 0; s < to;) {
      while (j < m.length - 1 && Math.abs(m[j + 1] - s) <= Math.abs(m[j] - s)) j++;
      const i = clamp(s / hop - a, 0, b - a - 1), l = i | 0, midi = p[l] + ((p[l + 1] ?? p[l]) - p[l]) * (i - l);
      const Ts = sr / toHz(midi), Ta = j && j < m.length - 1 ? (m[j + 1] - m[j - 1]) / 2 : j ? m[j] - m[j - 1] : m[1] - m[0];
      const g = Math.sqrt(Ts / Ta), shift = m[j] - s, k = 1024 / Ta;
      for (let t = Math.max(0, Math.ceil(s - Ta)), e = Math.min(n - 1, Math.floor(s + Ta)); t <= e; t++) {
        const src = t + shift, c = Math.floor(src), f = src - c;
        if (c >= 0 && c < n - 1) out[t] += g * HANN[(t - s + Ta) * k | 0] * (x[c] + (x[c + 1] - x[c]) * f);
      }
      s += Ts;
    }
  });
  return out;
}

// Listen once: where the voice is, its marks, and the note it is aiming for.
function analyse(x, sr, key, scale) {
  const t = track(x, sr); if (!t.clear) return null;
  const hop = t.H * t.q, F = Math.round(sr * .008), n = x.length, mask = new Float32Array(n);
  const voiced = t.runs.map(run => {
    const [a, b] = run, midi = Array.from(t.f0.subarray(a, b), toMidi);
    // start from where the first quarter second settles, so a wobbly first moment can't pick the note
    let cur = nearest(mid(midi.slice(0, 25)), key, scale);
    const note = blur(midi, 4).map(s => { const w = nearest(s, key, scale); if (Math.abs(s - cur) > Math.abs(s - w) + .3) cur = w; return cur; });
    const s = (a - .5) * hop, e = (b - .5) * hop, from = Math.max(0, s - F), to = Math.min(n, e + F);
    for (let i = from | 0; i < to; i++) mask[i] = Math.max(mask[i], clamp((i - s) / F + .5, 0, 1) * clamp((e - i) / F + .5, 0, 1));
    return { run, midi, note, glide: blur(note, 2), m: marks(t, run, F), from, to };
  });
  return { voiced, hop, mask };
}
// The voice where it is pitched, the plain recording (times uv) for s, t and breath.
function sung(x, sr, A, pitch, uv) {
  const y = psola(x, sr, A.voiced, pitch, A.hop);
  for (let i = 0; i < x.length; i++) y[i] = y[i] * A.mask[i] + x[i] * (1 - A.mask[i]) * uv;
  return y;
}
// Move one voice by a number of semitones (used by the tests).
export function shift(x, sr, semis) {
  const A = analyse(x, sr, 0, 'Minor');
  return A ? sung(x, sr, A, A.voiced.map(v => v.midi.map(m => m + semis)), 1) : x.slice();
}

const rms = ch => { let s = 0; for (const c of ch) for (let i = 0; i < c.length; i++) s += c[i] * c[i]; return Math.sqrt(s / (ch.length * ch[0].length || 1)); };
// who: 0 third, 1 fifth, 2 octave up, 3 octave down, null = a double of the lead
const SINGERS = [
  { who: 0, pan: -.55, gain: 1, ms: 11 }, { who: 1, pan: .55, gain: .8, ms: 19 },
  { who: 2, pan: .3, gain: .3, ms: 27 }, { who: 3, pan: -.3, gain: .4, ms: 8 },
  { who: null, pan: -1, gain: .7, ms: 16, cents: -4 }, { who: null, pan: 1, gain: .7, ms: 27, cents: 4 },
];

export function sing(ch, sr, { tune = 0, choir = 0, key = 0, scale = 'Minor' } = {}) {
  tune = clamp(tune || 0, 0, 1); choir = clamp(choir || 0, 0, 1);
  if (!tune && !choir) return copy(ch);
  const one = mono(ch), A = analyse(one, sr, key, scale), n = one.length;
  if (!A) return copy(ch);
  const pulled = A.voiced.map(v => v.midi.map((m, i) => m + tune * (v.glide[i] - m)));
  let out = tune ? ch.map(c => sung(c, sr, A, pulled, 1)) : copy(ch);
  if (choir) {
    if (out.length < 2) out = [out[0], out[0].slice()];
    const bus = [new Float32Array(n), new Float32Array(n)], fade = sr * .005;
    SINGERS.forEach((s, k) => {
      const base = s.who === null ? pulled : A.voiced.map(v => blur(v.note.map(x => harmonies(x, key, scale)[s.who]), 2));
      // each singer wanders a little, up to 6 cents, in their own time
      const pitch = base.map((p, v) => p.map((m, i) => {
        const t = (A.voiced[v].run[0] + i) * A.hop / sr;
        return m + ((s.cents || 0) + 4 * Math.sin(2 * Math.PI * (.23 + .07 * k) * t + 2 * k) + 2 * Math.sin(2 * Math.PI * (.71 + .11 * k) * t + 5 * k)) / 100;
      }));
      let y = sung(one, sr, A, pitch, .15);
      if (s.who !== null) y = filt(y, sr, 5000);
      const d = Math.round(sr * s.ms / 1000), a = (s.pan + 1) * Math.PI / 4, gl = Math.cos(a) * s.gain, gr = Math.sin(a) * s.gain;
      for (let i = d; i < n; i++) { const v = y[i - d] * Math.min(1, (n - 1 - i) / fade); bus[0][i] += v * gl; bus[1][i] += v * gr; }
    });
    const g = choir * rms(out) / (rms(bus) || 1);
    out.forEach((c, k) => { for (let i = 0; i < n; i++) c[i] += bus[k][i] * g; });
  }
  // same loudness out as in; only the tallest peaks get rounded off to stay under .98
  const g = rms(ch) / (rms(out) || 1);
  for (const c of out) for (let i = 0; i < n; i++) { const v = c[i] * g, m = Math.abs(v); c[i] = m > .8 ? Math.sign(v) * (.8 + .18 * Math.tanh((m - .8) / .18)) : v; }
  return out;
}
