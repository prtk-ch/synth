// The Mac-to-phone link. host() runs on the phone, join() on the Mac (keys.html).
// PeerJS only introduces the two; keys, state and files then go straight over one ordered WebRTC data channel.
// Strings are JSON messages, ArrayBuffers are file chunks ([4 bytes chunk number][data]).
import { MAP } from './keys.js';

export const CODE_LEN = 6;
// What Chrome's "share your screen" window looks like and what to do in it. Shown before it opens, on keys.html and in the app.
export function shareHelp() {
  const d = document.createElement('div'); d.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:16px';
  const tab = (t, on) => `<span style="padding:3px 5px;border-bottom:2px solid ${on ? '#14201a' : 'transparent'};color:${on ? '#14201a' : '#7b867f'}">${t}</span>`;
  d.innerHTML = `<div aria-hidden="true" style="width:230px;flex:none;border:2px solid #14201a;border-radius:10px;padding:8px;background:#fff;color:#14201a;font:600 10px/1.3 Archivo,system-ui,sans-serif;text-align:center">
<div style="display:flex;justify-content:space-between;border-bottom:1px solid #ccd5cf">${tab('Chrome Tab')}${tab('Window')}${tab('Entire screen', true)}</div>
<div style="width:112px;height:68px;margin:10px auto;border:3px solid #4c82ff;border-radius:6px;padding:4px;background:#b3c4b9"><div style="height:8px;background:#f2f4ed;border-radius:2px"></div><div style="width:60%;height:28px;margin:8px auto 0;background:#f2f4ed;border-radius:3px"></div></div>
<div style="display:flex;align-items:center;justify-content:center;gap:6px;border:3px solid #ff5238;border-radius:99px;padding:5px 6px">Also share system audio<span style="width:26px;height:15px;border-radius:99px;background:#1a5fd0;position:relative;flex:none"><i style="position:absolute;right:2px;top:2px;width:11px;height:11px;border-radius:50%;background:#fff"></i></span></div>
<div style="text-align:right;margin-top:8px"><span style="background:#1a5fd0;color:#fff;border-radius:99px;padding:3px 12px">Share</span></div></div>
<ol style="list-style:none;padding:0;margin:0;flex:1 1 200px;font-weight:600;line-height:1.7"><li>1. Pick Entire screen.</li><li>2. Click the picture of your screen.</li><li>3. Turn on Also share system audio. It starts switched off.</li><li>4. Press Share.</li></ol><b style="flex:1 1 100%">It records every sound this computer makes. Pause other videos first, or they end up in your song.</b>`;
  return d;
}
export const noSound = (again, tab) => `Chrome shared the picture but not the sound. Press ${again} again and turn on "Also share system audio" before you press Share. No switch there? Play the song in a Chrome tab and press ${tab}.`;

const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no 0 O 1 I L
const MAX = 80 * 1024 * 1024, DATA = 65536 - 4, DEAD = 6000, PREFIX = 'scrap16-';

const load = k => { try { return localStorage.getItem(k); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, v); } catch { } };
const random = n => [...crypto.getRandomValues(new Uint32Array(n))].map(x => ABC[x % ABC.length]).join('');
const send = (c, m) => { if (c?.open) try { c.send(typeof m === 'string' || m instanceof ArrayBuffer ? m : JSON.stringify(m)); } catch { } };
const parse = (d, cap) => { if (typeof d !== 'string' || d.length > cap) return null; try { const m = JSON.parse(d); return m && typeof m === 'object' ? m : null; } catch { return null; } };

let lib;
const peerjs = () => lib ||= new Promise((ok, no) => {
  if (globalThis.Peer) return ok();
  const s = document.createElement('script'); s.src = new URL('../vendor/peerjs.min.js', import.meta.url); s.onload = ok; s.onerror = () => { lib = null; s.remove(); no(new Error('Could not start the connection. Check your internet')); }; document.head.append(s);
});

