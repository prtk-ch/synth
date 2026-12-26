// The sound: song state S, mixer graph, voices, and the clock that plays patterns.
import * as D from './dsp.js';
const { clamp } = D;

export const TRACKS = [
  { id: 'drums', name: 'Drums', type: 'drum' }, { id: 'bass', name: 'Bass', type: 'synth', base: 36 }, { id: 'keys', name: 'Keys', type: 'synth', base: 48 },
  { id: 'cuts1', name: 'Cuts 1', type: 'cut' }, { id: 'cuts2', name: 'Cuts 2', type: 'cut' },
];
export const WAVES = ['sine', 'triangle', 'sawtooth', 'square', 'organ', 'voice'];
const P0 = { wave: 'sawtooth', detune: 0, sub: 0, fm: 0, ratio: 2, cutoff: 2000, reso: 1, env: 0, air: 0, a: .005, d: .4, s: .6, r: .2, rate: 4, depth: 0, dest: 'Tone', glide: 0, chord: 'Single', strum: 0, oct: 0, voices: 'Many' };
export const PRESETS = {
  'Deep sub': { wave: 'sine', sub: .3, cutoff: 900, d: .8, s: .8, r: .12, glide: .03, voices: 'One' },
  'Round bass': { wave: 'triangle', sub: .5, cutoff: 700, env: 1.2, d: .3, s: .5, voices: 'One', gain: 1.35 },
  Undertow: { wave: 'sawtooth', detune: 22, sub: .55, cutoff: 420, reso: 3, env: .8, d: .9, s: .7, r: .25, rate: .35, depth: .3, glide: .05, voices: 'One' },
  'Acid drip': { wave: 'sawtooth', cutoff: 320, reso: 14, env: 3.2, d: .22, s: .15, r: .08, glide: .06, voices: 'One' },
  'Slide 808': { wave: 'sine', fm: .06, ratio: 1, sub: .2, cutoff: 2600, d: 1.6, s: .25, r: .5, glide: .09, voices: 'One', gain: 1.25 },
  'Rubber band': { wave: 'square', cutoff: 500, reso: 6, env: 2, d: .14, s: .1, voices: 'One' },
  Midnight: { wave: 'sawtooth', detune: 14, sub: .15, cutoff: 1100, reso: 1.2, env: .8, air: .05, a: .25, d: 1.5, s: .75, r: 1.3, rate: .2, depth: .15, chord: 'Seventh' },
  Glass: { wave: 'sine', fm: .35, ratio: 3, cutoff: 7000, a: .003, d: 1.1, s: .15, r: .9, chord: 'Triad' },
  'Rhodes-ish': { wave: 'sine', fm: .16, ratio: 1, detune: 4, cutoff: 4200, a: .004, d: 1.4, s: .3, r: .5, rate: 4.5, depth: .12, dest: 'Level', chord: 'Ninth' },
  Choir: { wave: 'voice', detune: 9, cutoff: 3200, air: .12, a: .35, d: 1, s: .85, r: 1.4, rate: 4.8, depth: .06, dest: 'Pitch', chord: 'Triad' },
  'Neon pluck': { wave: 'sawtooth', detune: 9, cutoff: 700, reso: 4, env: 3, a: .003, d: .22, s: .05, r: .3 },
  Strings: { wave: 'sawtooth', detune: 18, cutoff: 2800, a: .5, d: 1, s: .9, r: 1.6, rate: 5, depth: .05, dest: 'Pitch', chord: 'Triad' },
  'Night drive': { wave: 'sawtooth', detune: 11, sub: .25, cutoff: 2400, reso: 2, env: 1, a: .01, d: .5, s: .7, r: .35, rate: 5.5, depth: .08, dest: 'Pitch', glide: .07, voices: 'One' },
  'Toy organ': { wave: 'organ', cutoff: 5000, a: .01, s: .9, r: .1, rate: 6, depth: .1, dest: 'Level', chord: 'Triad' },
  Sleepwalk: { wave: 'triangle', detune: 6, sub: .2, cutoff: 1800, a: .02, d: .9, s: .4, r: 1, rate: .9, depth: .22, dest: 'Pitch' },
  Halo: { wave: 'voice', detune: 16, cutoff: 2400, air: .2, a: .9, d: 2, s: .85, r: 3, rate: .18, depth: .2, chord: 'Ninth', gain: 1.12 },
  Aurora: { wave: 'sawtooth', detune: 24, sub: .2, cutoff: 1400, env: .5, a: .6, d: 2, s: .8, r: 2.4, rate: .12, depth: .12, chord: 'Ninth' },
  Seraph: { wave: 'voice', detune: 8, cutoff: 4200, air: .1, a: .06, d: .8, s: .85, r: .6, rate: 5.2, depth: .07, dest: 'Pitch', glide: .09, voices: 'One', oct: 1, gain: 1.25 },
  Stardust: { wave: 'triangle', fm: .12, ratio: 4, cutoff: 6000, a: .003, d: .6, s: .02, r: 1.6, gain: 1.65 },
};
export const patch = name => ({ ...P0, ...PRESETS[name], name });
export const FX = ['Repeat 4', 'Repeat 8', 'Repeat 16', 'Repeat 32', 'Triplets', 'Backwards', 'Tape stop', 'Half speed', 'Underwater', 'Radio', 'Thin', 'Crush', 'Chopper', 'Echo out', 'Big room', 'Drop out'];
export const hitDefaults = () => ({ tune: 0, decay: 1, tone: 1, drive: 0, level: .8, pan: 0, late: 0, wob: 0 });
export const cutDefaults = (smp, a = 0, b = 1) => ({ smp, a, b, pitch: 0, tone: 18000, fin: .003, fout: .02, level: .85, play: 'Once', dir: 'Forward', over: 'Cut', pan: 0, wob: 0 });
const mix = o => ({ level: .8, filter: 0, echo: 0, space: 0, pan: 0, drive: 0, pump: 0, len: .5, mute: false, ...o });
// One block on the timeline: which pattern, which tracks sit out, an effect on its last steps, and a filter move across it.
export const section = (p = 0, o = {}) => ({ p, off: [false, false, false, false, false], fx: null, fxLen: 4, f0: 0, f1: 0, tag: '', ...o });
export const asSections = song => song.map(x => typeof x === 'number' ? section(x) : section(x.p, x));
export const emptyPattern = () => ({ bars: 1, ev: TRACKS.map(() => []) });
export function newSong(o = {}) {
  return {
    v: 1, id: 'p' + Date.now().toString(36) + (Math.random() * 1e4 | 0), name: 'Untitled', bpm: 84, key: 0, scale: 'Minor', swing: 50, quant: 'On',
    tracks: [
      { kit: 'Eight-oh', pads: D.DRUMS.map(hitDefaults), mix: mix({ level: .7 }) }, { patch: patch('Deep sub'), mix: mix({ level: .85, pump: .35 }) },
      { patch: patch('Midnight'), mix: mix({ level: .8, space: .3, pump: .3 }) }, { pads: Array(16).fill(null), mix: mix({ pump: .2 }) }, { pads: Array(16).fill(null), mix: mix({ pump: .2 }) },
    ],
    patterns: Array.from({ length: 16 }, emptyPattern), song: [], master: { vol: .85, warm: .15, glue: .3, filter: 0, echoTime: 3, echoFb: .45, room: 2.5, dark: .5, shimmer: 0, width: .5 }, ...o,
  };
}
export const S = newSong();
export const SMP = new Map(); // id -> { name, sr, ch, fitBpm, buf, rev }
export const E = { ctx: null, playing: false, pat: 0, queued: null, songOn: false, songPos: 0, step: 0, abs: 0, patStart: 0, rec: false, count: 0, click: false, queue: [], solo: null, loopSec: false };

