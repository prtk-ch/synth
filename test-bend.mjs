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
  for (const k of ['grit', 'wobble', 'smear', 'fall']) cases.push({ [k]: v });
  cases.push({ colour: v }, { colour: -v });
}
for (const gate of ['Off', '1/4', '1/8', '1/16', '1/8 trip']) cases.push({ gate, bpm: 120 });
cases.push({ back: true }, { loud: true }, { colour: .3, grit: .8, wobble: .5, smear: .5, gate: '1/8', bpm: 90, fall: .5, back: true, loud: true });
for (const input of [src, [src[0]]]) for (const o of cases) {
  const y = bend(input, sr, o), name = JSON.stringify(o);
  assert.equal(y.length, input.length, name);
  y.forEach((c, k) => { assert.equal(c.length, input[k].length, name); assert(c.every(Number.isFinite), name); assert.notEqual(c, input[k]); });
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

assert.deepEqual(src, orig);
assert.deepEqual(mix[0], make(1, t => .25 * (sine(440, t) + sine(1000, t) + sine(60, t))));

// (j) timings, 10 s stereo
const long = [0, 1].map(k => make(10, t => .3 * sine(220 + 110 * k, t) + .2 * sine(1500, t) + .1 * noise()));
const time = (name, fn) => { const t = performance.now(); fn(); console.log(name.padEnd(8), Math.round(performance.now() - t), 'ms'); };
time('voice', () => voice(long, sr, -1));
for (const [k, o] of Object.entries({ colour: { colour: -.5 }, grit: { grit: 1 }, wobble: { wobble: 1 }, smear: { smear: 1 }, gate: { gate: '1/8', bpm: 120 }, fall: { fall: 1 }, back: { back: true } })) time(k, () => bend(long, sr, o));
console.log('bend ok');