// run tick every second and whenever the page wakes up; returns the undo
function every(tick, bye) {
  const t = setInterval(tick, 1000), wake = () => { if (!document.hidden) tick(); };
  document.addEventListener('visibilitychange', wake); addEventListener('online', wake); addEventListener('pageshow', wake); addEventListener('pagehide', bye);
  return () => { clearInterval(t); document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake); removeEventListener('pageshow', wake); removeEventListener('pagehide', bye); };
}

/* ---------- the phone ---------- */
export async function host({ onKey, onTap = () => { }, onFile, onStatus = () => { }, allow }) {
  await peerjs();
  let code = load('scrap16-code'), peer, mac = null, last = null, taken = 0, closed = false, beat = 0, ready;
  if (!new RegExp(`^[${ABC}]{${CODE_LEN}}$`).test(code)) save('scrap16-code', code = random(CODE_LEN));
  const first = new Promise(r => ready = r), links = new Set(), held = new Set(), asking = new Map();
  let ok; try { ok = JSON.parse(load('scrap16-ok')) || []; } catch { ok = []; }

  const status = (state, message) => onStatus({ state, message, code });
  const release = () => { for (const k of held) { held.delete(k); onKey({ code: k, down: false, shift: false }); } };
  const drop = l => {
    if (!links.delete(l)) return;
    l.c.close();
    if (mac === l) { mac = null; release(); status('lost', 'The computer disconnected'); }
  };
  const admit = l => {
    if (!links.has(l)) return;
    if (mac && mac !== l) { const old = mac; mac = null; release(); send(old.c, { t: 'bye' }); links.delete(old); setTimeout(() => old.c.close(), 500); }
    mac = l; send(l.c, { t: 'ok' }); if (last) send(l.c, last); status('connected', `${l.name} is playing`);
  };
  const refuse = l => { send(l.c, { t: 'no' }); setTimeout(() => drop(l), 500); };

  async function hello(l, m) {
    if (l.id || typeof m.id !== 'string' || m.id.length < 8 || m.id.length > 40) return;
    l.id = m.id; l.name = typeof m.name === 'string' && m.name.slice(0, 80) || 'A computer';
    if (ok.includes(l.id)) return admit(l);
    if (asking.size && !asking.has(l.id)) return refuse(l); // one question at a time
    send(l.c, { t: 'wait' });
    if (!asking.has(l.id)) asking.set(l.id, Promise.resolve().then(() => allow(l.name)).catch(() => false).then(yes => { asking.delete(l.id); if (yes === true) save('scrap16-ok', JSON.stringify(ok = [...ok, l.id].slice(-20))); return yes === true; }));
    (await asking.get(l.id)) ? admit(l) : refuse(l);
  }

  function receive(l, d) {
    l.seen = Date.now();
    const m = parse(d, 1000);
    if (l !== mac) { if (m?.t === 'hello') hello(l, m); return; } // until approved, nothing else counts
    if (d instanceof ArrayBuffer) return chunk(l, d);
    if (!m) return;
    if (m.t === 'ping') send(l.c, { t: 'pong', at: +m.at || 0 });
    else if (m.t === 'key') {
      if (typeof m.code !== 'string' || !(Object.hasOwn(MAP, m.code) || m.code === 'ShiftLeft' || m.code === 'ShiftRight')) return;
      const down = m.down === true;
      down ? held.add(m.code) : held.delete(m.code);
      onKey({ code: m.code, down, shift: m.shift === true });
    } else if (m.t === 'tap') {
      if (typeof m.id === 'string' && /^[a-z0-9:-]{1,24}$/.test(m.id)) onTap(m.id);
    } else if (m.t === 'file') {
      l.file = null;
      if (!Number.isInteger(m.id) || !Number.isInteger(m.size) || m.size < 1 || m.size > MAX || typeof m.name !== 'string') return send(l.c, { t: 'fail', id: m.id, why: 'The phone takes files up to 80 MB' });
      l.file = { id: m.id, size: m.size, name: m.name.slice(0, 80), type: /^(audio|video)\/[\w.+-]{1,40}$/.test(m.type) ? m.type : '', parts: [], got: 0 };
    }
  }

  function chunk(l, d) {
    const f = l.file; if (!f) return;
    if (d.byteLength <= 4 || d.byteLength > DATA + 4 || new DataView(d).getUint32(0) !== f.parts.length || f.got + d.byteLength - 4 > f.size) { l.file = null; return send(l.c, { t: 'fail', id: f.id, why: 'The file arrived scrambled' }); }
    f.parts.push(d.slice(4)); f.got += d.byteLength - 4;
    if (f.got < f.size) { if (f.parts.length % 8 === 0) send(l.c, { t: 'got', id: f.id, n: f.got }); return; }
    l.file = null;
    send(l.c, { t: 'ack', id: f.id });
    // the file arrived; say so again if the phone then cannot open it (onFile answers false)
    Promise.resolve(onFile(new Blob(f.parts, { type: f.type }), f.name)).then(r => r === false && send(l.c, { t: 'bad', name: f.name }));
  }

  function start() {
    const p = peer = new globalThis.Peer(PREFIX + code);
    p.on('open', () => { taken = 0; ready(); if (!mac) status('waiting', 'Waiting for your computer'); });
    p.on('connection', c => {
      if (c.serialization !== 'raw' || links.size >= 4) return c.close();
      const l = { c, id: '', seen: Date.now() + 9000 }; links.add(l); // extra time while the channel opens
      c.on('open', () => l.seen = Date.now()); c.on('data', d => receive(l, d)); c.on('close', () => drop(l)); c.on('error', () => drop(l));
    });
    p.on('error', e => {
      if (e.type === 'unavailable-id') { // often just our own reload still registered: try again before giving the code up
        if (++taken > 3) { taken = 0; save('scrap16-code', code = random(CODE_LEN)); status('waiting', 'New code'); }
        p.destroy();
      } else if (e.type !== 'peer-unavailable' && !mac) { status('error', 'Cannot connect. Check your internet.'); ready(); }
    });
  }

  const tick = () => {
    if (closed) return;
    if (!peer || peer.destroyed) start(); else if (peer.disconnected) peer.reconnect();
    const now = Date.now(), hb = ++beat % 2 === 0;
    for (const l of links) if (now - l.seen > DEAD) drop(l); else if (hb) send(l.c, { t: 'hb' });
  };
  start();
  const stop = every(tick, () => peer.destroy()); // frees the code right away on reload
  await first;
  return {
    get code() { return code; },
    send(obj) { last = JSON.stringify({ t: 'state', s: obj }); send(mac?.c, last); },
    close() { closed = true; stop(); [...links].forEach(drop); peer.destroy(); },
  };
}

