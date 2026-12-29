/** The great lens from the front: rings of cut glass around a flame, each catching the light a little later than the last. */
export const LENS2 = /* glsl */ `// flat fields
void main() {
  vec3 lamp = lampColor(lampTint);
  vec2 p = (gl_FragCoord.xy - vec2(0.71, 0.6) * size) / size.y; float d = length(p); float a = atan(p.y, p.x);
  vec3 c = mix(bg2, bg, smoothstep(0.1, 0.95, d));
  float w = 0.092; float i = floor((d - 0.13) / w); float f = fract((d - 0.13) / w);
  float wave = hit * exp(-hitAge * 0.7) * exp(-pow((d - hitAge * 0.8) * 9.0, 2.0));
  if (i >= 0.0 && i < 9.0) {
    float near = exp(-d * 2.3);
    float turn = t * 0.13 + i * 0.22; float arc = floor((pow(max(cos(a - turn), 0.0), 14.0) + 0.7 * pow(max(cos(a - turn - 2.6), 0.0), 30.0)) * 4.0 + 0.5) / 4.0;
    float step5 = floor(near * 7.0) / 6.0;
    vec3 glass = mix(mix(bg2, support, 0.3), lamp, min(1.0, 0.95 * step5));
    float bevel = f < 0.12 ? 1.35 : f < 0.62 ? 0.78 : f < 0.86 ? 0.5 : 0.22;
    vec3 lit = glass * bevel * (0.45 + 0.75 * step5) + mix(lamp, vec3(1.0), 0.3) * arc * (f < 0.62 ? 0.62 : 0.2) + accent * wave;
    vec3 pale = mix(bg2, support, 0.16 + 0.2 * step(0.62, f)) * (f < 0.12 ? 1.08 : 1.0) + vec3(0.25) * arc + accent * wave * 0.4;
    c = mix(pale, lit, dark);
    if (f > 0.95) c = mix(mix(bg2, ink, 0.12), bg * 0.6, dark);
  }
  float flick = 1.0 + 0.05 * sin(t * 2.1) + 0.5 * hit * exp(-hitAge * 1.6);
  if (d < 0.13) c = mix(mix(bg2, lamp, 0.16), mix(c, lamp, 0.34 * flick), dark);
  float flame = length(p * vec2(1.7, 1.0) + vec2(0.0, 0.01));
  vec3 fire = mix(vec3(1.0, 0.72, 0.28), lamp, dark);
  if (flame < 0.1 * flick) c = fire;
  if (flame < 0.06) c = vec3(1.0, 0.97, 0.88);
  o = vec4(c, 1.0);
}`

/** Rays that fan out from a lamp above the page. */
export const RAYS2 = /* glsl */ `
void main() {
  vec2 p = (gl_FragCoord.xy - vec2(0.76, 1.12) * size) / size.y; float d = length(p); float a = atan(p.x, -p.y);
  float slow = noise(vec2(a * 5.0 + 3.0, t * 0.05)), fine = noise(vec2(a * 15.0 - t * 0.05, t * 0.09 + 5.0));
  float ray = smoothstep(0.42, 0.78, slow * 0.62 + fine * 0.42 + 0.3 * hit * exp(-hitAge * 0.9));
  float ray2 = smoothstep(0.5, 0.8, noise(vec2(a * 9.0 + t * 0.04, 9.0 + t * 0.06)));
  vec3 c = mix(bg2, bg, smoothstep(0.1, 1.5, d)); float fade = exp(-d * 0.95);
  vec3 lamp = lampColor(accent);
  c = mix(c, support, ray2 * fade * mix(0.2, 0.3, dark));
  c = mix(c, mix(mix(accent, vec3(1.0), 0.35), lamp, dark), ray * fade * mix(0.5, 0.78, dark));
  o = vec4(mix(c, mix(lamp, vec3(1.0), 0.3), exp(-d * 3.6) * 0.7), 1.0);
}`

/** Slow marbling, like oil on calm water. */
export const SWIRL2 = /* glsl */ `// flat fields
void main() {
  vec2 p = gl_FragCoord.xy / size.y * 1.15; float s = t * 0.018;
  vec2 q = vec2(fbm(p + s), fbm(p + vec2(5.2, 1.3) - s)); vec2 r = vec2(fbm(p + 1.7 * q + vec2(1.7, 9.2) + s), fbm(p + 1.7 * q + vec2(8.3, 2.8)));
  float v = fbm(p + 1.9 * r) + 0.12 * hit * exp(-hitAge * 0.8) * sin(length(p - point) * 14.0 - hitAge * 9.0);
  // Broad flat fields with one step between them.
  float n = 7.0; float k = floor(clamp((v - 0.22) / 0.52, 0.0, 0.999) * n) / (n - 1.0);
  vec3 third = mix(mix(vec3(1.0), accent, 0.22), support, dark);
  vec3 c = k < 0.5 ? mix(bg, bg2, k * 2.0) : mix(bg2, mix(bg2, third, mix(0.75, 0.42, dark)), k * 2.0 - 1.0);
  o = vec4(c, 1.0);
}`
