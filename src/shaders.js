// The simulation. Every star's position and velocity live in two textures; `sim` moves them all once
// per frame, and `draw` turns each into a small soft streak along its direction of travel.

const common = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
#define TAU 6.2831853
uniform float uTime, uMorph;
uniform int uFrom, uTo;
`;

export const quad = /* glsl */`
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0., 1.); }
`;

export const sim = /* glsl */`
${common}
uniform sampler2D tPos, tVel, tHist;   // tHist: x = frequency, y = moments in time; r = main, g = voice
uniform float uDt, uHead, uSpin, uFlow, uReset;
uniform float uBass, uMid, uHigh, uLevel, uReact, uSwirl, uVoiceOn, uVoiceLevel, uVoiceTone;
uniform vec4 uPlate;                   // plate mode numbers: from (x,y) to (z,w)
uniform float uPlateMix;
uniform vec3 uRayO, uRayD, uDrag;
uniform float uStir, uHold, uBurst;
uniform vec2 uShock[4];                // radius, strength
layout(location = 0) out vec4 oPos;    // xyz, flow phase
layout(location = 1) out vec4 oVel;    // xyz, packed tone (integer) + heat (fraction)

vec4 rand4(ivec2 p) {                  // PCG hash: the same four numbers for a star on every frame
  uvec4 v = uvec4(p.x, p.y, p.x ^ 7919, p.y + 104729) * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return vec4(v >> 8u) / 16777216.;
}
vec2 gauss(vec2 u) { return sqrt(-2. * log(u.x + 1e-6)) * vec2(cos(TAU * u.y), sin(TAU * u.y)); }
float heard(float band, float ago) {
  return texture(tHist, vec2(band, (uHead - max(ago, .025) * 60.) / 128.)).r * uReact;
}
float voiced(float band, float ago) {
  return texture(tHist, vec2(band, (uHead - max(ago, .025) * 60.) / 128.)).g;
}
float mirror(float turns) { return abs(fract(turns) * 2. - 1.); }

// Standing wave on a plate, and its slope. Sand gathers where the value is zero.
vec3 plate(vec2 p, vec2 m) {
  vec2 a = 3.14159 * m.x * p, b = 3.14159 * m.y * p;
  return vec3(cos(a.x) * cos(b.y) - cos(b.x) * cos(a.y),
    3.14159 * (-m.x * sin(a.x) * cos(b.y) + m.y * sin(b.x) * cos(a.y)),
    3.14159 * (-m.y * cos(a.x) * sin(b.y) + m.x * cos(b.x) * sin(a.y)));
}

struct Star { vec3 at; float tone, heat, phase; };

Star galaxy(vec4 h, vec4 k) {
  Star o;
  if (k.x < .13) {                     // the core: a ball that swells with the bass
    vec2 g = gauss(h.xy), g2 = gauss(h.zw);
    vec3 p = vec3(g.x, g2.x * .62, g.y) * .55 * (1. + uBass * uReact * .75);
    float c = cos(uSpin * 1.6), s = sin(uSpin * 1.6);
    p.xz = mat2(c, s, -s, c) * p.xz;
    o = Star(p, .06, uBass * .8, 0.);
    return o;
  }
  float s = fract(h.x + uFlow), r = .45 + 6.1 * pow(s, .8);
  float arm = floor(h.y * 4.) * TAU / 4.;
  vec2 g = gauss(h.zw);
  float spread = k.y < .3 ? (k.z - .5) * TAU : g.x * (.16 + .05 * r);
  float a = arm + spread;
  float band = pow(mirror(a / TAU * 2. + .5), 1.15) * .92; // two bass arms, two treble arms
  float e = heard(band, r * .11);
  float wind = log(r + .35) * 2.3;
  float theta = a + wind + uSpin * (1. + .25 / (r + .5));
  r *= 1. + .05 * uBass * uReact;
  o.at = vec3(cos(theta) * r, 0., sin(theta) * r);
  o.at.y = e * (1.1 + .22 * r) * (.55 + .45 * k.w) + g.y * (.07 + .2 * exp(-r));
  o.tone = band; o.heat = e; o.phase = s;
  return o;
}

