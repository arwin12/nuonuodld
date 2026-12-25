// 绚丽皮肤：蛋壳流动材质 + 外发光 + 环绕饰物 + 脚下光阵；脸部区域保持原样，全部只影响外观
import * as THREE from 'three';
import { candy, mesh } from 'nono/kit';

// a/b/c：光晕与光阵的三种主色；orbit：环绕饰物
const FX = {
  gold: { limb: '#ffc93c', a: '#ffb300', b: '#fff0a0', c: '#ff7a1a', glow: 0.75, spokes: 12, orbit: 'stars', sparks: ['#fff3b0', '#ffd23f', '#ffffff', '#ffae1a'], rough: 0.16, metal: 0.7, glsl: `
    float n = noise(p * 3.5 + vec3(0., -t * .5, t * .2)), w = sin(p.y * 13. + n * 7. - t * 1.6);
    col = mix(vec3(1., .42, .03), vec3(1., .86, .3), smoothstep(-.9, .9, w)); col = mix(col, vec3(1., .97, .78), smoothstep(.82, 1., w) * .8);
    float sw = pow(max(sin(p.y * 2.2 + p.x * 2.4 - t * 2.4), 0.), 26.);
    emi = col * .24 + vec3(1., .88, .5) * sw * 1.3 + vec3(1., .72, .2) * fr * 1.1 + vec3(1., .96, .75) * (star(p * 9., t) * 1.6 + star(p * 17., t * 1.3));` },
  crystal: { limb: '#bfe9ff', a: '#74d4ff', b: '#ffffff', c: '#ff9df0', glow: 0.7, spokes: 6, orbit: 'shards', sparks: ['#d8f6ff', '#ffd8f6', '#ffffff', '#9fe2ff'], rough: 0.05, metal: 0.2, glsl: `
    vec3 v = voro(p * 3.6); float edge = smoothstep(.09, .0, v.y);
    vec3 ir = .5 + .5 * cos(6.283 * (nv * 1.1 + v.z * .8 + p.y * .3 + t * .16 + vec3(0., .33, .67)));
    col = mix(vec3(.45, .8, 1.), ir, .72) * (.72 + .5 * v.z); col = mix(col, vec3(1.), edge * .75);
    float gl = pow(max(sin(v.z * 40. + t * 2.6 + nv * 6.), 0.), 10.);
    emi = col * (.2 + .9 * fr) + vec3(.8, .95, 1.) * (edge * .5 + gl * .75) + star(p * 8., t) * 1.3;` },
  aurora: { limb: '#7dffd6', a: '#2bffb0', b: '#8f7bff', c: '#ff6fd8', glow: 0.85, spokes: 0, orbit: 'ribbons', sparks: ['#7dffd6', '#a58bff', '#ff8fe0', '#6fd8ff'], rough: 0.25, metal: 0., glsl: `
    float an = atan(p.x, p.z), n = fbm(p * 2.1 + vec3(t * .22, -t * .3, 0.)), w = p.y * .85 + n * .9 + sin(an * 3. + t * .8) * .1;
    col = .5 + .5 * cos(6.283 * (w - t * .16 + vec3(.0, .36, .62))); col = mix(col, vec3(.1, 1., .7), .2);
    float cur = pow(.5 + .5 * sin(an * 14. + n * 12. + t * 1.4), 3.) * smoothstep(.1, .9, n + .25);
    col = mix(col * .72, col, cur); emi = col * (.3 + 1.1 * cur) + mix(vec3(.2, 1., .8), vec3(1., .4, .9), .5 + .5 * sin(t + p.y * 3.)) * fr * .9 + star(p * 12., t) * .8;` },
  lava: { limb: '#3b1712', a: '#ff3b0a', b: '#ffc13b', c: '#ff7a1a', glow: 0.95, spokes: 9, orbit: 'embers', sparks: ['#ff7a1a', '#ffd04a', '#ff3b1a', '#fff0a0'], rough: 0.8, metal: 0., glsl: `
    vec3 q = p * 2.7 + (fbm(p * 2.5 + t * .12) - .5) * 1.1 + vec3(0., -t * .07, 0.), v = voro(q); float pul = .75 + .35 * sin(t * 2.2 + v.z * 9. + p.y * 3.);
    float hot = smoothstep(.2, .0, v.y), core = smoothstep(.07, .0, v.y);
    col = mix(vec3(.1, .035, .04), vec3(.2, .07, .06), v.z); emi = (vec3(1., .16, .01) * hot + vec3(1., .72, .14) * core * 1.25) * pul * 1.35;
    emi += vec3(1., .3, .03) * smoothstep(.62, .95, fbm(p * 4. - vec3(0., t * .5, 0.))) * .9 + vec3(1., .28, .02) * fr * 1.1;` },
  galaxy: { limb: '#4a2f9e', a: '#7a3cff', b: '#4fd0ff', c: '#ff5fd0', glow: 0.85, spokes: 0, orbit: 'planets', sparks: ['#c9a5ff', '#7de0ff', '#ffffff', '#ff9fe6'], rough: 0.2, metal: 0.1, glsl: `
    float an = atan(p.x, p.z), n = fbm(p * 2.4 + vec3(t * .12, 0., -t * .1)), arm = .5 + .5 * sin(an * 2. - p.y * 7. + n * 6. - t * .7);
    col = mix(vec3(.03, .02, .16), vec3(.4, .08, .75), smoothstep(.25, .75, n)); col = mix(col, vec3(.05, .55, 1.), pow(arm, 3.) * .75); col = mix(col, vec3(1., .3, .75), pow(arm, 7.) * smoothstep(.4, .7, n));
    float met = pow(max(sin(an * 1. + p.y * 4. + t * 1.7), 0.), 90.) * step(.55, noise(vec3(an * 5., p.y * 5., 1.)));
    emi = col * .75 + vec3(.55, .35, 1.) * fr * 1.1 + star(p * 9., t) * 2.2 * vec3(.8, .95, 1.) + star(p * 17. + 4., t * 1.4) * 1.5 + star(p * 26., t * .8) * .8 + met * 1.2;` },
};
export const skinFx = (id) => FX[id];

