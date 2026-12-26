# Scrap 16

A pocket sampler and synth that runs in a phone browser: https://prtk-ch.github.io/synth/

Load a song (or record the mic, a browser tab, or a video), cut out a part, fit it to your tempo and key, bend it, sing over it, and build a track around it. Lessons are built in, and a Mac can be used as the keyboard.

Your songs and recordings stay on your device, with two exceptions:

- **What song?** sends 9 seconds of your cut to AudD, only when you ask.
- **The Mac link** uses PeerJS's public server to introduce the two devices. Keys and sound then go directly between them. If the network blocks a direct connection, PeerJS's public relay passes them along, encrypted.

No build step. The one outside library, PeerJS, is a file in `vendor/`. To run it: `python3 -m http.server`, then open http://localhost:8000. To check the audio maths: `node test.mjs`, `node test-bend.mjs` and `node test-sing.mjs`.

| File | What it does |
| --- | --- |
| `js/dsp.js` | Drums, tempo/key/note detection, time stretch, wav files |
| `js/bend.js` | Vocal remove and the sound bending knobs |
| `js/sing.js` | Tuning a voice to your key, and the choir |
| `js/engine.js` | Mixer, voices, sequencer clock |
| `js/worklet.js` | Live effects and recording, on the audio thread |
| `js/params.js` | Every knob: range and explanation |
| `js/app.js`, `js/art.js` | Interface and screen drawings |
| `js/timeline.js`, `timeline.css` | The whole song, left to right |
| `js/store.js`, `js/files.js` | Saving on the device, and song files |
| `js/who.js` | "What song?" |
| `js/keys.js`, `js/link.js`, `keys.html` | The Mac keyboard |
| `vendor/peerjs.min.js` | PeerJS, for the Mac link |
| `js/lessons.js`, `js/demo.js` | Lessons, demo track, practice tape |
| `guide.html` | The written guide |
| `test.mjs`, `test-bend.mjs`, `test-sing.mjs` | Checks for the audio maths |

## Credits

- [PeerJS](https://peerjs.com), MIT licence, in `vendor/peerjs.LICENSE`.
- [AudD](https://audd.io) names songs. Optional, and used only when you ask.
- Font: [Archivo](https://fonts.google.com/specimen/Archivo), SIL Open Font License.
