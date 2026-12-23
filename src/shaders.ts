// Moving backgrounds, drawn on the graphics card. Every size is a share of the picture and the clock is shared,
// so a thumbnail, the Preview and the projector always show the same thing at the same moment.

/** p: -0.89…0.89 across, -0.5…0.5 up; uv: 0…1; t: seconds; A and B: the background's two colours; px: one dot of this canvas. */
const HEAD = `precision highp float;
uniform vec2 R; uniform float t; uniform vec3 A, B; float px;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h2(vec2 p){ float n = h(p); return vec2(n, h(p + n + 7.1)); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
float f(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// a soft dot; one smaller than this canvas can show is drawn wider and fainter, so it weighs the same at every size
float dot_(float d, float r){ float w = max(r, px * .8); return smoothstep(w * 1.5, w * .3, d) * r * r / (w * w); }
float line_(float d, float r){ float w = max(r, px * .6); return smoothstep(w + px, w - px * .5, abs(d)) * r / w; }
float glow(float d, float r){ return exp(-d * d / (r * r)); }
// scattered dots, one per cell, twinkling
float specks(vec2 p, float s, float r, float seed){ vec2 g = p * s, i = floor(g); vec2 q = h2(i + seed) * .6 + .2; float k = h(i + seed + 3.3); return dot_(length(fract(g) - q) / s, r * (.4 + k)) * (.55 + .45 * sin(t * (.5 + k * 1.5) + k * 40.)) * step(.35, k); }
`
const TAIL = `
void main(){ px = 1. / R.y; vec2 uv = gl_FragCoord.xy / R; vec3 c = pic(uv, (uv - .5) * vec2(R.x / R.y, 1.)); gl_FragColor = vec4(c + (h(gl_FragCoord.xy + fract(t)) - .5) / 200., 1.); }`

