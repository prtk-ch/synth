import * as D from './dsp.js';
import * as N from './engine.js';
import { S, E, SMP, TRACKS, FX, PRESETS } from './engine.js';
import { PARAM, PAGES, ALIAS } from './params.js';
import { ART, K, samplePeaks, film } from './art.js';
import { LESSONS } from './lessons.js';
import { practiceTape, practiceVoice as makeVoice, demoSong, row, TAPE_BPM } from './demo.js';
import * as db from './store.js';
import { bend, voice, isStereo } from './bend.js';
import { timeline } from './timeline.js';
import { whoIs, LISTEN } from './who.js';
import { pack, unpack } from './files.js';
import { MAP, ROWS } from './keys.js';
import { sing } from './sing.js';
const $ = s => document.querySelector(s), { clamp } = D;
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

/* ---------- what the interface is showing ---------- */
const U = { mode: 'sound', page: { tape: 0, drum: 0, synth: 0, cut: 0, steps: 0, mix: 0, fx: 0, song: 0 }, trk: 0, sel: [0, 0, 0, 0, 0], step: null, bar: 0, tape: null, live: null, held: new Map(), fx: new Set(), meter: [0, 0, 0, 0, 0], pos: null, head: null, slices: () => [], an: null, latch: false };
const brush = { v: .85, l: 1, n: 0, c: 1, r: 1 }; // what a newly placed step starts with
const seen = new Set(), log = (...a) => a.forEach(x => seen.add(x)), forgetHits = () => seen.forEach(x => x.startsWith('pad:') && seen.delete(x)); // a lesson counts hits on one track, one kit
const type = () => TRACKS[U.trk].type, pageKey = () => U.mode === 'sound' ? type() : U.mode, page = () => PAGES[pageKey()][U.page[pageKey()]], pat = () => S.patterns[E.pat], evs = () => pat().ev[U.trk], sel = () => U.sel[U.trk];
const onMaster = () => PAGES.mix[U.page.mix].name === 'Master';
const padToP = i => type() === 'synth' ? (3 - (i >> 2)) * 4 + i % 4 : i, pToPad = padToP; // its own inverse
let toastT; const toast = m => { $('#toast').textContent = m; $('#toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('#toast').classList.remove('on'), 2600); };

/* ---------- undo and saving ---------- */
const hist = []; const snap = () => { if (!coach) S.touched = 1; hist.push(JSON.stringify(S)); if (hist.length > 60) hist.shift(); save(); };
function undo() { const j = hist.pop(); if (!j) return toast('Nothing to undo'); log('undo'); const old = S.bpm; Object.assign(S, JSON.parse(j)); U.step = null; N.applyAll(); if (old !== S.bpm) refitSoon(); save(); render(); }
let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 700); };
const saveNow = async () => { clearTimeout(saveT); try { await db.put('song:' + S.id, { json: JSON.stringify(S), name: S.name, at: Date.now() }); await db.put('last', S.id); } catch (e) { toast('Could not save. Your phone may be out of space.'); } };
const hollow = () => !S.patterns.some(p => p.ev.some(l => l.length)) && !S.tracks.some(t => t.pads?.some(p => p?.smp));
async function setSong(o) {
  if (S.id !== o.id && !S.mine && (S.demo ? !S.touched : hollow()) && place()?.song !== S.id) db.del('song:' + S.id).catch(() => { }); // an empty page or a demo nobody changed does not fill up the Menu
  N.stop(); hist.length = 0; for (const k in S) delete S[k]; Object.assign(S, o); Object.assign(E, { pat: 0, songOn: false, from: 0, loopSec: false, queued: null, solo: null, rec: false }); Object.assign(U, { step: null, bar: 0, trk: 0, sel: [0, 0, 0, 0, 0] });
  for (const id of new Set(S.tracks.flatMap(t => t.pads || []).filter(p => p?.smp).map(p => p.smp))) if (!SMP.has(id)) { const s = await db.getSample(id); if (s) { N.addSample(id, s); develop(s); } }
  S.song = N.asSections(S.song); E.songPos = 0; N.applyAll(); render();
}
let refitT; const refitSoon = () => { clearTimeout(refitT); refitT = setTimeout(() => SMP.forEach((s, id) => { if (s.fitBpm && S.tracks.some(t => t.pads?.some(p => p?.smp === id))) N.refit(id); }), 500); };

/* ---------- knobs ---------- */
function target(id) {
  const tr = S.tracks[U.trk], k = ALIAS[id] || id;
  if (U.mode === 'tape') return [U.tape, k];
  if (U.mode === 'sound') return [type() === 'synth' ? tr.patch : tr.pads[sel()], k];
  if (U.mode === 'steps') return [id === 'swing' || id === 'quant' ? S : id === 'bars' ? pat() : U.step || brush, k];
  if (U.mode === 'mix' && !onMaster()) return [tr.mix, k];
  return [U.mode === 'song' ? S : S.master, k];
}
const tapeKnob = { start: 1, end: 1, slide: 1, zoom: 1 };
const norm = (p, v) => p.opts ? p.opts.indexOf(v) / (p.opts.length - 1) : p.log ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min);
const denorm = (p, x) => { x = clamp(x, 0, 1); if (p.opts) return p.opts[Math.round(x * (p.opts.length - 1))]; let v = p.log ? p.min * (p.max / p.min) ** x : p.min + x * (p.max - p.min); return p.q ? p.q(v) : p.step ? Math.round(v / p.step) * p.step : v; };
const clock = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
function readKnob(id) {
  const p = PARAM[id], [o, k] = target(id); if (!o) return { v: 0, s: '–', off: true };
  if (U.mode === 'tape' && tapeKnob[id]) { const t = U.tape, d = t.buf.duration; return { start: { v: t.start / d, s: clock(t.start) }, end: { v: t.end / d, s: clock(t.end) }, slide: { v: t.start / Math.max(.01, d - (t.end - t.start)), s: clock(t.start) }, zoom: { v: zoomX(), s: '×' + (d / (t.v1 - t.v0)).toFixed(0) } }[id]; }
  const v = o[k] ?? p.d; return { v: norm(p, v), s: p.f(v) };
}
const told = {}; let hintT; function hint(id) { if (tapeKnob[id] && (told[id] = (told[id] || 0) + 1) > 30) return; const p = PARAM[id], h = $('#hint'); // on Tape the wave matters more, so stop explaining after a while
  h.textContent = id === 'slide' && U.tape?.sungAt != null ? 'Early or late? Play the loop and the cut together and turn this until your voice sits. It is remembered.' : p.h; h.classList.remove('low'); h.classList.add('on'); clearTimeout(hintT); hintT = setTimeout(() => h.classList.remove('on'), 2600); }
// Make a loop longer by repeating it. New bars that already hold something are left alone.
function repeatTo(pt, from, to) { const n = from * 16; if (to <= from || pt.ev.some(l => l.some(e => e.s >= n && e.s < to * 16))) return; pt.ev = pt.ev.map(l => [...l.filter(e => e.s >= to * 16), ...Array.from({ length: to / from }, (_, k) => l.filter(e => e.s < n).map(e => ({ ...e, s: e.s + k * n }))).flat()]); }
function setKnob(id, x) { const [o, k] = target(id), p = PARAM[id]; if (!o) return; const v = denorm(p, x); if (v === o[k]) return; const was = o[k]; o[k] = v; changed(id, was); }
function changed(id, was) {
  log('knob:' + id); save();
  if (U.mode === 'sound' && type() === 'synth') { if (['rate', 'depth', 'dest'].includes(id)) N.applyMix(U.trk); if (['chord', 'oct'].includes(id)) renderPads(); }
  if (U.mode === 'sound' && type() === 'cut') { const list = S.tracks[U.trk].pads, me = list[sel()]; if (me?.deg != null) list.forEach(p => { if (p?.deg != null && p.smp === me.smp) p[ALIAS[id] || id] = me[ALIAS[id] || id]; }); if (['ca', 'cb'].includes(id)) renderPads(); }
  if (U.mode === 'mix') onMaster() ? N.applyMaster(id === 'dark') : N.applyMix(U.trk); if (U.mode === 'fx') N.applyMaster(id === 'room' || id === 'dark');
  if (id === 'bpm') { N.setTempo(S.bpm); refitSoon(); } if (['bpm', 'key', 'scale'].includes(id)) { renderTabs(); renderPads(); }
  if (id === 'bars' && U.mode === 'steps') { if (was) repeatTo(pat(), was, pat().bars); U.bar = Math.min(U.bar, S.patterns[E.pat].bars - 1); if (E.step >= pat().bars * 16) E.step %= pat().bars * 16; render(); } if (['v', 'roll'].includes(id)) renderPads();
  if (U.mode === 'tape') { if (id === 'to') { U.trk = U.tape.to; render(); } if (['tbars', 'fit', 'tpitch'].includes(id)) replayCut(); if (U.page.tape > 2) { if (id === 'voice' && !isStereo(chans(U.tape, U.tape.start, U.tape.end))) toast('This recording is mono, so the voice cannot be pulled apart.'); replayCut(); bentSoon(); } }
  renderKnobs();
}
// How far a finger travels from one end of a knob to the other. Two or three choices flip with a short drag.
const travel = p => !p.opts ? 190 : p.opts.length < 4 ? (p.opts.length - 1) * 45 : Math.max(110, p.opts.length * 20);
// The smallest turn that changes anything, for arrow keys.
const least = (p, v, up) => p.opts ? travel(p) / (p.opts.length - 1) : p.step ? 190 * p.step / (p.max - p.min) : p.q ? 190 * Math.abs(norm(p, Math.max(p.min, v + (up ? (v < 1 ? .25 : 1) : v <= 1 ? -.25 : -1))) - norm(p, v)) : 0;
const knobs = [0, 1, 2, 3].map(i => {
  const n = el('div', { className: 'knob', tabIndex: 0 }, el('i')); n.dataset.knob = i; n.setAttribute('role', 'slider'); n.style.setProperty('--c', K[i]); $('#knobs').append(n);
  const val = $('#vals').appendChild(el('div')); val.style.setProperty('--c', K[i]); const id = () => page().k[i];
  let from, acc, tap = 0;
  const move = d => { if (U.mode === 'tape' && tapeKnob[id()]) { if (U.tape) tapeTurn(id(), d); } else { const p = PARAM[id()]; acc += d / travel(p); acc = clamp(acc, 0, 1); setKnob(id(), acc); } };
  n.onpointerdown = e => { n.setPointerCapture(e.pointerId); from = [e.clientX, e.clientY]; acc = readKnob(id()).v; hint(id()); if (U.mode !== 'tape') snap(); if (e.timeStamp - tap < 300 && !tapeKnob[id()]) { const [o, k] = target(id()); if (o) { o[k] = PARAM[id()].d; changed(id()); acc = readKnob(id()).v; } } tap = e.timeStamp; };
  n.onpointermove = e => { if (!from) return; const d = e.clientX - from[0] - (e.clientY - from[1]); from = [e.clientX, e.clientY]; if (d) { hint(id()); move(d); } };
  n.onpointerup = n.onpointercancel = () => { if (!from) return; from = null; if (U.mode === 'tape') tapeSettled(id()); else if (U.mode === 'sound' && !E.playing) N.note(U.trk, sel(), .85, undefined, .35); };
  n.onkeydown = e => { const d = { ArrowUp: 6, ArrowRight: 6, ArrowDown: -6, ArrowLeft: -6, PageUp: 30, PageDown: -30 }[e.key]; if (!d) return; e.preventDefault(); const p = PARAM[id()], [o, k] = target(id()); acc = readKnob(id()).v; hint(id()); if (U.mode !== 'tape') snap(); move(Math.sign(d) * Math.max(Math.abs(d), 1.01 * least(p, o?.[k] ?? p.d, d > 0))); if (U.mode === 'tape') tapeSettled(id()); };
  return { n, val };
});
function renderKnobs() { page().k.forEach((id, i) => { const r = readKnob(id), { n, val } = knobs[i], p = PARAM[id]; n.style.setProperty('--v', clamp(r.v || 0, 0, 1)); n.classList.toggle('off', !!r.off); n.setAttribute('aria-label', p.l); n.setAttribute('aria-valuetext', r.s); n.setAttribute('aria-valuenow', Math.round((r.v || 0) * 100)); if (val.dataset.s !== id + r.s) { val.dataset.s = id + r.s; val.replaceChildren(p.l, el('b', { textContent: r.s })); } }); }

