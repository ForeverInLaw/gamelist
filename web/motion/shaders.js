// What the projected picture looks like.
export const VERTEX = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); }`;

/**
 * Two slides over the whole window, one giving way to the other. While they change, every row is drawn out from a single
 * column of the slide, as if it were pulled past a slit: the picture becomes streaks of its own light and comes back out of
 * them. On an upright window it is the columns, drawn down from a single row.
 */
export const PROJECTION = `#version 300 es
precision highp float;
out vec4 color;
uniform vec2 size;     // of the canvas
uniform sampler2D one, two;
uniform vec2 ratios;   // width by height of either slide
uniform vec2 slits;    // where the streaks start, from 0 to 1
uniform float blend;   // 0 is the first slide, 1 the second
uniform float smear;   // 0 is the picture, 1 only streaks
uniform float veil;    // 0 is full light, 1 is what may lie behind text
uniform vec2 pan;      // -0.5 to 0.5, follows the pointer

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(hash(vec2(i, 3)), hash(vec2(i + 1., 3)), f); }
float luminance(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }

vec3 slide(sampler2D picture, float ratio, float slit, vec2 p) {
  float view = size.x / size.y;
  bool upright = view < 1.;
  // The part of the window that the slide takes: all of it, or for a cover the right side or the top.
  vec4 place = vec4(0, 0, 1, 1);
  if (upright) {
    if (ratio < 1.) place.w = view / ratio;
    else { place.w = .66; place.z = place.w * ratio / view; place.x = (1. - place.z) * .5; }
  } else if (ratio < 1.) {
    place.z = ratio / view; place.x = 1. - place.z;
  } else if (ratio > view) {
    place.z = ratio / view; place.x = (1. - place.z) * .5;
  } else {
    place.w = view / ratio; place.y = (1. - place.w) * .3;
  }
  // A little larger than the window, so that there is something to move into.
  vec2 uv = (p - place.xy) / place.zw;
  uv = (uv - .5) / 1.035 + .5 + pan * .022;

  float along = upright ? uv.y : uv.x, across = upright ? uv.x : uv.y;
  float outside = max(max(-along, along - 1.), 0.);
  float shaft = noise(across * 38.) * .55 + noise(across * 130.) * .45;
  float drawn = clamp(smear * (.82 + .36 * shaft), 0., 1.);
  // Beyond its edge the slide goes on as the light of the edge. The rest of a stretch keeps a trace of the picture, so that the streaks are not flat.
  float from = mix(clamp(along, 0., 1.), slit + (along - slit) * .018, 1. - pow(1. - drawn, 2.2));
  vec3 c = texture(picture, clamp(upright ? vec2(across, from) : vec2(from, across), .008, .992)).rgb;
  c = pow(c, vec3(2.2));
  float streak = max(smear, smoothstep(0., .3, outside));
  c *= mix(1., .3 + 1.35 * shaft, streak);
  return c * exp(-outside * (upright ? 5. : 1.5));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size;
  vec3 c = vec3(0);
  if (blend < .999) c += slide(one, ratios.x, slits.x, p) * (1. - blend);
  if (blend > .001) c += slide(two, ratios.y, slits.y, p) * blend;
  // Keeps the colour and bends the light, so that it never passes the limit. The text on the wall relies on it.
  float y = luminance(c), top = .05;
  c = mix(c, c * top * (1. - exp(-y * .5 / top)) / (y + 1e-5), veil);
  color = vec4(pow(max(c, 0.), vec3(1. / 2.2)) + (hash(gl_FragCoord.xy) - .5) * .012, 1);
}`;
