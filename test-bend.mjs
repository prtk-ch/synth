import assert from 'node:assert/strict';
import { voice, bend, isStereo } from './js/bend.js';

const sr = 44100, make = (secs, fn) => Float32Array.from({ length: sr * secs | 0 }, (_, i) => fn(i / sr, i));
const sine = (f, t) => Math.sin(2 * Math.PI * f * t);
// Amplitude of one frequency, measured away from the edges.
const tone = (x, f) => { let s = 0, c = 0; const a = sr / 10 | 0, b = x.length - a; for (let i = a; i < b; i++) { s += x[i] * sine(f, i / sr); c += x[i] * Math.cos(2 * Math.PI * f * i / sr); } return 2 * Math.hypot(s, c) / (b - a); };
const db = (a, b) => 20 * Math.log10(a / b);
const rms = ch => Math.sqrt(ch.reduce((s, c) => s + c.reduce((t, v) => t + v * v, 0), 0) / (ch.length * ch[0].length));
const peak = ch => Math.max(...ch.map(c => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));

// (a) voice
const mix = [make(1, t => .25 * (sine(440, t) + sine(1000, t) + sine(60, t))), make(1, t => .25 * (sine(440, t) + sine(60, t)))];
const cut = voice(mix, sr, -1), solo = voice(mix, sr, 1);
assert(db(tone(cut[0], 440), .25) < -20); assert(db(tone(cut[1], 440), .25) < -20);
assert(db(tone(cut[0], 1000), .25) > -3); assert(db(tone(cut[0], 60), .25) > -3);
assert(db(tone(solo[0], 1000), .25) < -20); assert(db(tone(solo[0], 440), .25) > -3);
assert.deepEqual(voice(mix, sr, 0), mix);
for (const m of [[mix[0]], [mix[0], mix[0].slice()]]) assert.deepEqual(voice(m, sr, -1), m);
assert(isStereo(mix) && !isStereo([mix[0]]) && !isStereo([mix[0], mix[0]]));
// window reconstruction, including both ends: a hard-left signal must pass through untouched
const left = [mix[0], new Float32Array(mix[0].length)], same = voice(left, sr, -1);
assert(same[0].every((v, i) => Math.abs(v - left[0][i]) < 1e-5));

// (b-d, h, i)
let s = 1; const noise = () => (s = (Math.imul(s, 1664525) + 1013904223) | 0) / 2147483648;
const src = [0, 1].map(k => make(2, t => .3 * sine(220 + 110 * k, t) + .2 * sine(1500, t) + .1 * noise())), orig = src.map(c => c.slice());
const cases = [];
for (const v of [0, .5, 1]) {
  for (const k of ['grit', 'wobble', 'smear', 'fall', 'swell', 'shine']) cases.push({ [k]: v });
  cases.push({ colour: v }, { colour: -v });
}
for (const gate of ['Off', '1/4', '1/8', '1/16', '1/8 trip']) cases.push({ gate, bpm: 120 });
cases.push({ back: true }, { loud: true }, { colour: .3, grit: .8, wobble: .5, smear: .5, swell: .5, shine: .7, gate: '1/8', bpm: 90, fall: .5, back: true, loud: true });
for (const input of [src, [src[0]]]) for (const o of cases) {
  const y = bend(input, sr, o), name = JSON.stringify(o);
  assert.equal(y.length, o.swell > 0 || o.smear > 0 ? 2 : input.length, name);
  y.forEach((c, k) => { assert.equal(c.length, input[0].length, name); assert(c.every(Number.isFinite), name); assert.notEqual(c, input[k]); });
  assert(peak(y) <= .98 + 1e-6, name); assert(rms(y) > .005, name);
  if (o.loud) assert(Math.abs(peak(y) - .95) < 1e-6, name);
}
assert.equal(voice(src, sr, -.5)[0].length, src[0].length);
assert.deepEqual(bend(src, sr, {}), src);
assert.deepEqual(bend(src, sr, { colour: 0, grit: 0, wobble: 0, smear: 0, gate: 'Off', fall: 0, back: false }), src);
for (const g of [.1, .4, .7, 1]) for (const amp of [1, .05]) {
  const x = src.map(c => c.map(v => v * amp)), y = bend(x, sr, { grit: g });
  assert(db(rms(y), rms(x)) < 2 && db(rms(y), rms(x)) > -6, `grit ${g} at ${amp}: ${db(rms(y), rms(x))}`);
}
for (const v of [.5, 1]) assert(Math.abs(db(rms(bend(src, sr, { smear: v })), rms(src))) < 3);
assert.deepEqual(bend(src, sr, { smear: 1 }), bend(src, sr, { smear: 1 }));