/* ---------- pads ---------- */
const pads = Array.from({ length: 16 }, (_, i) => { const b = el('button', { type: 'button' }); b.dataset.pad = i; $('#pads').append(b); return b; });
const chordName = notes => { const r = notes[0], has = n => notes.some(m => (m - r) % 12 === n), base = D.noteName(r); return notes.length < 3 ? base : base + (has(3) ? (has(6) && !has(7) ? '°' : 'm') : '') + (has(2) ? '9' : has(10) || has(11) ? '7' : ''); };
const svgWave = p => { const pk = samplePeaks(p.smp); if (!pk) return ''; const a = Math.min(p.a, p.b), b = Math.max(p.a, p.b); let d = ''; for (let i = 0; i < 24; i++) { let m = 0; for (let j = Math.floor((a + (b - a) * i / 24) * pk.length), e = Math.max(j + 1, Math.floor((a + (b - a) * (i + 1) / 24) * pk.length)); j < e; j++) m = Math.max(m, pk[j] || 0); m = Math.max(.6, m * 12); d += `M${i * 4 + 2} ${12 - m}v${m * 2}`; } return `<svg viewBox="0 0 96 24" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" stroke="currentColor" stroke-width="2"/></svg>`; };
function renderPads() {
  const ty = type(), tr = S.tracks[U.trk], m = U.mode, step = m === 'steps'; $('#pads').classList.toggle('steps', step);
  pads.forEach((b, i) => {
    let cls = '', html = '', label = '', v = 1;
    if (step) { const s = U.bar * 16 + i, here = evs().filter(e => e.s === s), mine = here.find(e => e.p === sel()); cls = (i % 4 ? '' : 'beat ') + (mine ? 'fill ' : here.length ? 'dot ' : '') + (U.step && here.includes(U.step) ? 'sel' : ''); html = `<span>${i + 1}</span>` + (mine ? '<em></em>' : ''); v = mine?.v; label = `Step ${i + 1}${mine ? ', on' : ''}`; }
    else if (m === 'fx') { cls = U.fx.has(i) ? 'fill' : ''; html = FX[i]; label = FX[i]; }
    else if (m === 'song') { const full = S.patterns[i].ev.some(e => e.length); cls = (i === E.pat ? 'fill' : full ? '' : 'void') + (i === E.queued ? ' wait' : ''); html = `<span>${i + 1}</span>`; label = `Pattern ${i + 1}${full ? '' : ', empty'}`; }
    else { const p = padToP(i); cls = p === sel() ? 'sel ' : ''; if (ty === 'drum') html = label = D.DRUMS[i]; else if (ty === 'synth') { const n = N.notesOf(U.trk, p); html = `<span>${chordName(n)}</span>`; label = chordName(n); if ((n[0] - S.key) % 12 === 0) cls += 'home'; } else { const c = tr.pads[i], m = c?.deg != null && D.degToMidi(c.deg, c.base + S.key, S.scale); html = `<span>${m ? D.noteName(m) : i + 1}</span>` + (c ? svgWave(c) : ''); if (m && (m - S.key) % 12 === 0) cls += 'home'; if (!c) cls += 'void'; label = `Pad ${i + 1}${c ? '' : ', empty'}`; } }
    const keep = ['down', 'hl', 'flash', 'now'].filter(c => b.classList.contains(c)); b.className = cls + ' ' + keep.join(' '); if (b._h !== html) b.innerHTML = b._h = html; b.setAttribute('aria-label', label); b.style.setProperty('--v', v);
  });
}
const down = new Map();
function padDown(i) {
  log('pad:' + i); pads[i].classList.add('down');
  if (tapping) return tapMark();
  if (U.mode === 'steps') { const s = U.bar * 16 + i, d = { s, long: false }; d.t = setTimeout(() => { d.long = true; const e = evs().find(e => e.s === s && e.p === sel()) || evs().find(e => e.s === s); if (e) { U.step = e; U.sel[U.trk] = e.p; } else addStep(s); render(); navigator.vibrate?.(12); }, 260); down.set(i, d); return; }
  if (U.mode === 'fx') { log('fx:' + i); const on = !(U.latch && U.fx.has(i)); on ? U.fx.add(i) : U.fx.delete(i); N.punch(i, on); renderPads(); return; }
  if (U.mode === 'song') { if (E.playing) E.queued = i === E.pat ? null : i; else { E.pat = i; U.step = null; U.bar = 0; } if (E.songOn) { E.songOn = false; toast('Song is off. You are choosing patterns by hand.'); renderSoft(); } return renderPads(); }
  const p = padToP(i); U.sel[U.trk] = p; const up = strike(U.trk, p); if (!up && type() === 'cut') toast('This pad is empty. Cut something in Tape first.');
  down.set(i, { up }); renderPads(); renderKnobs();
}
// Play a sound by hand, and write it down if recording. Returns how to let go of it.
function strike(trk, p) {
  const h = N.note(trk, p); if (!h) return null; const t = E.ctx.currentTime; let ev; showFilm(trk, p, t); h.notes?.forEach(n => U.held.set(n, 1));
  if (E.rec && E.playing && !E.count) { snap(); const w = N.whereNow(), list = pat().ev[trk], at = list.findIndex(e => e.p === p && e.s === w.s); if (at >= 0) list.splice(at, 1); list.push(ev = { s: w.s, n: w.n, p, v: .85, l: 1, c: 1, r: 1, x: w.x }); if (trk === U.trk) U.step = ev; }
  return () => { h.off(E.ctx.currentTime); h.notes?.forEach(n => U.held.delete(n)); if (ev) { ev.l = clamp(Math.round((E.ctx.currentTime - t) / N.spb() * 4) / 4, .5, 32); save(); tl?.render(); } };
}
function padUp(i) {
  pads[i].classList.remove('down'); const d = down.get(i); down.delete(i);
  if (U.mode === 'fx') { if (!U.latch && U.fx.delete(i)) N.punch(i, false); return renderPads(); }
  if (!d) return;
  if ('long' in d) { clearTimeout(d.t); if (!d.long && U.mode === 'steps') { const k = evs().findIndex(e => e.s === d.s && e.p === sel()); if (k >= 0 && coach && pads[i].classList.contains('hl')) { U.step = evs()[k]; return render(); } /* a lesson asked for this one: pick it, do not take it out */ snap(); if (k >= 0) { evs().splice(k, 1); U.step = null; } else addStep(d.s, true); render(); } return; }
  d.up?.();
}
function addStep(s, noSnap) { if (!noSnap) snap(); evs().push(U.step = { ...brush, s, p: sel() }); if (!E.playing) N.note(U.trk, sel(), brush.v, undefined, N.spb() * brush.l); }
$('#pads').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b || !E.ctx) return; e.preventDefault(); b.setPointerCapture(e.pointerId); padDown(+b.dataset.pad); });
for (const t of ['pointerup', 'pointercancel']) $('#pads').addEventListener(t, e => { const b = e.target.closest('button'); if (b) padUp(+b.dataset.pad); });
$('#pads').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); e.stopPropagation(); const i = +e.target.dataset.pad; padDown(i); setTimeout(() => padUp(i), 160); } });
$('#pads').addEventListener('contextmenu', e => e.preventDefault());

