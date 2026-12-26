// node test.mjs
import assert from 'node:assert/strict';
import * as D from './js/dsp.js';
const sr = 44100, near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: got ${a}, wanted ${b}`);
const freq = x => { let c = 0; const a = sr * .2 | 0, b = x.length - a; for (let i = a; i < b; i++) if (x[i - 1] < 0 && x[i] >= 0) c++; return c / ((b - a) / sr); };
const sine = (f, s) => Float32Array.from({ length: sr * s }, (_, i) => .5 * Math.sin(2 * Math.PI * f * i / sr));

// notes and chords
assert.equal(D.degToMidi(7, 48, 'Minor'), 60); assert.equal(D.degToMidi(-1, 48, 'Minor'), 46);
assert.deepEqual(D.chordMidi(0, 48, 'Minor', 'Triad'), [48, 51, 55]);
for (const s in D.SCALES) for (let d = 0; d < 16; d++) for (const c in D.CHORDS) {
  const notes = D.chordMidi(d, 48, s, c); assert.ok(notes.every(Number.isFinite), `${s} ${d} ${c}`);
  if (D.SCALES[s].length === 7) assert.ok(notes.every(m => D.SCALES[s].includes((m - 48 + 120) % 12)), `${s} ${d} ${c} stays in key`);
}
// drums
for (const k in D.KITS) { const kit = D.drumKit(k, sr); assert.equal(kit.length, D.DRUMS.length); kit.forEach((a, i) => { const p = Math.max(...D.peaks(a)); assert.ok(p > .2 && p <= .95 && Number.isFinite(p), `${k} ${D.DRUMS[i]} peak ${p}`); }); }

// a fake song: kick, snare, hats and a chord, at known tempos and keys
const song = (bpm, chords, bars) => {
  const kit = D.drumKit('Club', sr), spb = 60 / bpm, x = new Float32Array(sr * bars * 4 * spb | 0), add = (a, t, g) => { const o = t * sr | 0; for (let i = 0; i < a.length && o + i < x.length; i++) x[o + i] += a[i] * g; };
  for (let b = 0; b < bars * 4; b++) { add(kit[b % 2 ? 2 : 0], b * spb, .6); add(kit[4], b * spb, .2); add(kit[4], (b + .5) * spb, .2); }
  for (let i = 0; i < x.length; i++) { const c = chords[Math.floor(i / sr / spb / 4) % chords.length]; for (const m of c) x[i] += .06 * Math.sin(2 * Math.PI * 440 * 2 ** ((m - 69) / 12) * i / sr); }
  return x;
};
const Cm = [[48, 60, 63, 67], [44, 56, 60, 63], [41, 56, 60, 65], [43, 55, 58, 62]];
for (const bpm of [75, 82, 92, 100, 124]) near(D.detectBpm(song(bpm, Cm, 8), sr), bpm, .6, `bpm ${bpm}`);
{ const b = D.detectBpm(song(140, Cm, 8), sr); near(b < 100 ? b * 2 : b, 140, 1.2, 'bpm 140, or half of it'); } // half/double is ambiguous by nature; the app has a switch
for (const up of [0, 2, 5, 9]) { const k = D.detectKey(song(90, Cm.map(c => c.map(m => m + up)), 8), sr); assert.deepEqual([k.key, k.scale], [up, 'Minor'], `key +${up}`); }

// hits land on the beats
const cut = song(120, Cm, 2), hits = D.sliceByHits(cut, sr, 8).map(f => f * 4);
assert.ok(hits.length === 8 && hits.every(h => Math.abs(h / .25 - Math.round(h / .25)) * .25 < .03), 'hits ' + hits);

// finding the note of a recorded sound, and refusing to guess at noise
for (const m of [45, 57, 60.3, 69, 81]) { const f = 440 * 2 ** ((m - 69) / 12), x = Float32Array.from({ length: sr }, (_, i) => Math.exp(-i / sr * 3) * (.4 * Math.sin(2 * Math.PI * f * i / sr) + .25 * Math.sin(4 * Math.PI * f * i / sr) + .15 * Math.sin(6 * Math.PI * f * i / sr))); near(D.detectPitch(x, sr), m, .12, 'pitch ' + m); }
assert.equal(D.detectPitch(Float32Array.from({ length: sr }, () => Math.random() - .5), sr), null, 'noise has no note');

// stretch keeps pitch and hits the exact length; repitch moves both; pitch keeps length
for (const r of [.7, .9, 1.1, 1.5]) { const [y] = D.processCut([sine(220, 2)], sr, { secs: 2 * r, mode: 'Stretch' }); near(y.length / sr, 2 * r, .0001, 'len'); near(freq(y), 220, 2, `stretch ${r}`); }
near(freq(D.processCut([sine(220, 2)], sr, { secs: 4, mode: 'Repitch' })[0]), 110, 1, 'repitch');
{ const [y] = D.processCut([sine(220, 2)], sr, { pitch: 12 }); near(y.length / sr, 2, .0001, 'pitch len'); near(freq(y), 440, 4, 'pitch +12'); }
// loud stays loud after a stretch (no holes)
{ const [y] = D.processCut([sine(220, 2)], sr, { secs: 2.6, mode: 'Stretch' }), p = D.peaks(y, 1024).slice(4, -6); assert.ok(Math.min(...p) > .35 && Math.max(...p) < .65, 'even level ' + Math.min(...p)); }
// silence comes off both ends, on every channel alike, and pure silence is called that
{ const x = new Float32Array(sr * 5), y = new Float32Array(sr * 5); x.set(sine(300, 1), sr * 2); const [a, b] = D.trim([x, y], sr); near(a.length / sr, 1.38, .02, 'trimmed'); assert.equal(a.length, b.length); assert.equal(D.trim([y, y], sr), null); }
// a song holding its breath: bass for 4 s, only a thin tone for 2.4 s, then the bass is back
{ const x = Float32Array.from({ length: sr * 10 }, (_, i) => { const t = i / sr; return .1 * Math.sin(2 * Math.PI * 900 * t) + (t < 4 || t > 6.4 ? .5 * Math.sin(2 * Math.PI * 55 * t) : 0); }), [b, more] = D.findBreaths(x, sr, 100); near(b.from, 4, .1, 'breath starts'); near(b.to, 6.4, .06, 'drop'); assert.ok(b.rise > 15 && !more, 'one drop'); assert.equal(D.findBreaths(sine(55, 5), sr, 100).length, 0, 'steady bass never drops'); }
const w = new DataView(D.wav([sine(440, .1), sine(440, .1)], sr)); assert.equal(w.byteLength, 44 + 4410 * 4); assert.equal(w.getUint32(24, true), sr);
const t0 = performance.now(); D.stretch([sine(220, 23), sine(221, 23)], 1.1, sr); console.log('all good; 8 bars of stereo stretch took', Math.round(performance.now() - t0), 'ms');
