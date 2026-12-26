// The coach. Each step: t = what to do and why, at = what to point at, ok = how it knows you did it, auto = "Do it for me", need = get the right screen up.
// Also: part (name of a part), when (skip if false), btn (label of the auto button), tl (a timeline step), keys (lit on a linked Mac).
// hot = [block, lane] to light up inside the timeline picture (lane -1 is the block's name).
// api: S, E, tape, seen (Set of things you did since the step began), put(track, row, steps, loud, len), press(button id), and friends. sec 0 = course, sec 1 = songs.
import { row } from './demo.js';
import { MAP } from './keys.js';

/* ---------- pointing ---------- */
const q = s => document.querySelector(s), btn = m => `[data-mode=${m}]`, trk = i => `[data-track="${i}"]`, pad = n => `[data-pad="${n - 1}"]`, knob = i => `[data-knob="${i - 1}"]`, tabs = i => `#tabs button:nth-child(${i + 1})`;
const val = (x, a) => typeof x === 'function' ? x(a) : x, join = l => l.filter(Boolean).join();
const on = (m, pg, ...x) => a => a.mode !== m ? btn(m) : pg != null && a.page !== pg ? tabs(pg) : join(x.map(y => val(y, a))); // mode button, then page tab, then the thing
const tr = (i, x) => a => a.trackNow !== i ? trk(i) : val(x, a);
const picked = s => q(`#pads [data-pad="${s % 16}"].sel`), rows = (a, want) => a.selected === want ? '' : a.selected < want ? '#next' : '#prev';
const recording = what => a => !a.E.rec ? '#rec' : !a.E.playing ? '#play' : val(what, a);
const LOAD = '#tab,#mac,#frommac,#mic,#open,#practice', KEYS = Object.keys(MAP), PADKEYS = KEYS.slice(0, 16), NOTEKEYS = KEYS.filter(k => MAP[k].note != null);
const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

/* ---------- looking ---------- */
const ev = (a, t) => a.S.patterns[a.E.pat].ev[t], count = (a, pre = 'pad:') => [...a.seen].filter(x => x.startsWith(pre)).length;
const cut = a => [3, 4].find(i => ev(a, i).length) ?? a.tape?.to ?? 3; // the Cuts track the notes are on, or are about to be
const cloud = a => ev(a, 4).length ? 4 : 3;
const inBars = (a, t, p) => [0, 1, 2, 3].filter(b => ev(a, t).some(e => (p == null || e.p === p) && Math.floor(e.s / 16) === b)).length;
// Enough played, and the loop has come round again, so nobody is cut off in the middle. Stopping by hand counts too.
const round = (enough, times = 1) => { let last = 0, left = times; return a => { const s = a.E.step, again = s < last; last = s; if (!enough(a)) { left = times; return false; } if (again) left--; return left <= 0 || !a.E.playing || !a.E.rec; }; };
const played = (n, t, times) => round(a => ev(a, val(t, a)).length >= n, times);
const nextPad = a => pad(a.E.count ? 1 : (a.E.step + 1 >> 2) % 16 + 1); // one pad per beat, a touch early
const tlOpen = a => a.wide || !!q('#timeline.open');
const inTl = x => a => tlOpen(a) ? val(x, a) || '' : on('song', null, '#tl')(a);
const block = i => a => Math.min(i, a.S.song.length - 1), silent = (a, i, ...lanes) => lanes.every(l => a.S.song[i]?.off[l]);

/* ---------- doing ---------- */
const set = (a, obj, vals, ...did) => { Object.assign(obj, vals); did.forEach(x => a.seen.add(x)); a.apply(); };
const tap = (a, ...p) => p.forEach(x => a.tap(x));
const hit = (a, codes, shift) => codes.forEach(c => { a.keyDown(c, shift); setTimeout(() => a.keyUp(c), 700); });
const puts = (a, t, list, v = .9, len) => a.rec(false) || list.forEach(([s, p, l]) => a.put(t, p, [s], v, l ?? len));
const fresh = (o, more) => async a => { await a.fresh(o); more?.(a); a.apply(); };
const lay = (a, t, ...lists) => a.S.patterns[a.E.pat].ev[t].push(...lists.flat());
const EVEN = [0, 2, 4, 6, 8, 10, 12, 14];
const beatOf = a => lay(a, 0, row(0, [0, 7, 10]), row(2, [4, 12], .9), row(4, EVEN, .55));
const bassOf = a => lay(a, 1, row(0, [0], .9, 3), row(0, [7], .9, 3), row(5, [10], .9, 4));
const chordsOf = a => lay(a, 2, row(0, [0], .7, 8), row(5, [8], .7, 8));
const demoLoop = async a => { await a.fresh({}); await a.demo(); a.E.pat = 2; a.E.songOn = false; a.apply(); };
const build = (a, i) => { a.timeline(); const s = a.S.song[i] || a.S.song.at(-1); Object.assign(s.off, { 0: false, 1: true }); set(a, s, { tag: 'Build', f0: 0, f1: .75, fx: 2, fxLen: 4 }, 'arrange'); };
const lined = a => { a.rec(false); if (!a.S.song.length) a.arrange([0, 0, 0, 0]); };

/* ---------- steps used more than once ---------- */
const START = (t = 'Press play. Leave it running, and change things while it loops.') => ({ t, at: '#play', ok: a => a.E.playing, auto: a => a.play() });
const GO = (t, m) => ({ t, at: btn(m), ok: a => a.mode === m, auto: a => a.go(m) });
// Drum hits in bar 1: points only at the pads still missing.
const beat = (t, p, steps, v, o) => ({
  t, at: tr(0, on('steps', null, a => q('#bar0:not(.on)') ? '#bar0' : rows(a, p) || join(steps.filter(s => !a.has(0, p, [s])).map(s => pad(s + 1))))), ok: a => a.has(0, p, steps),
  need: a => { a.track(0); a.go('steps'); a.sel(p); a.press('bar0'); }, auto: a => { a.track(0); a.go('steps'); a.sel(p); a.put(0, p, steps, v); }, ...o,
});
// One held note or chord in each bar. list = scale steps, one per bar.
const perBar = (t, track, list, v, len, o) => {
  const at = a => {
    if (+q('#vals>:nth-child(2) b')?.textContent < len - 4) return knob(2);
    const b = list.findIndex((_, i) => !ev(a, track).some(e => Math.floor(e.s / 16) === i)), short = ev(a, track).find(e => e.l < len - 4);
    if (b < 0) return short ? (q('#bar' + Math.floor(short.s / 16) + ':not(.on)') ? '#bar' + Math.floor(short.s / 16) : picked(short.s) ? knob(2) : pad(short.s % 16 + 1)) : '';
    return q(`#bar${b}:not(.on)`) ? '#bar' + b : rows(a, list[b]) || pad(1);
  };
  return { t, at: tr(track, on('steps', 0, at)), ok: a => list.every((_, i) => ev(a, track).some(e => Math.floor(e.s / 16) === i)), auto: a => { a.track(track); a.go('steps', 0); list.forEach((p, i) => a.put(track, val(p, a), [i * 16], v, len)); }, need: a => { a.rec(false); a.track(track); a.turn('steps', 0); a.press('bar0'); a.sel(list[0]); }, ...o };
};
const LOADIT = (t, o) => ({ t, at: a => q('#livestop') ? '#livestop' : a.mode !== 'tape' ? btn('tape') : LOAD, ok: a => !!a.tape, auto: a => a.practice(), need: a => a.go('tape'), ...o });
const WHO = { t: 'Did you catch the right bit? Tap What song? It listens and tells you the song and the minute.', when: a => a.tape && a.tape.name !== 'Practice tape', at: on('tape', 0, '#who'), ok: a => a.seen.has('named'), auto: a => a.nameIt(), need: a => a.go('tape', 0) };
const SING = (t, o) => ({
  t, at: a => q('#livestop') ? '#livestop' : a.mode !== 'tape' ? btn('tape') : q('#load:not([hidden])') ? '#sing,#practicevoice' : a.page ? tabs(0) : '#newtape',
  ok: a => a.seen.has('sung'), auto: a => a.practiceVoice(), need: a => { a.go('tape'); a.load(); }, ...o,
});
// Put the cut where a real recording drops, or where its band falls away. With the whole song on the tape, look only near the minute the lesson is about.
const best = (a, near, by) => { const t = a.tape; return a.breaths(...(t.buf.duration > 150 ? near : [0, 60])).sort((p, q) => by(q) - by(p))[0]; };
const HEAR = { t: 'Press play, then Play cut, and hear both together. Late? Wireless headphones do that. Turn the white knob, Slide, until your voice sits. Then tap Sounds right.', btn: 'Sounds right', at: a => a.mode !== 'tape' ? btn('tape') : !a.E.playing ? '#play' : a.page ? tabs(0) : a.seen.has('cutplay') ? `#coachauto,${knob(3)}` : '#cutplay', ok: a => a.seen.has('fits'), auto: a => a.seen.add('fits'), need: a => a.go('tape', 0) };
const DROPIT = a => a.mode !== 'tape' ? btn('tape') : a.page < 3 ? tabs(4) : '#drop';
const SEND = (t, n, method, o) => ({
  t, at: on('tape', 2, a => a.tape?.count !== n ? knob(1) : a.tape.method !== method ? knob(2) : '#send'),
  ok: a => a.seen.has('send'), auto: a => { a.go('tape', 2); Object.assign(a.tape, { count: n, method }); a.send(); }, ...o,
});
const ADD = (t, n, o) => ({ t, at: on('song', null, '#add'), ok: a => a.S.song.length >= n, auto: a => { a.go('song'); a.arrange(Array(n).fill(a.E.pat)); }, need: a => a.rec(false), ...o });
const BUILD = (t, i, o) => ({ t, tl: 1, at: inTl(a => a.block === block(i)(a) && '.tl-build'), hot: a => a.block !== block(i)(a) && [block(i)(a), -1], ok: a => a.S.song.some(s => s.tag === 'Build'), auto: a => build(a, i), need: lined, ...o });
const BOUNCE = (t, o) => ({ t, at: on('fx', null, '#bounce'), ok: a => a.seen.has('bounced'), auto: a => a.seen.add('bounced'), need: a => { a.stop(); a.rec(false); a.songOn(true); }, ...o });