Star cymatics(vec4 h, vec4 k) {
  float r = sqrt(h.x), a = h.y * TAU;
  vec2 home = r * vec2(cos(a), sin(a)), p = home;
  float settle = .18 + .82 * smoothstep(.02, .3, uLevel * uReact);
  vec3 f;
  for (int i = 0; i < 5; i++) {        // walk downhill to the nearest quiet line
    f = mix(plate(p, uPlate.xy), plate(p, uPlate.zw), uPlateMix);
    p -= clamp(f.x * f.yz / (dot(f.yz, f.yz) + 4.), -.05, .05) * settle;
  }
  float e = heard(mix(.02, .9, r), r * .25);
  float hop = abs(f.x) * uLevel + e * .5;
  p += gauss(h.zw) * .006;
  return Star(vec3(p.x, hop * (.2 + k.w) * .8, p.y) * vec3(6.2, 1.6, 6.2), r * .9, e * .8 + (1. - abs(f.x)) * uLevel * .35, 0.);
}

Star sun(vec4 h, vec4 k) {
  float y = h.x * 2. - 1., a = h.y * TAU + uSpin * .7;
  vec3 d = vec3(sqrt(1. - y * y) * vec2(cos(a), sin(a)), y).xzy;
  float band = pow(abs(y), .8) * .95;
  Star o;
  if (k.x < .3) {                      // corona: streams off the surface
    float s = fract(h.z + uFlow * 1.6), e = heard(band, s * .7);
    float twist = s * 1.6;
    d.xz = mat2(cos(twist), sin(twist), -sin(twist), cos(twist)) * d.xz;
    o = Star(d * (2.3 + s * (2.2 + 4. * e + 1.2 * uHigh)), band, e * (1. - s), s);
  } else {
    float e = heard(band, .06 + .22 * mirror(h.y * 3.));
    float ridge = .75 + .25 * sin(h.y * TAU * 6. + y * 9. + uTime * .4);
    o = Star(d * (2.3 + uBass * uReact * .35 + e * 1.9 * ridge * (.35 + .65 * k.w)), band, e, 0.);
  }
  return o;
}

Star wormhole(vec4 h, vec4 k) {
  float s = fract(h.x + uFlow * 2.2), z = mix(-22., 8., s);
  float turns = h.y + z * .012;
  float band = mirror(h.y * 3.) * .95, e = heard(band, (8. - z) * .045);
  float a = turns * TAU + uSpin * .5;
  float r = 3.1 - e * 1.7 + gauss(h.zw).x * .07 + (k.x < .15 ? k.y * 2.5 : 0.);
  return Star(vec3(cos(a) * r + sin(z * .16 + uTime * .3) * (8. - z) * .045, sin(a) * r + cos(z * .13 + uTime * .23) * (8. - z) * .04, z), band, e, s);
}

Star tide(vec4 h, vec4 k) {
  float x = h.x * 2. - 1., row = floor(h.y * 40.) / 39.;
  float band = pow(abs(x), .85) * .95, e = heard(band, row * 1.5);
  float edge = smoothstep(1., .75, abs(x));
  float wave = sin(x * 5. + row * 7. - uTime * .8) * .1;
  return Star(vec3(x * 8.2, -1.2 + (e * 2.5 + wave) * edge + gauss(h.zw).x * .012, 4.6 - row * 10.5), band, e, 0.);
}

Star shape(int i, vec4 h, vec4 k) {
  Star o;
  if (i == 0) o = galaxy(h, k);
  else if (i == 1) o = cymatics(h, k);
  else if (i == 2) o = sun(h, k);
  else if (i == 3) o = wormhole(h, k);
  else o = tide(h, k);
  return o;
}

Star voiceRing(vec4 h, vec4 k) {
  float a = h.x * TAU, band = mirror(h.x * 4.) * .62 + .08;
  float e = voiced(band, .03 + .1 * h.y);
  float r = 5.2 + e * 1.5 * (h.y - .15) * 1.6 + uVoiceLevel * .3;
  float t = a + uTime * .15;
  vec3 p = vec3(cos(t) * r, 1.1 + uVoiceTone * 1.6 + e * 1.5 * (h.z - .3) + gauss(h.zw).x * .02, sin(t) * r);
  if (uTo == 3) p = vec3(p.x * .42, p.z * .42, 1. + p.y * .6);   // stand it upright to face the camera
  if (uTo == 4) p.xz *= vec2(1.15, .8);
  return Star(p, 1500., .25 + e, 0.);
}

