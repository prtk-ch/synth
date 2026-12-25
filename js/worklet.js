// Runs on the audio thread. "punch" = the hold-to-play effects. "tap" = records whatever passes through.
const REPEAT = { 0: 4, 1: 2, 2: 1, 3: .5, 4: 4 / 3 }; // loop length in 16th notes
class Punch extends AudioWorkletProcessor {
  constructor() {
    super();
    this.N = sampleRate * 12 | 0; this.b = [new Float32Array(this.N), new Float32Array(this.N)];
    this.on = new Set(); this.t0 = null; this.spb = sampleRate * .17; this.time = null; this.wet = 0;
    this.lp = 20000; this.hp = 15; this.z = [[0, 0, 0, 0], [0, 0, 0, 0]]; this.hold = [0, 0]; this.crush = 0; this.gate = 0; this.gain = 1;
    this.later = []; // effects drawn on the timeline arrive early and wait here for their moment
    this.port.onmessage = ({ data: d }) => {
      if ('spb' in d) { this.spb = d.spb * sampleRate; this.t0 = d.t0 == null ? null : Math.round(d.t0 * sampleRate); return; }
      if (d.clear) { this.later.filter(x => !x.on).forEach(x => this.set(x)); this.later = []; return; }
      if (d.at * sampleRate > currentFrame) this.later.push(d); else this.set(d);
    };
  }
  set(d) {
      if (d.on) this.on.add(d.fx); else this.on.delete(d.fx);
      if (d.fx <= 7) {
        const last = [...this.on].filter(f => f <= 7).pop();
        if (last === undefined) { if (this.time) this.time.off = 1; } else if (!this.time || this.time.off || this.time.fx !== last) this.time = this.start(last);
      }
  }
  start(fx) {
    const n = currentFrame, t = { fx, n, pos: n, rate: 1 };
    if (fx in REPEAT) { t.len = Math.max(64, Math.round(this.spb * REPEAT[fx])); if (this.t0 != null) t.n = this.t0 + Math.floor((n - this.t0) / t.len) * t.len; }
    if (fx === 5) t.len = Math.min(this.N / 2, Math.round(this.spb * 8));
    return t;
  }
  read(c, p) { const a = Math.floor(p), f = p - a, N = this.N, b = this.b[c]; return b[((a % N) + N) % N] * (1 - f) + b[((a + 1) % N + N) % N] * f; }
  process([inp], [out]) {
    if (this.later.length) this.later = this.later.filter(d => d.at * sampleRate > currentFrame || this.set(d));
    const L = inp[0], R = inp[1] || inp[0], n0 = currentFrame, on = this.on, N = this.N, len = out[0].length;
    const lpT = on.has(8) ? 320 : on.has(9) ? 2400 : 20000, hpT = on.has(10) ? 1800 : on.has(9) ? 550 : 15;
    this.lp *= (lpT / this.lp) ** .05; this.hp *= (hpT / this.hp) ** .05;
    const co = f => { const g = Math.tan(Math.PI * Math.min(f, sampleRate * .45) / sampleRate), a1 = 1 / (1 + g * (g + 1.1)); return [g, a1, g * a1, g * g * a1]; };
    const cl = co(this.lp), chh = co(this.hp), doL = this.lp < 19000, doH = this.hp > 16;
    for (let i = 0; i < len; i++) {
      const n = n0 + i, t = this.time; this.b[0][n % N] = L ? L[i] : 0; this.b[1][n % N] = R ? R[i] : 0;
      let p = n, g = 1;
      if (t) {
        const e = n - t.n;
        if (t.fx in REPEAT) { if (e >= t.len) { const k = e % t.len; p = t.n + k; g = Math.min(1, k / 48, (t.len - k) / 48); } }
        else if (t.fx === 5) { const k = e % t.len; p = t.n - k; g = Math.min(1, k / 48, (t.len - k) / 48); }
        else if (t.fx === 6) { t.rate = Math.max(0, 1 - e / (this.spb * 6)); t.pos += t.rate; p = t.pos; g = Math.min(1, t.rate * 6); }
        else { t.pos += .5; if (n - t.pos > N - 4096) t.pos = n; p = t.pos; }
        this.wet += ((t.off ? 0 : 1) - this.wet) * .006;
        if (t.off && this.wet < .002) { this.time = null; this.wet = 0; }
      }
      this.crush += ((on.has(11) ? 1 : 0) - this.crush) * .002;
      const gt = on.has(12) && Math.floor((n - (this.t0 || 0)) / this.spb * 2) % 2 ? 0 : 1; this.gate += (gt - this.gate) * .01;
      this.gain += ((on.has(15) ? 0 : 1) - this.gain) * .004;
      for (let c = 0; c < 2; c++) {
        let x = this.b[c][n % N]; if (t) x += (this.read(c, p) * g - x) * this.wet;
        if (this.crush > .001) { if (n % 9 === 0) this.hold[c] = Math.round(x * 12) / 12; x += (this.hold[c] - x) * this.crush; }
        const z = this.z[c];
        if (doL) { const v3 = x - z[1], v1 = cl[1] * z[0] + cl[2] * v3, v2 = z[1] + cl[2] * z[0] + cl[3] * v3; z[0] = 2 * v1 - z[0]; z[1] = 2 * v2 - z[1]; x = v2; }
        if (doH) { const v3 = x - z[3], v1 = chh[1] * z[2] + chh[2] * v3, v2 = z[3] + chh[2] * z[2] + chh[3] * v3; z[2] = 2 * v1 - z[2]; z[3] = 2 * v2 - z[3]; x = x - 1.1 * v1 - v2; }
        (out[c] || out[0])[i] = x * this.gate * this.gain;
      }
    }
    return true;
  }
}
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.on = false; this.n = 0; this.buf = null; this.port.onmessage = ({ data }) => { this.on = data; if (data) this.fresh(); else { if (this.n) this.send(); this.port.postMessage('end'); } }; }
  fresh() { this.buf = [new Float32Array(8192), new Float32Array(8192)]; this.n = 0; }
  send() { this.port.postMessage(this.buf.map(b => b.slice(0, this.n))); this.n = 0; }
  process([inp], [out]) {
    for (let c = 0; c < out.length; c++) if (inp[c] || inp[0]) out[c].set(inp[c] || inp[0]);
    if (this.on) { const L = inp[0], R = inp[1] || L; for (let c = 0; c < 2; c++) { const s = c ? R : L; if (s) this.buf[c].set(s, this.n); else this.buf[c].fill(0, this.n, this.n + 128); } this.n += 128; if (this.n >= 8192) this.send(); }
    return true;
  }
}
registerProcessor('punch', Punch); registerProcessor('tap', Tap);