const NOISE = `
  float h31(vec3 p) { p = fract(p * vec3(.1031, .11369, .13787)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
  vec3 h33(vec3 p) { return vec3(h31(p), h31(p + 17.3), h31(p + 41.7)); }
  float noise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
    return mix(mix(mix(h31(i), h31(i + e.yxx), f.x), mix(h31(i + e.xyx), h31(i + e.yyx), f.x), f.y), mix(mix(h31(i + e.xxy), h31(i + e.yxy), f.x), mix(h31(i + e.xyy), h31(i + 1.), f.x), f.y), f.z); }
  float fbm(vec3 p) { return noise(p) * .55 + noise(p * 2.1 + 3.) * .29 + noise(p * 4.3 + 7.) * .16; }
  vec3 voro(vec3 p) { vec3 i = floor(p), f = fract(p); float a = 9., b = 9., id = 0.; // x 最近距离, y 到裂缝的距离, z 格子编号
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(x, y, z), r = g + h33(i + g) - f; float d = dot(r, r); if (d < a) { b = a; a = d; id = h31(i + g + 5.); } else if (d < b) b = d; }
    return vec3(sqrt(a), sqrt(b) - sqrt(a), id); }
  float star(vec3 q, float t) { vec3 i = floor(q), f = fract(q) - .5; float h = h31(i + 9.); return step(.84, h) * smoothstep(.36, .0, length(f)) * (.45 + .55 * sin(t * 4. + h * 190.)); }`;

export function skinMaterial(id, map) {
  const f = FX[id], m = candy('#ffffff', { map, roughness: f.rough }), prev = m.onBeforeCompile; m.userData.uTime = { value: 0 };
  m.onBeforeCompile = (s) => {
    prev(s); s.uniforms.uTime = m.userData.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vObj; uniform float uTime;\n${NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec3 col = vec3(1.), emi = vec3(0.); float skinMask = smoothstep(.96, 1.06, length((vMapUv - vec2(.5, .574)) / vec2(.1387, .211)));
      if (skinMask > 0.) { vec3 p = vObj; float t = uTime, nv = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0., 1.), fr = pow(1. - nv, 2.4); ${f.glsl} } diffuseColor.rgb = mix(diffuseColor.rgb, col, skinMask);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n metalnessFactor = ${f.metal.toFixed(2)} * skinMask; roughnessFactor = mix(.4, roughnessFactor, skinMask);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += emi * skinMask;');
  };
  m.customProgramCacheKey = () => 'skin2-' + id;
  return m;
}

const add = (id, vert, frag, side = THREE.DoubleSide) => {
  const f = FX[id], C = (c) => ({ value: new THREE.Color(c) });
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side, /* 发光的同时压住一部分底色，白天也不会发白 */ uniforms: { t: { value: 0 }, k: { value: 1 }, a: C(f.a), b: C(f.b), c: C(f.c) },
    vertexShader: `varying vec2 vU; varying vec3 vP, vN, vV; void main() { vU = uv; vP = position; vN = normalMatrix * normal; vec3 q = position; ${vert} vec4 m = modelViewMatrix * vec4(q, 1.); vV = -m.xyz; gl_Position = projectionMatrix * m; } `.replace('void main', 'uniform float t; void main'),
    fragmentShader: `varying vec2 vU; varying vec3 vP, vN, vV; uniform float t, k; uniform vec3 a, b, c; ${NOISE} void main() { vec3 o = vec3(0.); ${frag} o *= k; gl_FragColor = vec4(o, clamp(max(o.r, max(o.g, o.b)) * .72, 0., 1.)); }` });
};