/* ---------- tape: getting a song in, and choosing the cut ---------- */
const file = $('#file'); file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) takeFile(f, f.name); };
function takeFile(f, name) { if (/\.json$/i.test(name)) return importSong(f); go('tape', 0); U.browse = false; return loadTape(f, name.replace(/\.[^.]+$/, '')); }
async function loadTape(blob, name, set, shots) {
  toast('Reading ' + name + '…'); let buf; const isVid = blob.type.startsWith('video/');
  try { buf = await E.ctx.decodeAudioData(await blob.arrayBuffer()); } catch { try { buf = await hearFile(blob); } catch { return toast('This file will not open here. Try an mp3, m4a, wav or mp4.'), false; } }
  stopCut(); const d = buf.duration, L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L, a = D.peaks(L), b = D.peaks(R), pk = a.map((v, i) => Math.max(v, b[i])); let top = .05; for (const v of pk) top = Math.max(top, v); for (let i = 0; i < pk.length; i++) pk[i] /= top;
  const t = U.tape = { name, buf, pk, v0: 0, v1: d, start: 0, end: Math.min(d, 8), bpm: 0, key: null, bars: 4, fit: 'Stretch', pitch: 0, count: 16, method: 'Beat', to: 3, first: 1, snap: true, ...set, shots, vid: isVid ? blob : null };
  if (set) { t.v0 = clamp(set.v0, 0, d); t.v1 = clamp(set.v1, t.v0 + .05, d); } if (U.mode === 'tape') U.trk = t.to; render(); await new Promise(r => setTimeout(r, 60));
  if (!set) {
    const mid = monoOf(t, Math.max(0, d / 2 - 30), Math.min(d, d / 2 + 30)), sr = buf.sampleRate; t.bpm = D.detectBpm(mid, sr) || 0; t.key = D.detectKey(mid, sr);
    const h = D.detectHits(monoOf(t, 0, Math.min(d, 10)), sr), first = h.length ? Math.min(...h.filter(x => x.s > h[0].s * .3).map(x => x.t)) : 0; t.start = first < d - 1 ? first : 0; t.end = Math.min(d, t.start + (t.bpm ? 960 / t.bpm : 8)); guessBars();
    try { await db.put('tape', { blob, name, shots }); } catch { }
    if (U.tape === t) { toast(t.bpm ? `${name}: about ${t.bpm.toFixed(0)} BPM${t.key ? `, ${D.NOTES[t.key.key]} ${t.key.scale}` : ''}` : name + ' is loaded'); }
  }
  keepTape(); render();
}
// Some phones cannot decode the sound of a .mov directly, so play it silently once and record that.
async function hearFile(blob) {
  const v = el('video', { playsInline: true, src: URL.createObjectURL(blob) }), z = E.ctx.createGain(); z.gain.value = 0;
  try { await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = no; setTimeout(no, 8000); }); const src = E.ctx.createMediaElementSource(v), tap = new AudioWorkletNode(E.ctx, 'tap', { outputChannelCount: [2] }); src.connect(tap).connect(z).connect(E.ctx.destination); if (isFinite(v.duration)) toast(`Listening through it once, ${Math.ceil(v.duration)} seconds…`); const c = N.capture(tap), end = new Promise((ok, no) => { v.onended = ok; v.onerror = no; }); await v.play(); await end; const ch = await c.stop(); tap.disconnect(); if (!ch[0].length) throw 0; return N.toBuf(ch, E.ctx.sampleRate); } finally { URL.revokeObjectURL(v.src); }
}
/* video: small square stills, about 12 a second, that pads flip through */
const SIDE = 256, still = el('canvas', { width: SIDE, height: SIDE }), stillAt = v => { const s = Math.min(v.videoWidth, v.videoHeight); still.getContext('2d').drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, SIDE, SIDE); return new Promise(r => still.toBlob(r, 'image/jpeg', .65)); };
async function stillsFor(t, a, b) {
  const n = Math.min(160, Math.max(2, Math.round((b - a) * 12.5))), times = Array.from({ length: n }, (_, i) => a + (b - a) * i / n);
  if (t.shots?.length) return times.map(x => t.shots.reduce((p, q) => Math.abs(q.t - x) < Math.abs(p.t - x) ? q : p).b); if (!t.vid) return null;
  const v = el('video', { muted: true, playsInline: true, preload: 'auto', src: URL.createObjectURL(t.vid) }), out = [];
  try { await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; setTimeout(no, 8000); }); if (!v.videoWidth) return null; for (const x of times) { await new Promise(r => { v.onseeked = r; setTimeout(r, 600); v.currentTime = x; }); out.push(await stillAt(v)); } return out; } catch { return null; } finally { URL.revokeObjectURL(v.src); }
}
const develop = async s => { if (s.jp?.length) try { s.frames = await Promise.all(s.jp.map(b => createImageBitmap(b))); } catch { } };
function showFilm(i, p, t) { const c = S.tracks[i].pads?.[p]; if (c?.smp && SMP.get(c.smp)?.frames) U.vid = { p: c, t, rate: N.cutRate(c) }; }
const hasFilm = () => S.tracks.some(t => t.pads?.some(p => p?.smp && SMP.get(p.smp)?.frames));
let keepT; const keepTape = () => { clearTimeout(keepT); keepT = setTimeout(() => { const t = U.tape; if (t) { const { buf, pk, name, shots, vid, ...set } = t; db.put('tapeset', { name, set }).catch(() => { }); } }, 800); };
const chans = (t, a, b) => { const sr = t.buf.sampleRate, o = []; for (let c = 0; c < Math.min(2, t.buf.numberOfChannels); c++) o.push(t.buf.getChannelData(c).subarray(Math.round(a * sr), Math.round(b * sr))); return o; }, monoOf = (t, a, b) => D.mono(chans(t, a, b));
const zoomX = () => { const t = U.tape, d = t.buf.duration; return 1 - Math.log((t.v1 - t.v0) / .2) / Math.log(d / .2); };
function setZoom(x, mid) { const t = U.tape, d = t.buf.duration, s = .2 * (d / .2) ** (1 - clamp(x, 0, 1)), m = mid ?? (t.start + t.end) / 2, f = mid != null ? (mid - t.v0) / (t.v1 - t.v0) : .5; t.v0 = clamp(m - s * f, 0, d - s); t.v1 = t.v0 + s; }
const guessBars = () => { const t = U.tape; if (!t?.bpm) return; const n = (t.end - t.start) * t.bpm / 240, o = PARAM.tbars.opts; t.bars = o.reduce((a, b) => Math.abs(Math.log(b / n)) < Math.abs(Math.log(a / n)) ? b : a); };
function snapHit(s) { const t = U.tape, a = Math.max(0, s - .25), all = D.detectHits(monoOf(t, a, Math.min(t.buf.duration, s + .25)), t.buf.sampleRate), h = all.filter(x => x.s > all[0].s * .2).map(x => x.t + a).filter(x => Math.abs(x - s) < clamp((t.v1 - t.v0) / 80, .1, .25)); return h.length ? h.reduce((p, q) => Math.abs(q - s) < Math.abs(p - s) ? q : p) : s; }
function moveCut(which, s) { const t = U.tape, d = t.buf.duration; if (which === 'start') t.start = clamp(s, 0, t.end - .03); else if (which === 'end') t.end = clamp(s, t.start + .03, d); else { const l = t.end - t.start; t.start = clamp(s, 0, d - l); t.end = t.start + l; } if (cut?.raw) { cut.src.loopStart = t.start; cut.src.loopEnd = t.end; } renderKnobs(); }
function tapeTurn(id, d) { const t = U.tape, span = t.v1 - t.v0; log('knob:' + id); if (id === 'zoom') setZoom(zoomX() + d / 220); else { moveCut(id, (id === 'end' ? t.end : t.start) + d * span / 700); const f = id === 'end' ? t.end : t.start; if (f < t.v0 || f > t.v1) { t.v0 = clamp(f - span / 2, 0, t.buf.duration - span); t.v1 = t.v0 + span; } } renderKnobs(); }
function tapeSettled(id) { const t = U.tape; if (!t) return; if (id === 'slide' && t.sungAt != null && t.name !== 'Practice voice') { if (Math.abs(t.start - t.sungAt) < .5) localStorage.late = t.start - t.sungAt; if (cut?.raw && E.playing) startCut(); } if (t.snap && (id === 'start' || id === 'slide')) { const s = snapHit(t.start); id === 'slide' ? moveCut('slide', s) : moveCut('start', s); } if (['start', 'end', 'slide'].includes(id)) { guessBars(); sliceKey = ''; } keepTape(); renderKnobs(); }
function whole() { const t = U.tape; if (!t.bpm) return toast('No clear tempo. Set End by ear, then choose Bars on the Fit page.'); const bar = 240 / t.bpm, room = t.buf.duration - t.start, o = PARAM.tbars.opts.filter(b => b * bar <= room + .02); if (!o.length) return; guessBars(); t.bars = Math.min(t.bars, o.at(-1)); moveCut('end', t.start + t.bars * bar); log('whole'); keepTape(); toast(`${PARAM.tbars.f(t.bars)} bar${t.bars > 1 ? 's' : ''} exactly`); render(); }
let sliceKey = '', sliceVal = [0]; U.slices = () => { const t = U.tape, k = [t.start, t.end, t.count, t.method].join(); if (k !== sliceKey) { sliceKey = k; sliceVal = t.count === 1 || t.method === 'Notes' ? [0] : t.method === 'Hits' ? D.sliceByHits(monoOf(t, t.start, t.end), t.buf.sampleRate, t.count) : Array.from({ length: t.count }, (_, i) => i / t.count); } return dragging ? [0] : sliceVal; };
let doneKey = '', doneCut; const madeCut = () => { const t = U.tape, fit = t.method === 'Notes' ? 'Off' : t.fit, k = [t.name, t.buf.length, t.start, t.end, t.bars, fit, t.pitch, S.bpm, t.voice, t.colour, t.smear, t.grit, t.gate, t.wobble, t.fall, t.back, t.tune, t.choir, t.swell, t.shine, S.key, S.scale].join(); if (k !== doneKey) { let raw = chans(t, t.start, t.end); if (t.voice) raw = voice(raw, t.buf.sampleRate, t.voice); doneCut = D.processCut(raw, t.buf.sampleRate, { secs: fit === 'Off' ? null : t.bars * 240 / S.bpm, mode: fit, pitch: t.pitch }); if (t.tune || t.choir) doneCut = sing(doneCut, t.buf.sampleRate, { tune: t.tune, choir: t.choir, key: S.key, scale: S.scale }); const o = { colour: t.colour, grit: t.grit, wobble: t.wobble, smear: t.smear, gate: t.gate, fall: t.fall, back: t.back === 'Backward', swell: t.swell, shine: t.shine, bpm: S.bpm }; if (Object.values(o).some((v, i) => i < 9 && v && v !== 'Off')) doneCut = bend(doneCut, t.buf.sampleRate, o); doneKey = k; } return doneCut; };
let bentT; const bentSoon = () => { U.bent = null; clearTimeout(bentT); bentT = setTimeout(() => { if (!U.tape) return; const m = D.mono(madeCut()); U.bent = D.peaks(m, Math.max(1, m.length / 700 | 0)); }, 160); };
const clean = () => { ['voice', 'colour', 'smear', 'grit', 'gate', 'wobble', 'fall', 'back', 'tune', 'choir', 'swell', 'shine'].forEach(k => delete U.tape[k]); replayCut(); bentSoon(); renderKnobs(); };
// hearing it: the raw cut on the first page, the fitted cut on the others
let cut = null, tapping = null;
function stopCut() { if (cut) { cut.src.onended = null; try { cut.src.stop(); } catch { } cut = null; U.head = null; } renderSoft(); renderPlay(); }
function startCut({ from, loop = true } = {}) {
  const t = U.tape; if (cut) stopCut(); const raw = from != null || U.page.tape === 0, src = E.ctx.createBufferSource(); src.buffer = raw ? t.buf : N.toBuf(madeCut(), t.buf.sampleRate); let at = E.ctx.currentTime + .02, off = raw ? from ?? t.start : 0;
  if (t.sungAt != null && from == null && E.playing) { const P = raw ? t.end - t.start : src.buffer.duration; off += ((at - E.patStart) % P + P) % P; } // sung over this loop: join in where the loop is now
  else if (!raw && E.playing) { const bar = N.spb() * 16; at = E.patStart + Math.ceil((at - E.patStart) / bar) * bar; } src.loop = loop; if (raw && loop) { src.loopStart = t.start; src.loopEnd = t.end; } src.connect(E.sum); src.start(at, off);
  cut = { src, raw, loop, last: at, pos: off, len: src.buffer.duration }; src.onended = () => { if (tapping) tapDone(); stopCut(); }; renderSoft(); renderPlay(); stayOn();
}
const cutplay = () => { log('cutplay'); if (cut) stopCut(); else startCut(); };
let replayT; const replayCut = () => { if (cut && !cut.raw) { clearTimeout(replayT); replayT = setTimeout(() => cut && startCut(), 180); } keepTape(); };
function cutHead() { if (!cut) return; const n = E.ctx.currentTime, t = U.tape; if (n < cut.last) return; cut.pos += n - cut.last; cut.last = n; if (cut.raw) { if (cut.loop && cut.pos >= t.end) cut.pos = t.start + (cut.pos - t.end) % (t.end - t.start); U.head = cut.pos; } else { if (cut.loop) cut.pos %= cut.len; U.head = t.start + cut.pos / cut.len * (t.end - t.start); } }
function toPads(fracs) {
  const t = U.tape, notes = t.method === 'Notes', ch = madeCut(), id = 's' + Date.now().toString(36), smp = { name: t.name, sr: t.buf.sampleRate, ch: ch.map(c => c.slice()), fitBpm: notes || t.fit === 'Off' ? null : S.bpm }; snap(); N.addSample(id, smp); db.putSample(id, smp).catch(() => toast('Could not save this sample. Your phone may be out of space.'));
  if (t.vid || t.shots) stillsFor(t, t.start, t.end).then(async jp => { if (!jp) return; smp.jp = jp; await develop(smp); db.putSample(id, smp).catch(() => { }); render(); });
  const list = S.tracks[t.to].pads; let n = 0;
  if (notes) {
    const hum = D.detectPitch(D.mono(ch), smp.sr), root = hum ?? 60, base = Math.round((root - 12 - S.key) / 12) * 12; for (let i = 0; i < 16; i++) list[i] = { ...N.cutDefaults(id), deg: (3 - (i >> 2)) * 4 + i % 4, base, root, over: 'Layer' }; U.trk = t.to; U.sel[t.to] = 12;
    stopCut(); log('send', 'notes'); save(); toast(hum == null ? 'No clear note in this sound, so I guessed. Tune it by ear with Pitch in Sound.' : `That sound is close to ${D.noteName(Math.round(hum))}. It is now 16 notes in ${D.NOTES[S.key]} ${S.scale}.`); return render();
  } fracs.forEach((f, i) => { const p = t.first - 1 + i; if (p < 16) { list[p] = N.cutDefaults(id, f, fracs[i + 1] ?? 1); n++; } }); U.trk = t.to; U.sel[t.to] = t.first - 1; if (fracs.length === 1) t.first = t.first % 16 + 1;
  stopCut(); log('send'); save(); toast(n === 1 ? `On pad ${U.sel[t.to] + 1} of ${TRACKS[t.to].name}` : `${n} pieces on ${TRACKS[t.to].name}. Play the pads.`); render();
}
const send = () => toPads(U.slices().slice());
// The first pad with nothing on it, where the next take goes.
const free = () => { for (const to of [3, 4]) { const i = S.tracks[to].pads.findIndex(p => !p); if (i >= 0) return { to, first: i + 1 }; } return { to: 4, first: 16 }; };
// The whole cut on one layered pad, playing from step 1 of the pattern. One Undo takes it all back.
function drop() {
  const t = U.tape; if (!t) return; const made = madeCut(), bars = made[0].length / t.buf.sampleRate / (N.spb() * 16), w = Math.round(bars), d = t.dropped;
  if (d?.k === doneKey && d.pat === E.pat && pat().ev[d.trk].some(e => e.p === d.p && !e.s)) return toast('That is already in the loop.');
  if (S.tracks[t.to].pads[t.first - 1]) Object.assign(t, free());
  const trk = t.to, p = t.first - 1, method = t.method; t.method = 'Beat'; toPads([0]); t.method = method; S.tracks[trk].pads[p].over = 'Layer';
  const pt = pat(), grow = w > pt.bars && (w === 2 || w === 4) && Math.abs(bars - w) < .02;
  if (grow) { repeatTo(pt, pt.bars, w); pt.bars = w; }
  pt.ev[trk] = pt.ev[trk].filter(e => e.p !== p || e.s); pt.ev[trk].push({ s: 0, p, v: 1, l: Math.max(1, Math.round(bars * 16)), n: 0, c: 1, r: 1 });
  t.dropped = { k: doneKey, trk, p, pat: E.pat }; Object.assign(t, free()); log('drop'); keepTape(); save(); render();
  toast(grow ? `Your loop grew to ${w} bars to fit it, and it is in.` : bars > pt.bars + .02 ? 'It is in, but it is longer than your loop, so it will pile up.' : E.playing ? 'It is in your loop.' : 'It is in your loop. Press play.');
}
function tapChop() { stopCut(); madeCut(); startCut({ loop: false }); cut.raw = false; tapping = [0]; toast('Hit any pad each time you want a new piece'); renderSoft(); }
function tapMark() { cutHead(); const f = cut ? cut.pos / cut.len : 0; if (f - tapping.at(-1) > .01 && tapping.length < 16) tapping.push(f); }
function tapDone() { const m = tapping; tapping = null; if (m.length > 1) toPads(m); else toast('No pieces marked'); }
function matchkey() { const t = U.tape; if (!t.key) return toast('No clear key in this one. Use your ear.'); const semis = t.fit === 'Repitch' ? Math.round(12 * Math.log2((t.end - t.start) / (t.bars * 240 / S.bpm))) : t.pitch; snap(); S.key = ((t.key.key + semis) % 12 + 12) % 12; S.scale = t.key.scale; log('matchkey'); toast(`Your song is now in ${D.NOTES[S.key]} ${S.scale}`); render(); }
// The other way round, for a second song: shift the tape so it lands in the key you already have.
function tuneTape() { const t = U.tape; if (!t.key) return toast('No clear key in this one. Turn Pitch by ear.'); const major = s => s.startsWith('Major'), from = t.key.key + (major(t.key.scale) ? 9 : 0), want = S.key + (major(S.scale) ? 9 : 0); t.pitch = ((want - from + 6) % 12 + 12) % 12 - 6; if (t.fit === 'Repitch') t.fit = 'Stretch'; log('tune'); toast(t.pitch ? `Shifted ${PARAM.tpitch.f(t.pitch)} to sit in ${D.NOTES[S.key]} ${S.scale}` : 'Already in your key'); replayCut(); render(); }
async function practice() { toast('Making the practice tape…'); await new Promise(r => setTimeout(r, 30)); const p = await practiceTape(); await loadTape(new Blob([D.wav(p.ch, p.sr)], { type: 'audio/wav' }), 'Practice tape'); if (U.tape) { Object.assign(U.tape, { bpm: TAPE_BPM, start: 0, end: 4 * 240 / TAPE_BPM + .35, bars: 4 }); sliceKey = ''; render(); } }
// Voices come in quiet: cut the rumble and bring the loudest moment (between a and b) up to .9.
function lift(ch, a, b) {
  const out = ch.map(c => D.filt(c, E.ctx.sampleRate, 80, .7, 'hp')), g = Math.min(30, .9 / Math.max(1e-9, ...out.map(c => Math.max(...D.peaks(c.subarray(a, b), 4096)))));
  out.forEach(c => { for (let i = 0; i < c.length; i++) c[i] *= g; }); return out;
}
// Sung over the loop: keep the loudest whole time round, cut so it sits exactly on the beat. `first` is where step 1 is in the recording.
async function sung(ch, first, { P, bars }) {
  // Trusts the latency the phone reports. Wireless headphones can hide some: Slide fixes it by ear, and localStorage.late remembers by how much.
  const sr = E.ctx.sampleRate, n = Math.round(P * sr); let len = ch[0].length, a = Math.max(0, Math.round(first * sr)), top = -1;
  if (a >= len) { render(); return toast('You stopped during the count, so nothing was kept.'); }
  for (let k = 0, s; (s = Math.round((first + k * P) * sr)) + n <= len; k++) { if (s < 0) continue; let e = 0; for (let i = s; i < s + n; i++) e += ch[0][i] ** 2; if (e > top) { top = e; a = s; } }
  if (a + n > len) { len = a + n; ch = ch.map(c => { const o = new Float32Array(len); o.set(c); return o; }); }
  await voiceOnTape(ch, a, n, len, bars, 'My voice', +localStorage.late || 0);
}
async function voiceOnTape(ch, a, n, len, bars, name, late) {
  const sr = E.ctx.sampleRate, blob = new Blob([D.wav(lift(ch, a, a + n), sr)], { type: 'audio/wav' }), to = free();
  try { await db.put('tape', { blob, name }); } catch { }
  U.browse = false; await loadTape(blob, name, { start: a / sr, end: (a + n) / sr, v0: 0, v1: len / sr, bpm: S.bpm, bars, count: 1, snap: false, sungAt: a / sr - late, ...to }); log('sung'); go('tape', 3); toast('Your voice is on the tape.');
}
// A made-up singer lands on the tape just like a take, with no microphone and so no latency.
let voicing = false; async function practiceVoice() {
  if (voicing || U.live) return; if (!pat().ev.some(e => e.length)) return toast('Make a loop first, then sing over it.');
  voicing = true; try { if (E.playing) toggle(); stopCut(); toast('Making the practice voice…'); const bars = pat().bars, v = await makeVoice(S.bpm, S.key, S.scale, bars, E.ctx.sampleRate), n = v.ch[0].length; await voiceOnTape(v.ch, 0, n, n, bars, 'Practice voice', 0); } finally { voicing = false; }
}
let asking = false;
// Chrome's "Also share system audio" starts switched off: explain its window before it opens, until it has worked once
async function recordComputer() {
  const start = () => { U.browse = false; record('mac'); render(); }; if (localStorage.macsound) return start();
  const { shareHelp } = await import('./link.js'), go_ = big('Open the share window', '', () => { shut(); start(); }, true); go_.style.background = 'var(--k3)';
  sheet(el('h2', { textContent: 'Chrome will ask what to share' }), shareHelp(), go_, big('Cancel', '', shut)); go_.focus();
}
async function record(kind, face = 'environment') {
  const over = kind === 'sing'; if (asking || U.live) return; if (over && !pat().ev.some(e => e.length)) return toast('Make a loop first, then sing over it.');
  if (U.mode !== 'tape') go('tape', 0); let st; N.stop(); stopCut(); renderPlay(); asking = true;
  try {
    if (kind === 'mic' || over) { N.session('play-and-record'); st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    else if (kind === 'video') { N.session('play-and-record'); st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: { facingMode: face, width: { ideal: 640 }, height: { ideal: 640 } } }); }
    else { const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }; st = await navigator.mediaDevices.getDisplayMedia(kind === 'mac' ? { video: { displaySurface: 'monitor' }, audio, systemAudio: 'include', windowAudio: 'system', monitorTypeSurfaces: 'include' } : { video: { displaySurface: 'browser' }, audio, systemAudio: 'exclude', selfBrowserSurface: 'exclude', monitorTypeSurfaces: 'exclude' }); const heard = st.getAudioTracks().length; if (kind === 'mac') heard ? localStorage.macsound = 1 : delete localStorage.macsound; if (!heard) { st.getTracks().forEach(t => t.stop()); if (kind !== 'mac') return toast('No sound was shared. Pick a browser tab and turn on “Also share tab audio”.'); const { noSound } = await import('./link.js'); return sheet(el('h2', { textContent: 'No sound came' }), el('p', { textContent: noSound('Record this computer', 'Record a browser tab') })); } }
  } catch { N.session('playback'); return toast(kind === 'mic' || over ? 'The microphone is blocked. Allow it in your browser settings.' : kind === 'video' ? 'The camera or microphone is blocked. Allow both in your browser settings.' : 'Nothing was shared.'); } finally { asking = false; }
  await E.ctx.resume(); U.live = { from: E.ctx.currentTime, ...N.listen(st), t0: performance.now(), hist: [] }; const l = U.live;
  if (over) { U.browse = false; E.songOn = false; E.rec = true; toggle(); E.rec = false; l.loop = { P: pat().bars * 16 * N.spb(), bars: pat().bars }; const m = 'Headphones on, or the music ends up in your voice.'; toast(m); $('#hint').textContent = m; $('#hint').classList.add('on', 'low'); clearTimeout(hintT); }
  let shots; if (kind === 'video') { shots = []; l.cam = el('video', { muted: true, playsInline: true, srcObject: st }); l.cam.play().catch(() => { }); l.flip = async () => { await l.finish(true); record('video', face === 'user' ? 'environment' : 'user'); }; const snapT = setInterval(async () => { if (U.live !== l) return clearInterval(snapT); const t = (performance.now() - l.t0) / 1000; if (t > 60) return l.finish(); if (l.cam.videoWidth) shots.push({ t, b: await stillAt(l.cam) }); }, 80); }
  l.finish = async drop => { if (U.live !== l) return; U.live = null; const t0 = E.t0, lag = (E.ctx.outputLatency || E.ctx.baseLatency || 0) + (st.getAudioTracks()[0].getSettings().latency || .01); if (l.loop) { $('#hint').classList.remove('on', 'low'); if (E.playing) toggle(); } let ch = await l.stop(); st.getTracks().forEach(t => t.stop()); N.session('playback'); if (drop) return; if (!ch[0].length || Math.max(...D.peaks(ch[0], 4096)) < .002) { render(); return toast('That came out silent. Check the volume and try again.'); } if (over) return sung(ch, t0 + lag + (+localStorage.late || 0) - (ch.at ?? l.from), l.loop); if (kind !== 'video') ch = D.trim(ch, E.ctx.sampleRate) || ch; if (kind === 'mic' || kind === 'video') ch = lift(ch); await loadTape(new Blob([D.wav(ch, E.ctx.sampleRate)], { type: 'audio/wav' }), { mic: 'Mic recording', video: 'My video', tab: 'Tab recording', mac: 'Mac recording' }[kind], undefined, shots); };
  st.getAudioTracks()[0].onended = () => l.finish(); render(); if (kind === 'tab' || kind === 'mac') setTimeout(() => { if (U.live === l && Math.max(0, ...l.hist) < .004) toast(kind === 'tab' ? 'I hear nothing yet. Press play in that tab.' : 'I hear nothing yet. Press play on your song.'); }, 3500);
}
// fingers on the wave: drag an edge, drag to scroll, pinch to zoom, tap to listen from there
const cv = $('#cv'), pts = new Map(); let dragging = null, pinch = null;
cv.onpointerdown = e => {
  cv.setPointerCapture(e.pointerId); const x = e.offsetX, y = e.offsetY; pts.set(e.pointerId, x); const w = cv.clientWidth, h = cv.clientHeight;
  if (U.mode === 'tape' && U.tape && !U.live) { const t = U.tape, X = s => (s - t.v0) / (t.v1 - t.v0) * w, at = t.v0 + x / w * (t.v1 - t.v0); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.abs(a - b) || 1, z: t.v1 - t.v0, mid: t.v0 + (a + b) / 2 / w * (t.v1 - t.v0), fx: (a + b) / 2 / w }; dragging = null; return; } const da = Math.abs(x - X(t.start)), db_ = Math.abs(x - X(t.end)); dragging = y < 14 ? { k: 'jump' } : Math.min(da, db_) < 24 ? { k: da < db_ ? 'start' : 'end' } : { k: 'pan', v0: t.v0 }; Object.assign(dragging, { x, moved: false, at, o: dragging.k === 'start' ? t.start : t.end }); if (dragging.k === 'jump') { const s = t.v1 - t.v0, d = t.buf.duration; t.v0 = clamp(x / w * d - s / 2, 0, d - s); t.v1 = t.v0 + s; } }
  else if (U.mode === 'steps') { const r = clamp(Math.floor(y / h * 16), 0, 15); U.sel[U.trk] = type() === 'synth' ? 15 - r : r; U.step = null; const b = Math.floor(x / w * pat().bars); U.bar = b; render(); }
  else if (U.mode === 'mix') { const i = clamp(Math.floor(x / w * 5), 0, 4); U.trk = i; if (onMaster()) U.page.mix = 0; snap(); dragging = { k: 'fader', i, y, l: S.tracks[i].mix.level }; render(); }
};
cv.onpointermove = e => {
  if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e.offsetX); const t = U.tape, w = cv.clientWidth;
  if (pinch && pts.size === 2) { const [a, b] = [...pts.values()], d = t.buf.duration, s = clamp(pinch.z * pinch.d / (Math.abs(a - b) || 1), .2, d); t.v0 = clamp(pinch.mid - s * pinch.fx, 0, d - s); t.v1 = t.v0 + s; return renderKnobs(); }
  if (!dragging) return; if (dragging.k === 'fader') { const m = S.tracks[dragging.i].mix; m.level = clamp(dragging.l - (e.offsetY - dragging.y) / (cv.clientHeight - 28), 0, 1); N.applyMix(dragging.i); log('knob:level'); return renderKnobs(); }
  const dx = e.offsetX - dragging.x, per = (t.v1 - t.v0) / w; if (Math.abs(dx) > 4) dragging.moved = true; if (!dragging.moved) return;
  if (dragging.k === 'pan') { const s = t.v1 - t.v0; t.v0 = clamp(dragging.v0 - dx * per, 0, t.buf.duration - s); t.v1 = t.v0 + s; } else if (dragging.k !== 'jump') { log('handle'); moveCut(dragging.k, dragging.o + dx * per); }
};
cv.onpointerup = cv.onpointercancel = e => { pts.delete(e.pointerId); if (pinch) { if (!pts.size) pinch = null; dragging = null; return; } const d = dragging; dragging = null; if (!d) return; if (d.k === 'fader') return save(); if (d.k === 'start' || d.k === 'end') { if (d.moved) return tapeSettled(d.k); } if (!d.moved && d.k !== 'jump' && e.type === 'pointerup') { log('scrub'); startCut({ from: d.at, loop: false }); } keepTape(); };
cv.addEventListener('wheel', e => { if (U.mode !== 'tape' || !U.tape) return; e.preventDefault(); const t = U.tape, w = cv.clientWidth; if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const s = t.v1 - t.v0; t.v0 = clamp(t.v0 + e.deltaX * s / w, 0, t.buf.duration - s); t.v1 = t.v0 + s; } else setZoom(zoomX() - e.deltaY / 500, t.v0 + e.offsetX / w * (t.v1 - t.v0)); renderKnobs(); }, { passive: false });