const PIC: Record<string, string> = {
  mesh: `vec3 pic(vec2 uv, vec2 p){ vec3 s = B * .5 * .25; float w = .25; p += .06 * vec2(sin(p.y * 4. + t * .12), cos(p.x * 3. - t * .1)); for (int i = 0; i < 5; i++) { float k = float(i); vec2 q = vec2(sin(t * .13 + k * 2.1) * .85, cos(t * .1 + k * 1.7) * .48); float a = pow(glow(length(p - q), .62), 2.2); vec3 c = i == 0 ? A : i == 1 ? B : i == 2 ? mix(A, B, .35) * vec3(1.05, .75, 1.1) : i == 3 ? B * .55 : A * vec3(.95, .62, .8); s += c * a; w += a; } return s / w; }`,
  aurora: `vec3 pic(vec2 uv, vec2 p){ vec3 c = mix(vec3(.01, .03, .06), vec3(.02, .07, .12), uv.y); for (int i = 0; i < 3; i++) { float k = float(i), y = p.y - .08 + k * .11 + .16 * sin(p.x * 1.6 + t * .12 + k * 1.9) + .1 * (n(vec2(p.x * 2. - t * .07, k * 9.)) - .5); float v = y > 0. ? exp(-y * 5.5) : exp(y * 26.); c += mix(A, B, clamp(.5 + p.x * .5 + k * .2 - .2 + y, 0., 1.)) * v * (.55 + .45 * n(vec2(p.x * 9. + t * .1, k * 5. + t * .05))) * .6; } return c; }`,
  liquid: `vec3 pic(vec2 uv, vec2 p){ vec2 q = p * 1.1; for (int i = 1; i < 5; i++) { float k = float(i); q += vec2(sin(q.y * 1.7 * k + t * .17 + k), cos(q.x * 1.5 * k - t * .14)) * .34 / k; } float m = .5 + .5 * sin(q.x * 2.3 + q.y * 1.9); vec3 c = mix(A, B, smoothstep(.05, .95, m)); return mix(c * c, c, .45 + .55 * smoothstep(0., 1., .5 + .5 * cos(q.y * 3. - q.x))); }`,
  pulse: `vec3 pic(vec2 uv, vec2 p){ float d = length(p - vec2(0., -.04)), b = .5 + .5 * sin(t * .9); vec3 c = mix(A, B, smoothstep(0., .72 + b * .16, d)); c += A * .12 * glow(fract(d * .9 - t * .09) - .5, .16) * smoothstep(.95, .1, d); return c * (1. - .35 * smoothstep(.5, 1.1, d)); }`,
  linear: `vec3 pic(vec2 uv, vec2 p){ float a = dot(p, normalize(vec2(1., -.8))) + .1 * sin(p.y * 2. + t * .2); return mix(A, B, .5 + .5 * sin(a * 2.1 - t * .28)); }`,
  particles: `vec3 pic(vec2 uv, vec2 p){ vec3 c = mix(B, B + A * .13, exp(-length(p - vec2(0., -.75)) * 2.)); for (int i = 0; i < 4; i++) { float k = float(i); vec2 q = p + vec2(sin(t * .1 + k + p.y * 2.) * .03, -t * (.012 + k * .007)); c += A * specks(q, 11. - k * 2.3, .0022 + k * .0013, k * 17.) * (.9 - k * .16); } return c; }`,
  geo: `vec3 pic(vec2 uv, vec2 p){ vec3 c = mix(B, B * 1.6, uv.y * .5 + uv.x * .3); for (int i = 0; i < 9; i++) { float k = float(i); vec2 r = h2(vec2(k, 4.)); float s = .05 + .07 * h(vec2(k, 9.)); vec2 q = vec2((fract(r.x + t * .008 * (.5 + r.y)) - .5) * 2.3, (fract(k * .381 + t * .006) - .5) * 1.5); q = rot(t * .12 * (r.x - .5) * 2. + k) * (p - q); float m = mod(k, 3.), d = m < .5 ? length(q) - s : m < 1.5 ? max(abs(q.x), abs(q.y)) - s * .85 : max(abs(q.x) * .866 + q.y * .5, -q.y) - s * .6; c = mix(c, A, line_(d, .0035) * .75 + smoothstep(px, -px, d) * .1); } return c; }`,
  blobs: `vec3 pic(vec2 uv, vec2 p){ float s = 0.; vec2 g = vec2(0.); for (int i = 0; i < 6; i++) { float k = float(i); vec2 q = p - vec2(sin(t * .16 + k * 2.4) * .72, cos(t * .13 + k * 1.3) * .34); float r = .15 + .06 * sin(k * 5.), v = r * r / (dot(q, q) + .004); s += v; g += q * v * v; } float e = smoothstep(.92, 1.12, s); float l = clamp(.5 - g.y / (length(g) + .01) * .3 + (s - 1.) * .12, 0., 1.); vec3 bg = mix(B * .55, B, uv.y); return mix(bg + A * .25 * smoothstep(.3, 1., s), mix(mix(B, A, .55), A, l), e); }`,
  grid: `vec3 pic(vec2 uv, vec2 p){ float y = p.y + .02; vec3 c = B + A * .32 * exp(-abs(y) * 9.); if (y < 0.) { float z = .16 / -y; vec2 q = vec2(p.x * z * 5.5, z * 5.5 + t * .5), w = vec2(z * 5.5, z * z * 34.) * px; vec2 d = abs(fract(q) - .5); vec2 l = smoothstep(vec2(.5 - .022) - w * 1.2, vec2(.5 - .012) - w * .2, d) * .034 / max(vec2(.034), w); c += A * min(l.x + l.y, 1.2) * smoothstep(0., .22, -y) * .8; } return c; }`,
  wire: `vec3 pic(vec2 uv, vec2 p){ vec3 c = B * (.6 + uv.y * .7) + A * .035 * uv.y; for (int i = 0; i < 18; i++) { float k = float(i) / 17.; float y = mix(.18, -.52, k * k * .6 + k * .4); float a = .03 + k * .1; float w = (n(vec2(p.x * (3.4 - k * 1.6) + t * .16, k * 7. - t * .11)) - .5) * a * 2. + sin(p.x * 2.2 + t * .25 + k * 3.) * a * .5; float d = p.y - y - w; c = mix(c, B * .9, smoothstep(px, -px, d) * .55); c += A * line_(d, .0012 + k * .0013) * (.25 + .75 * k) * smoothstep(1., .35, abs(p.x)); } return c; }`,
  stars: `vec3 pic(vec2 uv, vec2 p){ vec3 c = B + vec3(.02, .03, .07) * (1. - length(p)); for (int i = 0; i < 6; i++) { float k = float(i), z = fract(k / 6. + t * .022), s = mix(16., 2.2, z); vec2 q = rot(k * 1.3) * p * s, j = floor(q); float r = h(j + k * 31.); c += A * dot_(length(fract(q) - .2 - .6 * h2(j + k * 31.)) / s, .0014 + .0042 * z * r) * smoothstep(0., .3, z) * smoothstep(1., .75, z) * step(.3, r) * 1.2; } return c; }`,
  nebula: `vec3 pic(vec2 uv, vec2 p){ vec2 q = p * 1.5 + vec2(t * .012, -t * .006); float a = f(q + f(q + t * .02) * 1.4), b = f(q * 1.3 + 9. - a); vec3 c = vec3(.015, .012, .04) + A * pow(a, 2.6) * 1.5 + B * pow(b, 2.8) * 1.3; c *= .55 + .7 * smoothstep(.2, .7, a); return c + vec3(1.) * (specks(p, 9., .0016, 1.) + specks(p, 17., .001, 6.)) * .85; }`,
  fog: `vec3 pic(vec2 uv, vec2 p){ vec2 q = p * vec2(1.3, 2.2); float a = f(q + vec2(t * .05, 0.) + f(q * 1.4 - t * .03)), b = f(q * 1.8 - vec2(t * .07, 4.)); float m = smoothstep(.25, .95, a * .75 + b * .45 - uv.y * .28); return mix(B * mix(1.1, .6, uv.y), A * .82, m * .78); }`,
  rays: `vec3 pic(vec2 uv, vec2 p){ vec2 q = p - vec2(-.25, .72); float a = atan(q.x, -q.y), d = length(q); float r = n(vec2(a * 9. + t * .06, t * .05)) * .6 + n(vec2(a * 21. - t * .05, 3.)) * .4; r = smoothstep(.3, .95, r); vec3 c = B + A * (r * .62 * exp(-d * .95) + .55 * exp(-d * 2.6)); return c + A * specks(p + vec2(t * .008, t * .005), 9., .0018, 2.) * .35 * exp(-d); }`,
  bokeh: `vec3 pic(vec2 uv, vec2 p){ vec3 c = B + A * .3 * exp(-length(p - vec2(.1, -.62)) * 2.1); for (int i = 0; i < 26; i++) { float k = float(i); vec2 r = h2(vec2(k, 2.7)); float z = h(vec2(k, 8.)), s = .022 + .1 * z * z; vec2 q = vec2((fract(k * .618) - .5) * 1.95 + sin(t * .09 + k) * .05, (fract(r.y + t * .007 * (.4 + r.x)) - .5) * 1.3); float d = length(p - q); float v = smoothstep(s, s * mix(.9, .55, z), d) * (.55 + .45 * smoothstep(s * .2, s * .95, d)); vec3 a = r.x < .3 ? A * vec3(1., .62, .55) : r.x < .5 ? mix(A, vec3(1.), .5) : A; c += a * v * mix(.5, .17, z) * (.65 + .35 * sin(t * .45 + k * 3.)) * smoothstep(.65, .3, abs(q.y)); } return c; }`,
  matrix: `vec3 pic(vec2 uv, vec2 p){ vec2 g = vec2(uv.x * 46., uv.y * 22.), i = floor(g), q = fract(g); float s = h(vec2(i.x, 1.)), y = fract(i.y / 22. * (.6 + s * .5) + t * (.05 + s * .07) + s * 7.); vec2 b = floor(q * vec2(6., 8.)); float on = step(.5, h(b + i * 7. + floor(t * (.4 + s) + h(i) * 9.))) * step(b.x, 4.) * step(b.y, 6.) * step(.5, b.x + 1.); float v = pow(1. - y, 5.) * step(.25, s); vec3 c = A * on * v * 1.1 + vec3(.8, 1., .85) * on * smoothstep(.05, 0., y) * step(.25, s) * .7; return B + c + A * v * .07; }`,
  cyber: `vec3 pic(vec2 uv, vec2 p){ float y = p.y + .1; vec3 c = mix(vec3(.09, .02, .16), vec3(.02, .01, .05), clamp(abs(y) * 2.4, 0., 1.)); float s = length(p - vec2(0., .06)) - .2; float cut = step(.0, y) * mix(1., smoothstep(-.1, .1, sin(p.y * 70. - t * .5) + p.y * 5. + .5), step(p.y, .1)); c = mix(c, mix(A, B, clamp((.26 - p.y) * 1.6 - .1, 0., 1.)) * .85, smoothstep(px, -px, s) * cut); c += A * .3 * exp(-max(s, 0.) * 7.) * step(0., y); if (y < 0.) { float z = .14 / -y; vec2 q = vec2(p.x * z * 5., z * 5. + t * .45), w = vec2(z * 5., z * z * 36.) * px, d = abs(fract(q) - .5); vec2 l = smoothstep(vec2(.475) - w, vec2(.49) - w * .2, d) * .04 / max(vec2(.04), w); c += mix(B, A, smoothstep(0., .4, -y)) * min(l.x + l.y, 1.1) * smoothstep(0., .16, -y) * .7; } return c + B * .5 * exp(-abs(y) * 45.); }`,
  grain: `vec3 pic(vec2 uv, vec2 p){ vec3 c = mix(A, B, smoothstep(.05, .95, length(p - vec2(sin(t * .1) * .15, .08 + cos(t * .08) * .08)))); vec2 q = floor(uv * vec2(640., 360.)); return c + (h(q + floor(mod(t * 10., 50.)) * 1.7) - .5) * .13 + (f(p * 5.) - .5) * .06; }`,
  circuit: `vec3 pic(vec2 uv, vec2 p){ vec3 c = B * (1. + .8 * uv.y); for (int k = 0; k < 2; k++) { float K = float(k), s = 7. + K * 5.; vec2 g = p * s + K * 3.7, i = floor(g), q = fract(g) - .5; float r = h(i + K * 11.); float d, u; if (r < .4) { d = q.y; u = q.x; } else if (r < .7) { d = q.x; u = q.y; } else { q.x *= r < .85 ? 1. : -1.; vec2 e = q - vec2(.5, -.5); d = abs(max(abs(e.x), abs(e.y)) - .5); u = atan(e.y, e.x); } float l = line_(d / s, .0011); float z = fract((i.x + i.y) * .13 + u * .13 - t * .13 + r); c += A * l * (.22 + 1.5 * pow(z, 14.)) * (1. - K * .45); float o = h(i + 5.); if (o > .72) { float e = length(fract(g) - .5) / s; c = mix(c, B, dot_(e, .011)); c += A * line_(e - .009, .0016) * (.5 + .5 * sin(t * .8 + o * 50.)) * (1. - K * .4); } } return c; }`,
  holo: `vec3 pic(vec2 uv, vec2 p){ vec2 q = p; q += .14 * vec2(sin(p.y * 3.4 + t * .21), cos(p.x * 2.7 - t * .17)); float a = q.x * 1.3 + q.y * 1.7 + t * .06 + f(q * 1.4) * .7; vec3 c = mix(mix(A, B, .5 + .5 * sin(a * 3.1)), mix(vec3(.76, .69, 1.), vec3(.69, 1., .85), .5 + .5 * sin(a * 2.2 + 2.)), .5 + .5 * sin(a * 1.9 + 4.)); return c * .9 + .16 * pow(.5 + .5 * sin(a * 7. - t * .2), 8.); }`,

  // ---- Premium ----
  silk: `vec3 pic(vec2 uv, vec2 p){ vec2 q = rot(.45) * p * 1.25; float a = 0., g = 0.; for (int i = 0; i < 4; i++) { float k = float(i) + 1.; q.y += sin(q.x * (1.1 + k * .55) + t * .11 * k + k * 1.7) * .23 / k; a += sin(q.y * (4.5 + k * 1.5) + k + t * .06) / k; g += cos(q.y * (4.5 + k * 1.5) + k + t * .06) * (4.5 + k * 1.5) / k; } float l = clamp(.5 + g * .042, 0., 1.); vec3 c = mix(B, A * .62, smoothstep(-1.2, 1.6, a) * .75); c *= .35 + .85 * l; return c + (A * .5 + .3) * pow(l, 9.) * .5; }`,
  sunrise: `vec3 pic(vec2 uv, vec2 p){ vec2 s = vec2(.0, -.17 + .015 * sin(t * .05)); float d = length((p - s) * vec2(.8, 1.)); vec3 c = mix(vec3(.93, .5, .25), vec3(.16, .16, .36), smoothstep(-.2, .5, p.y)); c = mix(c, B, smoothstep(.1, .62, p.y) * .75); c = c * .8 + A * (.5 * exp(-d * 6.) + .16 * exp(-d * 1.7)); float w = f(vec2(p.x * 1.6 + t * .012, p.y * 8.5 - 2.)); c = mix(c, mix(vec3(.55, .26, .32), A, exp(-d * 2.6)), smoothstep(.45, .8, w) * .62 * smoothstep(-.18, .05, p.y)); for (int i = 0; i < 3; i++) { float k = float(i), y = -.2 - k * .085 + (f(vec2(p.x * (1.5 + k * .5) + k * 7.3, k)) - .5) * (.2 - k * .02); c = mix(c, mix(vec3(.5, .24, .25), vec3(.06, .04, .1), (k + .7) / 3.) + A * .16 * exp(-d * 4.), smoothstep(px, -px, p.y - y)); } return c; }`,
  deep: `vec3 pic(vec2 uv, vec2 p){ vec3 c = mix(B, A * .42, pow(uv.y, 1.7)); vec2 q = p * 3.2 + vec2(0., t * .05); float s = 0.; for (int i = 0; i < 4; i++) { float k = float(i) + 1.; q += vec2(sin(q.y * 1.4 + t * .24 / k + k), cos(q.x * 1.3 - t * .2 + k * 2.)) * .55; s += .05 / (abs(sin(q.x + q.y * .6)) + .055); } c += A * pow(s / 4., 1.35) * .22 * smoothstep(-.15, .6, p.y); vec2 r = p - vec2(.2, 1.); float a = atan(r.x, -r.y); c += A * smoothstep(.42, .95, n(vec2(a * 13. + t * .05, t * .07))) * .24 * exp(-length(r) * .5); return c + A * specks(p + vec2(sin(t * .2) * .02, -t * .012), 7., .002, 3.) * .5; }`,
  dust: `vec3 pic(vec2 uv, vec2 p){ float d = length(p - vec2(.42, .3)); vec3 c = B + A * (.42 * exp(-d * 2.1) + .04); for (int i = 0; i < 9; i++) { float k = float(i); vec2 r = h2(vec2(k, 6.3)); vec2 q = vec2((fract(k * .618 + t * .0025) - .5) * 1.95, (r.y - .5) * .95 + sin(t * .1 + k) * .04); float s = .035 + .06 * r.x, e = length(p - q); c += A * smoothstep(s, s * .45, e) * .15 * (.6 + .4 * sin(t * .35 + k * 2.)); } c += A * .07 * smoothstep(.4, .8, f(p * 2.2 + t * .03)); for (int i = 0; i < 6; i++) { float k = float(i); vec2 q = p + vec2(-t * (.006 + k * .003), sin(t * .13 + k * 2. + p.x * 2.5) * .035 - t * .004 * k); float s = 13. - k * 1.9; vec2 g = q * s, j = floor(g); vec2 r = h2(j + k * 23.); float e = length(fract(g) - .25 - r * .5) / s, m = .0016 + k * k * .00062 * (.4 + r.x); float v = k < 3. ? dot_(e, m) : smoothstep(m, m * .55, e) * .3; c += mix(A, vec3(1., .95, .82), .4) * v * step(.45, r.y) * (.4 + .6 * sin(t * (.4 + r.x) + r.y * 30.) * .5 + .3) * (.45 + exp(-d * 1.4)); } return c; }`,
  northern: `vec3 pic(vec2 uv, vec2 p){ vec3 c = mix(vec3(.02, .05, .1), vec3(.008, .012, .04), uv.y) + vec3(.8, .9, 1.) * (specks(p, 12., .0014, 2.) + specks(p, 21., .0009, 8.)) * .7 * uv.y; for (int i = 0; i < 4; i++) { float k = float(i), x = p.x + .22 * sin(p.x * 1.7 + t * .06 + k * 2.2) + .05 * n(vec2(p.x * 5. + t * .1, k)); float b = -.12 + k * .085 + .13 * sin(x * 2.2 + t * .08 + k * 1.3); float y = p.y - b; float r = .35 + .65 * n(vec2(x * 24. + k * 13., t * .16)); float v = smoothstep(-.025, .035, y) * exp(-max(y, 0.) * (3.4 + k * .5)) * r * (.35 + .65 * n(vec2(x * 2. - t * .05, k * 7.))); c += mix(A, B, clamp(y * 2.3 + k * .06, 0., 1.)) * v * .62; } float m = -.36 + .1 * f(vec2(p.x * 2.4, 5.)) + .05 * f(vec2(p.x * 9., 2.)); return mix(c, vec3(.004, .01, .02), smoothstep(px, -px, p.y - m)); }`,
  candle: `vec3 pic(vec2 uv, vec2 p){ vec3 c = B * (1. + .6 * n(p * 2.)); for (int i = 0; i < 11; i++) { float k = float(i); vec2 r = h2(vec2(k, 5.1)); float z = mod(k, 2.), s = mix(1.25, .72, z); vec2 q = vec2((k - 5.) * .182 + (r.x - .5) * .1, mix(-.3, -.17, z) + (r.y - .5) * .07); float w = .84 + .16 * n(vec2(t * 1.6 + k * 9., k)), d = length(p - q); c += A * w * s * (.2 * exp(-d * 13.) + .13 * exp(-d * 4.2)); vec2 e = p - q; float b = max(abs(e.x) - .019 * s, max(e.y + .022 * s, -e.y - .5)); vec3 wax = mix(A * .75 + .12, B * 1.4, smoothstep(0., .17 * s, -e.y - .02 * s)); c = mix(c, wax * w * (1. - .35 * abs(e.x) / (.019 * s)), smoothstep(px, -px, b)); e.x += sin(t * 1.2 + k * 4.) * .16 * max(e.y, 0.) ; float y = e.y / (.052 * s), u = abs(e.x) / (.0125 * s * sqrt(max(1. - max(y, 0.), 0.)) * (1. - .25 * max(y, 0.)) + .0001); float f0 = smoothstep(1.1, .35, u) * smoothstep(1., .75, y) * smoothstep(-.32, -.1, y); c = mix(c, mix(vec3(1., .95, .78), vec3(1., .66, .24), clamp(y * .9 + .1, 0., 1.)) * w * 1.08, f0); } return c; }`,
  heaven: `vec3 pic(vec2 uv, vec2 p){ vec2 s = vec2(.3, .2); float d = length(p - s); vec3 c = mix(A * 1.02, B, smoothstep(-.12, .55, p.y)); c += vec3(1., .82, .55) * (.6 * exp(-d * 5.) + .28 * exp(-d * 1.6)); for (int i = 0; i < 4; i++) { float k = float(i); float e = .1 - k * .15; vec2 q = vec2(p.x * (2.3 - k * .3) + t * (.012 + k * .009) + k * 5.3, (p.y - e) * 3. ); float m = f(q + f(q * 1.5) * .5); float y = e + (m - .5) * .42 - p.y; float a = smoothstep(-.03, .12 - k * .015, y); float l = clamp(.95 - y * 1.9 + (m - .5) * .8, 0., 1.); c = mix(c, mix(B * .8 + .12, vec3(1., .93, .86), l) + vec3(.25, .12, .02) * exp(-d * 3.), a * .92); } return c * c * (1.35 - .5 * c) * .92; }`,
  ripple: `vec3 pic(vec2 uv, vec2 p){ vec2 g = vec2(0.); for (int i = 0; i < 5; i++) { float k = float(i), T = t * .11 + k * .2, z = fract(T); vec2 o = (h2(vec2(floor(T), k)) - .5) * vec2(1.6, .85), d = p - o; d.y *= 1.6; float l = length(d), w = l - z * 1.15; g += d / (l + .01) * sin(w * 62.) * exp(-w * w * 130.) * (1. - z) * smoothstep(0., .08, z); } vec2 q = p + g * .05; float m = f(q * 1.6 + t * .025); vec3 c = mix(B, A * .55, m * .8 + q.y * .35); float s = max(dot(normalize(vec3(-g * .7, 1.)), normalize(vec3(-.35, .55, .8))), 0.); return c * (.55 + .5 * s) + (A * .5 + .45) * pow(s, 26.) * .55 * min(length(g) * 1.8, 1.); }`,

  // ---- Pro ----
  chapel: `float arch(vec2 q, vec2 s){ q.x = abs(q.x); return q.y > 0. ? length(q + vec2(s.x * .55, 0.)) - s.x * 1.55 : max(q.x - s.x, -q.y - s.y); }
vec3 pic(vec2 uv, vec2 p){ vec2 q = p - vec2(-.5, .07); vec3 c = B * (.75 + .5 * n(p * 3.)) * (1.1 - .5 * length(p + vec2(.3, -.1))); float d = arch(q, vec2(.155, .25)); vec2 e = q * vec2(10., 9.); vec2 j = floor(e + .35 * vec2(sin(e.y * 1.3), sin(e.x * 1.7))); float a = h(j); vec3 gl = a < .3 ? A : a < .52 ? vec3(.95, .42, .18) : a < .75 ? vec3(.2, .42, .85) : vec3(.65, .12, .24); vec2 fe = abs(fract(e + .35 * vec2(sin(e.y * 1.3), sin(e.x * 1.7))) - .5); float lead = smoothstep(.5, .43, max(fe.x, fe.y)); lead *= smoothstep(.003, .007, abs(q.x)) ; gl = gl * (.75 + .4 * n(e * 2. + t * .05)) * lead * (1.05 + .12 * sin(t * .23)); float s = 0.; vec3 tint = vec3(0.); vec2 D = normalize(vec2(1.25, -.62)); for (int i = 0; i < 14; i++) { float k = (float(i) + h(gl_FragCoord.xy) * .9) / 14. * 1.35; vec2 w = q - D * k; w.x /= 1. + k * .18; float o = smoothstep(.012 + k * .05, -.012 - k * .05, arch(w, vec2(.155, .25))); float v = o * exp(-k * 1.25); s += v; tint += mix(A, n(vec2(w.y * 14. + 3., 1.)) > .5 ? vec3(1., .6, .35) : vec3(.55, .65, 1.), .35) * v; } c += tint / 14. * 1.9 * (.72 + .28 * f(p * 3.4 - vec2(t * .03, t * .015))); c += A * specks(p + vec2(-t * .008, t * .005), 10., .0017, 4.) * s * .12; c = mix(c, B * .35, smoothstep(.022, .018, d)); return mix(c, gl, smoothstep(px, -px, d)); }`,
  heavens: `vec3 pic(vec2 uv, vec2 p){ vec2 q = rot(-.52) * p; float b = exp(-q.y * q.y * 13.), m = f(q * vec2(2.3, 4.) + 3.), l = f(q * vec2(3.2, 7.) + 11. + m); vec3 c = mix(vec3(.012, .018, .05), B * .5, uv.y * .3 + .15) + b * (B * .55 * m + A * .5 * m * m) * 1.05; c *= 1. - b * smoothstep(.45, .8, l) * .68; vec2 s = rot(t * .0035) * p; float k = specks(s, 15., .0015, 1.) + specks(s, 27., .001, 5.) + specks(s, 44., .0008, 9.) * (.5 + 1.6 * b) + specks(s, 6., .0024, 12.) * .9; c += mix(vec3(.75, .86, 1.), vec3(1., .88, .72), h(floor(s * 15.))) * k; float T = t / 11., z = fract(T) * 11.; if (z < 1.1) { vec2 o = (h2(vec2(floor(T), 3.)) - .5) * vec2(1.3, .3) + vec2(-.1, .22), D = normalize(vec2(1., -.42)); vec2 e = p - o - D * z * .75; float u = dot(e, D), v = abs(dot(e, vec2(D.y, -D.x))); c += vec3(.9, .95, 1.) * smoothstep(-.24, 0., u) * step(u, .0) * line_(v, .0013) * sin(z / 1.1 * 3.14); } float g = -.4 + .09 * f(vec2(p.x * 2., 8.)) + .025 * f(vec2(p.x * 16., 2.)); return mix(c, vec3(.005, .007, .015), smoothstep(px, -px, p.y - g)); }`,
  sea: `vec3 sky(float y, float x){ vec3 c = mix(A, vec3(.62, .3, .42), smoothstep(0., .2, y)); c = mix(c, B, smoothstep(.1, .55, y)); float d = length(vec2(x, y - .055)); return c + vec3(1., .75, .45) * (.75 * exp(-d * 9.) + .25 * exp(-d * 2.6)) + vec3(1., .9, .7) * smoothstep(.047, .042, d); }
vec3 pic(vec2 uv, vec2 p){ float H = -.06, y = p.y - H; if (y > 0.) { vec3 c = sky(y, p.x); float w = f(vec2(p.x * 1.4 + t * .008, y * 11.)); return mix(c, mix(vec3(.45, .22, .36), A, exp(-length(vec2(p.x, y)) * 2.5)), smoothstep(.48, .78, w) * .5 * smoothstep(.02, .15, y)); } float z = .11 / (-y + .006); vec2 q = vec2(p.x * z * 5., z * 5.); float s = 0., a = 1.; for (int i = 0; i < 4; i++) { float k = float(i); s += (n(q * vec2(.8, 2.2) * (1. + k * .9) + vec2(t * (.13 + k * .1), t * (.35 + k * .12))) - .5) * a; a *= .62; } float r = -y * .85 + s * .1 * smoothstep(0., .1, -y); vec3 c = sky(abs(r) + .012, p.x + s * .055) * mix(.86, .34, smoothstep(0., .42, -y)); float g = exp(-pow(p.x / (.035 - y * .3), 2.)); return c + vec3(1., .74, .42) * g * smoothstep(.12, .62, s + .22) * .95 * smoothstep(-.5, -.0, y); }`,
  fluted: `vec3 pic(vec2 uv, vec2 p){ float N = 17., x = uv.x * N, u = fract(x) - .5; vec2 q = vec2((floor(x) + .5 + u * .25 + u * u * u * 5.2) / N * 1.78 - .89, p.y); vec3 s = B * .55; float w = .55; for (int i = 0; i < 4; i++) { float k = float(i); vec2 o = vec2(sin(t * .15 + k * 1.9) * .75, cos(t * .12 + k * 2.6) * .42); float a = glow(length(q - o), .36); s += (i == 0 ? A : i == 1 ? mix(A, vec3(1.), .45) : i == 2 ? mix(A, B, .5) * 1.2 : B * 1.7) * a; w += a; } vec3 c = s / w; c *= .8 + .32 * smoothstep(-.5, .35, u); c += .14 * smoothstep(.22, .42, u) * smoothstep(.5, .43, u); return c * (1. - .4 * smoothstep(-.4, -.5, u)); }`,
  ember: `vec3 pic(vec2 uv, vec2 p){ float fl = f(vec2(p.x * 3.4, p.y * 1.9 - t * .5) + f(vec2(p.x * 5., p.y * 3. - t * .8)) * .7); float hh = smoothstep(.0, .34, fl * .62 - (p.y + .5) * .95); vec3 c = B + A * hh * vec3(.8, .55, .45) + vec3(1., .75, .3) * hh * hh * .4 + A * vec3(.55, .32, .3) * exp(-(p.y + .56) * 4.2) * (.75 + .45 * f(vec2(p.x * 2.6, p.y * 2. - t * .22))); c += A * .11 * smoothstep(.42, .8, f(vec2(p.x * 2.4 + 5., p.y * 1.8 - t * .13))) * (1. - uv.y); for (int i = 0; i < 6; i++) { float k = float(i), s = 12. - k * 1.5; vec2 q = p; q.y -= t * (.045 + k * .017); q.x += sin(q.y * (5. - k * .4) + k * 2.) * .045 + sin(t * .4 + k) * .012; vec2 g = q * vec2(s, s * .62), j = floor(g); vec2 r = h2(j + k * 19.); vec2 e = (fract(g) - .25 - r * .5) / vec2(s, s * .62); e.y *= .55; float m = .0014 + k * .0007, d = length(e), L = smoothstep(.62, -.1, uv.y * (.55 + r.x * .55)); float F = step(.42, r.y) * (.6 + .4 * sin(t * 3. * (.5 + r.x) + r.y * 40.)); c += (vec3(1., .72, .36) * dot_(d, m) + A * .2 * glow(d, m * 6.)) * F * L; } return c; }`,
  gold: `vec3 pic(vec2 uv, vec2 p){ vec2 q = p * 1.35 + 2.; float a = f(q + vec2(t * .02, 0.)); vec2 w = vec2(a, f(q + 5.2 - t * .017)); float m = f(q + w * 2.3), o = .012; float mx = f(q + vec2(o, 0.) + w * 2.3), my = f(q + vec2(0., o) + w * 2.3); vec3 N = normalize(vec3((m - mx) / o * .5, (m - my) / o * .5, 1.)); float l = max(dot(N, normalize(vec3(-.4, .6, .75))), 0.); float v = smoothstep(.055, .0, abs(fract(m * 3.6 + a * .6) - .5) - .035); vec3 c = B * (.55 + 1.1 * m); vec3 g = A * (.35 + .75 * l) + vec3(1., .9, .66) * pow(l, 14.) * .85; return mix(c, g, v) + A * .05 * m; }`,
  peaks: `vec3 pic(vec2 uv, vec2 p){ vec2 s = vec2(-.32, .13); float d = length(p - s); vec3 c = mix(A, B, smoothstep(-.1, .55, p.y)); c += vec3(1., .85, .65) * (.42 * exp(-d * 4.5) + .3 * smoothstep(.05, .046, d)); for (int i = 0; i < 6; i++) { float k = float(i), z = k / 5.; float x = p.x * (1.3 + z * .9) + k * 7.7 + t * .0035 * (1. + k); float y = .13 - z * .5 + (1. - abs(n(vec2(x * 1.7, k)) * 2. - 1.)) * .17 + (f(vec2(x * 4.2, k * 3.)) - .5) * .15 - .06; vec3 m = mix(mix(A, B, .3) * .92, B * .16, pow(z, .75)); float e = y - p.y; m = mix(m, mix(A, B, .15), .62 * smoothstep(0., .22, e) * (1. - z * .82) * (.7 + .5 * f(vec2(p.x * 2.5 + t * .03 * (k + 1.), p.y * 5. + k)))); c = mix(c, m, smoothstep(-px, px, e)); } return c; }`,
  cross: `vec3 pic(vec2 uv, vec2 p){ vec2 q = p - vec2(0., .06); float a = atan(q.x, q.y), d = length(q); vec2 b = abs(q - vec2(0., -.055)); float v = max(b.x - .0115, b.y - .235); vec2 e = abs(q - vec2(0., .055)); float w = max(e.x - .135, e.y - .0115), x = min(v, w); float r = smoothstep(.3, 1., n(vec2(a * 6. + 20., t * .09)) * .65 + n(vec2(a * 15. + 40., -t * .11)) * .45); vec3 c = B * (.8 + .5 * f(p * 2.1 + t * .02)); c += A * (r * .5 * exp(-d * 1.75) + .34 * exp(-d * 3.2)); c += A * .55 * exp(-max(x, 0.) * 17.) * (.92 + .08 * sin(t * .7)); c = mix(c, vec3(1., .97, .9), smoothstep(.004, -.004, x)); float g = -.34 + .05 * cos(p.x * 2.6) + .018 * f(vec2(p.x * 6., 1.)); vec3 hill = B * .22 + A * .13 * exp(-abs(p.x) * 4.) * smoothstep(-.12, 0., p.y - g); c = mix(c, hill, smoothstep(.002, -.002, p.y - g)); return c + A * specks(p - vec2(0., t * .008), 9., .0017, 6.) * .45 * exp(-d * 1.6); }`,
}

