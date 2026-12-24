# Stir the Stars

A galaxy of up to a million glowing particles that you can stir by hand and play with sound: built-in music,
whatever your computer is playing, your own files, or your voice.

**[Play it](https://quentin-drucker.github.io/stir-the-stars/)**

## Run it

    npm install
    npm run dev

`npm test` checks the audio analysis. `npm run build` writes the site to `dist/`.

## Play with it

| | |
| --- | --- |
| Move the cursor | Stir the stars |
| Press and hold, then let go | Gather them, then burst |
| Right-drag, scroll | Look around, zoom (two fingers on touch) |
| Space | Play or pause |
| 1 to 5 | Galaxy, Plate, Sun, Wormhole, Tide |
| L, H, F | Next look, hide controls, full screen |

**This computer** works in Chrome and Edge. The browser asks what to share: pick a tab or your entire screen, and
switch on "Also share audio". Only the sound is used, and nothing is recorded or sent anywhere.

## Music

Every track is synthesized in the browser by `src/music.js`. There are no recordings or samples. Seven are
original; the eighth is J. S. Bach's Prelude in C (1722), which is in the public domain.

Fonts are open source, under the SIL Open Font License.

See [docs/PLAN.md](docs/PLAN.md) and [docs/STYLE.md](docs/STYLE.md).