/* ---------- the mixer ---------- */
const now = () => E.ctx.currentTime, set = (p, v, t = .02) => p.setTargetAtTime(v, now(), t);
const curve = k => { const n = 1025, c = new Float32Array(n), g = 1 + k * 14, m = Math.tanh(g); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * g) / m * (1 - k * .45); } return c; };
export async function boot(ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' })) {
  E.ctx = ctx; session('playback');
  await ctx.audioWorklet.addModule('js/worklet.js');
  const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; }, bq = (type, f, q = .7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const chain = (...n) => n.reduce((a, b) => (a.connect(b), b));
  const st = { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' };
  E.punch = new AudioWorkletNode(ctx, 'punch', st); E.tap = new AudioWorkletNode(ctx, 'tap', st);
  E.bus = g(); E.sum = g(); E.echoIn = g(); E.roomIn = g(); E.throwE = g(0); E.throwR = g(0);
  chain(E.bus, E.punch, E.sum); chain(E.punch, E.throwE, E.echoIn); chain(E.punch, E.throwR, E.roomIn);
  // echo: a delay that feeds back into itself through a filter, bouncing left and right
  E.dl = ctx.createDelay(3); E.dr = ctx.createDelay(3); E.fb = g(.4); E.echoLP = bq('lowpass', 3000); const merge = ctx.createChannelMerger(2);
  chain(E.echoIn, bq('highpass', 180), E.dl, E.dr, E.echoLP, E.fb, E.dl); E.dl.connect(merge, 0, 0); E.dr.connect(merge, 0, 1); chain(merge, g(.8), E.sum); chain(merge, g(.25), E.roomIn);
  E.verb = ctx.createConvolver(); chain(E.roomIn, bq('highpass', 160), E.verb, g(.9), E.sum);
  // shimmer: the room's tail, an octave up, fed back into the room (a loop in Web Audio must hold a delay)
  E.shim = g(0); chain(E.verb, new AudioWorkletNode(ctx, 'shimmer', st), bq('highpass', 300), bq('lowpass', 6000), E.shim, ctx.createDelay(.1), E.roomIn);
  E.mLP = bq('lowpass', 20000); E.mHP = bq('highpass', 10); E.warm = ctx.createWaveShaper(); E.warm.oversample = '2x';
  E.glue = ctx.createDynamicsCompressor(); E.vol = g(.8);
  const lim = ctx.createDynamicsCompressor(); Object.entries({ threshold: -4, knee: 3, ratio: 20, attack: .002, release: .12 }).forEach(([k, v]) => lim[k].value = v);
  const clip = ctx.createWaveShaper(); clip.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1, a = Math.abs(x); return Math.sign(x) * (a < .7 ? a : .7 + .28 * Math.tanh((a - .7) / .28)); });
  E.scope = ctx.createAnalyser(); E.scope.fftSize = 2048; E.out = ctx.createAnalyser(); E.out.fftSize = 1024;
  chain(E.sum, E.mLP, E.mHP, E.warm, E.glue, E.vol, lim, clip, E.tap, E.out, ctx.destination);
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; E.noise = nb;
  E.ch = TRACKS.map((_, i) => {
    const c = { in: g(), lp: bq('lowpass', 20000), hp: bq('highpass', 10), drv: ctx.createWaveShaper(), trem: g(), duck: g(), lvl: g(), pan: ctx.createStereoPanner(), echo: g(0), room: g(0), an: ctx.createAnalyser(), lfo: ctx.createOscillator(), lTone: g(0), lPitch: g(0), lAmp: g(0), voices: [] };
    c.an.fftSize = 512; if (TRACKS[i].type === 'synth') { c.pan.channelCount = 2; c.pan.channelCountMode = 'explicit'; } c.slot = {}; const last = Object.keys(INSERTS).reduce((from, k) => { const s = c.slot[k] = { from, dry: g(), to: g() }; from.connect(s.dry).connect(s.to); return s.to; }, c.drv);
    chain(c.in, c.lp, c.hp, c.drv); chain(last, c.trem, c.duck, c.lvl, c.pan, E.bus); chain(c.pan, c.echo, E.echoIn); chain(c.pan, c.room, E.roomIn); c.pan.connect(c.an);
    c.lfo.connect(c.lTone); c.lfo.connect(c.lPitch); chain(c.lfo, c.lAmp, c.trem.gain); c.lfo.start(); return c;
  });
  applyAll();
}
export const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { } }; // lets iPhones play with the mute switch on
const kits = {};
/* ---------- swirl, chorus, squash: each sits in a channel only while its knob is up ---------- */
// Both channels of whatever comes in, a chain of nodes for each side, and one slow wave pushing the two sides opposite ways.
function sides(rate, depth, make, param) {
  const ctx = E.ctx, gain = v => { const n = ctx.createGain(); n.gain.value = v; return n; }, input = gain(1), split = ctx.createChannelSplitter(2), out = ctx.createChannelMerger(2), lfo = ctx.createOscillator();
  input.channelCount = 2; input.channelCountMode = 'explicit'; input.connect(split); lfo.frequency.value = rate;
  [0, 1].forEach(c => { const nodes = make(c), push = gain(c ? -depth : depth); lfo.connect(push); nodes.forEach((n, i) => { if (n[param]) push.connect(n[param]); if (i) nodes[i - 1].connect(n); }); split.connect(nodes[0], c); nodes.at(-1).connect(out, 0, c); });
  lfo.start(); return { in: input, out, lfo, stop: () => { lfo.stop(); input.disconnect(); out.disconnect(); } };
}
const INSERTS = { // each returns how much dry and wet to use at amount v
  squash() { const n = new AudioWorkletNode(E.ctx, 'squash', { outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' }); return { in: n, out: n, set: v => (n.parameters.get('amount').value = v, [0, 1]), stop: () => { n.port.postMessage(0); n.disconnect(); } }; },
  swirl() {
    const x = sides(.35, 1300, () => [250, 420, 700, 1200, 2000].map(f => { const a = E.ctx.createBiquadFilter(); a.type = 'allpass'; a.frequency.value = f; a.Q.value = .6; return a; }), 'detune');
    return { ...x, set: (v, m) => (set(x.lfo.frequency, m.swirlRate ?? .35), [(1 - .42 * v) * (1 + .24 * v), .58 * v * (1 + .24 * v)]) };
  },
  chorus() { const x = sides(.6, .0018, c => { const h = E.ctx.createBiquadFilter(), d = E.ctx.createDelay(.05); h.type = 'highpass'; h.frequency.value = 250; d.delayTime.value = c ? .011 : .007; return [h, d]; }, 'delayTime'); return { ...x, set: v => [1 - .1 * v, .65 * v] }; }, // the lows stay dry, or they cancel
};
function insert(c, k, v, m) {
  const s = c.slot[k];
  if (v > .001) {
    clearTimeout(s.off); s.off = null;
    if (!s.fx) { s.fx = INSERTS[k](); s.wet = E.ctx.createGain(); s.wet.gain.value = 0; s.from.connect(s.fx.in); s.fx.out.connect(s.wet).connect(s.to); }
    const [dry, wet] = s.fx.set(v, m); set(s.dry.gain, dry); set(s.wet.gain, wet);
  } else if (s.fx) { // fade back to dry, then take it out
    set(s.dry.gain, 1); set(s.wet.gain, 0); s.off ||= setTimeout(() => { s.from.disconnect(s.fx.in); s.fx.stop(); s.wet.disconnect(); s.fx = s.off = null; }, 250);
  }
}
export function kitBufs(name) {
  return kits[name] ||= D.drumKit(name, E.ctx.sampleRate).map(a => { const b = E.ctx.createBuffer(1, a.length, E.ctx.sampleRate); b.copyToChannel(a, 0); return b; });
}
let roomT;
const SHIM = 2.2; // feedback at full shimmer. Measured: from about 4.5 the tail never dies
function makeRoom() {
  const { room, dark } = S.master, sr = E.ctx.sampleRate, n = sr * Math.min(7, room * 1.3) | 0, b = E.ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let z = 0; for (let i = 0; i < n; i++) { const t = i / sr, a = clamp(1 - dark * .75 - t / room * .35, .06, 1); z += ((Math.random() * 2 - 1) - z) * a; d[i] = z * Math.exp(-6.9 * t / room) * Math.min(1, t / .012); } }
  E.verb.buffer = b;
}
export function applyMix(i) {
  const m = S.tracks[i].mix, c = E.ch[i], off = m.mute || (E.solo !== null && E.solo !== i);
  set(c.lvl.gain, off ? 0 : m.level ** 1.6 * 1.25 * (TRACKS[i].type === 'synth' ? Math.SQRT1_2 : 1)); set(c.pan.pan, m.pan); set(c.echo.gain, m.echo * .9); set(c.room.gain, m.space ** 1.4 * 1.2);
  for (const k in INSERTS) insert(c, k, m[k] || 0, m);
  sweep(c.lp, c.hp, m.filter); c.drv.curve = m.drive > .01 ? curve(m.drive) : null;
  const p = S.tracks[i].patch; if (p) { set(c.lfo.frequency, p.rate); set(c.lTone.gain, p.dest === 'Tone' ? p.depth * 3600 : 0); set(c.lPitch.gain, p.dest === 'Pitch' ? p.depth * 400 : 0); set(c.lAmp.gain, p.dest === 'Level' ? p.depth * .9 : 0); } else { set(c.lfo.frequency, .7); set(c.lPitch.gain, 100); }
}
const sweep = (lp, hp, v, t = now()) => { lp.frequency.setTargetAtTime(v < 0 ? 20000 * (120 / 20000) ** -v : 20000, t, .02); hp.frequency.setTargetAtTime(v > 0 ? 10 * 500 ** v : 10, t, .02); };
export function applyMaster(room = true) {
  const m = S.master, t = Math.min(2.9, m.echoTime * spb());
  set(E.dl.delayTime, t, .05); set(E.dr.delayTime, t, .05); set(E.fb.gain, m.echoFb); set(E.echoLP.frequency, 9000 * .08 ** m.dark);
  sweep(E.mLP, E.mHP, m.filter); E.warm.curve = m.warm > .01 ? curve(m.warm * .3) : null; set(E.vol.gain, m.vol ** 1.5);
  E.glue.threshold.value = -6 - 24 * m.glue; E.glue.ratio.value = 1.5 + 3 * m.glue; E.glue.attack.value = .02; E.glue.release.value = .18; E.glue.knee.value = 12;
  set(E.shim.gain, (m.shimmer ?? 0) * SHIM); E.punch.port.postMessage({ width: m.width ?? .5 });
  if (room || E.dark !== m.dark) { E.dark = m.dark; clearTimeout(roomT); roomT = setTimeout(makeRoom, E.verb.buffer ? 150 : 0); }
  grid();
}
export function applyAll() { TRACKS.forEach((_, i) => applyMix(i)); applyMaster(); }
export const spb = () => 60 / S.bpm / 4; // seconds per 16th note
const grid = () => E.punch.port.postMessage({ spb: spb(), t0: E.playing ? E.t0 : null });
export function punch(fx, on, at = 0) {
  const t = Math.max(at, now()); if (fx === 13) E.throwE.gain.setTargetAtTime(on ? .9 : 0, t, .01); if (fx === 14) E.throwR.gain.setTargetAtTime(on ? 1.1 : 0, t, .03);
  E.punch.port.postMessage({ fx, on, at });
}

/* ---------- voices ---------- */
const hold = (p, t) => { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t); };
const waves = new WeakMap();
function setWave(ctx, o, w) {
  if (w !== 'organ' && w !== 'voice') { o.type = w; return; }
  let m = waves.get(ctx); if (!m) waves.set(ctx, m = {});
  m[w] ||= (() => { const h = w === 'organ' ? [0, 1, .8, .5, .45, 0, .3, 0, .25] : [0, 1, .55, .4, .62, .5, .18, .06, .1, .16, .1, .04]; return ctx.createPeriodicWave(new Float32Array(h.length), Float32Array.from(h)); })();
  o.setPeriodicWave(m[w]);
}
// One synth note. ctx/out are arguments so the practice tape can be rendered offline with the same voice.
export function synthVoice(ctx, out, t, midi, vel, p, { from, lfo, noise, pan } = {}) {
  const f = 440 * 2 ** ((midi - 69) / 12), amp = ctx.createGain(), flt = ctx.createBiquadFilter(), oscs = [], a = Math.max(.002, p.a);
  flt.type = 'lowpass'; flt.Q.value = p.reso; const lo = clamp(p.cutoff, 30, 18000), hi = clamp(lo * 2 ** p.env, 30, 18000);
  flt.frequency.setValueAtTime(p.a < .03 ? hi : lo, t); if (p.a >= .03) flt.frequency.exponentialRampToValueAtTime(hi, t + a);
  if (hi !== lo) flt.frequency.setTargetAtTime(lo + (hi - lo) * p.s * .4, t + a, p.d / 3);
  const wide = p.detune > .5 && p.voices !== 'One'; // two copies, left and right
  // moving a note off centre makes it a little louder: undo that (less for wide notes, whose two sides differ)
  const g = vel * .34 * (p.gain || 1) / (1 + Math.sin(Math.abs(pan || 0) * Math.PI / 2)) ** (wide ? .25 : .5); amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(g, t + a); amp.gain.setTargetAtTime(g * p.s, t + a, p.d / 3);
  const osc = (wave, mult, cents, level, side) => {
    const o = ctx.createOscillator(), l = ctx.createGain(); setWave(ctx, o, wave); o.detune.value = cents; l.gain.value = level;
    if (from && p.glide > .001) { o.frequency.setValueAtTime(from * mult, t); o.frequency.exponentialRampToValueAtTime(f * mult, t + p.glide); } else o.frequency.setValueAtTime(f * mult, t);
    if (lfo) lfo.lPitch.connect(o.detune); o.connect(l); if (side) { const s = ctx.createStereoPanner(); s.pan.value = side; l.connect(s).connect(flt); } else l.connect(flt); o.start(t); oscs.push(o); return o;
  };
  const main = p.detune > .5 ? [osc(p.wave, 1, p.detune, wide ? .55 * Math.SQRT2 : .55, wide && -.7), osc(p.wave, 1, -p.detune, wide ? .55 * Math.SQRT2 : .55, wide && .7)] : [osc(p.wave, 1, 0, .9)];
  if (p.sub > .01) osc('sine', .5, 0, p.sub);
  if (p.fm > .005) { const m = ctx.createOscillator(), mg = ctx.createGain(); m.frequency.value = f * p.ratio; mg.gain.setValueAtTime(f * p.fm * 8, t); mg.gain.setTargetAtTime(f * p.fm * 1.6, t, p.d / 3); m.connect(mg); main.forEach(o => mg.connect(o.frequency)); m.start(t); oscs.push(m); }
  if (p.air > .01 && noise) { const n = ctx.createBufferSource(), ng = ctx.createGain(); n.buffer = noise; n.loop = true; ng.gain.value = p.air * .5; n.connect(ng).connect(flt); n.start(t, Math.random()); oscs.push(n); }
  if (lfo) lfo.lTone.connect(flt.detune);
  const pn = pan ? ctx.createStereoPanner() : null; flt.connect(amp);
  if (pn) { pn.channelCountMode = 'explicit'; pn.pan.value = pan; amp.connect(pn).connect(out); } else amp.connect(out);
  const v = { f, midi, t, end: Infinity, off(at, r = p.r) { if (at >= v.end) return; v.end = at; hold(amp.gain, at); amp.gain.setTargetAtTime(0, at, r / 4); oscs.forEach(o => { try { o.stop(at + r * 1.8 + .03); } catch { } }); } };
  oscs[0].onended = () => { amp.disconnect(); flt.disconnect(); pn?.disconnect(); if (lfo) { try { lfo.lTone.disconnect(flt.detune); } catch { } } v.dead = true; };
  return v;
}
function keep(c, v, max) { c.voices = c.voices.filter(x => !x.dead); while (c.voices.length >= max) c.voices.shift().off(now(), .02); c.voices.push(v); }

function hit(i, pad, vel, t) {
  const tr = S.tracks[i], p = tr.pads[pad], c = E.ch[i], b = kitBufs(tr.kit)[pad], ctx = E.ctx, s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), pn = ctx.createStereoPanner();
  t += p.late / 1000; s.buffer = b; const rate = 2 ** ((p.tune + (p.wob ? (Math.random() * 2 - 1) * p.wob * 3 : 0)) / 12); s.playbackRate.value = rate;
  f.type = 'lowpass'; f.frequency.value = 200 * 90 ** p.tone; pn.pan.value = p.pan;
  const len = b.duration / rate, lv = vel * p.level * 1.1; g.gain.setValueAtTime(lv, t); if (p.decay < .99) g.gain.setTargetAtTime(0, t + .004, Math.max(.008, len * p.decay ** 1.7 / 3));
  let n = s.connect(f); if (p.drive > .01) { const w = ctx.createWaveShaper(); w.curve = curve(p.drive); n = n.connect(w); } n.connect(g).connect(pn).connect(c.in); s.start(t);
  if (pad === 4 || pad === 5) { c.hat?.gain.setTargetAtTime(0, t, .008); c.hat = g; }
  if (pad < 2) pump(t);
  s.onended = () => pn.disconnect(); return { off() { } };
}
// "Pump": every kick briefly turns the other tracks down.
function pump(t) {
  TRACKS.forEach((_, i) => { const m = S.tracks[i].mix; if (!i || m.pump < .01) return; const d = E.ch[i].duck.gain, t1 = Math.max(t, now()); hold(d, t1); d.setTargetAtTime(1 - m.pump * .95, t1, .006); d.setTargetAtTime(1, t1 + .05, .06 + m.len * .25); });
}
// A "Notes" pad remembers its scale step and the note the sound really is, so it always lands in key.
export const cutRate = p => 2 ** ((p.pitch + (p.deg == null ? 0 : D.degToMidi(p.deg, p.base + S.key, S.scale) - p.root)) / 12);
function cutVoice(i, pad, vel, t, dur) {
  const p = S.tracks[i].pads[pad], smp = p && SMP.get(p.smp), c = E.ch[i], ctx = E.ctx; if (!smp?.buf) return null;
  let b = smp.buf; if (p.dir === 'Backward') b = smp.rev ||= flip(b);
  const L = b.duration, a = Math.min(p.a, p.b), z = Math.max(p.a, p.b), from = (p.dir === 'Backward' ? 1 - z : a) * L, len = Math.max(.01, (z - a) * L), rate = cutRate(p);
  const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), pn = ctx.createStereoPanner(), loop = p.play === 'Loop';
  s.buffer = b; s.playbackRate.value = rate; f.type = 'lowpass'; f.frequency.value = p.tone; pn.pan.value = p.pan;
  if (p.wob > .01) { const w = ctx.createGain(); w.gain.value = p.wob * .6; c.lPitch.connect(w); w.connect(s.detune); }
  const lv = vel * p.level, fout = Math.min(p.fout, len / rate); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lv, t + Math.min(p.fin, len / rate / 2));
  if (loop) { s.loop = true; s.loopStart = from; s.loopEnd = from + len; }
  s.connect(f).connect(g).connect(pn).connect(c.in); s.start(t, from);
  const v = { t, end: Infinity, cut: p.over === 'Cut', off(at, r = fout) { if (at >= v.end) return; v.end = at; hold(g.gain, at); g.gain.setTargetAtTime(0, at, Math.max(.003, r / 4)); try { s.stop(at + r * 1.5 + .02); } catch { } } };
  s.onended = () => { v.dead = true; pn.disconnect(); };
  if (v.cut) c.voices.forEach(x => x.cut && x.off(t, .008)); // a layered pad is left ringing
  keep(c, v, 10); if (!loop) v.off(t + Math.max(.005, len / rate - fout));
  return { off: at => { if (p.play !== 'Once') v.off(at); } };
}
const flip = b => { const o = E.ctx.createBuffer(b.numberOfChannels, b.length, b.sampleRate); for (let c = 0; c < b.numberOfChannels; c++) o.copyToChannel(b.getChannelData(c).slice().reverse(), c); return o; };
export const baseOf = i => TRACKS[i].base + S.key - (S.key > 6 ? 12 : 0) + 12 * (S.tracks[i].patch?.oct || 0);
export const notesOf = (i, deg) => D.chordMidi(deg, baseOf(i), S.scale, S.tracks[i].patch.chord);
// p = drum number, slice number, or scale step. Returns a handle with off(time).
export function note(i, p, vel = .85, t = now(), dur) {
  const type = TRACKS[i].type; E.last = performance.now();
  let h;
  if (type === 'drum') h = hit(i, p, vel, t);
  else if (type === 'cut') h = cutVoice(i, p, vel, t);
  else {
    const c = E.ch[i], q = S.tracks[i].patch, one = q.voices === 'One', prev = c.voices.at(-1), notes = one ? notesOf(i, p).slice(0, 1) : notesOf(i, p);
    if (one) c.voices.forEach(v => v.off(t, .02));
    const vs = notes.map((m, k) => { const v = synthVoice(E.ctx, c.in, t + k * q.strum / 1000, m, vel / Math.sqrt(notes.length), q, { from: prev?.f, lfo: c, noise: E.noise, pan: k && (k % 2 ? -.35 : .35) }); keep(c, v, one ? 3 : 14); return v; });
    h = { notes, off: at => vs.forEach(v => v.off(Math.max(at, v.t + .01))) };
  }
  if (h && dur) h.off(t + dur); return h;
}
export function hush() { E.ch.forEach(c => c.voices.forEach(v => v.off(now(), .03))); }
function tick(t, hi) { const o = E.ctx.createOscillator(), g = E.ctx.createGain(); o.frequency.value = hi ? 1760 : 1175; g.gain.setValueAtTime(.25, t); g.gain.setTargetAtTime(0, t, .012); o.connect(g).connect(E.out); o.start(t); o.stop(t + .1); }

