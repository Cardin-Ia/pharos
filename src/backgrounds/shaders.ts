/** Curtains of polar light: tall rays that fold along a slow line. */
export const AURORA = /* glsl */ `
float ribbon(vec2 p, float k) { return 0.34 * sin(p.x * 1.3 + t * 0.07 + k * 2.1) + 0.17 * sin(p.x * 2.9 - t * 0.11 + k * 4.0) + 0.5 * (fbm(vec2(p.x * 1.1 + k * 7.0, t * 0.045 + k)) - 0.5); }
void main() {
  vec2 uv = gl_FragCoord.xy / size; vec2 p = vec2((uv.x - 0.5) * size.x / size.y, uv.y);
  vec3 c = mix(bg2, bg, smoothstep(-0.1, 0.75, uv.y));
  float wake = exp(-hitAge * 1.1) * hit;
  // One tall ray for each thing that was finished today. They stand in the curtains and sway with them.
  vec3 tall[3] = vec3[3](vec3(0.0), vec3(0.0), vec3(0.0));
  bool any = ray[0].z > 0.0;
  if (any) for (int i = 0; i < 12; i++) { if (ray[i].z <= 0.0) break; float x = (p.x - ray[i].x + 0.02 * sin(t * 0.13 + ray[i].x * 5.0 + uv.y * 2.0)) * 30.0; tall[i % 3] += mix(accent, support, ray[i].y) * ray[i].z * exp(-x * x); }
  for (int i = 0; i < 3; i++) {
    float k = float(i); float base = 0.46 + 0.15 * k + 0.4 * ribbon(vec2(p.x + (point.x - 0.5) * 0.06 * (k + 1.0), 0.0), k);
    float h = p.y - base; float ray = 0.42 + 0.58 * noise(vec2(p.x * (17.0 + 6.0 * k) + 3.0 * sin(p.x * 2.0 + k), t * 0.32 + k * 9.0));
    float body = smoothstep(-0.03, 0.035, h) * exp(-max(h, 0.0) * (3.6 + 1.1 * k)) * ray;
    vec3 hue = mix(accent, support, smoothstep(0.02, 0.42, h + 0.12 * k)); 
    if (any) { vec3 up = tall[i] * smoothstep(-0.03, 0.05, h) * exp(-max(h, 0.0) * 1.7); c = mix(c + up * 0.12, c + up * 0.5, dark); }
    c = mix(mix(c, hue, body * 0.24 * (1.0 + wake)), c + hue * body * (0.56 - 0.12 * k) * (1.0 + 1.4 * wake), dark);
  }
  vec2 s = gl_FragCoord.xy / (size.y / 900.0) / 7.0; float st = hash(floor(s));
  c += dark * step(0.992, st) * smoothstep(0.42, 0.0, length(fract(s) - 0.5)) * (0.35 + 0.35 * sin(t * (0.6 + st) + st * 90.0)) * smoothstep(0.3, 0.9, uv.y);
  o = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1);
}`

