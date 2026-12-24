# Master plan

**Goal:** a particle galaxy that is satisfying to touch and visibly *played* by sound. Someone watching
with the interface hidden should be able to tell that the picture is following the music or the voice.

## How sound becomes motion

| You hear | You see |
| --- | --- |
| Any frequency | Its own place in the shape. In the galaxy, bass and treble sit on different arms. |
| The last two seconds | A wave traveling outward. Each star shows what was heard a moment ago, delayed by its distance. |
| A kick or drum hit | A shockwave from the center that lifts and lights the stars it passes. |
| Overall loudness | Faster spin, faster flow, more light. |
| A held note (Plate shape) | The nodal pattern a real vibrating plate forms at that pitch. |
| Your voice | A separate ring, in its own color, around the shape. |

## Where sound comes from

One main source at a time: **built-in music**, **this computer**, or **a file**. Choosing one stops the
others, so a captured computer never hears the app's own music twice.

- **This computer** uses the browser's own screen-share prompt. The user picks a tab or the whole screen
  each time, the browser shows its sharing indicator, and nothing is installed. A web page cannot listen to
  a computer silently, and this one does not try to. Only the sound is used; the picture is discarded.
- **Voice** is a separate switch, off by default.
  - While music is playing, voice moves only the voice ring. Music keeps the galaxy. They cannot clash.
  - When the main source goes quiet for about a second, voice takes over the whole shape.
  - A gate learns how much music leaks from the speakers into the microphone and ignores that much.
- Nothing is recorded, stored or sent. Analysis happens in the tab.

## Music and licensing

Every built-in track is synthesized in the browser from code in `src/music.js`. There are no recordings or
samples, so there is nothing to license. Seven pieces are original; the eighth is Bach's Prelude in C
(1722), long in the public domain.

## Structure

| File | Job |
| --- | --- |
| `src/analysis.js` | Spectrum to bands, levels, beats; the voice gate. Pure, tested in Node. |
| `src/audio.js` | Sources, playback, permissions. |
| `src/music.js` | The eight tracks. |
| `src/stars.js` | Particle simulation and rendering, all on the GPU. |
| `src/shaders.js` | The five shapes and the forces. |
| `src/looks.js`, `src/looks.css` | The six interface looks. |
| `src/main.js` | Wires it together. |

## Milestones

1. Sound-driven galaxy, five shapes, built-in music, computer and voice input, six looks. *(this version)*
2. Quentin picks a look: **Tube** (2026-12-23), refined. The other five stay in the gallery for now.
3. Publish to GitHub Pages.