/* ---------- the Mac ---------- */
export async function join(code, { onState = () => { }, onStatus = () => { }, onBad = () => { } } = {}) {
  await peerjs();
  code = String(code).toUpperCase();
  let id = load('scrap16-mac');
  if (!id || id.length < 8) save('scrap16-mac', id = random(24));
  const ua = navigator.userAgent, name = `${/Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : 'Safari'} on ${/Mac/.test(ua) ? 'a Mac' : 'a computer'}`;
  let peer, conn = null, live = false, stopped = false, nextTry = 0, seen = 0, rtt = null, beat = 0, job = null, jobs = 0, queue = Promise.resolve();

  const status = (state, message) => onStatus({ state, message, rtt });
  const drop = (state, message) => {
    const c = conn, was = live; conn = null; live = false; rtt = null; nextTry = Date.now() + 2000;
    c?.close();
    job?.fail('The connection dropped');
    if (state) status(state, message); else if (was) status('lost', 'Lost the phone. Trying again.');
  };
  const end = (state, message) => { stopped = true; drop(state, message); peer?.destroy(); };

  function receive(c, d) {
    if (c !== conn) return;
    seen = Date.now();
    const m = parse(d, 100000); if (!m) return;
    if (m.t === 'ok') { live = true; status('connected', 'Connected'); }
    else if (m.t === 'wait') status('waiting', 'Tap Allow on your phone');
    else if (m.t === 'no') end('denied', 'Your phone said no');
    else if (m.t === 'bye') end('replaced', 'Another computer took over');
    else if (m.t === 'pong') { rtt = Math.max(0, Math.round(performance.now() - m.at)); if (live) status('connected', 'Connected'); }
    else if (m.t === 'state' && m.s && typeof m.s === 'object') onState(m.s);
    else if (m.t === 'bad') onBad(String(m.name).slice(0, 80));
    else if (job && m.id === job.id) {
      if (m.t === 'got') job.progress(+m.n || 0);
      else if (m.t === 'ack') job.done();
      else if (m.t === 'fail') job.fail(String(m.why).slice(0, 80));
    }
  }

  function connect() {
    const c = conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'raw' });
    seen = Date.now() + 4000;
    c.on('open', () => { seen = Date.now(); send(c, { t: 'hello', id, name }); });
    c.on('data', d => receive(c, d));
    const gone = () => { if (c === conn) drop(); };
    c.on('close', gone); c.on('error', gone);
  }

  function start() {
    const p = peer = new globalThis.Peer();
    p.on('open', () => { if (!conn && !stopped) connect(); });
    p.on('error', e => {
      if (e.type === 'peer-unavailable') drop('error', 'Cannot find that phone. Check the code, and keep Scrap 16 open on your phone.');
      else if (!live) drop('error', 'Cannot connect. Check your internet.');
    });
  }

  const tick = () => {
    if (stopped) return;
    if (!peer || peer.destroyed) return start();
    if (peer.disconnected) return peer.reconnect();
    const now = Date.now();
    if (job && now - job.at > 20000) job.fail('The phone stopped answering');
    if (conn) {
      if (now - seen > DEAD) drop();
      else if (++beat % 2 === 0) send(conn, { t: 'ping', at: performance.now() });
    } else if (peer.open && now >= nextTry) connect();
  };
  status('connecting', 'Looking for your phone');
  start();
  const stop = every(tick, () => { conn?.close(); peer?.destroy(); });

  async function transfer(blob, fname, onProgress) {
    if (!live) throw new Error('Not connected to the phone');
    if (!blob.size || blob.size > MAX) throw new Error('The phone takes files up to 80 MB');
    const c = conn, dc = c.dataChannel, j = { id: ++jobs, at: Date.now() };
    const result = new Promise((ok, no) => {
      j.progress = n => { j.at = Date.now(); onProgress?.(Math.min(1, n / blob.size)); };
      j.done = () => { job = null; onProgress?.(1); ok(); };
      j.fail = why => { job = null; j.over = true; no(new Error(why)); };
    });
    result.catch(() => { });
    job = j;
    send(c, { t: 'file', id: j.id, name: String(fname).slice(0, 80), size: blob.size, type: blob.type });
    dc.bufferedAmountLowThreshold = 262144;
    for (let i = 0; i * DATA < blob.size && !j.over; i++) {
      const part = await blob.slice(i * DATA, (i + 1) * DATA).arrayBuffer(), out = new Uint8Array(part.byteLength + 4);
      new DataView(out.buffer).setUint32(0, i); out.set(new Uint8Array(part), 4);
      // wait on the channel's own event, not a timer: timers crawl in a background tab
      while (dc.bufferedAmount > 1 << 20 && !j.over) { await Promise.race([new Promise(r => dc.addEventListener('bufferedamountlow', r, { once: true })), result]); j.at = Date.now(); }
      if (!j.over) send(c, out.buffer);
    }
    return result;
  }

  return {
    key(k, down, shift = false) { if (live) send(conn, { t: 'key', code: k, down, shift }); },
    tap(id) { if (live) send(conn, { t: 'tap', id }); },
    file(blob, fname, onProgress) { const r = queue.then(() => transfer(blob, fname, onProgress)); queue = r.catch(() => { }); return r; },
    close() { stopped = true; stop(); drop(); peer?.destroy(); },
  };
}
