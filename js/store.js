// Songs and samples live in the browser's own database on this device. Nothing is uploaded.
let db; const open = () => db ||= new Promise((ok, no) => { const r = indexedDB.open('scrap16', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
export const get = k => run('readonly', s => s.get(k)), put = (k, v) => run('readwrite', s => s.put(v, k)), del = k => run('readwrite', s => s.delete(k)), keys = () => run('readonly', s => s.getAllKeys());
const i16 = c => Int16Array.from(c, v => Math.max(-1, Math.min(1, v)) * 32767), f32 = c => Float32Array.from(c, v => v / 32767);
export const putSample = (id, s) => put('smp:' + id, { name: s.name, sr: s.sr, fitBpm: s.fitBpm || null, jp: s.jp || null, ch: s.ch.map(i16) });
export const getSample = async id => { const s = await get('smp:' + id); return s && { ...s, ch: s.ch.map(f32) }; };
export const songs = async () => (await Promise.all((await keys()).filter(k => k.startsWith('song:')).map(get))).sort((a, b) => b.at - a.at);
export async function tidy() { const all = (await songs()).map(s => s.json).join(); for (const k of await keys()) if (k.startsWith('smp:') && !all.includes(`"${k.slice(4)}"`)) await del(k); }