/* ---------- screen furniture ---------- */
function renderTabs() { const k = pageKey(), ps = PAGES[k]; $('#tabs').replaceChildren(...ps.map((p, i) => el('button', { textContent: p.name, className: i === U.page[k] ? 'on' : '', onclick: () => go(U.mode, i) })), el('span', { textContent: `${PARAM.bpm.f(S.bpm)} BPM` + (ps.length > 3 ? '' : `, ${D.NOTES[S.key]} ${S.scale}`) })); $('#songname').textContent = S.name; }
const B = (id, label, fn, on, cls = '') => el('button', { id, textContent: label, onclick: fn, className: cls + (on ? ' on' : '') });
const cycle = (list, now, d) => list[(list.indexOf(now) + d + list.length) % list.length];
function selName() { const p = sel(); return type() === 'drum' ? D.DRUMS[p] : type() === 'synth' ? chordName(N.notesOf(U.trk, p)) : 'Pad ' + (p + 1); }
const setPatch = (i, name) => { S.tracks[i].patch = N.patch(name); N.applyMix(i); };
function renderSoft() {
  const m = U.mode, ty = type(), t = U.tape, out = []; let load = false;
  if (m === 'tape') { if (U.live) { out.push(B('livestop', 'Stop and use this', () => U.live.finish(), true)); if (U.live.flip) out.push(B('flip', 'Flip camera', () => U.live.flip())); } else if (!t || U.browse) load = true; else { out.push(B('cutplay', cut ? 'Stop' : 'Play cut', cutplay, cut)); const pg = U.page.tape; if (pg === 0) out.push(B('whole', 'Whole bars', whole), B('snap', 'Snap', () => { t.snap = !t.snap; keepTape(); renderSoft(); }, t.snap), B('who', 'What song?', nameIt), B('newtape', 'Load', () => { stopCut(); U.browse = true; render(); })); if (pg === 1) out.push(B('usebpm', 'Use tempo', () => { if (!t.bpm) return toast('No clear tempo in this one.'); snap(); N.setTempo(t.bpm); refitSoon(); toast(`Tempo is now ${S.bpm}`); render(); }), B('matchkey', 'Match key', matchkey), B('tune', 'Tune to song', tuneTape)); if (pg === 2) out.push(B('tapchop', tapping ? 'Finish' : 'Tap chop', () => tapping ? (tapDone(), stopCut()) : tapChop(), tapping), B('send', 'Send to pads', send)); if (pg > 2) out.push(B('clean', 'Undo bends', clean), B('drop', 'Put it in the loop', drop), B('sendbent', 'Send to pads', send)); } }
  if (m === 'sound') { if (ty === 'cut') out.push(B('totape', 'Open Tape', () => go('tape', 0)), B('dup', 'Copy to next pad', () => { const l = S.tracks[U.trk].pads, p = sel(); if (!l[p]) return; snap(); const n = (p + 1) % 16; l[n] = { ...l[p] }; U.sel[U.trk] = n; toast(`Copied to pad ${n + 1}`); render(); }), B('wipe', 'Clear pad', () => { snap(); S.tracks[U.trk].pads[sel()] = null; render(); })); else { const tr = S.tracks[U.trk], list = Object.keys(ty === 'drum' ? D.KITS : PRESETS), cur = ty === 'drum' ? tr.kit : tr.patch.name, set = d => { snap(); const n = cycle(list, cur, d); if (ty === 'drum') { tr.kit = n; N.kitBufs(n); } else setPatch(U.trk, n); forgetHits(); log('preset'); render(); if (!E.playing) N.note(U.trk, sel(), .85, undefined, .5); }; out.push(B('prev', '‹', () => set(-1), 0, 'arrow'), el('span', { className: 'name', textContent: ty === 'drum' ? cur + ' kit' : cur }), B('next', '›', () => set(1), 0, 'arrow')); out[0].ariaLabel = 'Previous sound'; out[2].ariaLabel = 'Next sound'; } }
  if (m === 'steps') { const mv = d => { U.sel[U.trk] = (sel() + d + 16) % 16; U.step = null; if (!E.playing) N.note(U.trk, sel(), .8, undefined, .3); render(); }; out.push(B('prev', '‹', () => mv(-1), 0, 'arrow'), el('span', { className: 'name', textContent: selName() }), B('next', '›', () => mv(1), 0, 'arrow')); out[0].ariaLabel = 'Previous row'; out[2].ariaLabel = 'Next row'; if (pat().bars > 1) for (let b = 0; b < pat().bars; b++) { const x = B('bar' + b, b + 1, () => { U.bar = b; render(); }, U.bar === b); x.ariaLabel = 'Bar ' + (b + 1); out.push(x); } if (pat().bars > 1) out.push(B('repeatbar', 'Repeat bar', repeatBar)); out.push(B('clear', 'Clear', clear), B('click', 'Click', () => { E.click = !E.click; renderSoft(); }, E.click)); }
  if (m === 'mix') { if (!onMaster()) { const x = S.tracks[U.trk].mix; out.push(B('mute', 'Mute ' + TRACKS[U.trk].name, () => { snap(); x.mute = !x.mute; N.applyAll(); render(); }, x.mute), B('solo', 'Solo', () => { E.solo = E.solo === U.trk ? null : U.trk; N.applyAll(); render(); }, E.solo === U.trk)); } else out.push(bounceBtn()); }
  if (m === 'fx') out.push(B('latch', 'Keep on', () => { U.latch = !U.latch; if (!U.latch) { U.fx.forEach(i => N.punch(i, false)); U.fx.clear(); } render(); }, U.latch), bounceBtn(), ...(canFilm() ? [filmBtn()] : []));
  if (m === 'song') out.push(B('copy', 'Copy to next', copy), B('add', 'Add to song', add), B('tl', 'Timeline', () => openTimeline(true)), B('songon', 'Play song', () => songOn(!E.songOn), E.songOn));
  $('#soft').replaceChildren(...out); $('#load').hidden = !load; $('#soft').hidden = load; if (load) renderLoad();
}
function renderLoad() {
  const canTab = !!navigator.mediaDevices?.getDisplayMedia, b = (id, l, f, hot) => B(id, l, () => { U.browse = false; f(); render(); }, 0, hot ? 'hot' : ''), kids = [b('open', 'Open a file', () => file.click(), 1), b('video', 'Record a video', () => record('video')), b('mic', 'Record with the mic', () => record('mic')), B('sing', 'Sing over your loop', () => record('sing'))]; if (canTab) kids.push(b('tab', 'Record a browser tab', () => record('tab')), B('mac', 'Record this computer', recordComputer)); else kids.push(b('frommac', 'Record on your Mac', linkSheet)); kids.push(b('practice', 'Practice tape', practice), B('practicevoice', 'Practice voice', practiceVoice)); if (U.tape) kids.push(b('back', 'Back to ' + U.tape.name.slice(0, 14), () => { }));
  $('#load').replaceChildren(el('p', { textContent: canTab ? 'Bring in a song or a video file, play one in another tab and record it, or film a sound yourself.' : 'Bring in a song or a video file, play one near the mic, or record it on your Mac and send it here.' }), el('div', {}, ...kids));
}
let scoped; // which track the screen is listening to
function render() { $('#device').dataset.view = U.mode; $('#modes').querySelectorAll('button').forEach(b => { const on = b.dataset.mode === U.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); tracks.forEach((b, i) => { const on = i === U.trk; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.classList.toggle('muted', S.tracks[i].mix.mute); }); U.master = onMaster(); renderTabs(); renderSoft(); renderPads(); renderKnobs(); renderPlay(); if (scoped !== E.ch[U.trk].pan) { scoped?.disconnect(E.scope); scoped = E.ch[U.trk].pan; scoped.connect(E.scope); U.an = E.scope; } if (tl && tlShown()) tl.render(); }
function renderPlay() { const on = E.playing || !!cut; $('#play').classList.toggle('on', on); $('#play').ariaLabel = on ? 'Stop' : 'Play'; $('#rec').setAttribute('aria-pressed', E.rec); }
function go(m, p) { $('#hint').classList.remove('on'); const same = m === U.mode, was = pageKey(); if (m !== U.mode && U.mode === 'tape') { if (tapping) tapping = null; stopCut(); } if (m !== U.mode && U.mode === 'fx' && !U.latch) { U.fx.forEach(i => N.punch(i, false)); U.fx.clear(); } U.mode = m; if (m === 'tape' && type() !== 'cut') U.trk = U.tape?.to || 3; const k = pageKey(); if (p != null) U.page[k] = p; else if (same && k === was) U.page[k] = (U.page[k] + 1) % PAGES[k].length; if (m === 'tape' && same && cut) startCut(); if (m === 'tape' && U.page.tape > 2 && U.tape) bentSoon(); render(); if (m === 'tape' && !U.tape && !U.askedTape) { U.askedTape = true; restoreTape(); } }
async function restoreTape(lesson) { const [b, s] = await Promise.all([db.get('tape'), db.get('tapeset')]).catch(() => []); if (b && !U.tape && (lesson || !coach)) await loadTape(b.blob, b.name, s?.name === b.name ? s.set : undefined, b.shots); }
const setTrack = i => { if (i !== U.trk) forgetHits(); if (coach && TRACKS[i].type === 'synth') right = i; U.trk = i; U.step = null; if (U.mode === 'tape') { if (TRACKS[i].type === 'cut') { if (U.tape) U.tape.to = i; } else U.mode = 'sound'; } render(); };
const tracks = TRACKS.map((t, i) => { const b = el('button', { textContent: t.name, onclick: () => setTrack(i) }, el('i')); b.dataset.track = i; $('#tracks').append(b); return b; });
$('#modes').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.mode); };

