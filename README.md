# Scrap 16

A pocket sampler and synth that runs in a phone browser: https://prtk-ch.github.io/synth/

Load a song (or record the mic, a browser tab, or a video), cut out a part, fit it to your tempo and key, and build a track around it. Lessons are built in. Everything stays on your device.

No build step and no dependencies. To run it: `python3 -m http.server`, then open http://localhost:8000. To check the audio maths: `node test.mjs`.

| File | What it does |
| --- | --- |
| `js/dsp.js` | Drums, tempo/key/note detection, time stretch, wav files |
| `js/engine.js` | Mixer, voices, sequencer clock |
| `js/worklet.js` | Live effects and recording, on the audio thread |
| `js/params.js` | Every knob: range and explanation |
| `js/app.js`, `js/art.js` | Interface and screen drawings |
| `js/lessons.js`, `js/demo.js` | Lessons, demo track, practice tape |

Font: [Archivo](https://fonts.google.com/specimen/Archivo), SIL Open Font License.
