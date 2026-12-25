// Runs on the audio thread. "punch" = the hold-to-play effects. "tap" = records whatever passes through. "shimmer" = an octave up. "squash" = a hard compressor.
const REPEAT = { 0: 4, 1: 2, 2: 1, 3: .5, 4: 4 / 3 }; // loop length in 16th notes
class Punch extends AudioWorkletProcessor {
  constructor() {
    super();
    this.N = sampleRate * 12 | 0; this.b = [new Float32Array(this.N), new Float32Array(this.N)];
    this.on = new Set(); this.t0 = null; this.spb = sampleRate * .17; this.time = null; this.wet = 0;
    this.lp = 20000; this.hp = 15; this.z = [[0, 0, 0, 0], [0, 0, 0, 0]]; this.hold = [0, 0]; this.crush = 0; this.gate = 0; this.gain = 1;
    this.w = this.wTo = 1; this.side = [0, 0]; // width: how much of the left/right difference to keep
    this.later = []; // effects drawn on the timeline arrive early and wait here for their moment
    this.port.onmessage = ({ data: d }) => {
      if ('spb' in d) { this.spb = d.spb * sampleRate; this.t0 = d.t0 == null ? null : Math.round(d.t0 * sampleRate); return; }
      if ('width' in d) { this.wTo = d.width < .5 ? d.width * 2 : 1 + (d.width - .5) * 2.4; return; }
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
    const cl = co(this.lp), chh = co(this.hp), k = 1 - Math.exp(-2 * Math.PI * 150 / sampleRate), sd = this.side, outR = out[1] || out[0], doL = this.lp < 19000, doH = this.hp > 16;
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
      // width: split the difference at 150 Hz. The low part never gets wider, and leaves as the rest spreads.
      this.w += (this.wTo - this.w) * .001;
      const l = out[0][i], r = outR[i], m = (l + r) / 2, s = (l - r) / 2; let h = s - (sd[0] += (s - sd[0]) * k); h -= sd[1] += (h - sd[1]) * k;
      const side = h * this.w + (s - h) * Math.max(0, Math.min(this.w, 2 - this.w)); out[0][i] = m + side; outR[i] = m - side;
    }
    return true;
  }
}
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.on = false; this.n = 0; this.buf = null; this.port.onmessage = ({ data }) => { this.on = data; if (data) this.fresh(), this.first = true; else { if (this.n) this.send(); this.port.postMessage('end'); } }; }
  fresh() { this.buf = [new Float32Array(8192), new Float32Array(8192)]; this.n = 0; }
  send() { this.port.postMessage(this.buf.map(b => b.slice(0, this.n))); this.n = 0; }
  process([inp], [out]) {
    for (let c = 0; c < out.length; c++) if (inp[c] || inp[0]) out[c].set(inp[c] || inp[0]);
    if (this.on) { if (this.first) { this.first = false; this.port.postMessage({ at: currentTime }); } const L = inp[0], R = inp[1] || L; for (let c = 0; c < 2; c++) { const s = c ? R : L; if (s) this.buf[c].set(s, this.n); else this.buf[c].fill(0, this.n, this.n + 128); } this.n += 128; if (this.n >= 8192) this.send(); }
    return true;
  }
}
// A delay line read twice as fast as it is written sounds an octave up. Two read heads take turns, fading in and out.
class Shimmer extends AudioWorkletProcessor {
  constructor() { super(); this.W = sampleRate * .085 | 0; this.b = [new Float32Array(this.W + 2), new Float32Array(this.W + 2)]; this.n = 0; this.k = 0; }
  process([inp], [out]) {
    const W = this.W, N = W + 2;
    for (let i = 0; i < out[0].length; i++) {
      for (let c = 0; c < out.length; c++) this.b[c][this.n] = inp[c]?.[i] || 0;
      for (let h = 0; h < 2; h++) {
        const u = (this.k / W + h / 2) % 1, p = (this.n - (1 - u) * W - 1 + 2 * N) % N, a = p | 0, f = p - a, g = Math.sin(Math.PI * u) ** 2;
        for (let c = 0; c < out.length; c++) out[c][i] = (h ? out[c][i] : 0) + (this.b[c][a] * (1 - f) + this.b[c][(a + 1) % N] * f) * g;
      }
      for (const o of out) o[i] = Math.tanh(o[i]);
      this.n = (this.n + 1) % N; this.k = (this.k + 1) % W;
    }
    return true;
  }
}
// A compressor that judges everything against how loud the track has been, so it works on a quiet pad as on drums.
class Squash extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'amount', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }]; }
  constructor() { super(); this.avg = this.env = this.a = this.in = this.out = 0; this.alive = true; this.port.onmessage = () => this.alive = false; }
  process([inp], [out], { amount }) {
    const co = s => 1 - Math.exp(-1 / (sampleRate * s)), up = co(.02), down = co(1), rise = co(.00002), fall = co(.09 - .08 * amount[0]), ease = co(.02);
    for (let i = 0; i < out[0].length; i++) {
      this.a += (amount[0] - this.a) * ease; const s = this.a, l = inp[0]?.[i] || 0, r = inp[1]?.[i] ?? l, e = (l * l + r * r) / 2, pk = Math.max(Math.abs(l), Math.abs(r));
      this.avg += (e - this.avg) * (e > this.avg ? up : down); this.env += (pk - this.env) * (pk > this.env ? rise : fall);
      const rms = Math.sqrt(this.avg) + 1e-6, th = rms * (2.5 - 2.35 * s), g = this.env > th ? (th / this.env) ** s : 1;
      // make-up gain: what went in over what came out, so the loudness stays put
      this.in += (e - this.in) * down; this.out += (e * g * g - this.out) * down;
      const m = Math.min(6, Math.sqrt((this.in + 1e-12) / (this.out + 1e-12))) * (1 + .25 * s + .3 * s ** 4), top = Math.min(.95, rms * (9 - 7.85 * s));
      out[0][i] = top * Math.tanh(l * g * m / top); if (out[1]) out[1][i] = top * Math.tanh(r * g * m / top);
    }
    return this.alive;
  }
}
registerProcessor('squash', Squash); registerProcessor('shimmer', Shimmer); registerProcessor('punch', Punch); registerProcessor('tap', Tap);
