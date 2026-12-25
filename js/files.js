// A whole song in one file, sounds and pictures included, to move between devices or keep safe.
import { KITS, SCALES } from './dsp.js';
import { newSong, asSections, emptyPattern } from './engine.js';
const toUrl = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
const fromUrl = async u => { if (typeof u !== 'string' || !u.startsWith('data:')) throw new Error('bad file'); return (await fetch(u)).blob(); };
export const usedSamples = S => [...new Set(S.tracks.flatMap(t => t.pads || []).map(p => p?.smp).filter(Boolean))];
export async function pack(S, SMP) {
  const smp = {}; for (const id of usedSamples(S)) { const s = SMP.get(id); if (s) smp[id] = { name: s.name, sr: s.sr, fitBpm: s.fitBpm || null, ch: await Promise.all(s.ch.map(c => toUrl(new Blob([Int16Array.from(c, v => Math.max(-1, Math.min(1, v)) * 32767)])))), jp: s.jp ? await Promise.all(s.jp.map(toUrl)) : null }; }
  return new Blob([JSON.stringify({ scrap16: 1, song: S, smp })], { type: 'application/json' });
}
// Files come from outside, so check the shape and fall back to safe values.
export async function unpack(blob) {
  const d = JSON.parse(await blob.text()), o = d?.song, base = newSong(); if (d?.scrap16 !== 1 || o?.tracks?.length !== 5 || !Array.isArray(o.patterns)) throw new Error('This is not a Scrap 16 song.');
  const song = { ...base, ...o, id: base.id, name: String(o.name).slice(0, 40), bpm: Math.min(180, Math.max(50, +o.bpm || 84)), key: ((+o.key | 0) % 12 + 12) % 12, scale: Object.hasOwn(SCALES, o.scale) ? o.scale : 'Minor', master: { ...base.master, ...o.master } };
  song.tracks = base.tracks.map((t, i) => ({ ...t, ...o.tracks[i], mix: { ...t.mix, ...o.tracks[i]?.mix } })); if (!Object.hasOwn(KITS, song.tracks[0].kit)) song.tracks[0].kit = 'Eight-oh';
  song.patterns = Array.from({ length: 16 }, (_, i) => { const p = o.patterns[i]; return p && [1, 2, 4].includes(p.bars) && p.ev?.length === 5 && p.ev.every(Array.isArray) ? p : emptyPattern(); });
  song.song = asSections(Array.isArray(o.song) ? o.song : []).filter(s => song.patterns[s.p]);
  const smp = {}; for (const [id, s] of Object.entries(d.smp || {})) { if (!/^[\w-]{1,40}$/.test(id) || !(s.sr >= 8000 && s.sr <= 192000) || !s.ch?.length) continue; smp[id] = { name: String(s.name).slice(0, 80), sr: s.sr, fitBpm: +s.fitBpm || null, ch: await Promise.all(s.ch.slice(0, 2).map(async u => Float32Array.from(new Int16Array(await (await fromUrl(u)).arrayBuffer()), v => v / 32767))), jp: Array.isArray(s.jp) ? await Promise.all(s.jp.slice(0, 200).map(fromUrl)) : null }; }
  return { song, smp };
}
