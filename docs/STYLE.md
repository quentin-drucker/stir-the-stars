# Style guide

## Rules every look follows

- **The stars are the picture.** The interface sits at the edges, never over the center, and fades out
  after a few seconds of stillness while sound is playing.
- **One markup, many looks.** A look is a block in `looks.css` plus a star palette in `looks.js`. Looks may
  move, reshape and re-letter anything. They may not add or remove controls.
- **Each look is an object from the world of music or the night sky**, not a color theme. If two looks
  differ only in color, one of them should go.
- **Color means something.** Each palette has four sound colors, `low`, `mid`, `high` and `voice`. The level
  meters use the same four, so the interface is the legend for the stars.
- **Motion in the interface answers a person or a sound.** Nothing loops for decoration.
- **Words are plain and in sentence case.** Buttons say what happens. Errors say what to do next.

## Floor

- Text contrast at least 4.5:1 on its own backing. Text never sits bare on moving stars without one.
- Targets at least 32 px (44 px on touch). Visible keyboard focus in every look.
- `prefers-reduced-motion` removes camera drift, flashes and shockwave light.
- Beat light is capped so the full screen never flashes.

## Tube, the chosen look

**Light means on.** If everything glows, glow says nothing and the interface fights the stars.

- **Unlit:** panels are dark acrylic on four chrome standoffs, with a hairline edge and no glow. Inactive glyphs
  and secondary text are cool glass gray, `#b3a6bd`.
- **Lit:** only the active shape, the playing track, the chosen source, the play button and live meters. A lit
  tube has a near-white core with its color in the halo, never a solid colored line.
- **The sign** is cool glass until sound starts, strikes on once, then its backlight follows the bass.
- **Color jobs:** pink is the music, blue the shape and settings, orange the transport and source, green the voice.
- **Meters** show their full length as unlit glass, so a quiet band reads as quiet, not missing.
- **Shape glyphs** are single-stroke tube drawings on a 24-unit grid, 1.7 units wide with round ends.

## The looks

| Look | Object | Type | Layout |
| --- | --- | --- | --- |
| Tube | A neon shop sign | Tilt Neon | Sign on top, tubes at the sides, transport below |
| Flyer | A wheat-pasted gig poster | Anton, Barlow Condensed | One solid block down the left |
| Rack | A synthesizer faceplate | Barlow Condensed | Hardware strip along the bottom, real knobs |
| Ticker | A venue's LED board | Doto | Full-width board across the top |
| Atlas | An engraved star chart | Cormorant Infant | A dial on the left, a ruled index on the right |
| Bubble | Inflated candy vinyl | Bagel Fat One | Loose balloons around the edges |