/* ---------- the clock ---------- */
let timer;
export const swingAt = s => (s % 2 ? (S.swing / 50 - 1) * spb() : 0);
export function play() {
  if (E.playing) return; E.playing = true; E.step = 0; E.abs = 0; E.next = E.t0 = E.patStart = now() + .06; E.count = E.rec && !E.noCount ? 16 : 0; E.t0 += E.count * spb(); E.patStart = E.t0;
  if (E.songOn && S.song.length) { E.songPos = clamp(E.songPos, 0, S.song.length - 1); E.pat = S.song[E.songPos].p; } E.queued = null; grid(); timer = setInterval(sched, 25); sched();
}
// Jump to a block on the timeline, straight away if it is playing.
export function seek(i) { if (!S.song.length) return; E.songOn = true; E.from = E.songPos = clamp(i, 0, S.song.length - 1); E.pat = S.song[E.songPos].p; E.step = 0; E.queued = null; if (E.playing) { hush(); calm(); E.t0 = E.patStart = E.next; grid(); } }
// Drop any timeline effects still waiting, and put the filter back where the knob says.
function calm() { E.punch.port.postMessage({ clear: true }); for (const g of [E.throwE.gain, E.throwR.gain]) { hold(g, now()); set(g, 0); } hold(E.mLP.frequency, now()); hold(E.mHP.frequency, now()); sweep(E.mLP, E.mHP, S.master.filter); }
export function stop() { E.playing = false; E.once = E.fin = null; E.songPos = E.from || 0; clearInterval(timer); hush(); calm(); E.queue.length = 0; E.ch.forEach(c => { hold(c.duck.gain, now()); set(c.duck.gain, 1); }); grid(); }
function sched() {
  // ponytail: a 25ms timer looking 130ms ahead. Move it to a Worker if background playback is ever wanted.
  if (now() - E.next > 1) { E.t0 += now() - E.next; E.patStart += now() - E.next; E.next = now(); grid(); } // phone was asleep: carry on from here
  while (E.next < now() + .13) {
    const t = E.next, d = spb();
    if (E.count > 0) { if (E.count % 4 === 0) tick(t, E.count === 16); E.count--; E.next += d; E.queue.push({ t, count: Math.ceil(E.count / 4) || 0 }); continue; }
    if (E.fin) return;
    const pt = S.patterns[E.pat], n = pt.bars * 16, sec = E.songOn && E.queued === null ? S.song[E.songPos] : null; if (E.step === 0) E.patStart = t;
    if (sec) {
      const fxAt = sec.fxLen ? Math.max(0, n - sec.fxLen) : 0;
      if (sec.fx !== null && E.step === fxAt) { punch(sec.fx, true, t); punch(sec.fx, false, t + (n - fxAt) * d - .004); }
      if (sec.f0 || sec.f1 || E.swept) { const v = sec.f0 + (sec.f1 - sec.f0) * E.step / Math.max(1, n - 1); sweep(E.mLP, E.mHP, clamp(v + S.master.filter, -1, 1), t); E.swept = !!(sec.f0 || sec.f1); }
    } else if (E.swept) { E.swept = false; sweep(E.mLP, E.mHP, S.master.filter, t); }
    if (E.click && E.step % 4 === 0) tick(t, E.step % 16 === 0);
    E.queue.push({ t, step: E.step, pat: E.pat, pos: sec ? E.songPos : null });
    pt.ev.forEach((evs, i) => !sec?.off[i] && evs.forEach(e => {
      if (e.s !== E.step || (e.x ?? -1) >= E.abs || (e.c < 1 && Math.random() > e.c)) return;
      const rolls = e.r || 1, at = Math.max(now(), t + swingAt(e.s) + e.n * d), len = e.l * d / rolls;
      for (let k = 0; k < rolls; k++) { note(i, e.p, e.v * (rolls > 1 ? .7 + .3 * (k + 1) / rolls : 1), at + k * d / rolls, Math.max(.03, len * .97)); E.queue.push({ t: at + k * d / rolls, i, p: e.p }); }
    }));
    E.step++; E.abs++; E.next += d;
    if (E.step >= n) {
      E.step = 0;
      if (E.queued !== null) { E.pat = E.queued; E.queued = null; } else if (E.songOn && S.song.length) { if (E.once && !E.loopSec && E.songPos >= S.song.length - 1) { E.fin = E.next; return; } if (!E.loopSec) E.songPos = (E.songPos + 1) % S.song.length; E.songPos = Math.min(E.songPos, S.song.length - 1); E.pat = S.song[E.songPos].p; }
    }
  }
}
export function setTempo(b) { const old = spb(); S.bpm = clamp(Math.round(b * 10) / 10, 50, 180); if (E.ctx) { if (E.playing) { const at = E.next; E.t0 = at - (at - E.t0) / old * spb(); E.patStart = at - (at - E.patStart) / old * spb(); } applyMaster(false); } }
// Where in the pattern a live press landed, allowing for speaker delay.
export function whereNow() {
  const pt = S.patterns[E.pat], n = pt.bars * 16, pos = (now() - (E.ctx.outputLatency || 0) - E.patStart) / spb(), s = Math.round(pos), abs = E.abs - E.step + s;
  return { s: ((s % n) + n) % n, n: S.quant === 'On' ? 0 : clamp(pos - s, -.49, .49), x: abs };
}

