// One keyboard map, used by the machine itself and by the Mac page that plays the phone.
// Left hand: the 16 pads. Right hand: Bass or Keys, always in key. Everything else drives the machine.
const pads = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyZ', 'KeyX', 'KeyC', 'KeyV'];
const notes = ['KeyN', 'KeyM', 'Comma', 'Period', 'Slash', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP']; // low to high
export const MAP = {
  ...Object.fromEntries(pads.map((c, i) => [c, { pad: i }])), ...Object.fromEntries(notes.map((c, i) => [c, { note: i }])),
  Digit5: { track: 0 }, Digit6: { track: 1 }, Digit7: { track: 2 }, Digit8: { track: 3 }, Digit9: { track: 4 },
  Space: { act: 'play' }, Enter: { act: 'rec' }, Backspace: { act: 'undo' }, Digit0: { act: 'mute' }, KeyT: { act: 'page' }, KeyB: { act: 'swap' }, KeyG: { act: 'latch' },
  BracketLeft: { act: 'mode-' }, BracketRight: { act: 'mode+' }, Backslash: { act: 'prev' }, Quote: { act: 'next' }, Minus: { act: 'oct-' }, Equal: { act: 'oct+' },
  ArrowLeft: { act: 'knob-' }, ArrowRight: { act: 'knob+' }, ArrowUp: { act: 'turn+' }, ArrowDown: { act: 'turn-' },
};
// How the keyboard looks: [code, printed letter, width in keys]
const k = (s, codes) => [...s].map((ch, i) => [codes[i], ch, 1]), L = s => [...s].map(c => 'Key' + c);
export const ROWS = [
  [...k('1234567890-=', [...'1234567890'].map(d => 'Digit' + d).concat('Minus', 'Equal')), ['Backspace', '⌫', 1.6]],
  [[null, '', .6], ...k('QWERTYUIOP[]', L('QWERTYUIOP').concat('BracketLeft', 'BracketRight')), ['Backslash', '\\', 1]],
  [[null, '', .9], ...k('ASDFGHJKL;', L('ASDFGHJKL').concat('Semicolon')), ['Quote', "'", 1], ['Enter', '⏎', 1.7]],
  [['ShiftLeft', '⇧', 1.4], ...k('ZXCVBNM,./', L('ZXCVBNM').concat('Comma', 'Period', 'Slash')), ['ShiftRight', '⇧', 1.2]],
  [[null, '', 3], ['Space', '', 5.2], [null, '', .6], ['ArrowLeft', '←', 1], ['ArrowUp', '↑', 1], ['ArrowDown', '↓', 1], ['ArrowRight', '→', 1]],
];
export const NAMES = { play: 'Play', rec: 'Record', undo: 'Undo', mute: 'Mute', page: 'Page', swap: 'Bass/Keys', prev: 'Previous', next: 'Next', latch: 'Keep FX', 'mode-': 'Mode', 'mode+': 'Mode', 'oct-': 'Lower', 'oct+': 'Higher', 'knob-': 'Knob', 'knob+': 'Knob', 'turn+': 'Turn', 'turn-': 'Turn' };