/** A survey sheet: depth lines that drift like tides, every fifth one heavier, with soundings and a compass grid. */
export const CONTOURS = /* glsl */ `// flat fields
void main() {
  vec2 uv = gl_FragCoord.xy / size; float px = size.y / 900.0; vec2 p = gl_FragCoord.xy / px / 430.0;
  vec2 lamp = vec2(0.76 * size.x, 0.66 * size.y) / px / 430.0; float d = length(p - lamp);
  float h = fbm(p * 0.95 + vec2(t * 0.006, -t * 0.004)) + 0.24 * fbm(p * 2.4 - t * 0.008);
  h += 0.02 * hit * exp(-hitAge * 0.9) * sin(d * 16.0 - hitAge * 13.0) * smoothstep(hitAge * 1.4 + 0.15, hitAge * 1.4 - 0.5, d);
  float v = h * 17.0, w = fwidth(v); float line = 1.0 - smoothstep(0.55, 1.5, abs(fract(v - 0.5) - 0.5) / w);
  float big = 1.0 - smoothstep(0.9, 2.2, abs(fract(v / 5.0 - 0.5) - 0.5) / (w / 5.0));
  // The tide: the more tokens today, the higher the water stands over the sand. Dashes mark where it is on a usual day.
  float water = h + 0.15 * tide; vec3 c = mix(bg2, bg, smoothstep(0.42, mix(0.72, 0.56, known), water));
  c = mix(c, mix(bg2, bg, 0.5), 0.2 * step(0.5, fract(v / 10.0)));
  vec3 pen = mix(support, ink, 0.25);
  c = mix(c, pen, line * 0.2 + big * 0.2);
  float edge = fwidth(h); c = mix(c, pen, known * 0.62 * smoothstep(2.4, 1.0, abs(water - 0.5) / edge));
  c = mix(c, accent, known * 0.55 * smoothstep(1.9, 0.8, abs(h - 0.5) / edge) * step(0.45, fract((p.x + p.y) * 21.0)) * smoothstep(0.01, 0.04, abs(tide)));
  vec2 g = abs(fract(p * 0.62) - 0.5) * 430.0 / 0.62; c = mix(c, pen, 0.12 * (1.0 - smoothstep(0.0, 1.0, min(g.x, g.y) - 0.3)));
  float ang = atan(p.y - lamp.y, p.x - lamp.x); float tick = abs(fract(ang / 6.2831853 * 72.0) - 0.5) * 2.0;
  float ring = smoothstep(0.012, 0.004, abs(d - 0.52)) * 0.5 + step(0.8, tick) * step(0.46, d) * step(d, 0.515) * 0.7;
  float rose = step(d, 0.42) * smoothstep(0.018, 0.0, abs(sin(ang * 4.0)) * d) * 0.5;
  c = mix(c, accent, clamp(ring + rose, 0.0, 1.0) * 0.36);
  o = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1);
}`

/** A radar tube: a sweep that leaves its light behind, rings, and echoes that show up as it passes. */
export const RADAR = /* glsl */ `
void main() {
  float px = size.y / 900.0; vec2 q = gl_FragCoord.xy / px; vec2 at = vec2(0.76 * size.x, 0.66 * size.y) / px; vec2 p = q - at;
  float d = length(p); float a = atan(p.y, p.x); float turn = -t * 0.62;
  float behind = mod(a - turn, 6.2831853) / 6.2831853;
  vec3 c = mix(bg, bg2, smoothstep(1300.0, 100.0, d));
  float reach = smoothstep(1150.0, 200.0, d);
  c += accent * pow(1.0 - behind, 5.0) * 0.24 * reach + accent * smoothstep(0.0035, 0.0, behind) * 0.5 * reach;
  float two = hour * 2.0; float r = abs(fract(d / two) - 0.5) * two; float rings = smoothstep(max(1.3, 0.75 / px), 0.2, abs(r - hour));
  float spokes = smoothstep(max(1.2, 0.7 / px), 0.2, abs(sin(a * 6.0)) * d / 6.0) * step(40.0, d);
  float ticks = step(0.86, abs(fract(a / 6.2831853 * 180.0) - 0.5) * 2.0) * step(abs(d - hour * 8.0 + 4.0), 5.0);
  c += accent * (rings * 0.2 + spokes * 0.1 + ticks * 0.42) * reach;
  // What is coming up, each on its own course and closer in as its time does. The sweep lights it up as it passes.
  for (int i = 0; i < 9; i++) {
    if (echo[i].w <= 0.0) continue;
    float side = mod(a - echo[i].x + 3.1415927, 6.2831853) - 3.1415927; float old = mod(echo[i].x - turn, 6.2831853) / 6.2831853;
    float blip = smoothstep(1.0, 0.45, length(vec2((d - echo[i].y) / (4.0 + 3.0 * echo[i].z), side * max(d, 30.0) / (10.0 + 12.0 * echo[i].z))));
    c += mix(accent, support, step(0.9, echo[i].z)) * blip * echo[i].w * (0.42 + exp(-old * 3.2));
  }
  float ping = hitAge * 720.0; c += mix(accent, support, 0.6) * smoothstep(26.0, 0.0, abs(d - ping)) * exp(-hitAge * 1.5) * hit * 0.55;
  c *= 0.93 + 0.07 * sin(gl_FragCoord.y / px * 2.1);
  o = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1);
}`

