// Every knob: its name, its range, and what it does in plain words (shown on screen while you turn it).
import { NOTES, SCALES, CHORDS } from './dsp.js';
import { WAVES } from './engine.js';
const pct = v => Math.round(v * 100) + '', hz = v => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v) + '', sec = v => v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(1) + ' s', st = v => (v > 0 ? '+' : '') + Math.round(v), bi = (l, r) => v => Math.abs(v) < .02 ? 'Off' : (v < 0 ? l : r) + ' ' + Math.round(Math.abs(v) * 100);
const n = (l, h, min, max, d, f = pct, o = {}) => ({ l, h, min, max, d, f, ...o }), pick = (l, h, opts, d = opts[0], f = v => v) => ({ l, h, opts, d, f });
export const frac = v => ({ .25: '¼', .5: '½' })[v] || v;

export const PARAM = {
  // drum pads
  tune: n('Tune', 'Higher or lower. One step is one key on a piano.', -24, 24, 0, st, { step: 1 }),
  decay: n('Decay', 'How long it rings. Short is tight and dry, long is boomy.', .05, 1, 1),
  tone: n('Tone', 'Takes the brightness off. Lower is darker and further away.', 0, 1, 1),
  drive: n('Drive', 'Pushes the sound until it gets rough. A little adds weight, a lot adds dirt.', 0, 1, 0),
  level: n('Level', 'How loud it is. If one thing gets lost, turn the others down first.', 0, 1, .8),
  pan: n('Pan', 'Left or right. Keep kick and bass in the middle, spread everything else.', -1, 1, 0, bi('L', 'R')),
  late: n('Late', 'Plays this drum a few milliseconds late. A slightly late snare feels lazy and heavy.', 0, 45, 0, v => Math.round(v) + ' ms'),
  wob: n('Wobble', 'Random pitch drift, like a worn tape. Makes repeats feel less robotic.', 0, 1, 0),
  // synth: source
  wave: pick('Wave', 'The raw shape. Sine is pure, triangle soft, saw bright and buzzy, square hollow.', WAVES, 'sawtooth', v => ({ sawtooth: 'Saw' })[v] || v[0].toUpperCase() + v.slice(1)),
  detune: n('Spread', 'Two copies, slightly out of tune with each other. That is what sounds wide and lush.', 0, 50, 0, v => Math.round(v) + ' ct'),
  sub: n('Sub', 'Adds a deep, soft note underneath. You feel it more than you hear it.', 0, 1, 0),
  fm: n('Metal', 'Adds a ring of metal. Low is like a bell, high clangs.', 0, 1, 0),
  // synth: filter
  cutoff: n('Tone', 'Low is muffled, high is bright. The most useful knob on any synth.', 60, 16000, 2000, hz, { log: 1 }),
  reso: n('Bite', 'Makes Tone bite. High up, it whistles and squelches when you turn Tone.', .3, 20, 1, v => v.toFixed(1), { log: 1 }),
  env: n('Sweep', 'Each note starts bright and goes dark. This is the "pew" in a plucked sound.', 0, 5, 0, v => v.toFixed(1) + ' oct'),
  air: n('Air', 'Mixes in breathy noise.', 0, 1, 0),
  // synth: envelope
  a: n('Attack', 'How slowly a note fades in. Short starts at once, long swells like a wave.', .002, 3, .005, sec, { log: 1 }),
  d: n('Decay', 'How fast it drops after the first hit.', .03, 4, .4, sec, { log: 1 }),
  s: n('Sustain', 'How loud it stays while you hold the pad. At zero it dies away by itself.', 0, 1, .6),
  r: n('Release', 'How long it rings after you let go.', .02, 5, .2, sec, { log: 1 }),
  // synth: motion
  rate: n('Rate', 'How fast the sound moves by itself.', .05, 14, 4, v => v.toFixed(2) + ' Hz', { log: 1 }),
  depth: n('Depth', 'How far it moves. Small amounts feel alive, big amounts feel seasick.', 0, 1, 0),
  dest: pick('Moves', 'What moves: Tone goes wah wah, Pitch wavers like a singer, Level pulses.', ['Tone', 'Pitch', 'Level']),
  glide: n('Glide', 'Slides from the last note into the next one, like an 808 bass.', 0, .5, 0, sec),
  // synth: hands
  chord: pick('Chord', 'One pad plays a whole chord. Every note stays in your key, so it cannot clash.', Object.keys(CHORDS)),
  strum: n('Strum', 'Plays the notes of a chord one after another, like a thumb across guitar strings.', 0, 220, 0, v => Math.round(v) + ' ms'),
  oct: n('Octave', 'Moves all the pads higher or lower.', -2, 2, 0, st, { step: 1 }),
  voices: pick('Voices', 'Many lets notes overlap. One cuts the last note off, which is right for bass.', ['Many', 'One']),
  // cuts on pads
  ca: n('Start', 'Where this pad starts. Trim until it begins right on a hit.', 0, 1, 0, v => (v * 100).toFixed(1)),
  cb: n('End', 'Where this pad stops.', 0, 1, 1, v => (v * 100).toFixed(1)),
  pitch: n('Pitch', 'Like changing the speed of a record: higher is also faster.', -24, 24, 0, st, { step: 1 }),
  ctone: n('Tone', 'Takes the brightness off this piece. That leaves room for your own drums.', 100, 18000, 18000, hz, { log: 1 }),
  fin: n('Fade in', 'Softens the start. Raise it slightly if you hear a click.', .001, 1, .003, sec, { log: 1 }),
  fout: n('Fade out', 'Softens the end.', .003, 2, .02, sec, { log: 1 }),
  play: pick('Plays', 'Once runs to the end. Hold stops when you let go. Loop goes round while held.', ['Once', 'Hold', 'Loop']),
  dir: pick('Direction', 'Backward is the quickest way to make a familiar song unrecognisable.', ['Forward', 'Backward']),
  over: pick('Overlap', 'Cut means a new pad silences the last, the classic chopped sound. Layer lets them pile up.', ['Cut', 'Layer']),
  // steps
  v: n('Loudness', 'How hard this step hits. Uneven loudness is most of what makes a beat groove.', .05, 1, .85),
  l: n('Length', 'How many steps the note is held. 16 is a whole bar.', .25, 32, 1, v => v < 10 ? v.toFixed(v % 1 ? 2 : 0) : Math.round(v), { log: 1, q: v => v < 1 ? Math.max(.25, Math.round(v * 4) / 4) : Math.round(v) }),
  n: n('Nudge', 'Slightly early or late. Try the snare a touch late.', -.45, .45, 0, bi('Early', 'Late')),
  c: n('Chance', 'How often this step plays. At 50 it only comes now and then, so the loop stays fresh.', .05, 1, 1, v => Math.round(v * 100) + '%'),
  roll: n('Roll', 'Splits one step into quick repeats. That is the trap hi-hat.', 1, 6, 1, v => '×' + Math.round(v), { step: 1 }),
  swing: n('Swing', 'Delays every second step. 50 is straight, 58 has bounce, 66 is a shuffle.', 50, 72, 50, v => Math.round(v), { step: 1 }),
  bars: pick('Bars', 'How long the pattern is before it repeats. One bar is 16 steps.', [1, 2, 4]),
  quant: pick('Snap', 'On moves what you record to the nearest step. Off keeps your real timing.', ['On', 'Off']),
  // mixer
  filter: n('Filter', 'Left goes underwater, right goes thin. Sweep it to build tension.', -1, 1, 0, bi('Low', 'High')),
  echo: n('Echo', 'Sends it into the echo, which repeats in time with the beat.', 0, 1, 0),
  space: n('Space', 'Puts it in a big room. Leave kick and bass out of it, or the low sounds turn to mud.', 0, 1, 0),
  pump: n('Pump', 'The kick pushes this track down for a moment. You know it from every big synth-pop record.', 0, 1, 0),
  len: n('Recover', 'How slowly it comes back after the kick.', 0, 1, .5),
  vol: n('Volume', 'Overall loudness.', 0, 1, .85), warm: n('Warmth', 'Gentle tape-style distortion across everything.', 0, 1, .15), glue: n('Glue', 'Squeezes loud and quiet together so it sounds like one record.', 0, 1, .3),
  dark: n('Darkness', 'Darkens the echo and the room so they sit behind the music.', 0, 1, .5),
  echoTime: pick('Echo time', 'Gap between echoes, in steps. 3 is the classic bouncing echo.', [1, 2, 3, 4, 6, 8]),
  echoFb: n('Repeats', 'How many times the echo comes back.', 0, .92, .45), room: n('Room', 'Size of the room. A bigger one rings for longer.', .3, 5, 2.5, v => v.toFixed(1) + ' s', { log: 1 }),
  shimmer: n('Shimmer', 'The room sings back an octave higher. A little is heavenly, a lot is a cathedral of angels.', 0, 1, 0),
  width: n('Width', 'Spreads the sound left and right. Best on headphones. The low end stays in the middle.', 0, 1, .5),
  swirl: n('Swirl', 'The sound turns in slow circles, like a plane passing overhead. The signature of psychedelic records.', 0, 1, 0),
  swirlRate: n('Speed', 'How fast the swirl goes round. Slow is dreamy, fast is dizzy.', .05, 6, .35, v => v.toFixed(2) + ' Hz', { log: 1 }),
  chorus: n('Chorus', 'Makes one sound seem like several, slightly out of tune. The glow of old synths.', 0, 1, 0),
  squash: n('Squash', 'Crushes loud and quiet together until it pumps and crackles. Made for drums.', 0, 1, 0),
  // song
  bpm: n('Tempo', 'Beats per minute. Slow R&B is 65 to 90, house 120 to 128.', 50, 180, 84, v => v.toFixed(v % 1 ? 1 : 0), { step: 1 }),
  key: pick('Key', 'The home note. Everything you play moves with it. Match it to your sample.', NOTES.map((_, i) => i), 0, v => NOTES[v]),
  scale: pick('Scale', 'The set of notes you are allowed. Minor is sad, Major is happy, Phrygian is menacing.', Object.keys(SCALES)),
  // tape
  start: n('Start', 'Where your cut begins. With Snap on, it jumps to the nearest hit.', 0, 1, 0, null), end: n('End', 'Where your cut ends.', 0, 1, 1, null),
  slide: n('Slide', 'Moves the whole cut along the song without changing its length.', 0, 1, 0, null), zoom: n('Zoom', 'Look closer. You can also pinch the wave.', 0, 1, 0, null),
  tbars: pick('Bars', 'How many bars your cut really is. Count four beats per bar while it loops.', [.25, .5, 1, 2, 4, 8], 4, frac),
  fit: pick('Fit', 'Makes the cut last exactly that many bars. Stretch keeps the pitch. Repitch is like slowing a record.', ['Stretch', 'Repitch', 'Off']),
  tpitch: n('Pitch', 'Moves the song up or down without changing its speed. Down 2 or 3 gives that slowed, heavy feel.', -12, 12, 0, st, { step: 1 }),
  tbpm: n('Song tempo', 'The speed the app heard. If it feels half or double, turn it until the bar lines meet the beats.', 50, 200, 84, v => v ? v.toFixed(1) : '?', { step: .1 }),
  count: pick('Pieces', 'How many pads to spread the cut over. 1 puts the whole cut on a single pad.', [1, 2, 4, 8, 16], 16),
  method: pick('Cut by', 'Beat makes equal pieces. Hits cuts where sounds start. Notes turns one sound into an instrument, tuned to your key.', ['Beat', 'Hits', 'Notes']),
  to: pick('Send to', 'Which track gets it. Put one song on each to mix two together.', [3, 4], 3, v => 'Cuts ' + (v - 2)),
  voice: n('Voice', 'Left takes the singer out, right keeps only the singer. Works on stereo recordings.', -1, 1, 0, bi('Out', 'Only')),
  vtune: n('Tune', 'Pulls your singing onto the notes of your key. All the way up is the robot voice from the radio.', 0, 1, 0),
  choir: n('Choir', 'Turns one voice into many, all in your key.', 0, 1, 0),
  shine: n('Shine', 'Brings out breath and sparkle, like singing close to a good microphone.', 0, 1, 0),
  swell: n('Swell', 'A ghostly rise that leads into every word.', 0, 1, 0),
  colour: n('Colour', 'Left is dark and underwater, right is thin like a phone speaker.', -1, 1, 0, bi('Dark', 'Thin')),
  smear: n('Smear', 'Melts the sound into a cloud. Turn it all the way up and a voice becomes a pad.', 0, 1, 0),
  grit: n('Grit', 'Dirt. Low is warm tape, high is a broken speaker.', 0, 1, 0),
  gate: pick('Gate', 'Chops the sound on and off in time with your beat.', ['Off', '1/4', '1/8', '1/16', '1/8 trip']),
  wobble: n('Wobble', 'Pitch drifts like an old cassette.', 0, 1, 0),
  fall: n('Fall', 'The end slows down and drops, like someone pulled the plug.', 0, 1, 0),
  back: pick('Direction', 'Plays the whole cut backward.', ['Forward', 'Backward']),
  first: n('First pad', 'Which pad to start filling from, so you can keep what is already there.', 1, 16, 1, v => Math.round(v), { step: 1 }),
};
// Each mode has pages of four knobs. Tap the mode again to turn the page.
const pg = (name, art, ...k) => ({ name, art, k });
export const PAGES = {
  tape: [pg('Cut', 'tape', 'start', 'end', 'slide', 'zoom'), pg('Fit', 'tape', 'tbars', 'fit', 'tpitch', 'tbpm'), pg('Chop', 'tape', 'count', 'method', 'to', 'first'), pg('Voice', 'tape', 'voice', 'vtune', 'choir', 'shine'), pg('Bend', 'tape', 'colour', 'smear', 'grit', 'wobble'), pg('Move', 'tape', 'gate', 'fall', 'swell', 'back')],
  drum: [pg('Hit', 'drum', 'tune', 'decay', 'tone', 'drive'), pg('Place', 'drum', 'level', 'pan', 'late', 'wob')],
  synth: [pg('Source', 'osc', 'wave', 'detune', 'sub', 'fm'), pg('Filter', 'filter', 'cutoff', 'reso', 'env', 'air'), pg('Shape', 'env', 'a', 'd', 's', 'r'), pg('Motion', 'lfo', 'rate', 'depth', 'dest', 'glide'), pg('Hands', 'keys', 'chord', 'strum', 'oct', 'voices')],
  cut: [pg('Trim', 'cut', 'ca', 'cb', 'pitch', 'ctone'), pg('Fade', 'cut', 'fin', 'fout', 'level', 'play'), pg('Flip', 'cut', 'dir', 'over', 'pan', 'wob')],
  steps: [pg('Step', 'roll', 'v', 'l', 'n', 'c'), pg('Groove', 'roll', 'roll', 'swing', 'bars', 'quant')],
  mix: [pg('Track', 'mix', 'level', 'filter', 'echo', 'space'), pg('More', 'mix', 'pan', 'drive', 'pump', 'len'), pg('Swirl', 'mix', 'swirl', 'swirlRate', 'chorus', 'squash'), pg('Master', 'mix', 'vol', 'warm', 'glue', 'dark')],
  fx: [pg('Effects', 'fx', 'filter', 'echoTime', 'echoFb', 'room'), pg('Space', 'fx', 'room', 'dark', 'shimmer', 'width')],
  song: [pg('Song', 'song', 'bpm', 'key', 'scale', 'swing')],
};
export const ALIAS = { ca: 'a', cb: 'b', ctone: 'tone', roll: 'r', tbars: 'bars', tpitch: 'pitch', tbpm: 'bpm', vtune: 'tune' }; // knob id -> field on the object it edits