// Swirling currents with no sources or sinks, so stars circulate instead of clumping.
vec3 current(vec3 p, float t) {
  vec3 q = p * .9 + vec3(t * .3, 0., t * .21);
  vec3 a = vec3(sin(q.z) + cos(q.y), sin(q.x) + cos(q.z), sin(q.y) + cos(q.x));
  q = p * 2.3 - vec3(0., t * .5, 0.) + a * .5;
  return a + .5 * vec3(sin(q.z) + cos(q.y), sin(q.x) + cos(q.z), sin(q.y) + cos(q.x));
}

void main() {
  ivec2 id = ivec2(gl_FragCoord.xy);
  vec4 h = rand4(id), k = rand4(id + 4099);
  vec4 P = texelFetch(tPos, id, 0), V = texelFetch(tVel, id, 0);
  vec3 pos = P.xyz, vel = V.xyz;

  float m = smoothstep(k.w * .55, k.w * .55 + .45, uMorph);      // stars change shape at their own moment
  Star goal = shape(uTo, h, k);
  if (m < 1.) {
    Star old = shape(uFrom, h, k);
    goal.at = mix(old.at, goal.at, m);
    goal.tone = mix(old.tone, goal.tone, m);
  }
  bool ring = fract(k.z * 7.31 + k.y) < .075 * uVoiceOn;
  if (ring) goal = voiceRing(h, k);

  // A star that has flowed off the end starts again at the beginning, out of sight.
  bool wrapped = !ring && uMorph >= 1. && goal.phase < P.w - .5;
  if (uReset > .5 || wrapped) {
    oPos = vec4(goal.at, goal.phase);
    oVel = vec4(vec3(0.), floor(clamp(goal.tone, 0., 1.) * 1000.));
    return;
  }

  float stiff = ring ? 15. : mix(6.5, 15., h.w * h.w);           // some snap to the sound, some trail behind
  vec3 force = (goal.at - pos) * stiff * stiff;
  force += current(pos, uTime) * uSwirl * (3. + 16. * uMid + 5. * uLevel) * (ring ? .15 : uTo == 4 ? .12 : uTo == 1 ? .4 : 1.);

  // The hand: swirl around the line of sight under the cursor.
  float along = max(dot(pos - uRayO, uRayD), 0.);
  vec3 away = pos - uRayO - uRayD * along;
  float d = length(away) + 1e-4;
  vec3 out1 = away / d, around = cross(uRayD, out1);
  float near = exp(-d * d / 1.7), wide = exp(-d * d / 9.);
  force += (around * 115. + out1 * 60.) * near * uStir + uDrag * near * 26.;
  force += (-out1 * 210. * smoothstep(0., .5, d) + around * 120.) * wide * uHold;
  vel += (out1 * 17. + around * 6. + vec3(0., 3., 0.)) * wide * uBurst * (.4 + h.z);

  float glow = 0., far = uTo == 3 ? 8. - pos.z : length(pos);
  for (int i = 0; i < 4; i++) {
    float w = (far - uShock[i].x) / .55;
    glow += exp(-w * w) * uShock[i].y;
  }
  if (!ring) force += (normalize(pos + 1e-4) * 22. + vec3(0., uTo == 3 || uTo == 2 ? 0. : 30., 0.)) * glow * uReact;

  vel = (vel + force * uDt) / (1. + stiff * 1.35 * uDt);
  vel *= min(1., 40. / (length(vel) + 1e-4));
  pos += vel * uDt;

  float heat = fract(V.w);
  float want = clamp(goal.heat + glow * .45 * uReact + near * uStir * .5 + wide * uHold * .08 + min(length(vel) * .012, .15), 0., .97);
  heat += (want - heat) * (1. - exp(-uDt / (want > heat ? .025 : .22)));
  oPos = vec4(pos, goal.phase);
  oVel = vec4(vel, floor(ring ? 1500. : clamp(goal.tone, 0., 1.) * 1000.) + clamp(heat, 0., .98));
}
`;

export const drawVertex = /* glsl */`
${common}
uniform sampler2D tPos, tVel;
uniform mat4 projectionMatrix, viewMatrix;
uniform int uSide;
uniform vec2 uView;                    // pixels
uniform float uScale, uLight, uStreak, uVoiceLevel, uIdle;
uniform vec3 uLow, uMidC, uHighC, uVoiceC, uRest;
out vec2 vAt; flat out float vLen; out vec3 vColor;

