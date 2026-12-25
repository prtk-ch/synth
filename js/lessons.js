// The coach. Each step: t = what to do and why, at = what to point at, ok = how it knows you did it, auto = "Do it for me".
// api: S, seen (Set of things you did since the step began), has(track, sound, steps), put(track, sound, steps, loud, len), tape, E
import { row } from './demo.js';
const btn = m => `[data-mode=${m}]`, trk = i => `[data-track="${i}"]`, pad = n => `[data-pad="${n - 1}"]`, knob = i => `[data-knob="${i - 1}"]`;
const go = m => ({ at: btn(m), ok: a => a.mode === m, auto: a => a.go(m) });
const beat = (t, p, steps, v) => ({ t, at: steps.map(s => pad(s + 1)).join(','), ok: a => a.mode === 'steps' && a.has(0, p, steps), auto: a => { a.track(0); a.go('steps'); a.sel(p); a.put(0, p, steps, v); }, need: a => { a.track(0); a.go('steps'); a.sel(p); } });
const START = { t: 'Press play. Leave it running, and change things while it loops.', at: '#play', ok: a => a.E.playing, auto: a => a.play() };
const fresh = o => a => a.fresh(o);
export const LESSONS = [
  {
    id: 'beat', name: 'Your first beat', mins: 4, about: 'Kick, snare, hats, swing. The skeleton of almost every song.', begin: fresh({ name: 'First beat', bpm: 84 }), steps: [
      { t: 'These 16 pads are drums. Hit a few. Pad 1 is the kick, pad 3 the snare, pad 5 the hat.', at: '#pads', ok: a => [...a.seen].filter(x => x.startsWith('pad:')).length >= 4, auto: a => [0, 2, 4, 3].forEach(p => a.tap(p)), need: a => { a.track(0); a.go('sound'); } },
      { t: 'Now make them play themselves. Open Steps: the pads become one bar of time, read left to right, four beats of four.', ...go('steps') },
      START,
      beat('Kick on pads 1 and 9. That is beat one and beat three, the floor of the song.', 0, [0, 8]),
      { t: 'Tap the arrow beside "Kick" on the screen until it says Snare. That picks which drum you are placing.', at: '#next', ok: a => a.selected === 2, auto: a => a.sel(2) },
      beat('Snare on pads 5 and 13: beats two and four. Your head is nodding to this one.', 2, [4, 12]),
      beat('The Hat is picked for you. Place it on every odd pad. Hats set how fast the song feels.', 4, [0, 2, 4, 6, 8, 10, 12, 14], .6),
      beat('Back to Kick. Add pad 8 and pad 11. Kicks between the beats are what turn a march into a groove.', 0, [7, 10]),
      { t: 'Tap Steps again to turn to its second page, Groove. Turn Swing to about 58 and feel the hats lean back.', at: `${btn('steps')},${knob(2)}`, ok: a => a.S.swing >= 55, auto: a => { a.go('steps', 1); a.S.swing = 58; } },
      { t: 'That is a beat. Now make it yours: open Sound, hit a pad, and turn the four knobs. The screen explains each one.', at: btn('sound'), ok: a => [...a.seen].some(x => /^knob:(tune|decay|tone|drive)/.test(x)), auto: a => { a.go('sound'); a.seen.add('knob:tune'); } },
    ],
  },
  {
    id: 'notes', name: 'Bass and chords', mins: 5, about: 'Play in key without knowing any theory.', begin: async a => { await a.fresh({ name: 'Bass and chords', bpm: 84, swing: 56 }); a.fill([...row(0, [0, 7, 10]), ...row(2, [4, 12]), ...row(4, [0, 2, 4, 6, 8, 10, 12, 14], .55)]); }, steps: [
      { t: 'Pick the Bass track. The pads are now notes, low at the bottom, high at the top. All of them are in key, so nothing you press is wrong.', at: trk(1), ok: a => a.trackNow === 1, auto: a => a.track(1), need: a => a.go('sound') },
      { t: 'Play some. The pads with a dot are the home note, C. Tunes feel finished when they land there.', at: '#pads', ok: a => [...a.seen].filter(x => x.startsWith('pad:')).length >= 4, auto: a => [12, 14, 13, 9].forEach(p => a.tap(p)) },
      START,
      { t: 'Press record, then play a few low notes along with the kick. It loops, so take your time. Mistakes: Undo.', at: '#rec', ok: a => a.S.patterns[a.E.pat].ev[1].length >= 3, auto: a => { a.put(1, 0, [0, 7], .9, 3); a.put(1, 5, [10], .8, 4); } },
      { t: 'Press record again to stop recording. The loop keeps what you played.', at: '#rec', ok: a => !a.E.rec, auto: a => a.rec(false) },
      { t: 'Now Keys. Each pad here is a full chord. Hold one of the bottom pads.', at: trk(2), ok: a => a.trackNow === 2 && [...a.seen].some(x => x.startsWith('pad:')), auto: a => { a.track(2); a.tap(12); } },
      { t: 'Put two chords in: open Steps, pick C with the arrows, and tap pad 1. Then pick A♭ and tap pad 9. Dark, right?', at: `${btn('steps')},${pad(1)},${pad(9)}`, ok: a => a.S.patterns[a.E.pat].ev[2].length >= 2, auto: a => { a.go('steps'); a.put(2, 0, [0], .7, 8); a.put(2, 5, [8], .7, 8); } },
      { t: 'Those chords are short. In Steps, hold pad 1 for a moment to pick that chord, then turn Length up to about 8. Do the same with pad 9.', at: knob(2), ok: a => a.S.patterns[a.E.pat].ev[2].some(e => e.l >= 4), auto: a => a.S.patterns[a.E.pat].ev[2].forEach(e => e.l = 8), need: a => a.go('steps', 0) },
      { t: 'Go to Sound and turn to the Filter page. Sweep Tone slowly from low to high. That one knob is half of electronic music.', at: `${btn('sound')},${knob(1)}`, ok: a => a.seen.has('knob:cutoff'), auto: a => { a.go('sound', 1); a.seen.add('knob:cutoff'); } },
    ],
  },
  {
    id: 'chop', name: 'Chop a song', mins: 5, about: 'Load a tape, find four bars, spread them over the pads.', begin: fresh({ name: 'First chop', bpm: 84 }), steps: [
      { t: 'Tape is where songs come in.', ...go('tape') },
      { t: 'Load the practice tape. It is a small original song made for this lesson.', at: '#practice', ok: a => a.tape, auto: a => a.practice() },
      { t: 'The bright part of the wave is your cut. Drag its edges, then press Play cut to loop it.', at: '#cutplay', ok: a => a.seen.has('cutplay'), auto: a => a.cutplay(), need: a => a.go('tape', 0) },
      { t: 'Loops only work if they are a whole number of bars. Tap Whole bars and the end moves to the nearest one.', at: '#whole', ok: a => a.seen.has('whole'), auto: a => a.whole(), need: a => a.go('tape', 0) },
      { t: 'The tape runs at 92 and your song at 84. Tap Tape again for the Fit page. Stretch makes the cut last exactly your bars without changing its pitch.', at: btn('tape'), ok: a => a.mode === 'tape' && a.page === 1 && a.tape.fit !== 'Off', auto: a => a.go('tape', 1) },
      { t: 'Turn the page once more to Chop, then tap Send to pads. Sixteen pieces, sixteen pads.', at: `${btn('tape')},#send`, ok: a => a.seen.has('send'), auto: a => { a.go('tape', 2); a.send(); } },
      { t: 'Play the pads in the wrong order. That is the whole trick: same sounds, new song.', at: '#pads', ok: a => [...a.seen].filter(x => x.startsWith('pad:')).length >= 5, auto: a => [0, 4, 2, 9, 5].forEach(p => a.tap(p)), need: a => a.go('sound') },
      { t: 'Found an order you like? Press record, then play, and perform it in. You get four clicks first.', at: '#rec,#play', ok: a => a.S.patterns[a.E.pat].ev[a.trackNow].length >= 3, auto: a => [[0, 0], [4, 2], [8, 0], [11, 5]].forEach(([s, p]) => a.put(a.trackNow, p, [s], .9, 3)) },
      { t: 'Turn to the Flip page in Sound and set Direction to Backward on one pad. Instant mystery.', at: `${btn('sound')},${knob(1)}`, ok: a => a.seen.has('knob:dir'), auto: a => { a.go('sound', 2); a.S.tracks[a.trackNow].pads[0].dir = 'Backward'; a.seen.add('knob:dir'); }, need: a => { a.rec(false); a.go('sound'); } },
    ],
  },
  {
    id: 'abyss', name: 'Flip The Abyss', mins: 12, about: 'The Weeknd and Lana Del Rey, turned into your own slow, heavy loop. Bring the song file.', begin: async a => { await a.fresh({ name: 'Abyss flip', bpm: 82, key: 0, scale: 'Minor', swing: 54 }); a.S.tracks[0].kit = 'Dust'; a.setPatch(1, 'Slide 808'); a.setPatch(2, 'Midnight'); }, steps: [
      { t: 'Tempo is set to 82 and key to C minor, close to the original. Open your file of The Abyss, or use the practice tape for now.', at: '#open,#practice', ok: a => a.tape, need: a => a.go('tape') },
      { t: 'Lana’s verse is near the end. Tap the wave to listen from there, pinch to zoom. Look for a voice standing nearly alone.', at: '#screen', ok: a => a.seen.has('scrub') || a.seen.has('cutplay'), auto: a => a.cutplay(), need: a => a.go('tape', 0) },
      { t: 'Put Start on the first word and End about four bars later. Loop it with Play cut and count 1-2-3-4. If it stumbles, move End.', at: `${knob(1)},${knob(2)},#cutplay`, ok: a => a.seen.has('cutplay') && (a.seen.has('knob:start') || a.seen.has('knob:end') || a.seen.has('handle')), auto: a => { a.seen.add('cutplay'); a.seen.add('handle'); } },
      { t: 'The song’s tempo drifts, so trust your count. On the Fit page set Bars to what you counted and leave Fit on Stretch. Now it locks to your drums.', at: `${btn('tape')},${knob(1)}`, ok: a => a.mode === 'tape' && a.page === 1 && a.tape.fit !== 'Off', auto: a => a.go('tape', 1) },
      { t: 'Turn Pitch down 2 or 3 for that slowed, underwater voice. Then tap Match key so your bass and chords follow it down.', at: `${knob(3)},#matchkey`, ok: a => a.seen.has('matchkey'), auto: a => { a.tape.pitch = -2; a.matchkey(); }, need: a => a.go('tape', 1) },
      { t: 'Chop page. Set "Cut by" to Hits so words stay whole, keep 8 or 16 pieces, and Send to pads.', at: `${btn('tape')},${knob(2)},#send`, ok: a => a.seen.has('send'), auto: a => { a.go('tape', 2); a.tape.method = 'Hits'; a.send(); } },
      { t: 'Play around until three or four pads make a new phrase. Repeat one word. Leave gaps. Then press record and play, and perform it.', at: '#pads,#rec', ok: a => a.S.patterns[a.E.pat].ev[a.trackNow].length >= 3, auto: a => [[0, 0], [3, 0], [6, 1], [12, 3]].forEach(([s, p]) => a.put(a.trackNow, p, [s], .9, 3)), need: a => a.go('sound') },
      { t: 'Heavy drums. Kick on 1, 8 and 11, snare on 5 and 13. Slow tempo plus late kicks is the mood.', at: [1, 8, 11].map(pad).join(), ok: a => a.has(0, 0, [0, 7, 10]) && a.has(0, 2, [4, 12]), auto: a => { a.put(0, 0, [0, 7, 10], .95); a.put(0, 2, [4, 12], .9); }, need: a => { a.rec(false); a.track(0); a.go('steps'); a.sel(0); } },
      { t: 'Bass by ear. Hold the pad with a dot under your loop. If it rubs, move up a pad until it melts in. Then record two long notes.', at: `${trk(1)},#pads,#rec`, ok: a => a.S.patterns[a.E.pat].ev[1].length >= 2, auto: a => { a.put(1, 0, [0], .9, 7); a.put(1, 5, [8], .9, 7); }, need: a => { a.track(1); a.go('sound'); } },
      { t: 'Make room. In Mix, pick your Cuts track and push Filter a little to the right. That clears out the song’s own bass so yours can live there.', at: `${btn('mix')},${trk(3)},${knob(2)}`, ok: a => a.S.tracks[3].mix.filter > .15 || a.S.tracks[4].mix.filter > .15, auto: a => { a.go('mix'); a.S.tracks[3].mix.filter = .35; a.S.tracks[4].mix.filter = .35; a.apply(); } },
      { t: 'Now the breathing. Second page of Mix: turn Pump up to 60 on the Cuts track. Every kick makes the voice duck and swell back.', at: `${btn('mix')},${knob(3)}`, ok: a => Math.max(a.S.tracks[3].mix.pump, a.S.tracks[4].mix.pump) >= .5, auto: a => { a.go('mix', 1); a.S.tracks[3].mix.pump = .6; a.apply(); } },
      { t: 'Add Echo 30 and Space 25 to the voice on the first Mix page. That is the flip. Build it into a song in the next lesson.', at: `${btn('mix')},${knob(3)},${knob(4)}`, ok: a => [3, 4].some(i => a.S.tracks[i].mix.echo >= .15 && a.S.tracks[i].mix.space >= .1), auto: a => { a.go('mix', 0); Object.assign(a.S.tracks[3].mix, { echo: .3, space: .25 }); a.apply(); } },
    ],
  },
  {
    id: 'video', name: 'Play a video like an instrument', mins: 5, about: 'Film any sound, spread it over the pads as notes, and save the result as a video.', begin: fresh({ name: 'Video instrument', bpm: 96, scale: 'Minor penta' }), steps: [
      { t: 'Find something that rings: a glass, a pan, or sing “ooh”. Tap Record a video, make the sound a few times, then Stop and use this.', at: '#video,#open', ok: a => a.tape, auto: a => a.practice(), need: a => a.go('tape') },
      { t: 'Close in on one good sound. Drag the edges so your cut starts right on it and ends as it fades. Play cut to check.', at: `${knob(1)},${knob(2)},#cutplay`, ok: a => a.seen.has('cutplay'), auto: a => a.cutplay(), need: a => a.go('tape', 0) },
      { t: 'On the Chop page, turn Cut by to Notes and tap Send to pads. The app works out which note your sound is and tunes it to your key.', at: `${btn('tape')},${knob(2)},#send`, ok: a => a.seen.has('notes'), auto: a => { a.go('tape', 2); a.tape.method = 'Notes'; a.send(); } },
      { t: 'Low notes at the bottom, high at the top. Play a tune. If you filmed it, the screen shows your video, tinted by note.', at: '#pads', ok: a => [...a.seen].filter(x => x.startsWith('pad:')).length >= 4, auto: a => [12, 14, 9, 10].forEach(p => a.tap(p)), need: a => a.go('sound') },
      { t: 'Press record, then play, and loop a short tune. Then stop recording and leave it running.', at: '#rec,#play', ok: a => a.S.patterns[a.E.pat].ev[a.trackNow].length >= 4, auto: a => [[0, 12], [4, 14], [7, 9], [10, 10]].forEach(([s, p]) => a.put(a.trackNow, p, [s], .9, 2)) },
      { t: 'Open FX and hold Crush, then Underwater, then Backwards. They change the picture as well as the sound. When it looks good, tap Record video.', at: `${btn('fx')},#pads,#filmit`, ok: a => [...a.seen].filter(x => x.startsWith('fx:')).length >= 3, auto: a => { a.go('fx'); [11, 8, 5].forEach(i => a.seen.add('fx:' + i)); }, need: a => { a.rec(false); a.play(); } },
    ],
  },
  {
    id: 'finish', name: 'Turn a loop into a song', mins: 6, about: 'Arrange, perform with effects, and save a file you can send.', begin: a => { if (!a.S.patterns[a.E.pat].ev.flat().length) return a.demo(); }, steps: [
      { t: 'A loop is not a song until something changes. Open Song. Each pad is now a whole pattern.', ...go('song') },
      { t: 'Tap Copy to next. You are now on an identical copy, free to change it without losing the first.', at: '#copy', ok: a => a.seen.has('copy'), auto: a => a.copy(), need: a => a.go('song') },
      { t: 'The best change is taking something away. In Mix, or in Steps with Clear, remove the drums or the bass from this copy.', at: `${btn('steps')},#clear`, ok: a => a.seen.has('clear'), auto: a => a.clear(), need: a => { a.track(0); a.go('steps'); } },
      { t: 'Back in Song, pick a pattern and tap Add to song. Do it four times or more: quiet one, full one, full one, quiet one.', at: `${btn('song')},#add`, ok: a => a.seen.has('add') && a.S.song.length >= 4, auto: a => { a.go('song'); while (a.S.song.length < 4) a.add(); a.add(); } },
      { t: 'Tap Play song so it lights up, then press play. It now walks through your list.', at: '#songon,#play', ok: a => a.E.songOn && a.E.playing, auto: a => { a.songOn(true); a.play(); }, need: a => a.go('song') },
      { t: 'Open FX and hold a pad while it plays. Repeat 16 before a drop, Underwater for a verse, Tape stop to end.', at: `${btn('fx')},#pads`, ok: a => [...a.seen].filter(x => x.startsWith('fx:')).length >= 3, auto: a => { a.go('fx'); [2, 8, 6].forEach(i => a.seen.add('fx:' + i)); } },
      { t: 'Now take a recording. Tap Record mix, play your song and throw effects at it, then tap again to save the file.', at: '#bounce', ok: a => a.seen.has('bounced'), auto: a => { a.seen.add('bounced'); }, need: a => a.go('fx') },
    ],
  },
];