export const LESSONS = [
  /* ================= start from zero ================= */
  {
    id: 'sounds', sec: 0, name: 'Sounds', mins: 2, got: 'You can tell kick, snare, hat, bass and chords apart now.', about: 'What the pads are: kick, snare, hat, bass and chords.', begin: fresh({ name: 'First sounds', bpm: 84 }), steps: [
      { t: 'Every pad makes a sound. Hit a few. There is no wrong one.', at: '#pads', ok: a => count(a) >= 4, auto: a => tap(a, 0, 2, 4, 3), need: a => { a.track(0); a.go('sound'); } },
      { t: 'The pad called Kick is the deep thump you feel in your chest. Snare is the crack that makes people clap. Go back and forth: Kick, Snare, Kick, Snare.', at: tr(0, on('sound', null, `${pad(1)},${pad(3)}`)), ok: a => a.seen.has('pad:0') && a.seen.has('pad:2'), auto: a => tap(a, 0, 2) },
      { t: 'Hat is a small tick that keeps time in between. Kick, snare and hat are most of the drums you have ever heard.', at: tr(0, on('sound', null, pad(5))), ok: a => a.seen.has('pad:4'), auto: a => tap(a, 4) },
      { t: 'Now shape a sound. Hit Kick, then turn the blue knob, Tune. Right is higher, left is deeper. The screen always tells you what a knob does.', at: tr(0, on('sound', 0, a => a.selected ? pad(1) : `${pad(1)},${knob(1)}`)), ok: a => !!a.S.tracks[0].pads[0].tune, auto: a => { a.sel(0); set(a, a.S.tracks[0].pads[0], { tune: 4 }, 'knob:tune'); tap(a, 0); }, need: a => { a.turn('drum', 0); a.S.tracks[0].pads[0].tune = 0; a.apply(); } },
      { t: 'The yellow knob, Decay, is how long it rings. Low is a tight tap, high is a long boom.', at: tr(0, on('sound', 0, knob(2))), ok: a => a.seen.has('knob:decay'), auto: a => set(a, a.S.tracks[0].pads[a.selected], { decay: .4 }, 'knob:decay'), need: a => { a.S.tracks[0].pads[a.selected].decay = .6; a.apply(); } }, // starts mid-way, so turning either way is heard
      { t: 'All 16 drums together are called a kit. Tap the arrow on the screen to try another kit, then hit some pads again.', at: tr(0, on('sound', null, a => a.seen.has('preset') ? '#pads' : '#next')), ok: a => a.seen.has('preset') && count(a) >= 2, auto: a => { a.press('next'); tap(a, 0, 2); } },
      { t: 'Now tap Bass. Same pads, but each one is a note: low at the bottom, high at the top. Hit a few.', at: tr(1, on('sound', null, '#pads')), ok: a => a.trackNow === 1 && count(a) >= 3, auto: a => { a.track(1); tap(a, 12, 14, 13); }, need: a => a.go('sound') },
      { t: 'Last one: tap Keys. Here one pad plays several notes at once. That is a chord. Drums are for the body, chords are for the feeling.', at: tr(2, on('sound', null, '#pads')), ok: a => a.trackNow === 2 && count(a) >= 2, auto: a => { a.track(2); tap(a, 12, 13); } },
    ],
  },
  {
    id: 'beat', sec: 0, name: 'A beat', mins: 4, got: 'Kick and snare hold a beat up, hats keep the time, swing makes it sway.', about: 'Put kick, snare and hat in order and let the machine play them.', begin: fresh({ name: 'First beat', bpm: 84 }), steps: [
      GO('Now the machine plays for you. Tap Steps. The 16 pads are not sounds any more, they are moments in time. Read them like a page: left to right, row by row.', 'steps'),
      START('Press play. See the light run through all 16 and start again? One trip is called a bar. Something that goes round and round is called a loop.'),
      beat('The screen says Kick, so that is the sound you are placing. Tap pads 1 and 9. The kick now plays there on every trip. Wrong pad? Tap it again and it is gone.', 0, [0, 8]),
      { t: 'Tap the arrow next to Kick until the screen says Snare.', at: tr(0, on('steps', null, a => rows(a, 2))), ok: a => a.selected === 2, auto: a => a.sel(2), need: a => { a.track(0); a.go('steps'); } },
      beat('Snare on pads 5 and 13. Each row is one beat, so count with the rows: 1, 2, 3, 4. The snare lands on 2 and 4, where people clap.', 2, [4, 12]),
      beat('The hat is picked for you. Put it on every odd pad. It is the clock of the song.', 4, EVEN, .6),
      beat('Back to the kick. Add pads 8 and 11. These two land between the beats, and that is what makes a head nod.', 0, [7, 10]),
      { t: 'Tap Groove at the top of the screen, then turn the yellow knob, Swing, to about 58. The beat stops marching and starts to sway.', at: on('steps', 1, knob(2)), ok: a => a.S.swing >= 55, auto: a => { a.go('steps', 1); set(a, a.S, { swing: 58 }, 'knob:swing'); } },
      { t: 'Now break something. Tap any empty pad to add a silly hit, then tap Undo. Nothing here can go wrong, so try things.', at: on('steps', null, '#pads,#undo'), ok: a => a.seen.has('undo'), auto: a => { a.put(0, a.selected, [1]); a.press('undo'); }, need: a => { a.track(0); a.go('steps', 0); } },
      { t: 'Last thing: speed. Tap Song and turn the blue knob, Tempo. It counts beats per minute. 84 is a slow head nod, 125 is a dance floor.', at: on('song', null, knob(1)), ok: a => a.seen.has('knob:bpm'), auto: a => { a.go('song'); set(a, a.S, { bpm: 90 }, 'knob:bpm'); } },
    ],
  },
  {
    id: 'bass', sec: 0, name: 'A bass line', mins: 3, got: 'Bass is one low note at a time, and home is the pad with the dot.', about: 'One low note at a time. Play it, record it, loop it.', begin: fresh({ name: 'First bass', bpm: 84, swing: 56 }, beatOf), steps: [
      START('Here is a beat to play along to. Press play.'),
      { t: 'The bass is one low note at a time. You feel it more than you hear it. Tap Bass.', at: trk(1), ok: a => a.trackNow === 1, auto: a => a.track(1), need: a => a.go('sound') },
      { t: 'Hit some pads while it plays. The machine only gives you notes that belong together. That group is called a key. It means you cannot play a wrong note.', at: tr(1, on('sound', null, '#pads')), ok: a => count(a) >= 4, auto: a => tap(a, 12, 14, 13, 9) },
      { t: 'See the pads with a dot? That note is home. Wander off, then come back to it. It feels finished, right? Most tunes end there.', at: tr(1, on('sound', null, '#pads .home')), ok: a => a.home() && count(a) >= 3, auto: a => { tap(a, 13, 14, 12); a.sel(0); } },
      { t: 'Now keep it. Press the red record button, then play the home note whenever you hear the kick. It goes round and round, so there is no hurry.', at: tr(1, recording('#pads .home')), ok: played(3, 1), auto: a => puts(a, 1, [[0, 0, 3], [7, 0, 3], [10, 5, 4]]), need: a => { a.track(1); a.go('sound'); a.play(); } },
      { t: 'Tap record again to stop recording. Your bass stays in the loop. Drums and bass moving together is called the groove.', when: a => a.E.rec, at: '#rec', ok: a => !a.E.rec, auto: a => a.rec(false) },
      { t: 'Same notes, new costume. Tap the arrow on the screen to try other basses. Slide 808 is the one from trap songs.', at: tr(1, on('sound', null, '#next')), ok: a => a.seen.has('preset'), auto: a => a.press('next'), need: a => { a.rec(false); a.track(1); a.go('sound'); } },
    ],
  },
  {
    id: 'chords', sec: 0, name: 'Chords', mins: 4, got: 'Chords set the mood, and long ones carry a song.', about: 'Several notes at once. They decide the mood.', begin: fresh({ name: 'First chords', bpm: 84, swing: 56 }, a => { beatOf(a); bassOf(a); }), steps: [
      START('Press play. Drums and bass are ready for you.'),
      { t: 'A chord is a few notes played together. It sets the mood: sad, warm, tense. Tap Keys and hold one of the bottom pads.', at: tr(2, on('sound', null, [13, 14, 15, 16].map(pad).join())), ok: a => a.trackNow === 2 && count(a) >= 1, auto: a => { a.track(2); tap(a, 12); }, need: a => a.go('sound') },
      { t: 'Hold each of the four bottom pads for a while. Some feel like home, some feel like a question. You do not need their names, only how they feel.', at: tr(2, on('sound', null, a => join([13, 14, 15, 16].filter(n => !a.seen.has('pad:' + (n - 1))).map(pad)))), ok: a => count(a) >= 4, auto: a => tap(a, 12, 13, 14, 15) },
      { t: 'Put one in the loop. The pads are time again, and Cm7 is picked for you. Tap pad 1.', at: tr(2, on('steps', null, a => rows(a, 0) || pad(1))), ok: a => ev(a, 2).some(e => !e.s), auto: a => a.put(2, 0, [0], .7, 1), need: a => { a.rec(false); a.track(2); a.go('steps'); a.sel(0); a.press('bar0'); } },
      { t: 'Now a darker one for the second half. Tap the arrow until the screen says A♭7, then tap pad 9.', at: tr(2, on('steps', null, a => rows(a, 5) || pad(9))), ok: a => ev(a, 2).some(e => e.s === 8), auto: a => { a.sel(5); a.put(2, 5, [8], .7, 1); }, need: a => { a.track(2); a.go('steps'); } },
      { t: 'They stop too soon. Hold pad 1 until it gets a yellow ring, then turn the yellow knob, Length, to 8. Do the same with pad 9.', at: tr(2, on('steps', 0, a => { const s = [0, 8].find(s => !ev(a, 2).some(e => e.s === s && e.l >= 6)); return s == null ? '' : picked(s) ? knob(2) : pad(s + 1); })), ok: a => ev(a, 2).filter(e => e.l >= 6).length >= 2, auto: a => { ev(a, 2).forEach(e => e.l = 8); a.apply(); }, need: a => { a.track(2); a.go('steps', 0); } },
      { t: 'Tap Sound, then Filter at the top. Sweep the blue knob, Tone, slowly. Muffled, then bright. This is a filter, and half of electronic music is somebody turning it.', at: tr(2, on('sound', 1, knob(1))), ok: a => a.seen.has('knob:cutoff'), auto: a => { a.track(2); a.go('sound', 1); set(a, a.S.tracks[2].patch, { cutoff: 2600 }, 'knob:cutoff'); } },
      { t: 'One more trick. Tap Song and turn the white knob, Scale, from Minor to Major. Same chords, but the sun comes out. Turn it back if you like it dark.', at: on('song', null, knob(3)), ok: a => a.S.scale === 'Major', auto: a => { a.go('song'); set(a, a.S, { scale: 'Major' }, 'knob:scale'); } },
    ],
  },
  {
    id: 'mix', sec: 0, name: 'The mixer', mins: 3, got: 'Slider, mute, solo, echo, space and pump. That is most of what mixing is.', about: 'How loud, how far away, and how to make room.', begin: demoLoop, steps: [
      START('This loop is finished, so you can play with it. Press play and listen for four things: drums, bass, chords, and pieces cut from another song.'),
      (() => {
        let gone; const least = a => Math.min(...a.S.tracks.map(t => t.mix.level)); // all the way down, and back: nothing is left silent
        return { t: 'Tap Mix. Every track has a slider on the screen. Drag one all the way down: it is gone. Now drag it back up. Loud things step to the front, quiet things step back.', at: on('mix', 0, `#screen,${knob(1)}`), ok: a => { gone ||= least(a) < .2; return gone && least(a) >= .4; }, auto: a => { a.go('mix'); gone = true; set(a, a.S.tracks[0].mix, { level: .7 }, 'knob:level'); }, need: a => { gone = false; a.turn('mix', 0); } };
      })(),
      { t: 'Tap Bass, then Mute. Hear the hole? That is what the bass was doing all along.', at: on('mix', null, tr(1, '#mute')), ok: a => a.S.tracks[1].mix.mute, auto: a => { a.track(1); a.go('mix', 0); a.press('mute'); }, need: a => a.go('mix', 0) },
      { t: 'Tap Mute again to bring it back. Whenever you wonder what a track does, mute it.', at: on('mix', null, tr(1, '#mute')), ok: a => !a.S.tracks[1].mix.mute, auto: a => set(a, a.S.tracks[1].mix, { mute: false }), need: a => a.go('mix', 0) },
      { t: 'Solo is the opposite: you hear only one track. Tap Keys, then Solo.', at: on('mix', null, tr(2, '#solo')), ok: a => a.E.solo === 2, auto: a => { a.track(2); a.go('mix', 0); a.press('solo'); }, need: a => a.go('mix', 0) },
      { t: 'Everyone is back. Now echo: the sound repeats in time with the beat. Tap Cuts 1 and turn the white knob, Echo, to about 40.', at: on('mix', 0, tr(3, knob(3))), ok: a => a.S.tracks[3].mix.echo >= .3, auto: a => { a.track(3); a.go('mix', 0); set(a, a.S.tracks[3].mix, { echo: .4 }, 'knob:echo'); }, need: a => { a.E.solo = null; a.go('mix', 0); a.apply(); } },
      { t: 'Space puts it in a room. A little is a bathroom, a lot is a church. Turn the red knob to about 45. The sound steps behind the drums.', at: on('mix', 0, tr(3, knob(4))), ok: a => a.S.tracks[3].mix.space >= .35, auto: a => set(a, a.S.tracks[3].mix, { space: .45 }, 'knob:space'), need: a => a.go('mix', 0) },
      { t: 'The trick behind nearly every pop hit. Tap More at the top, tap Keys, and turn the white knob, Pump, to 60. Every kick pushes the chords down for a moment.', at: on('mix', 1, tr(2, knob(3))), ok: a => a.S.tracks[2].mix.pump >= .5, auto: a => { a.track(2); a.go('mix', 1); set(a, a.S.tracks[2].mix, { pump: .6 }, 'knob:pump'); } },
      { t: 'One rule to keep: only kick and bass live down low. Turn the yellow knob, Filter, a little to the right on Keys. The mud goes away.', at: on('mix', 0, tr(2, knob(2))), ok: a => a.S.tracks[2].mix.filter > .1, auto: a => set(a, a.S.tracks[2].mix, { filter: .3 }, 'knob:filter'), need: a => { a.track(2); a.go('mix', 0); } },
    ],
  },
  {
    id: 'fx', sec: 0, name: 'Effects', mins: 3, got: 'Hold a pad to twist the whole song. Let go and it comes back.', about: 'Hold a pad to twist the whole song.', begin: demoLoop, steps: [
      START('Press play. You will need a song to twist.'),
      { t: 'Tap FX. The pads are now tricks that change the whole song. Hold any pad, listen, let go.', at: on('fx', null, '#pads'), ok: a => count(a, 'fx:') >= 1, auto: a => { a.go('fx'); hit(a, [PADKEYS[0]], true); } },
      { t: 'Pad 3, Repeat 16, stutters. DJs hold it for one beat right before the big moment.', at: on('fx', null, pad(3)), ok: a => a.seen.has('fx:2'), auto: a => hit(a, [PADKEYS[2]], true), need: a => a.go('fx') },
      { t: 'Pad 9, Underwater. As if the party is next door. Hold it for a while, then let go: everything rushes back in.', at: on('fx', null, pad(9)), ok: a => a.seen.has('fx:8'), auto: a => hit(a, [PADKEYS[8]], true), need: a => a.go('fx') },
      { t: 'Pad 7, Tape stop. Like a hand on a record. Save it for the very end.', at: on('fx', null, pad(7)), ok: a => a.seen.has('fx:6'), auto: a => hit(a, [PADKEYS[6]], true), need: a => a.go('fx') },
      { t: 'Tap Space at the top. Turn the blue knob, Room, up to 4, then the white one, Shimmer, to 30. Bedroom to cathedral.', at: on('fx', 1, `${knob(1)},${knob(3)}`), ok: a => a.S.master.shimmer >= .15, auto: a => { a.go('fx', 1); set(a, a.S.master, { room: 4, shimmer: .3 }, 'knob:room', 'knob:shimmer'); } },
      { t: 'Want to keep what you do? Tap Record mix, play with the pads, then tap it again. You get a file you can send to anyone.', at: on('fx', null, '#bounce'), ok: a => a.seen.has('bounced'), auto: a => a.seen.add('bounced'), need: a => a.go('fx') },
    ],
  },
  {
    id: 'song', sec: 0, name: 'From loop to song', mins: 5, got: 'A song is loops in a row: take something away, then bring it back.', about: 'Line loops up so something happens.',
    begin: async a => {
      const [first, ...rest] = a.S.patterns.map(p => p.ev.some(l => l.length));
      if (!first || rest.includes(true) || a.S.song.length) await a.fresh({ name: 'First song', bpm: 84, swing: 56 }), a.E.pat = 0, beatOf(a), bassOf(a), chordsOf(a);
      a.E.pat = 0; a.E.songOn = false; a.apply();
    },
    steps: [
      GO('A loop goes round forever. A song goes somewhere. Tap Song. Now each pad is a whole loop, called a pattern. Yours is on pad 1.', 'song'),
      { t: 'Tap Copy to next. Now you have a twin of your loop, and you can change it without losing the first.', at: on('song', null, '#copy'), ok: a => a.seen.has('copy'), auto: a => { a.go('song'); a.copy(); }, need: a => a.go('song') },
      { t: 'The best change is to take something away. With Drums picked, tap Clear. This copy is now the quiet part.', at: tr(0, on('steps', null, '#clear')), ok: a => a.seen.has('clear'), auto: a => a.clear(), need: a => { a.stop(); a.rec(false); a.E.pat = 1; a.track(0); a.go('steps'); a.apply(); } },
      { t: 'Now line them up. In Song, tap pad 2, then Add to song. Then pad 1 and Add to song, twice. Then pad 2 again. Quiet, full, full, quiet.', at: on('song', null, a => { const want = [1, 0, 0, 1][a.S.song.length]; return want == null ? '' : a.E.pat !== want ? pad(want + 1) : '#add'; }), ok: a => a.S.song.length >= 4, auto: a => { a.go('song'); a.arrange([1, 0, 0, 1]); }, need: a => a.stop() },
      { t: 'Tap Play song so it lights up, then press play. It walks through your list from start to end.', at: on('song', null, a => a.E.songOn ? '#play' : '#songon'), ok: a => a.E.songOn && a.E.playing, auto: a => { a.songOn(true); a.play(); }, need: a => a.go('song') },
      { t: 'Tap Timeline. Your whole song, left to right, one lane for each track. Tap a lane inside a block to silence that track there.', tl: 1, at: inTl(), hot: () => [0, 1], ok: a => a.seen.has('arrange'), auto: a => { a.timeline(); set(a, a.S.song[0].off, { 1: true }, 'arrange'); }, need: a => { lined(a); a.go('song'); } },
      BUILD('Tap the top of the second block, then Make a build. The sound climbs, the bass leaves, the last beat stutters. The next block lands twice as hard.', 1),
      BOUNCE('Save it. Tap FX, then Record mix. It plays your song from start to end and stops by itself.'),
    ],
  },
  {
    id: 'tape', sec: 0, name: 'Cut up a song', mins: 5, got: 'You cut a song into pieces, made it fit your beat and played it your own way.', about: 'Take a piece of any recording and play it on the pads.', begin: fresh({ name: 'First chop', bpm: 84 }), steps: [
      GO('Tape is where other music comes in. Tap Tape.', 'tape'),
      { t: 'Tap Practice tape. It is a small song made for this lesson. Later you can use any song, a video or your own voice.', at: on('tape', null, '#practice'), ok: a => !!a.tape, auto: a => a.practice() },
      { t: 'This is a picture of the sound: tall is loud, thin is quiet. The bright part is your cut. Tap Play cut to hear it go round.', at: on('tape', 0, '#cutplay'), ok: a => a.seen.has('cutplay'), auto: a => a.cutplay(), need: a => a.go('tape', 0) },
      { t: 'Music is counted in bars: four beats, 1, 2, 3, 4. A cut only loops well if it is a whole number of bars. Tap Whole bars and the end moves by itself.', at: on('tape', 0, '#whole'), ok: a => a.seen.has('whole'), auto: a => a.whole(), need: a => a.go('tape', 0) },
      { t: 'Your song and this tape run at different speeds. Tap Fit at the top. It is set to Stretch, so the cut follows your speed. Nothing to do here but look.', at: on('tape', 1, '#screen'), ok: a => a.mode === 'tape' && a.page === 1, auto: a => a.go('tape', 1) },
      { t: 'Tap Chop at the top, then Send to pads. Sixteen pieces, sixteen pads.', at: on('tape', 2, '#send'), ok: a => a.seen.has('send'), auto: a => { a.go('tape', 2); a.send(); } },
      { t: 'Hit them in the wrong order. Same sounds, new song. This is called sampling, and half of hip hop is made this way.', at: a => tr(cut(a), on('sound', null, '#pads'))(a), ok: a => count(a) >= 5, auto: a => tap(a, 0, 4, 2, 9, 5), need: a => { a.track(cut(a)); a.go('sound'); } },
      { t: 'Found something you like? Press record, then play. After four clicks, hit your pads. It loops, so you can add more each time round.', at: a => tr(cut(a), recording('#pads'))(a), ok: played(3, cut, 2), auto: a => puts(a, cut(a), [[0, 0], [4, 2], [8, 0], [11, 5]], .9, 3), need: a => { a.track(cut(a)); a.go('sound'); } },
      { t: 'One more trick. Tap Sound, then Flip at the top, and turn the blue knob, Direction, to Backward. Instant mystery.', at: a => tr(cut(a), on('sound', 2, knob(1)))(a), ok: a => a.seen.has('knob:dir'), auto: a => { a.track(cut(a)); a.go('sound', 2); const l = a.S.tracks[cut(a)].pads; set(a, l[a.selected] || l.find(Boolean) || {}, { dir: 'Backward' }, 'knob:dir'); }, need: a => a.rec(false) },
    ],
  },
  {
    id: 'voice', sec: 0, name: 'Your voice', mins: 5, got: 'Your voice is an instrument now: in tune, many at once, in a big room.', about: 'Record yourself over a loop. The machine fixes the notes and turns you into a choir.',
    begin: fresh({ name: 'First voice', bpm: 84, key: 9, scale: 'Minor' }, a => { a.setPatch(2, 'Halo'); a.S.patterns[0].bars = 2; lay(a, 2, row(0, [0], .7, 16), row(5, [16], .7, 16)); lay(a, 0, row(0, [0, 8, 16, 24], .6), row(4, [...EVEN, ...EVEN.map(s => s + 16)], .25)); }),
    steps: [
      START('Here is a soft loop to sing on. Press play and hum along. Any note, any words. Nobody is listening.'),
      SING('Headphones on, then tap Sing over your loop. You get four clicks. Hum or sing “aah” until it has gone round, then tap Stop and use this. Shy? Tap Practice voice.'),
      HEAR,
      { t: 'Tap Voice at the top. Turn the yellow knob, Tune, to 100. It pulls you onto the right notes, so you cannot be out of tune. All the way up is the robot voice from the radio.', at: on('tape', 3, knob(2)), ok: a => a.tape?.tune >= .7, auto: a => { a.go('tape', 3); set(a, a.tape, { tune: 1 }, 'knob:vtune'); } },
      { t: 'Now the white knob, Choir, to 70. One of you becomes many.', at: on('tape', 3, knob(3)), ok: a => a.tape?.choir >= .4, auto: a => { a.go('tape', 3); set(a, a.tape, { choir: .7 }, 'knob:choir'); }, need: a => a.go('tape', 3) },
      { t: 'Tap Put it in the loop. Your voice is part of the song now.', at: DROPIT, ok: a => a.seen.has('drop'), auto: a => { a.go('tape', 3); a.drop(); a.play(); }, need: a => a.go('tape', 3) },
      { t: 'Tap Mix, then Cuts 1. Turn the red knob, Space, to 40. Now you are standing in a big room.', at: a => on('mix', 0, tr(cut(a), knob(4)))(a), ok: a => a.S.tracks[cut(a)].mix.space >= .3, auto: a => { a.track(cut(a)); a.go('mix', 0); set(a, a.S.tracks[cut(a)].mix, { space: .4 }, 'knob:space'); }, need: a => { a.turn('mix', 0); a.play(); } },
    ],
  },
  {
    id: 'bend', sec: 0, name: 'Make it strange', mins: 3, got: 'Any sound can become another one, and Undo bends brings the first one back.', about: 'Melt, crush, chop and reverse any recording.',
    begin: async a => { await a.fresh({ name: 'Strange', bpm: 92 }); await a.practice(); Object.assign(a.tape, { end: 480 / 92, bars: 2 }); a.go('tape', 4); },
    steps: [
      { t: 'This is a piece of tape. Tap Play cut and let it run. You are going to ruin it, nicely.', at: on('tape', null, '#cutplay'), ok: a => a.seen.has('cutplay'), auto: a => a.cutplay(), need: a => a.go('tape', 4) },
      { t: 'Blue knob, Colour. Left is under water, right is a cheap phone speaker.', at: on('tape', 4, knob(1)), ok: a => a.seen.has('knob:colour'), auto: a => set(a, a.tape, { colour: -.5 }, 'knob:colour'), need: a => a.go('tape', 4) },
      { t: 'Yellow knob, Smear, all the way up. The music melts into a cloud. A cloud like that can be the background of your next song.', at: on('tape', 4, knob(2)), ok: a => a.tape?.smear >= .7, auto: a => set(a, a.tape, { smear: 1 }, 'knob:smear'), need: a => a.go('tape', 4) },
      { t: 'Too much? Tap Undo bends. The tape itself is never harmed, so go as far as you like.', when: a => a.tape?.smear || a.tape?.colour, at: on('tape', 4, '#clean'), ok: a => !a.tape?.smear && !a.tape?.colour, auto: a => { a.go('tape', 4); a.press('clean'); }, need: a => a.go('tape', 4) },
      { t: 'Tap Move at the top. The blue knob, Gate, chops the sound on and off with the beat. Try 1/8.', at: on('tape', 5, knob(1)), ok: a => a.tape?.gate && a.tape.gate !== 'Off', auto: a => { a.go('tape', 5); set(a, a.tape, { gate: '1/8' }, 'knob:gate'); } },
      { t: 'Red knob, Direction: Backward. Yellow knob, Fall: the end slows down and drops.', at: on('tape', 5, `${knob(4)},${knob(2)}`), ok: a => a.tape?.back === 'Backward', auto: a => set(a, a.tape, { back: 'Backward', fall: .5 }, 'knob:back', 'knob:fall'), need: a => a.go('tape', 5) },
      { t: 'Like it? Tap Put it in the loop, then press play. Do it again with other settings and the layers pile up.', at: a => a.seen.has('drop') ? '#play' : DROPIT(a), ok: a => a.seen.has('drop') && a.E.playing, auto: a => { a.go('tape', 5); a.drop(); a.play(); }, need: a => { a.stop(); a.go('tape', 5); } },
    ],
  },
  {
    id: 'mac', sec: 0, name: 'Two hands on a Mac', mins: 5, got: 'You know the whole machine now. Time to make a song.', about: 'Your Mac keyboard plays the phone. Lessons light up the right keys on both.', begin: fresh({ name: 'Two hands', bpm: 84, swing: 54 }, beatOf), steps: [
      { t: 'Your Mac can play this phone. Tap Show my code, open that address on your Mac and type the code. Already on a computer? Just press a key.', btn: 'Show my code', at: '#coachauto', ok: a => a.linked || a.seen.has('key'), auto: a => a.linkSheet() },
      { t: 'Left hand first. The keys 1 to 4 and the three rows under them are the 16 pads. Press 1 for the kick, 3 for the snare, then try the rest.', keys: PADKEYS, at: tr(0, on('sound', null, '#pads')), ok: a => count(a) >= 4, auto: a => hit(a, ['Digit1', 'Digit3', 'KeyQ', 'KeyA']), need: a => { a.track(0); a.go('sound'); } },
      { ...START('Space is play. Press it and leave it running.'), keys: ['Space'] },
      { t: 'Right hand. N to P are notes, low at the bottom, high at the top, always in key. Play a few.', keys: NOTEKEYS, at: '#pads', ok: a => count(a, 'hand:') >= 3, auto: a => hit(a, ['KeyN', 'KeyM', 'Comma']), need: a => { a.track(2); a.go('sound'); } },
      { t: 'B swaps your right hand between Bass and Keys. Press B, then play some more.', keys: ['KeyB', ...NOTEKEYS], at: '#pads', ok: a => a.seen.has('swap') && count(a, 'hand:') >= 2, auto: a => hit(a, ['KeyB', 'KeyN', 'KeyM']) },
      (() => {
        let had; const added = (a, ...t) => t.flatMap(i => ev(a, i)).filter(e => !had?.has(e)).length;
        return { t: 'Both hands. Press Return to record. Drums with the left, notes with the right. It goes round, so add a little each time.', keys: ['Enter', ...PADKEYS, ...NOTEKEYS], at: a => a.E.rec ? '#pads' : '#rec', ok: round(a => added(a, 0) >= 2 && added(a, 1, 2) >= 2, 2), auto: a => { a.rec(false); a.put(0, 3, [4, 12]); a.put(1, 0, [0, 8], .9, 3); }, need: a => { a.rec(false); a.track(0); a.go('sound'); a.play(); had = new Set(a.S.patterns[a.E.pat].ev.flat()); } };
      })(),
      { t: 'Hold Shift and the left hand turns into effects. Hold Shift and press A, that is Underwater, then try the others.', keys: ['ShiftLeft', ...PADKEYS], at: '#pads', ok: a => count(a, 'fx:') >= 3, auto: a => hit(a, ['KeyA', 'Digit3', 'KeyE'], true), need: a => a.rec(false) },
      { t: 'The arrows turn the four knobs. Left and right pick one, up and down turn it.', keys: ARROWS, at: tr(0, on('sound', null, '#knobs')), ok: a => count(a, 'knob:') >= 1, auto: a => hit(a, ['ArrowUp', 'ArrowDown']), need: a => { a.track(0); a.go('sound'); } },
      { t: 'Last thing. On the Mac page, press Record this Mac, turn on the sound switch, and play any song for ten seconds. It lands on this tape, ready to cut up.', at: '#frommac,#tab,#mac,#practice', ok: a => !!a.tape, auto: a => a.practice(), need: a => a.go('tape') },
    ],
  },

  /* ================= make a song ================= */
  {
    id: 'drop', sec: 1, name: 'The Abyss: the drop at 2:17', mins: 15, got: 'A drop feels big because of the gap before it. Now you have built one.', about: 'One euphoric moment. Catch it, make it float, break it into pieces and build your own song around it.',
    begin: fresh({ name: 'My drop', bpm: 76, key: 10, scale: 'Minor', swing: 54 }, a => { a.setPatch(1, 'Slide 808'); a.S.tracks[0].pads[2].late = 10; }),
    steps: [
      LOADIT(a => navigator.mediaDevices?.getDisplayMedia ? 'This lesson is about one moment: 2:17 in The Abyss. Record it from 2:00 to 2:30. In a tab: Record a browser tab. In the Spotify app: Record this computer, with the sound switch on. No song? Practice tape.'
        : a.linked ? 'This lesson is about one moment: 2:17 in The Abyss. On your Mac press Record this Mac, turn on the sound switch, and play it from 2:00 to 2:30. In a Chrome tab? Use Record a tab. No song? Practice tape.'
        : 'This lesson is about one moment: 2:17 in The Abyss. Record 2:00 to 2:30 on your Mac, or play it on a speaker and use the mic. No song? Practice tape.', { part: 'Catch the moment' }),
      WHO,
      { t: 'Look at the wave. Just before the drop it goes thin for one bar: the song holds its breath. Then it all comes back. Drag the blue edge to where it comes back, or tap Find it for me.', btn: 'Find it for me', at: on('tape', 0, `#screen,${knob(1)}`), ok: a => a.seen.has('handle') || a.seen.has('knob:start'), auto: a => { const t = a.tape; const at = t.name === 'Practice tape' ? 480 / t.bpm : best(a, [126, 142], b => b.rise)?.to; if (at != null) Object.assign(t, { start: at, end: Math.min(t.buf.duration, at + (t.bpm ? 960 / t.bpm : 8)) }); if (t.bpm) a.whole(); /* four bars, or as many as were recorded */ set(a, t, {}, 'handle'); }, need: a => a.go('tape', 0) },
      { t: 'The drop is four bars long. Tap Whole bars, then Play cut, and count 1, 2, 3, 4 along with it. If it trips, move the blue edge a hair.', at: on('tape', 0, a => a.seen.has('whole') || !a.tape?.bpm ? '#cutplay' : '#whole'), ok: a => a.seen.has('cutplay') && (a.seen.has('whole') || !a.tape?.bpm), auto: a => { a.whole(); a.cutplay(); a.seen.add('whole'); }, need: a => a.go('tape', 0) },
      { t: 'Tap Fit at the top and turn the yellow knob to Repitch. The drop slows down to your speed and sinks deeper, like a finger on a record. Bigger and dreamier.', at: on('tape', 1, knob(2)), ok: a => a.tape?.fit === 'Repitch', auto: a => { a.go('tape', 1); set(a, a.tape, { fit: 'Repitch', bars: 4 }, 'knob:fit'); } },
      { t: 'Tap Match key. It hears which notes the drop uses and moves your bass and chords there, so nothing clashes.', at: on('tape', 1, '#matchkey'), ok: a => a.seen.has('matchkey'), auto: a => { a.matchkey(); a.seen.add('matchkey'); }, need: a => a.go('tape', 1) },
      { t: 'First a cloud. Tap Bend at the top. Yellow knob, Smear, to 100. Blue knob, Colour, to Dark 20. Tap Play cut: the drop has melted into one long glow.', part: 'Make it float', at: on('tape', 4, a => a.tape?.smear >= .7 ? `${knob(1)},#cutplay` : knob(2)), ok: a => a.tape?.smear >= .7, auto: a => { a.go('tape', 4); set(a, a.tape, { smear: 1, colour: -.2 }, 'knob:smear'); a.cutplay(); } },
      { t: 'Tap Put it in the loop, then press play. That glow is the sky your song lives under.', at: a => a.seen.has('drop') ? '#play' : DROPIT(a), ok: a => a.seen.has('drop') && a.E.playing, auto: a => { a.go('tape', 4); a.drop(); a.play(); }, need: a => { a.stop(); if (a.tape) Object.assign(a.tape, { to: 4, first: 1 }); a.go('tape', 4); } },
      { t: 'Tap FX, then Space at the top. Blue knob, Room, to 4. White knob, Shimmer, to 25: a copy one octave higher, like light from above. Red knob, Width, to 75.', at: on('fx', 1, `${knob(1)},${knob(3)},${knob(4)}`), ok: a => a.S.master.shimmer >= .15, auto: a => { a.go('fx', 1); set(a, a.S.master, { room: 4, shimmer: .25, width: .75 }, 'knob:shimmer'); } },
      { t: 'Tap Mix, then Cuts 2. Turn the red knob, Space, to 50. Now the cloud has somewhere to float.', at: a => on('mix', 0, tr(cloud(a), knob(4)))(a), ok: a => a.S.tracks[cloud(a)].mix.space >= .35, auto: a => { a.track(cloud(a)); a.go('mix', 0); set(a, a.S.tracks[cloud(a)].mix, { space: .5 }, 'knob:space'); }, need: a => a.turn('mix', 0) },
      { t: 'Now the drop itself. Tap Tape, then Bend, then Undo bends. Turn the blue knob, Colour, to Thin 25. That clears out its old bass, so yours can own the floor.', part: 'Break it into pieces', at: on('tape', 4, a => a.tape?.smear ? '#clean' : knob(1)), ok: a => !a.tape?.smear && a.tape?.colour >= .15, auto: a => { a.go('tape', 4); a.press('clean'); set(a, a.tape, { colour: .25 }, 'knob:colour'); } },
      SEND('Tap Chop at the top. 16 pieces, cut by Beat, then Send to pads. Each pad on Cuts 1 now holds one beat of the drop.', 16, 'Beat', { need: a => { if (a.tape) Object.assign(a.tape, { to: 3, first: 1 }); } }),
      { t: 'Press record, then play. After four clicks follow the light, one pad per beat, and the drop comes back. Next time round, break it: hit one twice, jump back, leave a hole. That is a flip.', at: tr(3, on('sound', null, recording(a => ev(a, 3).length < 15 ? nextPad(a) : '#pads'))), ok: played(6, 3, 2), auto: a => puts(a, 3, [[0, 0], [2, 0], [4, 1], [8, 3], [11, 3], [14, 2], [16, 4], [20, 5], [22, 5], [24, 4], [28, 7], [32, 8], [36, 8], [40, 9], [44, 10], [48, 12], [52, 12], [54, 13], [56, 14], [60, 15]], .9, 4), need: a => { a.stop(); a.rec(false); a.track(3); a.go('sound'); } },
      beat('Now the floor under it. Tap Drums, then Steps. Kick on pads 1, 7 and 11.', 0, [0, 6, 10], .95, { part: 'Give it weight', need: a => { a.rec(false); a.press('bar0'); } }),
      beat('Snare on pads 5 and 13. This song is slow, so two hits in a bar feel huge.', 2, [4, 12], .9),
      beat('Hat on every odd pad. Quiet, like a clock.', 4, EVEN, .5),
      { t: 'Tap Repeat bar. Your one bar of drums now runs under all four.', at: tr(0, on('steps', null, () => q('#bar0:not(.on)') ? '#bar0' : '#repeatbar')), ok: a => inBars(a, 0) === 4, auto: a => { a.track(0); a.go('steps'); a.press('bar0'); a.press('repeatbar'); }, need: a => { a.track(0); a.bars(4); a.go('steps'); a.press('bar0'); } },
      { t: 'Now the 808, the long deep boom that shakes cars. Tap Bass, hold the pad with the dot and listen. Then record long notes: home, down, home, climb. Move until it melts in.', at: tr(1, a => a.E.rec ? (a.E.playing ? '#pads' : '#play') : '#pads .home,#rec'), ok: played(3, 1), auto: a => puts(a, 1, [[0, 0, 6], [6, 0, 3], [10, 0, 4], [16, 5, 6], [26, 5, 4], [32, 0, 6], [42, 0, 4], [48, 3, 6], [56, 6, 6]]), need: a => { a.rec(false); a.go('sound'); } },
      { t: 'Tap Mix, then Cuts 1, then More at the top. Turn the white knob, Pump, to 50. The drop ducks under every kick, then comes up for air.', at: on('mix', 1, tr(3, knob(3))), ok: a => a.S.tracks[3].mix.pump >= .4, auto: a => { a.track(3); a.go('mix', 1); a.S.tracks[4].mix.pump = .5; set(a, a.S.tracks[3].mix, { pump: .5 }, 'knob:pump'); }, need: a => { a.rec(false); a.turn('mix', 0); } },
      ADD('Why does 2:17 hit so hard? For one bar before it, the bass disappears. Now you do it. Tap Song, then Add to song three times: your loop, three times in a row.', 3, { part: 'Make it land' }),
      BUILD('Tap Timeline, tap the top of the first block, then Make a build. It thins out, the bass leaves, the last beat stutters. Then it lands, like 2:17.', 0),
      { t: 'Press play up here and hear your own drop. Then tap the Drums lane in the last block to silence it, so the end can float away.', tl: 1, at: inTl(a => !a.E.playing && '.tl-play'), hot: a => a.E.playing && [a.S.song.length - 1, 0], ok: a => a.S.song.some(s => s.off[0]), auto: a => { a.timeline(); set(a, a.S.song.at(-1).off, { 0: true }, 'arrange'); a.songOn(true); a.play(); }, need: lined },
      BOUNCE('Keep it. Tap FX, then Record mix. It plays your song from start to end and saves a file you can send.'),
    ],
  },
  {
    id: 'choir', sec: 1, name: 'Like Lilith: euphoric, with your own voice', mins: 15, got: 'Slow chords, a huge room and many of you. That is the whole secret.', about: 'Slow chords in a giant room, and a choir made of you. The feeling of Lilith by Saint Avangeline, but your own song.',
    begin: fresh({ name: 'My choir', bpm: 100, key: 9, scale: 'Minor', swing: 50 }, a => { a.setPatch(2, 'Halo'); a.setPatch(1, 'Deep sub'); a.S.tracks[0].mix.space = .3; a.S.patterns[0].bars = 4; }),
    steps: [
      { t: 'Songs like Lilith are barely about the beat. They are slow chords in a huge room, with one voice stacked until it sounds like angels. Hold a few pads: these are your chords.', part: 'Chords in a cathedral', at: tr(2, on('sound', null, '#pads')), ok: a => count(a) >= 3, auto: a => tap(a, 12, 13, 14), need: a => { a.track(2); a.go('sound'); } },
      { t: 'Tap Steps. First turn the yellow knob, Length, to 16, so a chord lasts a whole bar. Then tap pad 1. That is Am9, soft and dark.', at: tr(2, on('steps', 0, a => { const e = ev(a, 2).find(e => !e.s); return e ? (e.l >= 12 ? '' : picked(0) ? knob(2) : pad(1)) : +q('#vals>:nth-child(2) b')?.textContent >= 12 ? q('#bar0:not(.on)') ? '#bar0' : rows(a, 0) || pad(1) : knob(2); })), ok: a => ev(a, 2).some(e => !e.s && e.l >= 12), auto: a => { a.go('steps', 0); a.put(2, 0, [0], .8, 16); }, need: a => { a.rec(false); a.track(2); a.turn('steps', 0); a.sel(0); a.press('bar0'); } },
      perBar('Three more, one for each bar. Tap 2 on the screen, tap the arrow until it says F9, then pad 1. Bar 3 gets C9, bar 4 gets G9. Dark first, then it opens up.', 2, [0, 5, 2, 6], .8, 16, { need: a => { a.track(2); a.go('steps', 0); } }),
      START('Press play and leave it running. Slow is the point.'),
      { t: 'Give it a cathedral. Tap FX, then Space at the top. Blue knob, Room, to 4.5. White knob, Shimmer, to 35. Red knob, Width, to 75. Headphones make this part magic.', at: on('fx', 1, `${knob(1)},${knob(3)},${knob(4)}`), ok: a => a.S.master.shimmer >= .2, auto: a => { a.go('fx', 1); set(a, a.S.master, { room: 4.5, shimmer: .35, width: .75 }, 'knob:shimmer'); } },
      { t: 'Now send the chords into that room. Tap Mix, then Keys, and turn the red knob, Space, to 55. They hang in the air.', at: on('mix', 0, tr(2, knob(4))), ok: a => a.S.tracks[2].mix.space >= .4, auto: a => { a.track(2); a.go('mix', 0); set(a, a.S.tracks[2].mix, { space: .55 }, 'knob:space'); }, need: a => a.turn('mix', 0) },
      SING('Now you. Headphones on, tap Sing over your loop. After four clicks sing “aah”, hum, or say a line. It does not need to be good. Tap Stop when it has gone round. Shy? Practice voice.', { part: 'Your voice' }),
      HEAR,
      { t: 'Tap Voice at the top. Yellow knob, Tune, to 100: it pulls you onto the right notes. White knob, Choir, to 70: one of you becomes a crowd.', at: on('tape', 3, a => a.tape?.tune >= .5 ? knob(3) : knob(2)), ok: a => a.tape?.tune >= .5 && a.tape.choir >= .4, auto: a => { a.go('tape', 3); set(a, a.tape, { tune: 1, choir: .7 }, 'knob:vtune', 'knob:choir'); } },
      { t: 'Tap Move at the top and turn the white knob, Swell, to 40. A ghostly breath now leads into every word. Then tap Put it in the loop.', at: on('tape', 5, a => a.tape?.swell ? '#drop' : knob(3)), ok: a => a.seen.has('drop'), auto: a => { a.go('tape', 5); set(a, a.tape, { swell: .4 }, 'knob:swell'); a.drop(); } },
      { t: 'Same voice, second job. On Bend, yellow knob, Smear, to 100, blue knob, Colour, to Dark 30. Put it in the loop again. You are now the fog behind your own song.', at: on('tape', 4, a => !(a.tape?.smear >= .7) ? knob(2) : !(a.tape.colour <= -.15) ? knob(1) : '#drop'), ok: a => a.seen.has('drop') && a.tape?.smear >= .7, auto: a => { a.go('tape', 4); set(a, a.tape, { smear: 1, colour: -.3 }, 'knob:smear'); a.drop(); } },
      SING('The secret ingredient. Tap Cut, then Load, then Sing over your loop, and this time whisper a line, like a voice message late at night.', { need: a => a.go('tape') }),
      { t: 'On Bend, turn the blue knob to Thin 50 and the white one, Grit, to 20. An old phone. Then Put it in the loop.', at: on('tape', 4, a => !(a.tape?.colour >= .3) ? knob(1) : !(a.tape.grit >= .1) ? knob(3) : '#drop'), ok: a => a.seen.has('drop') && a.tape?.colour >= .3, auto: a => { a.go('tape', 4); set(a, a.tape, { colour: .5, grit: .2 }, 'knob:colour'); a.drop(); } },
      perBar('One long, soft bass note under each chord. Tap Bass, then Steps. Length 16 again, then pad 1 of every bar: A, F, C, G, the same names as your chords.', 1, [0, 5, 2, 6], .7, 14, { part: 'The ground', need: a => { a.rec(false); a.turn('steps', 0); if (a.mode === 'steps') a.press('bar0'); }, ok: a => inBars(a, 1) >= 3 }),
      { t: 'Not a beat, a heartbeat. Tap Drums, pick Long kick with the arrow, and tap pads 1 and 9. Then tap Repeat bar, so it lasts all four.', at: tr(0, on('steps', null, a => q('#bar0:not(.on)') ? '#bar0' : rows(a, 1) || join([0, 8].filter(s => !a.has(0, 1, [s])).map(s => pad(s + 1))) || '#repeatbar')), ok: a => inBars(a, 0, 1) >= 3, auto: a => { a.track(0); a.go('steps'); a.sel(1); a.put(0, 1, [0, 8, 16, 24, 32, 40, 48, 56], .6); }, need: a => { a.rec(false); a.go('steps'); a.press('bar0'); } },
      { t: 'Tap Mix, then More at the top. White knob, Pump, to 45 on Keys, then on Cuts 1. With every heartbeat the whole choir breathes in and swells back.', at: a => on('mix', 1, a.S.tracks[2].mix.pump >= .38 ? tr(3, knob(3)) : tr(2, knob(3)))(a), ok: a => a.S.tracks[2].mix.pump >= .38 && a.S.tracks[3].mix.pump >= .35, auto: a => { a.go('mix', 1); a.S.tracks[3].mix.pump = .45; set(a, a.S.tracks[2].mix, { pump: .45 }, 'knob:pump'); }, need: a => a.turn('mix', 0) },
      ADD('These songs begin as a whisper and end as a flood. Tap Song, then Add to song four times.', 4, { part: 'Whisper to flood' }),
      { t: 'Tap Timeline. In the first block, tap the lanes Drums, Bass and Cuts 1 to silence them, and drag the Filter line down at its start. A whisper behind a door.', tl: 1, at: inTl(), hot: a => [0, [0, 1, 3].find(l => !silent(a, 0, l)) ?? 5], ok: a => silent(a, 0, 0, 1, 3) && a.S.song[0].f0 < -.2, auto: a => { a.timeline(); Object.assign(a.S.song[0].off, { 0: true, 1: true, 3: true }); set(a, a.S.song[0], { f0: -.7 }, 'arrange'); }, need: lined },
      BUILD('Tap the top of the third block, then Make a build. The fourth block is the flood: everything on.', 2),
      BOUNCE('Tap FX, then Record mix. When it stops you have a song with your own voice in it. Send it to someone.'),
    ],
  },
  (() => {
    const major = a => a.S.scale.startsWith('Major'), home = a => major(a) ? 2 : 0, second = a => major(a) ? 3 : 5;
    return {
      id: 'tame', sec: 1, name: 'Tame Impala: one line to a whole song', mins: 20, got: 'One line from a record, and the whole band around it is yours.', about: 'Record a line from New Person, Same Old Mistakes, lift the voice out, and build the whole band around it.',
      begin: fresh({ name: 'My flip', bpm: 84, key: 0, scale: 'Minor', swing: 54 }, a => { a.S.tracks[0].kit = 'Dust'; a.setPatch(1, 'Round bass'); a.setPatch(2, 'Aurora'); }),
      steps: [
        LOADIT('Play New Person, Same Old Mistakes from 1:10, in a tab or Spotify, and record 20 seconds. At 1:19 the band drops out: that line is yours. On a phone, use your Mac or the mic. No song? Practice tape.', { part: 'Catch the line' }),
        WHO,
        { t: 'Find the thin part of the wave: there the band is gone. Drag the blue edge to the first word, tap Whole bars, then Play cut. Two bars is about right.', at: on('tape', 0, a => `#screen,${a.seen.has('whole') ? '#cutplay' : '#whole'}`), ok: a => a.seen.has('cutplay') && ['handle', 'knob:start', 'whole'].some(x => a.seen.has(x)), auto: a => { const t = a.tape, b = t.name !== 'Practice tape' && t.bpm && best(a, [70, 90], b => b.to - b.from); if (b) t.start = Math.max(b.from - .1, b.rise ? b.to - 480 / t.bpm : b.from); if (t.bpm) Object.assign(t, { end: Math.min(t.buf.duration, t.start + 480 / t.bpm), bars: 2 }); a.whole(); a.cutplay(); a.seen.add('whole'); }, need: a => a.go('tape', 0) },
        { t: 'Tap Fit at the top, then Use tempo. Your song now runs at the speed of the record, about 76. You did not need to know the number.', at: on('tape', 1, '#usebpm'), ok: a => Math.abs(a.S.bpm - (a.tape?.bpm || a.S.bpm)) < 1 && (!a.tape?.bpm || a.mode === 'tape' && a.page === 1), auto: a => { a.go('tape', 1); a.press('usebpm'); } },
        { t: 'Tap Match key. Now every pad you play fits the notes of this song. That is the hard part of music, done by a button.', at: on('tape', 1, '#matchkey'), ok: a => a.seen.has('matchkey'), auto: a => { a.matchkey(); a.seen.add('matchkey'); }, need: a => a.go('tape', 1) },
        { t: 'Tap Voice at the top and turn the blue knob to Only 100. Singers sit in the middle of a recording, so this keeps the middle. A little ghost of the band stays. It hides under yours.', at: on('tape', 3, knob(1)), ok: a => a.tape?.voice >= .6, auto: a => { a.go('tape', 3); set(a, a.tape, { voice: 1 }, 'knob:voice'); } },
        SEND('Tap Chop at the top. 8 pieces, cut by Hits so words stay whole, then Send to pads. Tap through them: you are holding the line in your hands.', 8, 'Hits'),
        beat('The band left, so you are the band. Kick on pads 1, 4 and 11. It should trip over itself a little.', 0, [0, 3, 10], .95, { part: 'The band' }),
        beat('Snare on pads 5 and 13, where people clap.', 2, [4, 12], .9),
        { t: 'Now ghosts. Add a snare on 8 and 10, hold each one until it gets a yellow ring, and turn the blue knob, Loudness, to 25. You feel them more than you hear them.', at: tr(0, on('steps', 0, a => { const s = [7, 9].find(s => !ev(a, 0).some(e => e.p === 2 && e.s === s && e.v < .5)); return s == null ? '' : rows(a, 2) || (picked(s) ? knob(1) : pad(s + 1)); })), ok: a => ev(a, 0).some(e => e.p === 2 && e.v < .5), auto: a => a.put(0, 2, [7, 9], .25), need: a => { a.track(0); a.go('steps', 0); a.sel(2); } },
        beat('Hat on every odd pad.', 4, EVEN, .5),
        { t: 'Tap Mix, then Swirl at the top. With Drums picked, turn the red knob, Squash, to 75. Crushed, breathing drums: that is the famous sound.', at: on('mix', 2, tr(0, knob(4))), ok: a => a.S.tracks[0].mix.squash >= .5, auto: a => { a.track(0); a.go('mix', 2); set(a, a.S.tracks[0].mix, { squash: .75 }, 'knob:squash'); }, need: a => { a.track(0); a.turn('mix', 0); } },
        { t: 'Crushed drums sound big even when they are quiet. Tap Track at the top and turn the blue knob, Level, down to 50. Now there is room for everyone else.', at: on('mix', 0, tr(0, knob(1))), ok: a => a.S.tracks[0].mix.level <= .58, auto: a => { a.track(0); a.go('mix', 0); set(a, a.S.tracks[0].mix, { level: .5 }, 'knob:level'); }, need: a => a.track(0) },
        { t: 'Tap Steps, then Groove at the top. White knob, Bars, to 2. Your beat repeats, and there is room for the whole line.', at: on('steps', 1, knob(3)), ok: a => a.S.patterns[a.E.pat].bars >= 2, auto: a => { a.go('steps', 1); a.bars(2); }, need: a => { a.track(0); a.turn('steps', 0); } },
        { t: 'In this kind of song the bass sings. Tap Bass, press record, then play, and make something that climbs: start on the dot, step up, come back down. Short notes, and leave holes.', at: tr(1, recording('#pads')), ok: played(5, 1), auto: a => puts(a, 1, [[0, 0, 3], [3, 0, 1], [6, 2, 2], [10, 4, 1.5], [12, 3, 2], [14, 2, 1], [16, 1, 3], [19, 1, 1], [22, 3, 2], [26, 5, 1.5], [28, 4, 2], [30, 2, 1]].map(([s, p, l]) => [s, p + home(a), l])), need: a => { a.rec(false); a.go('sound'); } },
        perBar(a => `Two chords. Tap Keys, then Steps. Length 16, then ${a.name(2, home(a))} on pad 1 of bar 1 and ${a.name(2, second(a))} on pad 1 of bar 2. Rocking between two chords is where the dizzy feeling lives.`, 2, [home, second], .75, 16, {
          at: tr(2, on('steps', 0, a => { if (+q('#vals>:nth-child(2) b')?.textContent < 12) return knob(2); const b = [0, 1].find(b => !ev(a, 2).some(e => Math.floor(e.s / 16) === b)); return b == null ? '' : q(`#bar${b}:not(.on)`) ? '#bar' + b : rows(a, [home, second][b](a)) || pad(1); })),
          need: a => { a.rec(false); a.turn('steps', 0); if (a.mode === 'steps') a.press('bar0'); },
        }),
        { t: 'Make them turn. Tap Mix, then Swirl at the top. Blue knob, Swirl, to 60, white knob, Chorus, to 40. The chords start circling your head.', at: on('mix', 2, tr(2, `${knob(1)},${knob(3)}`)), ok: a => a.S.tracks[2].mix.swirl >= .4, auto: a => { a.go('mix', 2); set(a, a.S.tracks[2].mix, { swirl: .6, chorus: .4 }, 'knob:swirl'); }, need: a => { a.track(2); a.turn('mix', 0); } },
        { t: 'This record is wide. Tap FX, then Space at the top, and turn the red knob, Width, to 80. Headphones on for this one.', at: on('fx', 1, knob(4)), ok: a => a.S.master.width >= .7, auto: a => { a.go('fx', 1); set(a, a.S.master, { width: .8 }, 'knob:width'); } },
        { t: 'Tap Cuts 1, press record, then play. Drop the words where they feel right. Late is good. Try the last word twice.', part: 'Bring the voice in', at: tr(3, recording('#pads')), ok: played(3, 3, 2), auto: a => puts(a, 3, [[0, 0], [4, 1], [8, 2], [14, 3], [20, 4], [24, 5], [28, 5]], .9, 4), need: a => { a.rec(false); a.go('sound'); } },
        { t: 'Tap Mix. With Cuts 1 picked, turn the blue knob, Level, all the way up, and the white one, Echo, to 35. The voice leads now, and its last word trails away.', at: on('mix', 0, tr(3, `${knob(1)},${knob(3)}`)), ok: a => a.S.tracks[3].mix.echo >= .25, auto: a => { a.track(3); a.go('mix', 0); set(a, a.S.tracks[3].mix, { level: 1, echo: .35 }, 'knob:echo'); }, need: a => { a.rec(false); a.turn('mix', 0); } },
        ADD('Tap Song, then Add to song four times. Four rounds of your loop, all the same. Now you make them different.', 4, { part: 'Make it travel' }),
        { t: 'Tap Timeline. In the first block, silence Drums and drag the Filter line to the bottom at its start. The song climbs out of the water.', tl: 1, at: inTl(), hot: a => [0, silent(a, 0, 0) ? 5 : 0], ok: a => silent(a, 0, 0) && a.S.song[0].f0 < -.3, auto: a => { a.timeline(); a.S.song[0].off[0] = true; set(a, a.S.song[0], { f0: -1 }, 'arrange'); }, need: lined },
        BUILD('Tap the top of the third block, then Make a build. It lifts, the bass leaves, then the fourth block lands.', 2),
        { t: 'Tap the top of the last block, then the right arrow next to Effect until it says Tape stop. The song slows down and dies, like a hand on a record.', tl: 1, at: inTl(a => a.block === a.S.song.length - 1 && '.tl-fx button:last-child'), hot: a => a.block !== a.S.song.length - 1 && [a.S.song.length - 1, -1], ok: a => a.S.song.at(-1)?.fx === 6, auto: a => { a.timeline(); set(a, a.S.song.at(-1), { fx: 6, fxLen: 8 }, 'arrange'); }, need: lined },
        BOUNCE('Tap FX, then Record mix. You took one line from a record and made everything else. That is the whole job, start to finish.'),
      ],
    };
  })(),
  {
    id: 'abyss', sec: 1, name: 'The Abyss: flip the verse', mins: 12, got: 'You turned someone else’s verse into a loop of your own.', about: 'The Weeknd and Lana Del Rey, turned into your own slow, heavy loop. Bring the song file.',
    begin: fresh({ name: 'Abyss flip', bpm: 82, key: 0, scale: 'Minor', swing: 54 }, a => { a.S.tracks[0].kit = 'Dust'; a.setPatch(1, 'Slide 808'); a.setPatch(2, 'Midnight'); }),
    steps: [
      LOADIT('Tempo and key are set close to the original. Record The Abyss from a browser tab or Spotify, open your own file, or use the practice tape for now.', { part: 'Find four bars' }),
      { t: 'Lana’s verse is near the end. Tap the wave to listen from there, pinch to zoom. Look for a voice standing nearly alone.', at: on('tape', 0, '#screen,#cutplay'), ok: a => a.seen.has('scrub') || a.seen.has('cutplay'), auto: a => a.cutplay(), need: a => a.go('tape', 0) },
      { t: 'Put Start on the first word and End about four bars later, with the blue and yellow knobs. Loop it with Play cut and count 1-2-3-4. If it stumbles, move End.', at: on('tape', 0, `${knob(1)},${knob(2)},#cutplay`), ok: a => a.seen.has('cutplay') && ['knob:start', 'knob:end', 'handle'].some(x => a.seen.has(x)), auto: a => { a.cutplay(); a.seen.add('handle'); }, need: a => a.go('tape', 0) },
      { t: 'The song’s tempo drifts, so trust your count. Tap Fit at the top, set the blue knob, Bars, to what you counted and leave Fit on Stretch. Now it locks to your drums.', part: 'Make them yours', at: on('tape', 1, knob(1)), ok: a => a.mode === 'tape' && a.page === 1 && a.tape?.fit !== 'Off', auto: a => a.go('tape', 1) },
      { t: 'Turn the white knob, Pitch, down 2 or 3 for that slowed, underwater voice. Then tap Match key so your bass and chords follow it down.', at: on('tape', 1, `${knob(3)},#matchkey`), ok: a => a.seen.has('matchkey'), auto: a => { a.tape.pitch = -2; a.matchkey(); a.seen.add('matchkey'); }, need: a => a.go('tape', 1) },
      { t: 'Tap Chop at the top. Set the yellow knob, Cut by, to Hits so words stay whole, keep 8 or 16 pieces, and Send to pads.', at: on('tape', 2, `${knob(2)},#send`), ok: a => a.seen.has('send'), auto: a => { a.go('tape', 2); a.tape.method = 'Hits'; a.send(); } },
      { t: 'Play around until three or four pads make a new phrase. Repeat one word. Leave gaps. Then press record and play, and perform it.', at: a => tr(cut(a), on('sound', null, '#pads,#rec,#play'))(a), ok: played(3, cut, 2), auto: a => puts(a, cut(a), [[0, 0], [3, 0], [6, 1], [12, 3]], .9, 3), need: a => { a.track(cut(a)); a.go('sound'); } },
      beat('Heavy drums. Kick on 1, 8 and 11. Slow tempo plus late kicks is the mood.', 0, [0, 7, 10], .95, { part: 'Put a band under it', need: a => { a.rec(false); a.track(0); a.go('steps'); a.sel(0); a.press('bar0'); } }),
      beat('Snare on pads 5 and 13.', 2, [4, 12], .9),
      { t: 'Bass by ear. Tap Bass and hold the pad with a dot under your loop. If it rubs, move up a pad until it melts in. Then record two long notes.', at: tr(1, a => a.E.rec ? (a.E.playing ? '#pads' : '#play') : '#pads .home,#rec'), ok: played(2, 1), auto: a => puts(a, 1, [[0, 0, 7], [8, 5, 7]]), need: a => { a.rec(false); a.track(1); a.go('sound'); } },
      { t: 'Make room. Tap Mix, pick your Cuts track and turn the yellow knob, Filter, a little to the right. That clears out the song’s own bass so yours can live there.', part: 'Mix it', at: a => on('mix', 0, tr(cut(a), knob(2)))(a), ok: a => a.S.tracks[cut(a)].mix.filter > .15, auto: a => { a.track(cut(a)); a.go('mix', 0); set(a, a.S.tracks[cut(a)].mix, { filter: .35 }, 'knob:filter'); }, need: a => { a.rec(false); a.turn('mix', 0); } },
      { t: 'Now the breathing. Tap More at the top and turn the white knob, Pump, to 60 on the Cuts track. Every kick makes the voice duck and swell back.', at: a => on('mix', 1, tr(cut(a), knob(3)))(a), ok: a => a.S.tracks[cut(a)].mix.pump >= .5, auto: a => { a.track(cut(a)); a.go('mix', 1); set(a, a.S.tracks[cut(a)].mix, { pump: .6 }, 'knob:pump'); } },
      { t: 'Tap Track at the top. Add Echo 30, the white knob, and Space 25, the red one, to the voice. That is the flip.', at: a => on('mix', 0, tr(cut(a), `${knob(3)},${knob(4)}`))(a), ok: a => a.S.tracks[cut(a)].mix.echo >= .15 && a.S.tracks[cut(a)].mix.space >= .1, auto: a => { a.go('mix', 0); set(a, a.S.tracks[cut(a)].mix, { echo: .3, space: .25 }, 'knob:echo'); } },
    ],
  },
  {
    id: 'video', sec: 1, name: 'Play a video like an instrument', mins: 5, got: 'Anything that rings can be an instrument.', about: 'Film any sound, spread it over the pads as notes, and save the result as a video.', begin: fresh({ name: 'Video instrument', bpm: 96, scale: 'Minor penta' }), steps: [
      { t: 'Find something that rings: a glass, a pan, or sing “ooh”. Tap Record a video, make the sound a few times, then Stop and use this.', at: a => q('#livestop') ? '#livestop' : a.mode !== 'tape' ? btn('tape') : '#video,#open', ok: a => !!a.tape, auto: a => a.practice(), need: a => a.go('tape') },
      { t: 'Close in on one good sound. Drag the edges so your cut starts right on it and ends as it fades. Play cut to check.', at: on('tape', 0, `${knob(1)},${knob(2)},#cutplay`), ok: a => a.seen.has('cutplay'), auto: a => a.cutplay(), need: a => a.go('tape', 0) },
      { t: 'Tap Chop at the top, turn Cut by to Notes and tap Send to pads. The app works out which note your sound is and tunes it to your key.', at: on('tape', 2, a => a.tape?.method === 'Notes' ? '#send' : knob(2)), ok: a => a.seen.has('notes'), auto: a => { a.go('tape', 2); a.tape.method = 'Notes'; a.send(); } },
      { t: 'Low notes at the bottom, high at the top. Play a tune. If you filmed it, the screen shows your video, tinted by note.', at: a => tr(cut(a), on('sound', null, '#pads'))(a), ok: a => count(a) >= 4, auto: a => tap(a, 12, 14, 9, 10), need: a => { a.track(cut(a)); a.go('sound'); } },
      { t: 'Press record, then play, and loop a short tune. Then stop recording and leave it running.', at: a => tr(cut(a), recording('#pads,#rec'))(a), ok: played(4, cut), auto: a => puts(a, cut(a), [[0, 12], [4, 14], [7, 9], [10, 10]], .9, 2), need: a => { a.track(cut(a)); a.go('sound'); } },
      { t: 'Open FX and hold Crush, then Underwater, then Backwards. They change the picture as well as the sound. When it looks good, tap Record video.', at: on('fx', null, '#pads,#filmit'), ok: a => count(a, 'fx:') >= 3, auto: a => { a.go('fx'); hit(a, [PADKEYS[11], PADKEYS[8], PADKEYS[5]], true); }, need: a => { a.rec(false); a.play(); } },
    ],
  },
];