/* ---------- patterns and song ---------- */
function clear() { snap(); pat().ev[U.trk] = []; U.step = null; log('clear'); toast(`${TRACKS[U.trk].name} cleared from pattern ${E.pat + 1}`); render(); }
// The bar you are looking at, over every other bar of this track.
function repeatBar() { const pt = pat(), from = U.bar * 16; if (pt.bars < 2) return; snap(); const list = pt.ev[U.trk], bar = list.filter(e => e.s >= from && e.s < from + 16); pt.ev[U.trk] = [...list.filter(e => e.s >= pt.bars * 16), ...Array.from({ length: pt.bars }, (_, k) => bar.map(e => ({ ...e, s: e.s - from + k * 16 }))).flat()]; U.step = null; log('repeatbar'); toast(`Bar ${U.bar + 1} of ${TRACKS[U.trk].name} copied to the others.`); render(); }
function copy() { const to = S.patterns.findIndex((p, i) => i > E.pat && !p.ev.some(e => e.length)); if (to < 0) return toast('No empty pattern after this one.'); snap(); S.patterns[to] = structuredClone(pat()); if (E.playing) E.queued = to; else E.pat = to; log('copy'); toast(`Pattern ${E.pat === to ? to : E.pat + 1} copied to ${to + 1}. Now change something.`); render(); }
function add() { snap(); S.song.push(N.section(E.queued ?? E.pat)); log('add'); render(); }
function songOn(v) { if (v && !S.song.length) return toast('Add some patterns first.'); E.songOn = v; E.from = E.songPos = 0; if (v && E.playing) N.seek(0); render(); }
const toggle = () => { if (E.playing && U.live?.loop) return U.live.finish(); if (E.playing) { N.stop(); stopCut(); if (E.rec) E.rec = false; U.pos = null; pads.forEach(b => b.classList.remove('now')); } else { log('play'); if (cut && !cut.loop) stopCut(); /* a recording heard once, not looping along */ N.play(); stayOn(); } render(); };
// On the tape page the big button plays the recording you are looking at, until it is part of the loop or a lesson asks for the loop.
const bigPlay = () => { const t = U.tape; U.mode === 'tape' && t && !U.browse && !U.live && !E.playing && t.sungAt == null && !t.dropped && !$('#play').classList.contains('hl') ? cutplay() : toggle(); };
$('#play').onclick = bigPlay; $('#undo').onclick = undo;
const setRec = v => { E.rec = v; if (v && U.mode !== 'sound') go('sound'); if (v && !E.playing) toast('Press play. You get four clicks, then you are recording.'); renderPlay(); }; $('#rec').onclick = () => setRec(!E.rec);

