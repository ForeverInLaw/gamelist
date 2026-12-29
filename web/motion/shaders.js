// What the light looks like. Colours are linear inside and leave as sRGB.
export const VERTEX = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); }`;

const HEAD = `#version 300 es
precision highp float;
out vec4 color;
uniform vec2 size;  // of the canvas
uniform float unit; // CSS pixels in one pixel of the canvas
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 encode(vec3 c) { return pow(max(c, 0.), vec3(1. / 2.2)); }
float luminance(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
vec2 place() { return vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) * unit; }
float dither() { return (hash(gl_FragCoord.xy) - .5) * .012; }
// Keeps the colour and bends the luminance so that it never passes the limit. Text relies on that limit.
vec3 limit(vec3 c, float top) { float y = luminance(c); return c * top * (1. - exp(-y / top)) / (y + 1e-5); }
`;

/** The wall behind the covers, with the light they throw on it. */
export const ROOM = `${HEAD}
uniform sampler2D glow;
uniform float scroll;
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
float plaster(vec2 p) { return noise(p * .42) * .55 + noise(p * vec2(.09, .13)) * .45; }
vec3 light(vec2 p) { vec3 c = texture(glow, p / (size * unit)).rgb; return c * c; }
void main() {
  vec2 p = place(), wall = p + vec2(0, scroll);
  vec3 c = light(p);
  vec2 from = vec2(luminance(light(p + vec2(24, 0))) - luminance(light(p - vec2(24, 0))), luminance(light(p + vec2(0, 24))) - luminance(light(p - vec2(0, 24))));
  float h = plaster(wall);
  vec2 slope = vec2(plaster(wall + vec2(1.5, 0)) - h, plaster(wall + vec2(0, 1.5)) - h);
  c *= 1. + dot(slope, from / (length(from) + .002)) * .9;
  // Where many covers meet, their colours cancel out. This gives some of it back.
  float top = max(c.r, max(c.g, c.b)) + 1e-5;
  c = top * pow(c / top, vec3(1.5));
  c = limit(c * 1.5, .092);
  color = vec4(encode(c) + dither() * smoothstep(0., .004, luminance(c)), 1);
}`;

/** What one cover leaves of the others when it is the only lamp: this multiplies the page. */
export const SHADE = `${HEAD}
uniform vec4 rect;
uniform vec3 cells[6];
uniform float dark;
void main() {
  vec2 p = place(), part = rect.zw / vec2(2, 3);
  float reach = dot(part, part) * 1.7;
  vec3 c = vec3(0);
  for (int i = 0; i < 6; i++) {
    vec2 d = p - (rect.xy + part * (vec2(i % 2, i / 2) + .5));
    float near = reach / (dot(d, d) + reach);
    c += cells[i] * near * sqrt(near);
  }
  c = mix(vec3(luminance(c)), c, .5);
  c = 1. - exp(-c * 2.4);
  color = vec4(mix(vec3(1), encode(vec3(.07) + c), dark), 1);
}`;

/** The open cover: the column under a slit is thrown across the screen as beams. */
export const BEAM = `${HEAD}
uniform sampler2D cover;
uniform vec4 rect;
uniform float upright, reach, slit, strength, power;
float noise(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(hash(vec2(i, 3)), hash(vec2(i + 1., 3)), f); }
// A dim yellow looks olive. Lamplight goes to amber instead.
vec3 warm(vec3 c) { float top = max(c.r, c.g) + 1e-4; float yellow = max(min(c.r, c.g) - c.b, 0.) / top; c.g *= 1. - .42 * yellow; return c; }
vec3 at(float along, float across) {
  vec2 uv = upright > .5 ? vec2(across, along) : vec2(along, across);
  return warm(pow(texture(cover, clamp(uv, .004, .996)).rgb, vec3(2.2)));
}
void main() {
  vec2 p = place(), view = size * unit, q = (p - rect.xy) / rect.zw;
  float along = upright > .5 ? q.y : q.x, across = upright > .5 ? q.x : q.y;
  float outside = along < 0. ? -along : max(along - 1., 0.);
  float d = outside * (upright > .5 ? rect.w : rect.z) / ((upright > .5 ? view.y : view.x) * .95);
  across = .44 + (across - .44) / (1. + d * 1.5); // beams fan out from the lens
  vec3 c = mix(at(step(.5, along), across), at(slit + d * .05, across), smoothstep(0., .1, d));
  float shaft = noise(across * 46.) * .6 + noise(across * 140.) * .4;
  float over = max(-across, across - 1.);
  if (over > 0.) c *= exp(-over * 9.) * .6 * smoothstep(0., .2, d);
  c *= power * 1.25 * exp(-d * 1.3) * smoothstep(reach, reach - .35, d);
  c = limit(c, mix(.5, .05, smoothstep(0., .14, d))) * mix(1., .12 + 1.25 * shaft, smoothstep(0., .25, d));
  color = vec4(encode(c) + dither() * smoothstep(0., .004, luminance(c)), 1) * strength;
}`;