/* ---------- recording and samples ---------- */
export function capture(node = E.tap) {
  const chunks = [[], []]; let done, at; const fin = new Promise(r => done = r);
  node.port.onmessage = ({ data }) => { if (data === 'end') { const n = chunks[0].reduce((s, c) => s + c.length, 0); done(Object.assign(chunks.map(cs => { const o = new Float32Array(n); let p = 0; for (const c of cs) { o.set(c, p); p += c.length; } return o; }), { at })); } else if (!Array.isArray(data)) at = data.at; else data.forEach((d, c) => chunks[c].push(d)); };
  node.port.postMessage(true); return { stop: () => (node.port.postMessage(false), fin) };
}
export function listen(stream) { const src = E.ctx.createMediaStreamSource(stream), tap = new AudioWorkletNode(E.ctx, 'tap', { outputChannelCount: [2] }), an = E.ctx.createAnalyser(), z = E.ctx.createGain(); z.gain.value = 0; an.fftSize = 512; src.connect(an); src.connect(tap).connect(z).connect(E.ctx.destination); const c = capture(tap); return { an, stop: async () => { const d = await c.stop(); src.disconnect(); tap.disconnect(); return d; } }; }
export function toBuf(ch, sr) { const b = E.ctx.createBuffer(ch.length, Math.max(1, ch[0].length), sr); ch.forEach((c, i) => b.copyToChannel(c, i)); return b; }
export function addSample(id, s) { s.buf = toBuf(s.ch, s.sr); SMP.set(id, s); if (s.fitBpm && Math.abs(s.fitBpm - S.bpm) > .05) refit(id); }
// Fitted samples follow the tempo: re-stretch from the original whenever it changes.
export function refit(id) { const s = SMP.get(id); if (!s?.fitBpm) return; s.buf = toBuf(D.stretch(s.ch, s.fitBpm / S.bpm, s.sr), s.sr); s.rev = null; }