/* ---------- saving the mix as a file ---------- */
let bounce = null; const bounceBtn = () => B('bounce', bounce ? 'Stop recording' : 'Record mix', toggleBounce, bounce);
async function toggleBounce() {
  if (!bounce) { if (E.songOn && !E.loopSec) { if (E.playing) await toggle(); E.from = E.songPos = 0; bounce = N.capture(); E.noCount = true; await toggle(); E.noCount = false; E.once = true; toast('Recording your whole song. It stops by itself.'); return renderSoft(); } bounce = N.capture(); if (!E.playing) { E.noCount = true; await toggle(); E.noCount = false; } toast('Recording everything you hear. Play it live.'); return renderSoft(); }
  const b = bounce; bounce = null; const ch = await b.stop(), sr = E.ctx.sampleRate; if (E.playing) toggle(); renderSoft(); let a = 0; while (a < ch[0].length && Math.abs(ch[0][a]) < 2e-4 && Math.abs(ch[1][a]) < 2e-4) a++; if (a >= ch[0].length) return toast('That was silent, so nothing was saved.');
  offer(new File([D.wav(ch.map(c => c.subarray(a)), sr)], S.name.replace(/[^\w -]/g, '').trim().replace(/ +/g, '-') + '.wav', { type: 'audio/wav' }));
}
function offer(f) {
  const url = URL.createObjectURL(f); log('bounced');
  sheet(el('h2', { textContent: 'Your recording' }), el(f.type.startsWith('video') ? 'video' : 'audio', { controls: true, playsInline: true, src: url }), navigator.canShare?.({ files: [f] }) ? el('button', { className: 'big hot', onclick: () => navigator.share({ files: [f] }).catch(() => { }) }, el('b', { textContent: 'Save or share' }), 'Send it to Files, a friend, or anywhere else') : '', f.type.startsWith('audio') ? el('button', { className: 'big', onclick: () => { shut(); U.browse = false; go('tape', 0); loadTape(f, S.name + ' mix'); } }, el('b', { textContent: 'Put it back on the tape' }), 'Cut up your own mix and use it again') : '', el('a', { className: 'big', href: url, download: f.name }, el('b', { textContent: 'Download' }), `${f.name}, ${(f.size / 1e6).toFixed(1)} MB`));
  $('#sheet').onclose = () => { URL.revokeObjectURL(url); $('#sheet').onclose = null; };
}

// The same performance as a square video, if any pad has pictures.
let reel = null; const stage = el('canvas', { width: 720, height: 720 }), canFilm = () => hasFilm() && window.MediaRecorder && stage.captureStream, filmBtn = () => B('filmit', reel ? 'Stop video' : 'Record video', toggleReel, reel);
async function toggleReel() {
  if (reel) { const r = reel; reel = null; r.stop(); if (E.playing) toggle(); return renderSoft(); }
  const mime = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)), out = E.ctx.createMediaStreamDestination(), parts = []; E.tap.connect(out); const sg = stage.getContext('2d'); sg.fillStyle = '#000'; sg.fillRect(0, 0, 720, 720);
  const r = reel = new MediaRecorder(new MediaStream([...stage.captureStream(30).getVideoTracks(), ...out.stream.getAudioTracks()]), { mimeType: mime, videoBitsPerSecond: 4e6 }); r.ondataavailable = e => parts.push(e.data);
  r.onstop = () => { E.tap.disconnect(out); const ty = mime.split(';')[0]; offer(new File(parts, (S.name.replace(/[^\w -]/g, '').trim().replace(/ +/g, '-') || 'scrap') + (ty === 'video/mp4' ? '.mp4' : '.webm'), { type: ty })); }; r.start(); if (!E.playing) { E.noCount = true; await toggle(); E.noCount = false; } toast('Filming. Play your pads and hold some effects.'); renderSoft();
}

/* ---------- the timeline ---------- */
let tl = null; const wide = matchMedia('(min-width: 1000px)'), tlRoot = $('#timeline');
const tlShown = () => wide.matches || tlRoot.classList.contains('open');
function openTimeline(on) { if (on) log('timeline'); tlRoot.classList.toggle('open', on); if (!wide.matches && on) placeTimeline(); tl.render(); }
const placeTimeline = () => { tlRoot.style.top = coach && !wide.matches ? $('#coach').getBoundingClientRect().bottom + 4 + 'px' : ''; }; // leave the lesson text readable
const mountTimeline = () => tl = timeline(tlRoot, {
  snap, changed: () => { log('arrange'); if (E.songPos >= S.song.length) E.songPos = E.from = 0; if (!S.song.length) E.songOn = false; save(); renderSoft(); }, toggle, seek: i => { log('seek'); N.seek(i); renderSoft(); }, toast, meter: () => U.meter, close: () => openTimeline(false),
  pos: () => E.playing && U.at?.sec != null ? { sec: U.at.sec, step: U.at.step + clamp((E.ctx.currentTime - U.at.t) / N.spb(), 0, 1) } : null,
  open: (i, p) => { E.songOn = false; if (E.playing) E.queued = p === E.pat ? null : p; else E.pat = p; openTimeline(false); U.trk = i; U.bar = 0; go('steps', 0); },
});

/* ---------- what song is this? ---------- */
async function nameIt() {
  const t = U.tape; if (!localStorage.audd && !localStorage.auddOk) return sheet(el('h2', { textContent: 'What song is this?' }), el('p', { textContent: `This sends the first ${LISTEN} seconds of your cut to AudD, a song recognition service. It answers with the song and where in it you are. Nothing else leaves your device.` }), big('Find out', 'Free to try a few times a day', () => { localStorage.auddOk = 1; shut(); nameIt(); }, true));
  toast('Listening…'); let r; const a = t.end - t.start >= LISTEN ? t.start : clamp(t.start, 0, Math.max(0, t.buf.duration - LISTEN));
  try { r = await whoIs(chans(t, a, Math.min(t.buf.duration, a + LISTEN)), t.buf.sampleRate, localStorage.audd || 'test'); } catch (e) { return askToken(e.code ? e.message : 'Could not reach the service. Check your internet.', !!e.code); }
  if (!r) return toast('No match. Try a longer or clearer part of the song.'); log('named');
  const at = r.at == null ? '' : clock(r.at + t.start - a).replace(/\.\d+$/, ''), a_ = (label, sub, href) => href ? el('a', { className: 'big', href, target: '_blank', rel: 'noopener' }, el('b', { textContent: label }), sub) : ''; t.name = `${r.title}${at ? ' at ' + at : ''}`.slice(0, 60); keepTape(); if (U.tape === t) db.get('tape').then(b => b && db.put('tape', { ...b, name: t.name })).catch(() => { }); render();
  sheet(el('h2', { textContent: r.title }), el('p', { textContent: [r.artist, r.album].filter(Boolean).join(', ') }), at ? el('p', { textContent: `Your cut starts about ${at} into the song.` }) : '', el('p', { textContent: 'Recorded this with a mic? Play the same part in a browser tab on a computer and record that for a clean copy.' }), a_('YouTube', 'Search for it', r.youtube), a_('Spotify', 'Open the song', r.spotify), a_('Apple Music', 'Open the song', r.apple));
}
function askToken(why, need) { if (!need) return toast(why); const i = el('input', { placeholder: 'Your AudD token', value: localStorage.audd || '' }); i.ariaLabel = 'AudD token'; sheet(el('h2', { textContent: 'The free tries are used up' }), el('p', { textContent: `The service said: ${why}` }), el('p', { textContent: 'Get your own token from AudD and paste it here. The first 300 songs are free. It stays on this device.' }), el('a', { className: 'big', href: 'https://dashboard.audd.io/', target: '_blank', rel: 'noopener' }, el('b', { textContent: 'Get a token' }), 'dashboard.audd.io'), i, big('Save and try again', '', () => { localStorage.audd = i.value.trim(); shut(); if (localStorage.audd) nameIt(); }, true)); }

/* ---------- moving songs between devices ---------- */
async function exportSong() { toast('Packing…'); offerFile(new File([await pack(S, SMP)], (S.name.replace(/[^\w -]/g, '').trim().replace(/ +/g, '-') || 'song') + '.scrap.json', { type: 'application/json' })); }
function offerFile(f) { const url = URL.createObjectURL(f); sheet(el('h2', { textContent: 'Your song file' }), el('p', { textContent: 'It holds everything, sounds included. Open it in Scrap 16 on any device to carry on.' }), navigator.canShare?.({ files: [f] }) ? big('Save or share', 'Send it to your phone, Files or a friend', () => navigator.share({ files: [f] }).catch(() => { }), true) : '', el('a', { className: 'big', href: url, download: f.name }, el('b', { textContent: 'Download' }), `${f.name}, ${(f.size / 1e6).toFixed(1)} MB`)); }
async function importSong(f) { try { toast('Opening…'); const { song, smp } = await unpack(f); endCoach(); await saveNow(); for (const [id, s] of Object.entries(smp)) { N.addSample(id, s); develop(s); await db.putSample(id, s); } await setSong(song); go('song', 0); save(); toast(`${song.name} is open`); } catch (e) { toast(e.message?.startsWith('This is not') ? e.message : 'That song file is damaged.'); return false; } }