/** Six signal flags in the wind. In the international code they spell P, H, A, R, O and S. */
export const FLAGS = /* glsl */ `
const vec3 R = vec3(0.894, 0.0, 0.169), B = vec3(0.0, 0.278, 0.733), W = vec3(1.0), Y = vec3(1.0, 0.83, 0.0);
vec4 flag(int k, vec2 u) {
  float m = max(abs(u.x - 0.5), abs(u.y - 0.5));
  if (k == 0) return vec4(m < 0.25 ? W : B, 1);
  if (k == 1) return vec4(u.x < 0.5 ? W : R, 1);
  if (k == 2) return vec4(u.x < 0.5 ? W : B, u.x > 0.72 && abs(u.y - 0.5) < (u.x - 0.72) * 1.7 ? 0.0 : 1.0);
  if (k == 3) return vec4(min(abs(u.x - 0.5), abs(u.y - 0.5)) < 0.1 ? Y : R, 1);
  if (k == 4) return vec4(u.x + u.y > 1.0 ? R : Y, 1);
  return vec4(m < 0.25 ? B : W, 1);
}
vec3 at(vec2 xy) {
  float px = size.y / 900.0; vec2 q = xy / px; vec2 full = size / px;
  vec3 c = mix(bg, bg2, smoothstep(0.15, 1.05, (1.0 - q.y / full.y) * 0.75 + 0.35 * q.x / full.x));
  c = mix(c, mix(bg, bg2, 0.3), 0.12 * step(0.5, fract((q.x + q.y) / 260.0)));
  // air is how much wind has gone by, so the cloth moves faster when it blows and never jumps.
  float gust = 0.55 + 1.5 * wind + 1.3 * hit * exp(-hitAge * 0.9); float slack = 0.05 * smoothstep(0.3, 0.0, wind);
  for (int row = 0; row < 2; row++) {
    float f = float(row); float s = row == 0 ? 150.0 : 96.0; float gap = s * 1.3; 
    float sag = 70.0 + 30.0 * f; float nx = q.x / full.x;
    float x = q.x + (row == 0 ? 60.0 : 20.0); float rope = full.y * (row == 0 ? 0.9 : 0.36) - sag * 4.0 * nx * (1.0 - nx);
    float n = floor(x / gap); float lx = fract(x / gap) * gap / s; 
    c = mix(c, ink, 0.5 * smoothstep(1.6, 0.4, abs(q.y - rope)));
    if (lx > 1.0) continue;
    float wave = sin(lx * 5.0 - air * 2.6 + n * 1.7) * lx; float fall = (rope - q.y) / s;
    vec2 u = vec2(lx + 0.02 * wave, 1.0 - fall + 0.05 * wave * gust - (0.02 + slack) * lx);
    if (u.y < 0.0 || u.y > 1.0) continue;
    vec4 col = flag(int(mod(n, 6.0)), u); float shade = 0.9 + 0.14 * cos(lx * 5.0 - air * 2.6 + n * 1.7) * lx;
    c = mix(c, col.rgb * shade, col.a * (row == 0 ? 1.0 : 0.9));
  }
  return c;
}
void main() {
  // Flags are all hard edges, so each point is looked at four times.
  vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) c += at(gl_FragCoord.xy + vec2(i == 0 || i == 3 ? 0.125 : -0.375, i < 2 ? 0.375 : -0.125) * (i % 2 == 0 ? 1.0 : -1.0));
  o = vec4(c / 4.0, 1);
}`
