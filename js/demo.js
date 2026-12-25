// An original little song to sample, and a finished track that samples it.
import * as D from './dsp.js';
import { synthVoice, patch, newSong, cutDefaults, section } from './engine.js';
export const TAPE_BPM = 92;
// "Practice tape": 8 bars, C minor. Made here from scratch, so it is yours to do anything with.
export async function practiceTape() {
  const sr = 44100, spb = 60 / TAPE_BPM / 4, bars = 8, ctx = new OfflineAudioContext(2, Math.ceil(sr * bars * 16 * spb), sr), out = ctx.createDynamicsCompressor(), g = v => { const n = ctx.createGain(); n.gain.value = v; return n; };
  out.connect(ctx.destination); const dl = ctx.createDelay(2), fb = g(.45), wet = g(.5), dry = g(1); dl.delayTime.value = spb * 3; dry.connect(out); dry.connect(dl); dl.connect(fb).connect(dl); dl.connect(wet).connect(out);
  const pad = { ...patch('Midnight'), cutoff: 900, a: .4, r: 1.8 }, arp = { ...patch('Neon pluck'), cutoff: 600, r: .5 }, voice = { ...patch('Choir'), a: .09, r: .8, glide: .08 }, bass = patch('Undertow');
  const chords = [[0, 'Ninth'], [5, 'Seventh'], [3, 'Seventh'], [4, 'Triad']], V = (dest, s, m, v, len, p, from) => synthVoice(ctx, dest, s * spb, m, v, p, { from }).off((s + len) * spb);
  chords.forEach(([d, type], c) => {
    const at = c * 32, notes = D.chordMidi(d, 48, 'Minor', type); notes.forEach(m => V(out, at, m + 12, .28, 30, pad)); V(out, at, notes[0] - 12, .55, 14, bass); V(out, at + 18, notes[0] - 12, .5, 12, bass);
    for (let s = 0; s < 32; s++) if (s % 8 !== 7) V(dry, at + s, notes[[0, 2, 1, 3, 2, 1, 3, 2][s % 8] % notes.length] + 24 - (s % 16 > 11 ? 0 : 12), .3 + .2 * (s % 4 === 0), .8, arp);
  });
  let last; [[4, 7, 6], [12, 6, 3], [16, 4, 10], [36, 4, 5], [42, 5, 5], [48, 7, 12], [66, 9, 6], [74, 8, 5], [80, 7, 12], [100, 8, 4], [105, 6, 5], [112, 4, 14]].forEach(([s, d, l]) => { const m = D.degToMidi(d, 60, 'Minor'); V(dry, s, m, .55, l, voice, last); last = 440 * 2 ** ((m - 69) / 12); });
  const kit = D.drumKit('Dust', sr), hit = (n, s, v) => { const b = ctx.createBuffer(1, kit[n].length, sr); b.copyToChannel(kit[n], 0); const o = ctx.createBufferSource(), a = g(v); o.buffer = b; o.connect(a).connect(out); o.start(s * spb); };
  for (let b = 2; b < bars; b++) { hit(0, b * 16, .5); hit(0, b * 16 + 10, .4); hit(3, b * 16 + 4, .22); hit(3, b * 16 + 12, .22); for (let s = 0; s < 16; s += 2) hit(6, b * 16 + s, .1); }
  const r = await ctx.startRendering(); return { ch: [r.getChannelData(0).slice(), r.getChannelData(1).slice()], sr };
}
const e = (s, p, v = .85, l = 1, o = {}) => ({ s, p, v, l, n: 0, c: 1, r: 1, ...o });
export const row = (p, steps, v = .85, l = 1) => steps.map(s => e(s, p, v, l));
export function demoSong(smp) {
  const S = newSong({ name: 'Deep water (demo)', bpm: 84, swing: 56 }), [dr, ba, ke, c1] = S.tracks;
  dr.kit = 'Dust'; dr.mix.space = .06; dr.pads[2].late = 12; dr.pads[3].level = .55; dr.pads[4].level = .42; dr.pads[15].level = .5; Object.assign(ba.mix, { level: .7, pump: .5 }); Object.assign(ke.mix, { level: .5, space: .4, echo: .15, pump: .45 }); Object.assign(c1.mix, { level: .72, echo: .22, space: .15, pump: .4 });
  c1.pads = Array.from({ length: 16 }, (_, i) => cutDefaults(smp, i / 16, (i + 1) / 16));
  const kick = [...row(0, [0, 7, 10, 16, 23, 26]), e(30, 0, .6)], snare = [...row(2, [4, 12, 20, 28]), ...row(3, [4, 12, 20, 28], .6), e(15, 2, .25, 1, { c: .5 })];
  const hats = [...Array(16)].map((_, i) => e(i * 2, 4, i % 2 ? .5 : .85, 1, i === 7 || i === 13 ? { r: 3 } : {})), dust = [e(0, 15, .7)];
  const bass = [e(0, 0, .9, 6), e(7, 0, .7, 2), e(10, 0, .8, 5), e(16, 5, .9, 6), e(23, 5, .7, 2), e(26, 4, .8, 5)], keys = [e(0, 0, .7, 15), e(16, 5, .7, 15)];
  const chop = [[0, 0], [4, 1], [8, 0], [11, 2], [14, 5], [16, 8], [20, 9], [24, 8], [27, 10], [30, 13]].map(([s, p]) => e(s, p, .9, 4));
  const P = (n, ...ev) => { S.patterns[n] = { bars: 2, ev: [0, 1, 2, 3, 4].map(i => structuredClone(ev[i] || [])) }; };
  P(0, dust, [], keys, chop.filter(x => x.s % 16 < 8)); P(1, [...kick, ...snare, ...hats, ...dust], bass, [], chop); P(2, [...kick, ...snare, ...hats, ...dust, e(28, 5, .6)], bass, keys, chop); P(3, [...row(1, [0, 16]), ...row(4, [0, 4, 8, 12, 16, 20, 24, 28], .5), e(24, 13, .6)], [e(0, 0, .9, 14), e(16, 5, .9, 14)], keys, chop.map(x => ({ ...x, p: 15 - x.p })));
  S.song = [section(0, { tag: 'Intro', f0: -.6 }), section(1, { tag: 'Verse' }), section(1, { tag: 'Verse', fx: 3 }), section(2, { tag: 'Drop' }), section(2, { tag: 'Drop', fx: 13 }), section(3, { tag: 'Break', off: [true, false, false, false, false], f1: .7, fx: 2, fxLen: 8 }), section(2, { tag: 'Drop' }), section(2, { tag: 'Outro', off: [false, true, false, false, false], fx: 6, fxLen: 8 })]; return S;
}