/* ---------- a Mac as the keyboard ---------- */
let link = null, linkMsg = 'Starting…', linked = false, linkErr = 0;
async function startLink() {
  if (link) return; link = 'starting'; localStorage.link = 1;
  try {
    const { host } = await import('./link.js');
    const h = await host({ onKey: k => k.down ? keyDown(k.code, k.shift) : keyUp(k.code), onTap, onFile: async (b, name) => { const r = await takeFile(b, name); if (r !== false && !/\.json$/i.test(name) && U.tape && !E.playing && !U.live) startCut({ from: U.tape.start, loop: false }); return r; }, // let them hear what arrived
      onStatus: s => { const was = linked; linked = s.state === 'connected'; linkMsg = s.message; if (linked && !was) { lastState = ''; log('linked'); toast('Your computer is connected'); if ($('#linkcode')) shut(); } if (!linked && was) toast('Your computer disconnected'); const c = $('#linkcode'), m = $('#linkmsg'); if (c) c.textContent = s.code; if (m) m.textContent = linkMsg; }, allow: name => new Promise(ok => { let yes = false; sheet(el('h2', { textContent: 'Let this computer play?' }), el('p', { textContent: `${name} typed your code. It will be able to play sounds and send you files.` }), big('Allow', 'Remembered for next time', () => { yes = true; shut(); }, true), big('No', '', () => shut())); $('#sheet').onclose = () => { $('#sheet').onclose = null; ok(yes); }; }) });
    if (link === 'starting') link = h; else h.close();
  } catch { link = null; linkMsg = 'Cannot connect. Check your internet, then turn it off and try again.'; const m = $('#linkmsg'); if (m) m.textContent = linkMsg; }
}
function stopLink() { link?.close?.(); link = null; linked = false; delete localStorage.link; }
function linkSheet() {
  sheet(el('h2', { textContent: 'Play from your Mac' }), el('p', { textContent: 'Your Mac keyboard becomes the instrument. It can also record a song playing on your Mac, from YouTube or the Spotify app, and send it here.' }), el('p', { textContent: 'On your Mac, open' }), el('p', { className: 'addr', textContent: new URL('keys.html', location.href).href.replace(/^https?:\/\//, '') }), el('p', { textContent: 'and type' }), el('p', { id: 'linkcode', className: 'code', textContent: link?.code || '······' }), el('p', { id: 'linkmsg', textContent: linkMsg }), big('Turn off', 'Stop listening for a computer', () => { stopLink(); shut(); }));
  startLink();
}
// The lesson as computer keys: the line under the coach, and what the Mac page lights up.
const CAP = { ...Object.fromEntries(ROWS.flat().map(([c, l]) => [c, l])), Space: 'Space', Enter: 'Return', ShiftLeft: 'Shift', Backspace: '⌫' };
const codesOf = k => Object.keys(MAP).filter(c => MAP[c][k] != null).sort((a, b) => MAP[a][k] - MAP[b][k]), PADKEYS = codesOf('pad'), NOTEKEYS = codesOf('note');
let lessonKeys = { keys: [], say: '' }, typed = false; // typed: a real keyboard was used on this device
function glowKeys() {
  const lit = [...document.querySelectorAll('.hl')], out = [];
  const mode = lit.find(n => n.dataset.mode && n.dataset.mode !== U.mode); // get there first, then the rest
  if (mode) return [(MODES.indexOf(mode.dataset.mode) - MODES.indexOf(U.mode) + 6) % 6 > 3 ? 'BracketLeft' : 'BracketRight'];
  if (lit.some(n => n.parentNode.id === 'tabs' && !n.classList.contains('on'))) return ['KeyT'];
  const empty = U.mode === 'steps' && lit.some(n => n.dataset.pad && !n.classList.contains('fill')); // a second press would take a step out again
  const knobsLit = lit.filter(n => n.dataset.knob), far = knobsLit.some(n => +n.dataset.knob === knobAt) ? null : knobsLit.find(n => !seen.has('knob:' + page().k[n.dataset.knob])) || knobsLit[0]; // on the way to a knob: aim for one not turned yet
  for (const n of lit) {
    const d = n.dataset;
    if (d.mode) { if (!lit.some(x => x.parentNode.id === 'soft')) out.push('KeyT'); }
    else if (d.pad) { if (!(empty && n.classList.contains('fill'))) out.push(PADKEYS[d.pad]); }
    else if (d.track) { if (+d.track !== U.trk) out.unshift('Digit' + (5 + +d.track)); }
    else if (d.knob) { if (far && n !== far) continue; const by = (d.knob - knobAt + 4) % 4; out.push(...by ? [by === 3 ? 'ArrowLeft' : 'ArrowRight'] : ['ArrowUp', 'ArrowDown']); }
    else if (n.id === 'pads') out.push(...PADKEYS, ...type() === 'synth' && right === U.trk ? NOTEKEYS : []);
    else if (n.id === 'play') { if (!E.playing || lit.length === 1) out.push('Space'); }
    else if (n.id === 'rec') { if (!E.rec || lit.length === 1) out.push('Enter'); }
    else if (n.id === 'undo') out.push('Backspace');
    else if (n.id === 'prev') out.push('Backslash');
    else if (n.id === 'next') out.push('Quote');
  }
  return out;
}
function words(keys) {
  let rest = keys.filter(c => c !== 'ShiftLeft'); const groups = [];
  for (const [all, word] of [[PADKEYS, 'the white keys'], [NOTEKEYS, 'the yellow keys']]) if (all.every(c => rest.includes(c))) { groups.push(word); rest = rest.filter(c => !all.includes(c)); }
  const say = [rest.map(c => CAP[c]).filter(Boolean).join(' '), ...groups].filter(Boolean).join(' and ');
  return keys.includes('ShiftLeft') ? 'Shift' + (say && ' + ' + say) : say;
}
function keysLine() {
  const s = coach?.l.steps[coach.i], keys = s ? [...new Set(s.keys || glowKeys())] : [], say = words(keys), line = $('#coachkeys');
  lessonKeys = { keys, say, l: coach?.l, i: coach?.i };
  line.hidden = !(linked || typed && say); // while linked the line keeps its place, so nothing jumps
  line.textContent = say && (linked ? 'On the Mac: ' : 'Keys: ') + say;
}
// What the Mac may press: the small buttons on screen, but nothing that opens the microphone, the camera, screen capture or the file picker.
const NOTAP = /^(open|mic|video|sing|flip|frommac|back|tab|mac)$/;
const softShown = () => [...document.querySelectorAll($('#load').hidden ? '#soft button' : '#load button')].filter(b => b.id);
let starting = false;
async function onTap(id) {
  if (id.startsWith('learn:')) { const l = LESSONS.find(l => l.id === id.slice(6)); if (!l || starting || U.live) return; starting = true; if ($('#sheet').open) shut(); try { await startLesson(l); } finally { starting = false; } return; }
  if ($('#sheet').open) return;
  if (/^coach(auto|skip|x)$/.test(id)) { const b = $('#' + id); if (coach && !b.hidden) b.click(); return; }
  softShown().find(b => b.id === id && !NOTAP.test(id))?.click();
}
// The lesson exactly as the coach shows it, so both screens always match.
function lessonNow() {
  if (!coach) return null; const auto = $('#coachauto'), now = lessonKeys.l === coach.l && lessonKeys.i === coach.i && !coach.won;
  return { name: coach.l.name, t: $('#coachtext').innerText, n: $('#coachn').textContent, auto: auto.hidden ? '' : auto.textContent, go: auto.classList.contains('hl'), skip: $('#coachskip').textContent, won: !!coach.won, keys: now ? lessonKeys.keys : [], say: now ? lessonKeys.say : '', load: softShown().some(b => /^(tab|mac|frommac|mic|open|video)$/.test(b.id) && b.classList.contains('hl')) };
}
let lastState = ''; function tellMac() {
  const name = b => (b.getAttribute('aria-label') || '').replace(', empty', '').replace(', on', ''), s = { mode: U.mode, page: page().name, track: U.trk, tracks: TRACKS.map(t => t.name), pads: pads.map(name), notes: Array.from({ length: 15 }, (_, i) => chordName(N.notesOf(right, i))), fx: FX, knobs: page().k.map(id => { const r = readKnob(id); return { l: PARAM[id].l, s: r.s, v: clamp(r.v || 0, 0, 1) }; }), knob: knobAt, playing: E.playing || !!cut, rec: E.rec, count: !!E.count, song: S.name, bpm: S.bpm, lit: pads.flatMap((b, i) => ['down', 'flash', 'fill', 'now'].some(c => b.classList.contains(c)) ? [i] : []), lesson: lessonNow(), buttons: $('#sheet').open ? [] : softShown().filter(b => !NOTAP.test(b.id)).map(b => ({ id: b.id, l: b.textContent, on: b.classList.contains('on'), hl: b.classList.contains('hl') })), name: $('#soft .name')?.textContent || '', sheet: $('#sheet').open ? $('#sheetbody h2')?.textContent || '' : '', hand: { track: TRACKS[right].name, oct: PARAM.oct.f(S.tracks[right].patch.oct) } }, j = JSON.stringify(s);
  if (j !== lastState) { lastState = j; link.send(s); }
}

/* ---------- menu, songs, lessons ---------- */
const sheet = (...kids) => { $('#sheetbody').replaceChildren(...kids); if (!$('#sheet').open) $('#sheet').showModal(); $('#sheet').scrollTop = 0; }, shut = () => $('#sheet').close();
$('#sheet').onclick = e => { if (e.target === $('#sheet')) shut(); };
const big = (title, sub, fn, hot) => el('button', { className: 'big' + (hot ? ' hot' : ''), onclick: fn }, el('b', { textContent: title }), sub);
$('#menu').onclick = async () => {
  await saveNow(); const list = await db.songs().catch(() => []), name = el('input', { value: S.name, maxLength: 40, onchange: () => { S.name = name.value.trim() || 'Untitled'; S.mine = 1; renderTabs(); saveNow(); } }); name.ariaLabel = 'Song name';
  sheet(el('h2', { textContent: 'This song' }), name, el('div', { className: 'two' }, big('New song', 'Start empty', async () => { shut(); endCoach(); await setSong(N.newSong()); save(); }), big('Demo', 'A finished track to take apart', async () => { shut(); endCoach(); await demo(); })),
    big('Mac keyboard', linked ? 'Connected' : 'Play this from your computer, and send it songs', linkSheet), el('div', { className: 'two' }, big('Save as a file', 'Move it to another device', exportSong), big('Open a file', 'A song file or any sound', () => { shut(); file.click(); })),
    el('h2', { textContent: 'Saved on this device' }), ...list.filter(s => s.name).map(s => el('div', { className: 'songrow' }, big(s.name, new Date(s.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), async () => { shut(); endCoach(); await setSong(JSON.parse(s.json)); save(); }), JSON.parse(s.json).id === S.id ? '' : el('button', { className: 'flat', textContent: 'Delete', onclick: async e => { if (e.target.dataset.sure) { await db.del('song:' + JSON.parse(s.json).id); e.target.parentNode.remove(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Sure?'; } } }))),
    el('p', { textContent: 'Songs save by themselves, on this phone only. To keep it like an app, use Share, then Add to Home Screen.' }));
};
$('#learn').onclick = () => {
  const done = new Set(JSON.parse(localStorage.done || '[]')), p = place(), half = LESSONS.find(l => l.id === p?.id), next = LESSONS.find(l => !l.sec && !done.has(l.id)), course = LESSONS.filter(l => !l.sec);
  const item = (l, hot) => big((l.sec ? '' : course.indexOf(l) + 1 + '. ') + l.name + (done.has(l.id) ? ' ✓' : ''), `${l.about} About ${l.mins} min.`, () => { shut(); startLesson(l); }, hot);
  const all = el('details', { open: !next }, el('summary', { textContent: `All ${course.length} short lessons` }), ...course.map(l => item(l))); // folded, so the songs are in sight
  sheet(half ? big('Carry on: ' + half.name, `Step ${p.i + 1} of ${half.steps.length}`, () => { shut(); resume(); }, true) : '', el('h2', { textContent: 'Start from zero' }), el('p', { textContent: 'Short lessons, one part of the machine at a time. You do not need to know anything about music.' }), next && next !== half ? item(next, !half) : '', all, el('h2', { textContent: 'Make a song' }), el('p', { textContent: 'Longer. They come in parts. Stop whenever you like and carry on later.' }), ...LESSONS.filter(l => l.sec).map(l => item(l)), el('a', { className: 'big', href: 'guide.html' }, el('b', { textContent: 'The written guide' }), 'How songs work, what every part does, and the Abyss recipe on one page'));
};
async function demo() { toast('Building the demo…'); await new Promise(r => setTimeout(r, 30)); const p = await practiceTape(), n = Math.round(4 * 240 / TAPE_BPM * p.sr), ch = D.processCut(p.ch.map(c => c.subarray(0, n)), p.sr, { secs: 4 * 240 / 84, mode: 'Stretch' }), smp = { name: 'Practice tape', sr: p.sr, ch, fitBpm: 84 }, song = Object.assign(demoSong('demo'), { demo: 1 }); S.bpm = 84; N.addSample('demo', smp); await db.putSample('demo', smp).catch(() => { }); await setSong(song); E.pat = 1; save(); render(); }

let coach = null;
const api = {
  record, sing: () => record('sing'), drop, repeatBar, timeline: () => openTimeline(true), openTimeline, importSong, exportSong, keyDown, keyUp, nameIt, get bent() { return U.bent; }, get wide() { return wide.matches; }, get link() { return link; }, get linked() { return linked; }, startLink,
  get coach() { return coach; }, get S() { return S; }, get E() { return E; }, get tape() { return U.tape; }, get mode() { return U.mode; }, get page() { return U.page[pageKey()]; }, get trackNow() { return U.trk; }, get selected() { return sel(); }, seen, setPatch, cutplay, whole: () => whole(), send, matchkey, practice, copy, add, clear, songOn, demo,
  has: (t, p, steps) => steps.every(s => pat().ev[t].some(e => e.p === p && e.s === s)), put: (t, p, steps, v = .85, l = 1) => { snap(); const list = pat().ev[t]; row(p, steps, v, l).forEach(e => { if (!list.some(x => x.p === p && x.s === e.s)) list.push(e); }); render(); },
  go: (m, p) => { if (m !== U.mode || p != null) go(m, p ?? U.page[m] ?? 0); }, track: i => { if (U.trk !== i) setTrack(i); }, sel: p => { U.sel[U.trk] = p; U.step = null; render(); }, play: () => { if (!E.playing) toggle(); }, rec: v => { E.rec = v; renderPlay(); }, tap: p => { log('pad:' + p); N.note(U.trk, padToP(p), .8, undefined, .25); }, apply: () => { N.applyAll(); render(); },
  fresh: async o => { await saveNow(); stopCut(); U.tape = null; U.browse = false; U.page = Object.fromEntries(Object.keys(U.page).map(k => [k, 0])); U.mode = 'sound'; await setSong(N.newSong(o)); save(); }, fill: list => { pat().ev[0] = list; render(); },
  press: id => { const b = document.getElementById(id); if (b?.getClientRects().length) b.click(); }, turn: (k, p) => { U.page[k] = p; if (k === pageKey()) render(); }, stop: () => { if (E.playing) toggle(); }, linkSheet, practiceVoice: () => practiceVoice(),
  bars: n => { const pt = pat(), was = pt.bars; if (n === was) return; snap(); pt.bars = n; repeatTo(pt, was, n); U.bar = Math.min(U.bar, n - 1); if (E.step >= n * 16) E.step %= n * 16; render(); }, arrange: list => { snap(); S.song = list.map(p => N.section(p)); E.songPos = E.from = 0; render(); },
  breaths: (a, b) => { const t = U.tape, lo = Math.min(a, t.buf.duration), hi = Math.min(b, t.buf.duration); return D.findBreaths(monoOf(t, lo, hi), t.buf.sampleRate, t.bpm).map(q => ({ rise: q.rise, from: q.from + lo, to: q.to + lo })); },
  load: () => { go('tape', 0); U.browse = true; render(); }, name: (t, p) => TRACKS[t].type === 'synth' ? chordName(N.notesOf(t, p)) : D.DRUMS[p], home: () => !!$('#pads .home.sel'), get block() { return tl?.sel; },
};
// Where you are in a lesson, so a reload or an iPhone throwing the page away does not lose it.
const place = () => JSON.parse(localStorage.place || 'null');
async function mark() { const c = coach, i = c.i; await saveNow(); if (coach === c && c.i === i) localStorage.place = JSON.stringify({ id: c.l.id, i, song: S.id, on: 1, tape: !!U.tape, ui: { mode: U.mode, page: U.page, trk: U.trk, sel: U.sel, pat: E.pat, songOn: E.songOn, tl: tlRoot.classList.contains('open') } }); }
const run = (l, i) => { coach = { l, i }; $('#coach').hidden = false; $('#top').hidden = true; nextStep(); coach.t = setInterval(checkStep, 180); };
async function startLesson(l) { endCoach(); await saveNow(); await l.begin(api); run(l, -1); }
async function resume() {
  const p = place(), l = LESSONS.find(x => x.id === p?.id); if (!l) return; endCoach(); await saveNow();
  if (S.id !== p.song) { const sv = await db.get('song:' + p.song).catch(() => null); if (!sv) return startLesson(l); stopCut(); U.tape = null; await setSong(JSON.parse(sv.json)); save(); }
  if (p.tape && !U.tape) await restoreTape(true);
  const u = p.ui; U.browse = false; Object.assign(U.page, u.page); Object.assign(U, { mode: u.mode, trk: u.trk, sel: u.sel, step: null, bar: 0 }); E.pat = u.pat; E.songOn = u.songOn && S.song.length > 0; N.applyAll(); render(); if (u.mode === 'tape' && u.page.tape > 2 && U.tape) bentSoon();
  run(l, Math.min(p.i, l.steps.length - 1) - 1); if (u.tl) { tlRoot.classList.add('open'); placeTimeline(); tl.render(); }
}
function nextStep() {
  if (!coach) return; const { l } = coach; let s; do s = l.steps[++coach.i]; while (s?.when && !s.when(api)); coach.won = false; seen.clear(); $('#coach').classList.remove('ok');
  if (!s) { const done = new Set(JSON.parse(localStorage.done || '[]')).add(l.id); localStorage.done = JSON.stringify([...done]); delete localStorage.place; clearInterval(coach.t); light(); const nx = LESSONS[LESSONS.indexOf(l) + 1]; $('#coachtext').textContent = `That is “${l.name}” done. ${l.got}` + (S.demo || hollow() ? '' : ` It is saved in Menu as “${S.name}”.`); $('#hint').classList.remove('on'); $('#coachn').textContent = ''; $('#coachauto').hidden = true; $('#coachskip').textContent = nx ? 'Next: ' + nx.name : 'Finish'; $('#coachskip').onclick = () => nx ? startLesson(nx) : endCoach(); return; }
  $('#hint').classList.remove('on'); s.need?.(api); if (!s.tl) tlRoot.classList.remove('open'); const parts = l.steps.filter(x => x.part);
  $('#coachtext').replaceChildren(...(s.part ? [el('b', { textContent: `Part ${parts.indexOf(s) + 1} of ${parts.length}: ${s.part} ` })] : []), typeof s.t === 'function' ? s.t(api) : s.t); $('#coachn').textContent = `${coach.i + 1} of ${l.steps.length}`; $('#coachauto').hidden = !s.auto; $('#coachauto').textContent = s.btn || 'Do it for me'; $('#coachskip').textContent = 'Skip'; $('#coachskip').onclick = nextStep; $('#coachauto').onclick = async () => { await s.auto(api); render(); }; placeTimeline(); fit(); mark();
}
const light = (q, hot) => { if (tl) tl.hot = hot; const on = new Set(q ? document.querySelectorAll(q) : []); document.querySelectorAll('.hl').forEach(n => on.has(n) || n.classList.remove('hl')); on.forEach(n => n.classList.add('hl')); };
const aim = s => typeof s.at === 'function' ? s.at(api) : s.at; // what a step points at may change while you do it
// Won, but it only moves on once nobody is touching anything, so the end of a turn never lands on the next screen.
const hands = new Set(); let letGo = 0;
addEventListener('pointerdown', e => { if (e.isPrimary) hands.clear(); hands.add(e.pointerId); }, true); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { hands.delete(e.pointerId); letGo = performance.now(); }, true);
function checkStep() {
  const s = coach?.l.steps[coach.i]; if (!s || coach.won) return; light(aim(s), s.hot?.(api)); keysLine(); if (!s.ok(api)) return;
  const c = coach, i = c.i, t = performance.now(), on = () => { if (coach !== c || c.i !== i) return; /* skipped or left meanwhile */ const n = performance.now(); (hands.size || keysDown.size || n - letGo < 700) && n - t < 15000 ? setTimeout(on, 120) : nextStep(); };
  c.won = true; light(); $('#coach').classList.add('ok'); setTimeout(on, 750);
}
function endCoach() { if (!coach) return; const p = place(); if (p) localStorage.place = JSON.stringify({ ...p, on: 0 }); clearInterval(coach.t); coach = null; light(); $('#coach').hidden = true; $('#top').hidden = false; placeTimeline(); }
$('#coachx').onclick = endCoach;

/* ---------- the drawing loop ---------- */
const g = cv.getContext('2d'); let W = 0, H = 0;
function fit() { const r = devicePixelRatio || 1, b = $('#art').getBoundingClientRect(); W = b.width; H = b.height; cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0); }
new ResizeObserver(fit).observe($('#art'));
const tmp = new Float32Array(512);
// The screen stays on while something plays or records, a computer is linked or a lesson is open. After ten quiet minutes it may sleep.
let wake = null, waking = false; async function stayOn() {
  const want = !document.hidden && (E.playing || cut || U.live || (linked || coach) && performance.now() < awake + 6e5);
  if (!want) { wake?.release().catch(() => { }); wake = null; } else if (!waking && (!wake || wake.released)) { waking = true; try { wake = await navigator.wakeLock.request('screen'); } catch { wake = null; } waking = false; }
}
setInterval(stayOn, 4000); addEventListener('click', stayOn); // some browsers only agree right after a tap
// Nothing sounding and nobody touching it: draw a fifth as often, to save the battery.
let awake = 0, nap = 0; const stir = () => awake = performance.now() + 8000; for (const t of ['pointerdown', 'pointermove', 'keydown']) addEventListener(t, stir, { passive: true });
function frame() {
  requestAnimationFrame(frame); if (document.hidden || !E.playing && !cut && !U.live && !reel && performance.now() > awake && ++nap % 5) return; const n = E.ctx.currentTime; cutHead();
  while (E.queue.length && E.queue[0].t <= n || E.queue.length > 400) {
    const q = E.queue.shift();
    if (q.count != null) toast(q.count ? String(q.count) : 'Go');
    else if (q.step != null) { U.at = { sec: q.pos, step: q.step, t: q.t }; const moved = U.shown !== q.pat; U.shown = q.pat; U.pos = q.step; if (moved) { U.step = null; U.bar = Math.min(U.bar, S.patterns[q.pat].bars - 1); render(); } if (U.mode === 'steps') pads.forEach((b, i) => b.classList.toggle('now', U.bar * 16 + i === q.step)); else if (pads.nowOn) pads.forEach(b => b.classList.remove('now')); pads.nowOn = U.mode === 'steps'; }
    else { showFilm(q.i, q.p, q.t); } if (q.i === U.trk && (U.mode === 'sound' || U.mode === 'mix' || U.mode === 'tape')) { const b = pads[pToPad(q.p)]; if (b) { b.classList.add('flash'); clearTimeout(b._f); b._f = setTimeout(() => b.classList.remove('flash'), 90); } }
  }
  E.ch.forEach((c, i) => { c.an.getFloatTimeDomainData(tmp); let m = 0; for (const v of tmp) m = Math.max(m, Math.abs(v)); U.meter[i] = Math.max(m, U.meter[i] * .9); tracks[i].firstElementChild.style.setProperty('--m', Math.min(1, U.meter[i] * 1.2).toFixed(2)); });
  g.clearRect(0, 0, W, H); ART[page().art](g, W, H, U); if (reel) film(stage.getContext('2d'), 720, 720, U); if (tlShown()) tl.frame();
  if (E.fin && n > E.fin + 2.5) { E.fin = null; bounce ? toggleBounce() : toggle(); } if (linked && ++ticks % 3 === 0) tellMac();
}
let ticks = 0;

/* ---------- the computer keyboard, plugged in here or arriving from a linked Mac ---------- */
let knobAt = 0, right = 2; const keysDown = new Map(); // right = the track your right hand plays
const MODES = ['tape', 'sound', 'steps', 'mix', 'fx', 'song'];
function keyDown(code, shift) {
  const m = Object.hasOwn(MAP, code) ? MAP[code] : null, turn = m?.act?.startsWith('turn'); if (!m || !E.ctx || !E.ch || (keysDown.has(code) && !turn)) return; stir(); wakeAudio(); log('key');
  let up = () => { };
  if (m.pad != null && shift) { const i = m.pad; log('fx:' + i); if (U.latch && U.fx.has(i)) { U.fx.delete(i); N.punch(i, false); } else { U.fx.add(i); N.punch(i, true); up = () => { if (!U.latch && U.fx.delete(i)) N.punch(i, false); renderPads(); }; } renderPads(); }
  else if (m.pad != null) { padDown(m.pad); up = () => padUp(m.pad); }
  else if (m.note != null) { const here = U.trk === right; log('hand', 'hand:' + m.note); if (here && m.note < 16) log('pad:' + pToPad(m.note)); const off = strike(right, m.note), b = here && U.mode === 'sound' && pads[pToPad(m.note)]; if (b) { U.sel[U.trk] = m.note; renderPads(); renderKnobs(); b.classList.add('down'); } up = () => { off?.(); b?.classList?.remove('down'); }; }
  else if (m.track != null) setTrack(m.track);
  else ({
    play: bigPlay, rec: () => setRec(!E.rec), undo, page: () => go(U.mode, (U.page[pageKey()] + 1) % PAGES[pageKey()].length), mute: () => { snap(); const x = S.tracks[U.trk].mix; x.mute = !x.mute; N.applyAll(); render(); toast(`${TRACKS[U.trk].name} ${x.mute ? 'muted' : 'back on'}`); },
    prev: () => softShown().find(b => b.id === 'prev')?.click(), next: () => softShown().find(b => b.id === 'next')?.click(),
    swap: () => { log('swap'); right = 3 - right; toast(`Right hand plays ${TRACKS[right].name}`); }, latch: () => { U.latch = !U.latch; if (!U.latch) { U.fx.forEach(i => N.punch(i, false)); U.fx.clear(); } toast(U.latch ? 'Effects stay on until you press them again' : 'Effects off'); render(); },
    'mode-': () => go(cycle(MODES, U.mode, -1)), 'mode+': () => go(cycle(MODES, U.mode, 1)), 'knob-': () => pickKnob(knobAt + 3), 'knob+': () => pickKnob(knobAt + 1), 'turn+': () => turnKnob('ArrowUp'), 'turn-': () => turnKnob('ArrowDown'), 'oct-': () => hop(-1), 'oct+': () => hop(1),
  })[m.act]?.();
  keysDown.set(code, up);
}
function keyUp(code) { const up = keysDown.get(code); keysDown.delete(code); up?.(); }
const pickKnob = i => { knobAt = i % 4; knobs.forEach((k, j) => k.n.classList.toggle('pick', j === knobAt)); hint(page().k[knobAt]); }, turnKnob = key => { pickKnob(knobAt); knobs[knobAt].n.onkeydown({ key, preventDefault() { } }); }, hop = d => { snap(); const p = S.tracks[right].patch; p.oct = clamp(p.oct + d, -2, 2); toast(`${TRACKS[right].name} octave ${PARAM.oct.f(p.oct)}`); render(); };
addEventListener('keydown', e => { if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === 'INPUT' || $('#sheet').open || !Object.hasOwn(MAP, e.code) || (e.target.tagName === 'BUTTON' && /Space|Enter/.test(e.code))) return; e.preventDefault(); typed = true; if (!e.repeat || /Arrow(Up|Down)/.test(e.code)) keyDown(e.code, e.shiftKey); });
addEventListener('keyup', e => keyUp(e.code)); addEventListener('blur', () => [...keysDown.keys()].forEach(keyUp));
addEventListener('click', e => { if (e.detail && /BUTTON|CANVAS/.test(document.activeElement?.tagName)) document.activeElement.blur(); }); // so Space always means play after a mouse click

/* ---------- switching on ---------- */
const wakeAudio = () => { if (E.ctx && E.ctx.state !== 'running') E.ctx.resume().catch(() => { }); };
for (const t of ['pointerup', 'touchend', 'click']) addEventListener(t, wakeAudio, { passive: true });
addEventListener('visibilitychange', () => { if (document.hidden) { if (E.ctx) saveNow(); } else wakeAudio(); });
$('#power').onclick = async () => {
  const b = $('#power'); b.onclick = null; b.lastElementChild.textContent = 'Warming up…';
  try {
    const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC({ latencyHint: 'interactive' }); ctx.resume(); await N.boot(ctx); mountTimeline(); if (localStorage.link) startLink(); const last = await db.get('last').catch(() => null), sv = last && await db.get('song:' + last).catch(() => null);
    if (sv) await setSong(JSON.parse(sv.json)); else await demo(); db.tidy().catch(() => { }); b.remove(); render(); fit(); requestAnimationFrame(frame); if (!sv) toast('Press play. Then tap Learn.'); else if (place()?.on && place().song === S.id) resume().catch(console.error);
  } catch (e) { console.error(e); b.lastElementChild.textContent = 'This browser could not start the sound engine. Update it and try again.'; }
};
if (location.hash === '#test') Object.assign(window, { U, S, E, N, D, api, LESSONS, startLesson, go, seen, SMP, loadTape, toggleBounce });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