float ends(int shape, float s, float tone) {
  if (shape == 0) return s == 0. ? 1. : smoothstep(0., .05, s) * smoothstep(1., .8, s);
  if (shape == 2) return s == 0. ? 1. : smoothstep(0., .05, s) * (1. - s) * (1. - s);
  if (shape == 3) return smoothstep(0., .35, s) * smoothstep(1., .93, s);
  return 1.;
}
void main() {
  int id = gl_VertexID / 6, c = gl_VertexID % 6;
  ivec2 t = ivec2(id % uSide, id / uSide);
  vec4 P = texelFetch(tPos, t, 0), V = texelFetch(tVel, t, 0);
  vec2 corner = vec2(c == 1 || c == 2 || c == 4 ? 1. : -1., c == 2 || c == 4 || c == 5 ? 1. : -1.);

  vec4 a = projectionMatrix * viewMatrix * vec4(P.xyz, 1.);
  vec4 b = projectionMatrix * viewMatrix * vec4(P.xyz - V.xyz * uStreak, 1.);
  if (a.w < .4 || b.w < .4) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec2 pa = a.xy / a.w * uView * .5, pb = b.xy / b.w * uView * .5;

  uint q = uint(id) * 747796405u + 2891336453u; q = ((q >> ((q >> 28u) + 4u)) ^ q) * 277803737u;
  float u = float((q >> 22u) ^ q) / 4294967295.;
  float heat = fract(V.w), tone = floor(V.w) / 1000.;
  bool ring = tone > 1.2;

  float size = (.5 + .45 * u + 2.2 * pow(u, 60.)) * (1. + heat * .9) * uScale / a.w;
  float dim = min(1., size / 1.1); dim *= dim;                 // below a pixel, fade instead of shrinking
  size = max(size, 1.1);
  vec2 dir = pa - pb; float len = min(length(dir), uView.y * .12);
  dir = len > .01 ? normalize(dir) : vec2(1., 0.);
  vec2 mid = pa - dir * len * .5;
  vec2 half2 = vec2(len * .5 + size * 2., size * 2.);
  vAt = corner * half2 / size;
  vLen = len * .5 / size;
  gl_Position = vec4((mid + (dir * corner.x * half2.x + vec2(-dir.y, dir.x) * corner.y * half2.y)) / uView * 2., a.z / a.w, 1.);

  vec3 hue = ring ? uVoiceC : tone < .45 ? mix(uLow, uMidC, smoothstep(.08, .45, tone)) : mix(uMidC, uHighC, smoothstep(.45, .85, tone));
  float show = ring ? .25 + uVoiceLevel : mix(ends(uFrom, P.w, tone), ends(uTo, P.w, tone), uMorph);
  float haze = clamp(18. / (a.w * a.w), 0., 1.) * .75 + .25;
  vec3 col = mix(uRest, hue, smoothstep(.0, .3, heat + (ring ? .3 : .08 + .16 * uIdle))) * (1. + 2.4 * uIdle);
  col += hue * heat * heat * 3.4 + vec3(.8) * pow(heat, 6.) * .5;
  vColor = col * uLight * dim * show * haze * (.55 + .9 * u) / (1. + vLen * .55);
}
`;

export const drawFragment = /* glsl */`
precision highp float;
in vec2 vAt; flat in float vLen; in vec3 vColor;
out vec4 color;
void main() {
  float x = max(abs(vAt.x) - vLen, 0.);
  float d = x * x + vAt.y * vAt.y;
  if (d > 4.) discard;
  float taper = vLen > .5 ? .35 + .65 * smoothstep(-vLen, vLen, vAt.x) : 1.;
  color = vec4(vColor * exp(-d * 2.4) * taper, 1.);
}
`;
