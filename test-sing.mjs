import assert from 'node:assert/strict';
import { sing, pitchTrack, harmonies, shift } from './js/sing.js';
import { SCALES } from './js/dsp.js';

let seed = 1; const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648;
const rms = ch => Math.sqrt(ch.reduce((s, c) => s + c.reduce((t, v) => t + v * v, 0), 0) / (ch.length * ch[0].length));
const peak = ch => Math.max(...ch.map(c => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
const db = (a, b) => 20 * Math.log10(a / b);
const cents = (f, key, scale) => { const m = 69 + 12 * Math.log2(f / 440); let best = 99; for (let n = 20; n < 110; n++) if (SCALES[scale].includes((n - key + 120) % 12)) best = Math.min(best, Math.abs(m - n)); return 100 * best; };

// A voice: pulses through four vowel resonances, with vibrato, glides and s-like bursts.
function voice(sr, notes, { off = .4, vib = .2 } = {}) {
  const x = new Float32Array(Math.round(sr * (.2 + notes.length * .8))), spans = [];
  let phase = 0, prev = notes[0], p1 = 0;
  const res = [[700, 80], [1200, 90], [2600, 120], [3300, 200]].map(([f, bw]) => {
    const c = -Math.exp(-2 * Math.PI * bw / sr), b = 2 * Math.exp(-Math.PI * bw / sr) * Math.cos(2 * Math.PI * f / sr), a = 1 - b - c;
    let y1 = 0, y2 = 0; return v => { const y = a * v + b * y1 + c * y2; y2 = y1; return y1 = y; };
  });
  notes.forEach((note, k) => {
    const s = Math.round(sr * (.2 + k * .8)), len = Math.round(sr * .65), cons = Math.round(sr * .08);
    for (let i = 0; i < cons; i++) { const v = noise(); x[s - cons + i] += (v - p1) * .03 * Math.sin(Math.PI * i / cons); p1 = v; }
    for (let i = 0; i < len; i++) {
      const t = i / sr, g = Math.min(1, t / .06), m = prev + (note - prev) * g + off + vib * Math.sin(2 * Math.PI * 5.5 * t);
      phase += 440 * 2 ** ((m - 69) / 12) / sr;
      let v = 0; if (phase >= 1) { phase--; v = 1; }
      for (const r of res) v = r(v);
      x[s + i] += v * Math.min(1, t / .015, (len - i) / sr / .03);
    }
    spans.push([s / sr, (s + len) / sr]); prev = note;
  });
  const g = .5 / peak([x]); for (let i = 0; i < x.length; i++) x[i] *= g;
  return { x, spans };
}
// Cents from the key, over frames well inside each note.
function errors(y, sr, spans, key, scale) {
  const { hop, f0 } = pitchTrack(y, sr), out = [];
  for (const [a, b] of spans) for (let i = Math.ceil((a + .12) / hop); i < (b - .08) / hop; i++) out.push(f0[i] ? cents(f0[i], key, scale) : 100);
  return out;
}
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

const sr = 48000, C = [0, 'Minor'];
const { x, spans } = voice(sr, [55, 58, 60, 63, 62, 55]);
const hard = sing([x], sr, { tune: 1, key: 0, scale: 'Minor' })[0], half = sing([x], sr, { tune: .5, key: 0, scale: 'Minor' })[0];
const e0 = errors(x, sr, spans, ...C), e1 = errors(hard, sr, spans, ...C), eh = errors(half, sr, spans, ...C);
const within = e1.filter(e => e <= 12).length / e1.length;
console.log(`tune: in ${mean(e0).toFixed(1)}c, half ${mean(eh).toFixed(1)}c, full ${mean(e1).toFixed(1)}c; within 12c ${(100 * within).toFixed(1)}%`);
assert(within >= .9);
assert(mean(eh) / mean(e0) > .35 && mean(eh) / mean(e0) < .65, 'tune .5 halves');

// timing: where each note starts to sound
const onset = (y, t) => { const W = sr * .005 | 0, lev = i => Math.sqrt(y.subarray(i, i + W).reduce((s, v) => s + v * v, 0) / W); let i = Math.round((t - .005) * sr); while (lev(i) < .05) i += 24; return i / sr; };
const late = Math.max(...spans.map(([a]) => Math.abs(onset(hard, a) - onset(x, a))));
console.log('worst onset move', (late * 1000).toFixed(1), 'ms');
assert(late < .01);

// vowel stays put an octave up: peaks of a linear-prediction fit, before and after
function formants(y, sr, order = 22) {
  const a0 = sr * .4 | 0, N = sr * .4 | 0, w = Float64Array.from({ length: N }, (_, i) => (y[a0 + i] - .97 * y[a0 + i - 1]) * (.54 - .46 * Math.cos(2 * Math.PI * i / N)));
  const r = Array.from({ length: order + 1 }, (_, l) => { let s = 0; for (let i = l; i < N; i++) s += w[i] * w[i - l]; return s; });
  const a = [1]; let err = r[0];
  for (let i = 1; i <= order; i++) { let k = r[i]; for (let j = 1; j < i; j++) k += a[j] * r[i - j]; k = -k / err; const p = a.slice(); for (let j = 1; j < i; j++) a[j] = p[j] + k * p[i - j]; a[i] = k; err *= 1 - k * k; }
  const H = f => { let re = 0, im = 0; a.forEach((v, j) => { re += v * Math.cos(2 * Math.PI * f * j / sr); im -= v * Math.sin(2 * Math.PI * f * j / sr); }); return -Math.hypot(re, im); };
  const found = []; for (let f = 200; f < 4000; f += 5) if (H(f) > H(f - 5) && H(f) >= H(f + 5)) found.push(f);
  return found;
}
const low = voice(22050, [45], { off: 0, vib: 0 }).x, up = shift(low, 22050, 12);
const fa = formants(low, 22050), fb = formants(up, 22050), f0up = pitchTrack(up, 22050).f0[60];
const moved = [700, 1200, 2600].map(want => { const near = a => a.reduce((b, f) => Math.abs(f - want) < Math.abs(b - want) ? f : b, 1e9); return Math.abs(near(fb) / near(fa) - 1); });
console.log(`octave up: f0 ${f0up.toFixed(1)} Hz, formants moved ${moved.map(v => (100 * v).toFixed(1) + '%').join(' ')}`);
assert(Math.abs(f0up - 220) < 2); assert(moved.every(v => v < .08));

// choir: every note in the key
for (const [key, scale] of [[0, 'Minor'], [2, 'Major'], [9, 'Minor penta']]) for (let n = 36; n < 84; n++) {
  if (!SCALES[scale].includes((n - key + 120) % 12)) continue;
  const h = harmonies(n, key, scale), ok = m => SCALES[scale].includes((m - key + 120) % 12);
  assert(h.every(ok), `${key} ${scale} ${n}: ${h}`); assert(h[0] - n >= 3 && h[0] - n <= 5 && h[1] - n >= 5 && h[1] - n <= 8 && h[2] === n + 12 && h[3] === n - 12);
}
// and it can be heard at those notes
for (const [key, scale, note] of [[0, 'Minor', 60], [2, 'Major', 62], [9, 'Minor penta', 57]]) {
  const held = voice(sr, [note], { vib: 0 }).x, lead = sing([held], sr, { tune: 1, key, scale })[0], all = sing([held], sr, { tune: 1, choir: 1, key, scale });
  const amp = (y, f) => { let s = 0, c = 0; for (let i = sr * .35 | 0; i < sr * .75; i++) { const w = .5 - .5 * Math.cos(2 * Math.PI * (i / sr - .35) / .4); s += y[i] * w * Math.sin(2 * Math.PI * f * i / sr); c += y[i] * w * Math.cos(2 * Math.PI * f * i / sr); } return Math.hypot(s, c); };
  const [third, fifth, , down] = harmonies(note, key, scale);
  const lifts = [third, fifth, down].map(m => { const f = 440 * 2 ** ((m - 69) / 12); return db(Math.hypot(amp(all[0], f), amp(all[1], f)), Math.SQRT2 * amp(lead, f)); });
  console.log(`choir in key ${key} ${scale}: third, fifth, low octave rise ${lifts.map(v => v.toFixed(0)).join(' ')} dB`);
  assert(lifts.every(v => v > 12), `${lifts}`);
}

// stereo, loudness, peaks, no NaN, no clicks
const jump = ch => Math.max(...ch.map(c => c.reduce((m, v, i) => Math.max(m, i ? Math.abs(v - c[i - 1]) : 0), 0)));
for (const amp of [1, 2, .05]) for (const o of [{ tune: 1 }, { choir: 1 }, { tune: 1, choir: 1 }, { tune: .3, choir: .4 }]) {
  const inp = [x.map(v => v * amp)], orig = inp[0].slice(), y = sing(inp, sr, o), name = `${amp} ${JSON.stringify(o)}`;
  assert.equal(y.length, o.choir ? 2 : 1, name);
  assert(y.every(c => c.length === x.length && c.every(Number.isFinite)), name);
  assert(Math.abs(db(rms(y), rms(inp))) < 1.5, `${name} loudness ${db(rms(y), rms(inp))}`);
  assert(peak(y) <= .98, `${name} peak ${peak(y)}`);
  assert(jump(y) < 1.8 * jump(inp), `${name} click ${jump(y) / jump(inp)}`);
  if (o.choir) assert(y[0].some((v, i) => Math.abs(v - y[1][i]) > .01 * amp), name);
  if (amp === 1) console.log(name, `loudness ${db(rms(y), rms(inp)).toFixed(2)} dB, peak ${peak(y).toFixed(2)}, biggest step ${(jump(y) / jump(inp)).toFixed(2)}x`);
  assert.deepEqual(inp[0], orig);
}
assert.deepEqual(sing([x], sr, {}), [x]);

// things with no voice come back as they were
const drums = Float32Array.from({ length: sr * 2 }, (_, i) => noise() * .5 * Math.exp(-(i % (sr / 4)) / (sr * .03)));
for (const q of [[drums], [new Float32Array(sr)], [x.slice(sr * .4, sr * .45)], [new Float32Array(0)], [new Float32Array(10)]]) {
  const y = sing(q, sr, { tune: 1, choir: 1 });
  assert.deepEqual(y, q); assert.notEqual(y[0], q[0]);
}
const st = sing([x, x.map(v => v * .5)], sr, { tune: 1 });
assert(st.length === 2 && Math.abs(db(rms([st[0]]), rms([st[1]])) - 6.02) < .2);
assert.equal(sing([x, x], sr, { choir: 1 }).length, 2);

// speed: 12 s at 48 kHz
const long = voice(sr, [55, 58, 60, 63, 62, 55, 67, 65, 63, 62, 60, 58, 56, 55, 60]).x.slice(0, sr * 12);
sing([long], sr, { tune: 1, choir: 1 });
const t0 = performance.now(); sing([long], sr, { tune: 1, choir: 1 }); const ms = performance.now() - t0;
console.log('12 s at 48 kHz, tune + choir:', Math.round(ms), 'ms');
if (ms >= 700) console.warn(`slow: ${Math.round(ms)} ms, wanted under 700 (busy machine?)`);
assert(ms < 3000);
console.log('sing ok');
