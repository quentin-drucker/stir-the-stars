# Stir the Stars

Up to a million glowing particles that you can stir by hand and play with sound: built-in music, whatever your
computer is playing, your own files, or your voice.

![The particles moving to a house track, changing from a spiral galaxy to a vibrating plate, a sun, a wormhole and a tide](docs/images/hero.webp)

**[Play it in your browser](https://quentin-drucker.github.io/stir-the-stars/)**. There is nothing to install. Everything pictured here was captured from
the running app.

## Five shapes, all driven by sound

**Galaxy.** Bass and treble light up different arms. Sound starts at the core and travels outward, so the
outer stars show what you heard a moment ago.

![A spiral galaxy from above with a bright pink core, pink inner arms and blue outer arms](docs/images/galaxy.webp)

**Wormhole.** The same stars, streaming past you down a twisting tunnel.

![Pink, blue and orange stars streaking around a dark opening](docs/images/wormhole.webp)

**Plate.** Sand on a vibrating metal plate gathers where the metal stays still. The stars do the same here, and the
pattern changes with the pitch.

![Three different symmetrical line patterns in pink, orange and blue](docs/images/plate.webp)

**Sun** and **Tide.** A ball whose surface swells with the music, and a landscape of sound rolling toward you.

| Sun | Tide |
| --- | --- |
| ![A glowing ball with a pink middle and blue poles](docs/images/sun.webp) | ![Ridges of light, pink in the middle and blue at the edges](docs/images/tide.webp) |

## Stir it

Move the cursor to carve through the stars. Press and hold to gather them, then let go.

![A cursor carving loops through the galaxy, gathering it into a bright ball, then releasing it](docs/images/stir.webp)

## Add your voice

Turn on **Voice** and a green ring appears around the music. It rests as a thin line, and bursts outward when you
speak. When the music stops, your voice moves everything.

![Left: a thin green ring around the galaxy while nobody speaks. Right: the ring flaring outward during speech](docs/images/voice.webp)

## The controls

Before you press play, the sign is unlit and the galaxy drifts quietly. Press play and both come alive. While music
plays, the controls fade out if you leave them alone.

![The app split diagonally: unlit and calm before play on the left, lit and glowing during music on the right](docs/images/interface.webp)

There are six looks to choose from: Tube, Flyer, Rack, Ticker, Atlas and Bubble. Each one restyles the controls and
recolors the stars.

![The six looks in a grid: neon sign, yellow gig poster, synthesizer panel, LED board, star chart and candy vinyl](docs/images/looks.webp)

| Do this | To |
| --- | --- |
| Move the cursor | Stir the stars |
| Press and hold, then let go | Gather them, then make them burst |
| Right-drag, scroll | Look around, zoom (two fingers on touch) |
| Space | Play or pause |
| 1 to 5 | Galaxy, Plate, Sun, Wormhole, Tide |
| L, H, F | Next look, hide controls, full screen |

## Sound

**Built-in music.** Eight tracks: house, ambient, lo-fi, synthwave, drum and bass, classical, chiptune and a
rainstorm. Every one is synthesized in the browser by [`src/music.js`](src/music.js), with no recordings or samples.
Seven are original; the eighth is J. S. Bach's Prelude in C (1722), which is in the public domain.

**This computer** works in Chrome and Edge. The browser asks what to share: pick a tab or your entire screen, and
switch on "Also share audio". Only the sound is used, and nothing is recorded or sent anywhere.

## Run it locally

    npm install
    npm run dev

`npm test` checks the audio analysis. `npm run build` writes the site to `dist/`.

The [master plan](docs/PLAN.md) explains how sound becomes motion, and the [style guide](docs/STYLE.md) covers the
interface. Fonts are open source, under the SIL Open Font License.