// 光晕、光阵、环绕饰物；挂在角色根节点上，update(dt, 是否着地)
export function makeAura(id, eggGeo, bodyNode) {
  const f = FX[id], root = new THREE.Group(), mats = [], T = Math.PI * 2; let t = Math.random() * 5, g = 1;
  const glow = (geo, mat, parent = root) => { mats.push(mat); const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };
  // 贴着蛋壳向外散开的光晕
  const halo = glow(eggGeo.clone(), add(id, '', `float d = abs(dot(normalize(vN), normalize(vV))); float n = fbm(vP * 3. + vec3(0., -t * 1.1, 0.)); o = mix(a, c, smoothstep(.3, 1.3, vP.y + n * .5)) * pow(d, 2.6) * (.55 + n) * ${f.glow.toFixed(2)};`, THREE.BackSide), bodyNode);
  halo.scale.setScalar(1.32); halo.position.y = 0.81 * (1 - 1.32);
  // 脚下旋转光阵
  const disc = glow(new THREE.PlaneGeometry(3.6, 3.6).rotateX(-Math.PI / 2), add(id, '', `vec2 p = (vU - .5) * 2.; float r = length(p), an = atan(p.y, p.x), e = 0.;
    e += smoothstep(.03, .0, abs(r - .86)) + smoothstep(.02, .0, abs(r - .6)) * .8; e += smoothstep(.05, .0, abs(r - .73)) * step(.45, fract(an / 6.2832 * 18. + t * .25)) * .9;
    ${f.spokes ? `e += smoothstep(.12, .0, abs(sin(an * ${(f.spokes / 2).toFixed(1)} - t * .5))) * smoothstep(.6, .25, r) * .7;` : 'e += pow(.5 + .5 * sin(an * 3. + r * 14. - t * 2.4), 4.) * smoothstep(.62, .2, r) * .9;'}
    o = mix(b, a, smoothstep(.35, .9, r)) * e * .85 + a * smoothstep(1., .1, r) * .28;`)); disc.position.y = 0.07; disc.renderOrder = 1;
  const spin = new THREE.Group(); spin.position.y = 0.95; root.add(spin); const items = []; let anim = () => {};
  const put = (o, i, n, r) => { items.push(o); o.userData = { a: i / n * T, r }; spin.add(o); return o; };
  const lit = (c, glowK = 0.7, o = {}) => candy(c, { glow: glowK, ...o });
  if (f.orbit === 'stars') {
    const s = new THREE.Shape(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 0.045 : 0.19, a = i * T / 8; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
    for (let i = 0; i < 8; i++) { const m = put(new THREE.Group(), i, 8, 1.25); mesh(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 }), lit(i % 2 ? '#fff0a0' : '#ffc21a', 0.9), 0, 0, 0, m); }
    anim = (o, i) => { const u = o.userData, a = u.a + t * 0.9; o.position.set(Math.cos(a) * u.r, Math.sin(a * 2 + i) * 0.22 + (i % 2 ? 0.25 : -0.3), Math.sin(a) * u.r); o.rotation.y = -a + Math.PI / 2; o.rotation.z = t * 1.5; o.scale.setScalar(0.75 + 0.45 * Math.sin(t * 4 + i * 2)); };
    const ray = glow(new THREE.PlaneGeometry(4.4, 4.4), add(id, '', `vec2 p = (vU - .5) * 2.; float r = length(p), an = atan(p.y, p.x); float e = pow(.5 + .5 * sin(an * 12. + t * .7), 6.) + pow(.5 + .5 * sin(an * 7. - t * .5), 8.) * .8; o = mix(b, a, r) * e * smoothstep(1., .3, r) * .55;`)); ray.position.set(0, 1, -0.75);
  } else if (f.orbit === 'shards') {
    for (let i = 0; i < 9; i++) { const m = put(new THREE.Group(), i, 9, 1.2 + (i % 3) * 0.12); const c = mesh(new THREE.OctahedronGeometry(0.13 + (i % 3) * 0.035), lit(['#8fe0ff', '#ffc4f4', '#e8fbff'][i % 3], 0.45, { flatShading: true, roughness: 0.08, transparent: true, opacity: 0.88 }), 0, 0, 0, m); c.scale.y = 2.1; }
    anim = (o, i) => { const u = o.userData, a = u.a - t * (0.5 + (i % 3) * 0.14); o.position.set(Math.cos(a) * u.r, [-0.45, 0.1, 0.6][i % 3] + Math.sin(t * 1.8 + i) * 0.1, Math.sin(a) * u.r); o.rotation.set(0.3, t * 1.6 + i, 0.25); };
  } else if (f.orbit === 'ribbons') {
    for (let i = 0; i < 3; i++) { const m = glow(new THREE.CylinderGeometry(1.12 + i * 0.09, 1.2 + i * 0.09, 0.75, 72, 6, true), add(id, `q.y += sin(atan(position.x, position.z) * ${(2 + i).toFixed(1)} + t * ${(1.3 + i * 0.4).toFixed(1)}) * .2;`, `float x = vU.x * 6.2832, n = noise(vec3(cos(x) * 3., sin(x) * 3., t * .6 + ${i}.)); float s = pow(.5 + .5 * sin(x * 26. + n * 9.), 2.) * .6 + .4; float fade = smoothstep(0., .25, vU.y) * pow(1. - vU.y, 1.3); o = mix(mix(a, b, .5 + .5 * sin(x + t + ${i}.)), c, vU.y) * s * fade * smoothstep(.25, .75, n) * 1.1;`), spin); put(m, i, 3, 0); }
    anim = (o, i) => { o.position.y = [-0.35, 0.05, 0.45][i]; o.rotation.y = t * [0.6, -0.45, 0.35][i]; };
  } else if (f.orbit === 'embers') {
    for (let i = 0; i < 7; i++) { const m = put(new THREE.Group(), i, 7, 1.22); mesh(new THREE.DodecahedronGeometry(0.12 + (i % 3) * 0.03), candy('#2a0f0c', { flatShading: true, roughness: 0.9 }), 0, 0, 0, m); const h = mesh(new THREE.IcosahedronGeometry(0.1 + (i % 3) * 0.03, 0), lit('#ff6a10', 1.3), 0, 0, 0, m); h.scale.setScalar(1.12); h.rotation.set(1, 2, 0); }
    anim = (o, i) => { const u = o.userData, a = u.a + t * 1.1; o.position.set(Math.cos(a) * u.r, -0.62 + (i % 3) * 0.26 + Math.sin(t * 2.4 + i * 1.7) * 0.14, Math.sin(a) * u.r); o.rotation.set(t * 1.3 + i, t, 0); };
    const fl = glow(new THREE.CylinderGeometry(1.12, 0.78, 1.75, 48, 1, true), add(id, '', `float x = vU.x * 6.2832, n = fbm(vec3(cos(x) * 2.6, sin(x) * 2.6 + 5., vU.y * 2.4 - t * 1.9)); float e = smoothstep(vU.y * .75 + .22, vU.y * .75 + .5, n + .12); o = mix(a, b, smoothstep(.45, .8, n) * (1. - vU.y)) * e * smoothstep(0., .1, vU.y) * (1. - vU.y) * .95;`)); fl.position.y = 0.9;
  } else {
    const ring = glow(new THREE.RingGeometry(1.08, 1.62, 90, 1).rotateX(-Math.PI / 2), add(id, '', `float r = (length(vP.xz) - 1.08) / .54, an = atan(vP.z, vP.x); float e = .35 + .65 * noise(vec3(r * 16., 2., 0.)); float s = star(vec3(cos(an + t * .5) * r * 9. + 9., sin(an + t * .5) * 16., r * 7.), t); o = (mix(b, c, r) * e * .75 + s * 1.6) * smoothstep(0., .12, r) * smoothstep(1., .75, r) * (.7 + .3 * sin(an * 2. + t * 1.5));`), spin); ring.rotation.set(0.38, 0, 0.22);
    for (let i = 0; i < 3; i++) { const m = put(new THREE.Group(), i, 3, 1.38); mesh(new THREE.SphereGeometry([0.15, 0.11, 0.085][i], 18, 12), lit(['#ff8fd0', '#5fd4ff', '#ffe07a'][i], 0.55), 0, 0, 0, m); if (!i) mesh(new THREE.TorusGeometry(0.23, 0.022, 6, 28).rotateX(1.2), lit('#ffe3a8', 0.6), 0, 0, 0, m); }
    const v = new THREE.Vector3(); anim = (o, i) => { const u = o.userData, a = u.a - t * (0.8 + i * 0.25); o.position.copy(v.set(Math.cos(a) * u.r, 0, Math.sin(a) * u.r).applyEuler(ring.rotation)); o.rotation.y = t; };
  }
  root.traverse((o) => { o.castShadow = false; });
  const update = (dt, grounded) => { t += dt; g += ((grounded ? 1 : 0) - g) * Math.min(1, dt * 14); for (const m of mats) m.uniforms.t.value = t; disc.material.uniforms.k.value = g; disc.visible = g > 0.02; items.forEach(anim); };
  update(0, true); return { root, update };
}
