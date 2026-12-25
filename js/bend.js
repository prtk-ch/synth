// Bending recorded sound: vocal remove/isolate and one-knob effects. Pure maths, like dsp.js.
import { clamp, filt } from './dsp.js';

const copy = ch => ch.map(c => c.slice());

/* ---------- FFT with stored twiddles: dsp.js recomputes them, too slow for STFT on a phone ---------- */
const plans = new Map();
function plan(n) {
  let p = plans.get(n); if (p) return p;
  const rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 1; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
  const hann = Float64Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n));
  plans.set(n, p = { rev, cos, sin, hann, root: hann.map(Math.sqrt) });
  return p;
}
// Forward; call with (im, re) for the unscaled inverse.
function fft(re, im) {
  const n = re.length, { rev, cos, sin } = plan(n);
  for (let i = 1; i < n; i++) { const j = rev[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let h = 1; h < n; h <<= 1) {
    const step = n / (h << 1);
    for (let k = 0; k < h; k++) {
      const wr = cos[k * step], wi = sin[k * step];
      for (let a = k; a < n; a += h << 1) {
        const b = a + h, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  }
}

/* ---------- vocals ---------- */
export const isStereo = ch => {
  if (ch.length < 2) return false;
  const [L, R] = ch; let side = 0, all = 0;
  for (let i = 0; i < L.length; i++) { side += (L[i] - R[i]) ** 2; all += 2 * (L[i] ** 2 + R[i] ** 2); }
  return side > .001 * all;
};

// amt < 0 takes the middle of the mix out, amt > 0 keeps only the middle.
export function voice(ch, sr, amt) {
  const a = Math.min(1, Math.abs(amt || 0));
  if (!a || ch.length < 2 || ch[0].every((v, i) => v === ch[1][i])) return copy(ch);
  const N = 2048, H = 512, n = ch[0].length, [L, R] = ch, { root: win } = plan(N);
  const outL = new Float32Array(n), outR = new Float32Array(n), re = new Float64Array(N), im = new Float64Array(N);
  const ramp = (f, lo, hi) => clamp((f - lo) / (hi - lo), 0, 1);
  const band = Float64Array.from({ length: N / 2 + 1 }, (_, k) => { const f = k * sr / N; return ramp(f, 90, 150) * (1 - ramp(f, 8500, 9500)); });
  const keep = amt > 0, dry = keep ? 1 - a : 1, gain = 1 / (2 * N); // squared windows add to 2
  for (let p = H - N; p < n; p += H) {
    for (let i = 0; i < N; i++) { const j = p + i, in_ = j >= 0 && j < n; re[i] = in_ ? L[j] * win[i] : 0; im[i] = in_ ? R[j] * win[i] : 0; }
    fft(re, im);
    for (let k = 0; k <= N / 2; k++) {
      // Both channels went through one FFT (L real, R imaginary); split them apart.
      const m = (N - k) % N, lr = (re[k] + re[m]) / 2, li = (im[k] - im[m]) / 2, rr = (im[k] + im[m]) / 2, ri = (re[m] - re[k]) / 2;
      const sim = Math.max(0, 2 * (lr * rr + li * ri) / (lr * lr + li * li + rr * rr + ri * ri + 1e-20));
      const s2 = sim * sim, mask = s2 * s2 * band[k]; // 4th power rejects anything panned to a side
      const g = (keep ? a : -a) * mask / 2, cr = g * (lr + rr), ci = g * (li + ri);
      const ar = dry * lr + cr, ai = dry * li + ci, br = dry * rr + cr, bi = dry * ri + ci;
      re[k] = ar - bi; im[k] = ai + br; re[m] = ar + bi; im[m] = br - ai;
    }
    fft(im, re);
    for (let i = Math.max(0, -p), e = Math.min(N, n - p); i < e; i++) { outL[p + i] += re[i] * win[i] * gain; outR[p + i] += im[i] * win[i] * gain; }
  }
  return [outL, outR];
}

/* ---------- effects ---------- */
const rms = ch => { let s = 0; for (const c of ch) for (let i = 0; i < c.length; i++) s += c[i] * c[i]; return Math.sqrt(s / (ch.length * ch[0].length || 1)); };
const peak = ch => { let m = 0; for (const c of ch) for (let i = 0; i < c.length; i++) m = Math.max(m, Math.abs(c[i])); return m; };
const scale = (ch, g) => { for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= g; return ch; };
// Read x at fractional position p, mirrored at both ends.
const at = (x, p) => {
  const L = x.length - 1; p = Math.abs(p); if (p > L) p = Math.max(0, 2 * L - p);
  const a = p | 0, f = p - a; return x[a] * (1 - f) + x[a < L ? a + 1 : L] * f;
};

const colour = (ch, sr, v) => ch.map(c => v < 0 ? filt(c, sr, 18000 * (150 / 18000) ** -v, .7, 'lp') : filt(c, sr, 20 * 200 ** v, .7, 'hp'));

function grit(ch, sr, g) {
  const top = peak(ch) || 1, d = 1 + 11 * g, norm = Math.tanh(d), wet = Math.min(1, g * 4), t = Math.max(0, (g - .4) / .6);
  const hold = 1 + 7 * t * sr / 44100, steps = 2 ** (11 - 7 * t);
  const out = ch.map(c => {
    const y = new Float32Array(c.length); let held = 0, next = 0;
    for (let i = 0; i < c.length; i++) {
      const x = c[i] / top; let v = x + wet * (Math.tanh(d * x) / norm - x);
      if (t) { if (i >= next) { held = Math.round(v * steps) / steps; next += hold; } v = held; }
      y[i] = v;
    }
    return y;
  });
  return scale(out, rms(ch) / (rms(out) || 1)); // same loudness in as out
}

function wobble(ch, sr, v) {
  const depth = v * (2 ** (60 / 1200) - 1), n = ch[0].length, out = ch.map(() => new Float32Array(n));
  const w1 = 2 * Math.PI * .6 / sr, w2 = 2 * Math.PI * 6 / sr;
  for (let i = 0; i < n; i++) {
    const p = i + depth * (.7 * Math.sin(w1 * i) / w1 + .3 * Math.sin(w2 * i) / w2); // speed swings by at most `depth`
    for (let k = 0; k < ch.length; k++) out[k][i] = at(ch[k], p);
  }
  return out;
}

function smear(ch, sr, v) {
  const N = 2 ** Math.round(Math.log2(8192 * sr / 44100)), H = N / 4, K = N / 2 + 1, n = ch[0].length, L = ch[0], R = ch[1] || ch[0];
  const { hann } = plan(N), re = new Float64Array(N), im = new Float64Array(N), mags = [];
  for (let p = H - N; p < n; p += H) {
    for (let i = 0; i < N; i++) { re[i] = at(L, p + i) * hann[i]; im[i] = at(R, p + i) * hann[i]; }
    fft(re, im);
    const a = new Float32Array(K), b = new Float32Array(K);
    for (let k = 0; k < K; k++) { const m = (N - k) % N; a[k] = Math.hypot(re[k] + re[m], im[k] - im[m]) / 2; b[k] = Math.hypot(im[k] + im[m], re[m] - re[k]) / 2; }
    mags.push([a, b]);
  }
  const wet = [new Float32Array(n), new Float32Array(n)]; // wide, even from a mono voice
  // How far the right phase may stray from the left. 1 would be fully unrelated; .6 sits the sides about 5 dB under the middle.
  const wide = .6 * v * Math.PI, low = Math.ceil(200 * N / sr);
  let seed = 7; const phase = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) * Math.PI / 2147483648;
  for (let f = 0, p = H - N; p < n; p += H, f++) {
    const lo = Math.max(0, f - 2), hi = Math.min(mags.length - 1, f + 2);
    for (let k = 0; k < K; k++) {
      let a = 0, b = 0; for (let j = lo; j <= hi; j++) { a += mags[j][0][k]; b += mags[j][1][k]; }
      // Right takes the left's random phase plus a random offset. Below 200 Hz they match, so the bass stays in the middle.
      const m = (N - k) % N, edge = k === 0 || k === N / 2, th = edge ? 0 : phase(), ph = edge || k < low ? th : th + wide * phase() / Math.PI;
      const c = Math.cos(th), s = Math.sin(th), c2 = Math.cos(ph), s2 = Math.sin(ph);
      re[k] = a * c - b * s2; im[k] = a * s + b * c2; re[m] = a * c + b * s2; im[m] = b * c2 - a * s;
    }
    fft(im, re);
    for (let i = Math.max(0, -p), e = Math.min(N, n - p); i < e; i++) { wet[0][p + i] += re[i] * hann[i] / N; wet[1][p + i] += im[i] * hann[i] / N; }
  }
  const g = rms(ch) / (rms(wet) || 1), d = Math.cos(v * Math.PI / 2), w = Math.sin(v * Math.PI / 2) * g; // equal power
  return wet.map((y, k) => { for (let i = 0; i < n; i++) y[i] = (ch[k] || ch[0])[i] * d + y[i] * w; return y; });
}

// Reverse reverb: play the clip backwards into a small Freeverb, turn it round again, so the room rises INTO each word.
function swell(ch, sr, v) {
  const n = ch[0].length, k = sr / 44100;
  const wet = [ch[0], ch[1] || ch[0]].map((c, side) => {
    const x = c.slice().reverse(), y = new Float32Array(n);
    for (const t of [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]) { // combs side by side
      const d = new Float32Array(Math.round((t + 23 * side) * k)), g = 10 ** (-3 * d.length / (1.6 * sr)); // 60 dB down after 1.6 s
      let low = 0;
      for (let i = 0, j = 0; i < n; i++) { const o = d[j]; low = o * .8 + low * .2; d[j] = x[i] + low * g; y[i] += o; if (++j === d.length) j = 0; }
    }
    for (const t of [556, 441, 341, 225]) { // allpasses one after another
      const d = new Float32Array(Math.round((t + 23 * side) * k));
      for (let i = 0, j = 0; i < n; i++) { const o = d[j], a = y[i]; d[j] = a + o * .5; y[i] = o - a; if (++j === d.length) j = 0; }
    }
    return y.reverse();
  });
  const g = .8 * v * rms(ch) / (rms(wet) || 1);
  const out = wet.map((w, side) => { const c = ch[side] || ch[0]; for (let i = 0; i < n; i++) w[i] = c[i] + w[i] * g; return w; });
  return scale(out, rms(ch) / (rms(out) || 1));
}

// Breath and sparkle: the top, gently saturated, added back. Quiet breath gets the full lift, loud s sounds are held down.
function shine(ch, sr, v) {
  const t = .1 * (peak(ch) || 1);
  const out = ch.map(c => { const h = filt(c, sr, 4500, .7, 'hp'); return c.map((x, i) => x + 1.65 * v * t * Math.tanh(h[i] / t)); });
  return scale(out, rms(ch) / (rms(out) || 1));
}

const DIVS = { '1/4': 1, '1/8': .5, '1/16': .25, '1/8 trip': 1 / 3 }; // in beats
function gate(ch, sr, div, bpm) {
  const P = 60 / bpm * DIVS[div] * sr, open = .55 * P, edge = .003 * sr;
  return ch.map(c => c.map((v, i) => { const t = i % P; return v * clamp(Math.min((open - t) / edge, i < P ? 1 : t / edge), 0, 1); }));
}

function fall(ch, sr, v) {
  const n = ch[0].length, len = Math.max(1, Math.round(n * .6 * v)), s = n - len, fade = Math.min(len, sr * .05);
  return ch.map(c => {
    const y = c.slice();
    for (let i = s; i < n; i++) { const u = (i - s) / len; y[i] = at(c, s + len * (u - .485 * u * u)) * Math.min(1, (n - 1 - i) / fade); } // speed 1 -> .03
    return y;
  });
}

export function bend(ch, sr, o = {}) {
  let y = ch;
  if (o.colour) y = colour(y, sr, clamp(o.colour, -1, 1));
  if (o.shine > 0) y = shine(y, sr, Math.min(1, o.shine));
  if (o.grit > 0) y = grit(y, sr, Math.min(1, o.grit));
  if (o.wobble > 0) y = wobble(y, sr, Math.min(1, o.wobble));
  if (o.smear > 0) y = smear(y, sr, Math.min(1, o.smear));
  if (o.swell > 0) y = swell(y, sr, Math.min(1, o.swell));
  if (DIVS[o.gate]) y = gate(y, sr, o.gate, o.bpm || 120);
  if (o.fall > 0) y = fall(y, sr, Math.min(1, o.fall));
  if (o.back) y = y.map(c => c.slice().reverse());
  if (y === ch && !o.loud) return copy(ch);
  if (y === ch) y = copy(ch);
  const m = peak(y);
  return m && (o.loud || m > .98) ? scale(y, (o.loud ? .95 : .98) / m) : y;
}
