// "What song is this?" AudD listens to a few seconds and answers with the song and where in it you are.
import { wav, mono, resample } from './dsp.js';
export const LISTEN = 9; // seconds sent
export async function whoIs(ch, sr, token = 'test') {
  const q = sr / 22050, small = resample([mono(ch).subarray(0, LISTEN * sr | 0)], q), f = new FormData();
  f.append('api_token', token); f.append('return', 'apple_music,spotify'); f.append('file', new Blob([wav(small, 22050)], { type: 'audio/wav' }), 'clip.wav');
  const r = await (await fetch('https://api.audd.io/', { method: 'POST', body: f, signal: AbortSignal.timeout(25000) })).json();
  if (r.status !== 'success') throw Object.assign(new Error(String(r.error?.error_message || 'No answer').slice(0, 160)), { code: r.error?.error_code });
  const s = r.result; if (!s) return null;
  const link = u => typeof u === 'string' && /^https:\/\//.test(u) ? u : null, [m, sec] = String(s.timecode || '').split(':').map(Number);
  // AudD answers with the moment the clip ended, so step back to where it began
  const at = Number.isFinite(m * 60 + sec) ? Math.max(0, m * 60 + sec - small[0].length / 22050) : null;
  return { title: String(s.title), artist: String(s.artist), album: String(s.album || ''), at, spotify: link(s.spotify?.external_urls?.spotify), apple: link(s.apple_music?.url), youtube: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${s.artist} ${s.title}`) };
}