type Draw = { el: HTMLCanvasElement; id: string; c: [string, string]; seen: boolean; at?: number; w?: number; from?: number }
type Prog = { p: WebGLProgram; ok?: boolean; u?: (WebGLUniformLocation | null)[] }
const all = new Set<Draw>()
let gl: WebGLRenderingContext | null | undefined, progs: Record<string, Prog> = {}, running = 0, last = 0, slow = 0, quality = 1
const STILL = 40 // the moment a resting thumbnail shows
/** Seconds since midnight UTC or 6, 12, 18 o'clock: the same everywhere, so nothing has to be kept in step. */
const clock = () => (Date.now() / 1000) % 21600
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]

function start() {
  const canvas = document.createElement('canvas')
  canvas.addEventListener('webglcontextlost', e => e.preventDefault()) // the graphics driver restarted: carry on when it's back
  canvas.addEventListener('webglcontextrestored', () => { progs = {}; quad(); all.forEach(d => (d.at = undefined)) })
  gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false })
  gl?.getExtension('KHR_parallel_shader_compile')
  quad()
}
function quad() {
  if (!gl) return
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
}
/** The program for a background once the driver has finished building it, so opening the list never freezes the app. */
function program(g: WebGLRenderingContext, id: string) {
  let q = progs[id]
  if (!q) {
    const p = g.createProgram()!
    for (const [type, code] of [[g.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }'], [g.FRAGMENT_SHADER, HEAD + PIC[id] + TAIL]] as const) {
      const s = g.createShader(type)!
      g.shaderSource(s, code); g.compileShader(s); g.attachShader(p, s)
    }
    g.bindAttribLocation(p, 0, 'a'); g.linkProgram(p)
    q = progs[id] = { p }
    if (g.getExtension('KHR_parallel_shader_compile')) return
  }
  if (q.ok === undefined) {
    if (g.getExtension('KHR_parallel_shader_compile') && !g.getProgramParameter(q.p, 0x91b1 /* COMPLETION_STATUS_KHR */)) return
    q.ok = !!g.getProgramParameter(q.p, g.LINK_STATUS)
    if (!q.ok && !g.isContextLost()) console.error(`Background ${id}:`, g.getAttachedShaders(q.p)?.map(s => g.getShaderInfoLog(s)).join(''))
    q.u = ['R', 't', 'A', 'B'].map(n => g.getUniformLocation(q.p, n))
  }
  return q.ok ? q : undefined
}
const MOVES = '.p-slides, .stage, .p-live, .tile:hover, .tile:focus-visible, .mpick__btn:hover, .mpick__btn:focus-visible, .mpick__btn[aria-checked=true]'

function frame(now: number) {
  running = all.size ? requestAnimationFrame(frame) : 0
  if (now - last < 30 || !gl || gl.isContextLost()) return // about 30 pictures a second is smooth for these and easy on old laptops
  if (last && !document.hidden) { slow = slow * 0.95 + (now - last > 60 ? 0.05 : 0); if (slow > 0.6 && quality > 0.4) { quality *= 0.75; slow = 0 } } // a weak computer draws fewer dots instead of stuttering
  last = now
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced'
  const jobs = new Map<string, Draw[]>(), time = clock() // read once: a tick between two canvases would draw them apart, at different shapes, and the picture would twitch
  for (const d of all) {
    if (!d.seen) continue
    const rests = still || (d.el.closest('.is-paused, .mpick__btn') && !d.el.closest(MOVES))
    // A tile starts moving from the picture it was resting on; everything else follows the clock.
    if (rests) d.from = undefined
    else if (d.el.closest('.tile, .mpick__btn')) d.from ??= now
    const t = rests ? STILL : d.from !== undefined ? STILL + (now - d.from) / 1000 : time
    const w = Math.round(d.el.clientWidth * devicePixelRatio)
    if (!w || (rests && d.at === t && d.w === w)) continue
    const key = `${d.id}|${t}`
    jobs.set(key, [...(jobs.get(key) ?? []), d])
    d.at = t; d.w = w
  }
  for (const [key, ds] of jobs) {
    const [id, t] = key.split('|'), q = program(gl, id)
    if (!q) { ds.forEach(d => (d.at = undefined)); continue }
    // One drawing for every place that shows it, at the size of the biggest.
    const big = ds.reduce((a, b) => (b.el.clientWidth > a.el.clientWidth ? b : a)).el
    const full = Math.min(1600, Math.round(big.clientWidth * devicePixelRatio)), w = full > 480 ? Math.round(full * quality) : full, h = Math.max(1, Math.round((w * big.clientHeight) / big.clientWidth))
    // The drawing surface only grows: resizing it for every size on screen, many times a second, used up the graphics memory and crashed the page.
    if (gl.canvas.width < w || gl.canvas.height < h) { gl.canvas.width = Math.max(w, gl.canvas.width); gl.canvas.height = Math.max(h, gl.canvas.height) }
    gl.viewport(0, 0, w, h)
    gl.useProgram(q.p)
    gl.uniform2f(q.u![0], w, h); gl.uniform1f(q.u![1], +t); gl.uniform3f(q.u![2], ...rgb(ds[0].c[0])); gl.uniform3f(q.u![3], ...rgb(ds[0].c[1]))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    for (const { el } of ds) {
      const ew = Math.min(w, Math.round(el.clientWidth * devicePixelRatio)), eh = Math.max(1, Math.round((ew * el.clientHeight) / el.clientWidth))
      if (el.width !== ew || el.height !== eh) { el.width = ew; el.height = eh }
      const x = el.getContext('2d')
      if (x) { x.imageSmoothingQuality = 'high'; x.drawImage(gl.canvas, 0, gl.canvas.height - h, w, h, 0, 0, ew, eh); el.style.opacity = '1' }
    }
  }
}

const eye = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(es => { for (const e of es) for (const d of all) if (d.el === e.target) d.seen = e.isIntersecting })
/** Keep a background drawn on this canvas until the returned function is called. Without a graphics card the plain colours behind it show. */
export function draw(el: HTMLCanvasElement, id: string, c: [string, string]) {
  if (gl === undefined) start()
  const d: Draw = { el, id, c, seen: false }
  all.add(d)
  eye?.observe(el)
  running ||= requestAnimationFrame(frame)
  return () => { all.delete(d); eye?.unobserve(el) }
}