// (e) gate
const flat = [make(1, () => .5)], g = bend(flat, sr, { gate: '1/8', bpm: 120 })[0];
assert.equal(g[0], .5); assert.equal(g[sr * .01 | 0], .5); assert.equal(g[sr * .2 | 0], 0);
// (f) back twice
assert.deepEqual(bend(bend(src, sr, { back: true }), sr, { back: true }), src);
// (g) fall
const zc = (x, a, b) => { let n = 0; for (let i = x.length * a | 0; i < x.length * b - 1; i++) if (x[i] < 0 !== x[i + 1] < 0) n++; return n; };
const hum = [make(2, t => .5 * sine(440, t))], f = bend(hum, sr, { fall: 1 })[0];
assert(zc(f, .85, .95) < .5 * zc(hum[0], .85, .95));

// swell: the rise comes BEFORE a click, not after; stereo from mono; same loudness
const click = [make(3, (t, i) => i >= 2 * sr && i < 2 * sr + 100 ? .5 : 0)], sw = bend(click, sr, { swell: 1 });
const energy = (a, b) => sw.reduce((s, c) => s + c.subarray(a * sr | 0, b * sr | 0).reduce((t, v) => t + v * v, 0), 0);
assert(sw.length === 2 && sw[0].some((v, i) => Math.abs(v - sw[1][i]) > 1e-4));
assert(energy(1, 1.99) > 100 * energy(2.01, 3), 'swell is before the click');
assert(energy(1.5, 1.99) > energy(.5, 1), 'swell rises');
for (const v of [.5, 1]) assert(Math.abs(db(rms(bend(src, sr, { swell: v })), rms(src))) < 1.5);
// shine: about 8 dB more at 10 kHz, lows left alone, a loud s lifted much less
const air = [make(1, t => .5 * sine(220, t) + .005 * sine(10000, t))], sh = bend(air, sr, { shine: 1 })[0];
const lift = db(tone(sh, 10000), tone(air[0], 10000));
assert(lift > 7 && lift < 9.5, `shine ${lift}`); assert(Math.abs(db(tone(sh, 220), .5)) < .5);
const ess = [make(1, t => .5 * sine(220, t) + .3 * sine(10000, t))], essLift = db(tone(bend(ess, sr, { shine: 1 })[0], 10000), .3);
assert(essLift < 4, `loud s ${essLift}`);
console.log('shine lift', lift.toFixed(1), 'dB; loud s', essLift.toFixed(1), 'dB');

// smear: a mono voice comes out wide, bass in the middle, and survives a mono speaker
const sung = [make(3, t => { let v = 0; for (let h = 1; h < 20; h++) { const f = 220 * h; v += sine(f, t + .002 * sine(5, t)) * (1 / (1 + ((f - 700) / 200) ** 2) + .5 / (1 + ((f - 1200) / 250) ** 2) + .1 / h); } return .2 * v; })];
const sides = x => { const [L, R] = x, m = L.map((v, i) => (v + R[i]) / 2), d = L.map((v, i) => (v - R[i]) / 2); return { under: db(rms([m]), rms([d])), loss: db(rms([m]), rms(x)) }; };
for (const v of [.3, 1]) {
  const y = bend(sung, sr, { smear: v }), { under, loss } = sides(y), loud = db(rms(y), rms(sung));
  console.log(`smear ${v}: sides ${under.toFixed(1)} dB under middle, mono loses ${(-loss).toFixed(1)} dB, loudness ${loud.toFixed(1)} dB`);
  assert(y.length === 2 && loss > -3 && Math.abs(loud) < 3);
  if (v === 1) assert(under > 3 && under < 7, `sides ${under}`); else assert(under > 10);
}
const bass = sides(bend([make(3, t => .3 * sine(80, t))], sr, { smear: 1 }));
assert(bass.under > 30, `bass ${bass.under}`);

assert.deepEqual(src, orig);
assert.deepEqual(mix[0], make(1, t => .25 * (sine(440, t) + sine(1000, t) + sine(60, t))));

// (j) timings, 10 s stereo
const long = [0, 1].map(k => make(10, t => .3 * sine(220 + 110 * k, t) + .2 * sine(1500, t) + .1 * noise()));
const time = (name, fn) => { const t = performance.now(); fn(); console.log(name.padEnd(8), Math.round(performance.now() - t), 'ms'); };
time('voice', () => voice(long, sr, -1));
for (const [k, o] of Object.entries({ colour: { colour: -.5 }, grit: { grit: 1 }, wobble: { wobble: 1 }, smear: { smear: 1 }, gate: { gate: '1/8', bpm: 120 }, fall: { fall: 1 }, back: { back: true }, swell: { swell: 1 }, shine: { shine: 1 } })) time(k, () => bend(long, sr, o));
console.log('bend ok');
