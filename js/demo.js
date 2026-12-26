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
  dr.kit = 'Dust'; dr.mix.space = .06; dr.pads[2].late = 12; dr.pads[3].level = .55; dr.pads[4].level = .42; dr.pads[15].level = .5; Object.assign(ba.mix, { level: .7, pump: .5 }); Object.assign(ke.mix, { level: .72, space: .4, echo: .15, pump: .45 }); Object.assign(c1.mix, { level: .72, echo: .22, space: .15, pump: .4 });
  c1.pads = Array.from({ length: 16 }, (_, i) => cutDefaults(smp, i / 16, (i + 1) / 16));
  const kick = [...row(0, [0, 7, 10, 16, 23, 26]), e(30, 0, .6)], snare = [...row(2, [4, 12, 20, 28]), ...row(3, [4, 12, 20, 28], .6), e(15, 2, .25, 1, { c: .5 })];
  const hats = [...Array(16)].map((_, i) => e(i * 2, 4, i % 2 ? .5 : .85, 1, i === 7 || i === 13 ? { r: 3 } : {})), dust = [e(0, 15, .7)];
  const bass = [e(0, 0, .9, 6), e(7, 0, .7, 2), e(10, 0, .8, 5), e(16, 5, .9, 6), e(23, 5, .7, 2), e(26, 4, .8, 5)], keys = [e(0, 0, .7, 15), e(16, 5, .7, 15)];
  const chop = [[0, 0], [4, 1], [8, 0], [11, 2], [14, 5], [16, 8], [20, 9], [24, 8], [27, 10], [30, 13]].map(([s, p]) => e(s, p, .9, 4));
  const P = (n, ...ev) => { S.patterns[n] = { bars: 2, ev: [0, 1, 2, 3, 4].map(i => structuredClone(ev[i] || [])) }; };
  P(0, dust, [], keys, chop.filter(x => x.s % 16 < 8)); P(1, [...kick, ...snare, ...hats, ...dust], bass, [], chop); P(2, [...kick, ...snare, ...hats, ...dust, e(28, 5, .6)], bass, keys, chop); P(3, [...row(1, [0, 16]), ...row(4, [0, 4, 8, 12, 16, 20, 24, 28], .5), e(24, 13, .6)], [e(0, 0, .9, 14), e(16, 5, .9, 14)], keys, chop.map(x => ({ ...x, p: 15 - x.p })));
  S.song = [section(0, { tag: 'Intro', f0: -.6 }), section(1, { tag: 'Verse' }), section(1, { tag: 'Verse', fx: 3 }), section(2, { tag: 'Drop' }), section(2, { tag: 'Drop', fx: 13 }), section(3, { tag: 'Break', off: [true, false, false, false, false], f1: .7, fx: 2, fxLen: 8 }), section(2, { tag: 'Drop' }), section(2, { tag: 'Outro', off: [false, true, false, false, false], fx: 6, fxLen: 8 })]; return S;
}
// "Practice voice": a made-up singer on "aah" and "ooh", for quiet rooms and shy people. Mono, exactly `bars` long, in the song's key.
// Off pitch and late here and there on purpose, so Tune has something to fix.
export async function practiceVoice(bpm, key, scale, bars, sr = 44100) {
  const spb = 60 / bpm / 4, len = bars * 16, N = Math.round(len * spb * sr), ctx = new OfflineAudioContext(1, N, sr), g = v => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const notes = [[0, 0, 7], [8, 2, 6], [16, 4, 7], [24, 2, 5], [32, 4, 4], [37, 5, 4], [42, 7, 5], [48, 4, 6], [55, 2, 3], [59, 0, 4]].filter(n => n[0] < len);
  const off = [0, -35, 0, 40, -30, 0, 45, -25, 0, 30], late = [0, .025, 0, .04, 0, .015, 0, .03, .01, 0], vowels = [[750, 1150, 2700, 3500], [360, 750, 2500, 3300]], levels = [[1, .6, .4, .35], [1, .4, .2, .2]];
  const mouth = ctx.createGain(), formants = [90, 110, 170, 250].map((bw, i) => { const f = ctx.createBiquadFilter(), a = g(levels[0][i]); f.type = 'bandpass'; f.frequency.value = vowels[0][i]; f.Q.value = vowels[0][i] / bw; mouth.connect(f).connect(a).connect(ctx.destination); return { f, a, bw }; });
  const chest = ctx.createBiquadFilter(); chest.type = 'lowpass'; chest.frequency.value = 500; mouth.connect(chest).connect(g(.12)).connect(ctx.destination);
  const noise = ctx.createBuffer(1, N, sr), d = noise.getChannelData(0); for (let i = 0, x = 1; i < N; i++) { x = x * 48271 % 2147483647; d[i] = x / 1073741823 - 1; }
  const air = ctx.createBufferSource(), breath = g(0); air.buffer = noise; air.connect(breath).connect(mouth); air.start();
  notes.forEach(([s, deg, l], i) => {
    const t = s * spb + late[i], end = Math.min(s + l, len - 1.5) * spb, hz = 440 * 2 ** ((D.degToMidi(deg, 48 + key, scale) - 69 + off[i] / 100) / 12), o = ctx.createOscillator(), v = g(0), lfo = ctx.createOscillator(), depth = g(0);
    o.type = 'sawtooth'; o.frequency.value = hz; o.detune.setValueAtTime(-70, t); o.detune.setTargetAtTime(0, t, .025);
    lfo.frequency.value = 5.3; depth.gain.setValueAtTime(0, t + .2); depth.gain.linearRampToValueAtTime(22, t + .6); lfo.connect(depth).connect(o.detune); o.connect(v).connect(mouth);
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.5, t + .09); v.gain.linearRampToValueAtTime(.62, (t + end) / 2); v.gain.linearRampToValueAtTime(.42, end - .12); v.gain.linearRampToValueAtTime(0, end);
    breath.gain.setValueAtTime(0, t - late[i]); breath.gain.linearRampToValueAtTime(.09, t + .03); breath.gain.linearRampToValueAtTime(.025, t + .15); breath.gain.setValueAtTime(.025, end - .1); breath.gain.linearRampToValueAtTime(0, end + .03);
    const w = i % 3 === 1 ? 1 : 0; formants.forEach(({ f, a, bw }, k) => { f.frequency.setTargetAtTime(vowels[w][k], t, .07); f.Q.setTargetAtTime(vowels[w][k] / bw, t, .07); a.gain.setTargetAtTime(levels[w][k], t, .07); });
    o.start(t); lfo.start(t); o.stop(end + .02); lfo.stop(end + .02);
  });
  return { ch: [(await ctx.startRendering()).getChannelData(0).slice()], sr };
}
