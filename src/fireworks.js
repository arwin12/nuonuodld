// 天空烟花：球形礼花 + 生日祝福粒子文字，动画全部在顶点着色器里完成
import * as THREE from 'three';

export const WISHES = ['诺诺生日快乐', '川川生日快乐'];
const FONT = '"Yuanti SC","YouYuan","PingFang SC","Microsoft YaHei",sans-serif';
export const SHOW_TIME = 5.6;
const SHOTS = [[0, 0, 0, 9], [-15, 9, 0.5, 8], [14, 10, 0.85, 9], [0, 13, 1.3, 10], [-24, 3, 1.75, 7], [24, 4, 2.1, 7], [-9, 14, 2.6, 8], [10, 14, 3.0, 9]];

// 把文字采样成点阵，返回以中心为原点的 [x, y]，总宽约 width
function textPoints(TEXT, width) {
  const W = 1200, H = 230, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.font = `900 180px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 4;
  g.fillText(TEXT, W / 2, H / 2); g.strokeText(TEXT, W / 2, H / 2);
  const d = g.getImageData(0, 0, W, H).data, out = [], step = 6;
  for (let y = 0; y < H; y += step) for (let x = (y / step) % 2 ? step / 2 : 0; x < W; x += step) if (d[((y | 0) * W + (x | 0)) * 4 + 3] > 130) out.push([(x - W / 2) / W * width, (H / 2 - y) / W * width]);
  return out;
}

const vertexShader = `
  attribute vec3 aStart, aEnd, aColor; attribute vec4 aInfo; // delay, 类型(0 礼花 / 1 文字), 大小, 随机
  uniform float uT, uPx; varying vec3 vC; varying float vA;
  void main() {
    float t = uT - aInfo.x, r = aInfo.w; vec3 p; float a = 0., s = aInfo.z;
    if (t >= 0.) {
      if (aInfo.y < .5) {                       // 礼花：快速炸开、减速、下坠
        float e = 1. - exp(-3.4 * t); p = mix(aStart, aEnd, e); p.y -= 1.5 * t * t;
        a = smoothstep(2.3, .7, t) * (t > .8 ? .55 + .45 * sin(t * 34. + r * 60.) : 1.); s *= mix(1.5, .75, clamp(t, 0., 1.));
      } else {                                  // 文字：从中心飞到笔画上，停留后散落
        float e = 1. - pow(1. - clamp(t / .75, 0., 1.), 3.); p = mix(aStart, aEnd, e);
        float o = max(0., t - 3.7 - r * .4); p.y -= 2.6 * o * o; p.x += (r - .5) * 2. * o;
        a = (1. - smoothstep(.2, 1.1, o)) * (.8 + .2 * sin(t * 11. + r * 50.));
      }
    }
    vC = aColor; vA = a; vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
    gl_PointSize = a > .002 ? s * uPx / max(1., -mv.z) : 0.;
  }`;
const fragmentShader = `
  varying vec3 vC; varying float vA;
  void main() {
    float d = length(gl_PointCoord - .5) * 2.; if (d > 1. || vA < .002) discard;
    float core = smoothstep(.5, .0, d), glow = pow(1. - d, 2.2);
    gl_FragColor = vec4(mix(vC, vec3(1.), core * core * .3) * (core + glow * .7) * vA, 1.);
    #include <colorspace_fragment>
  }`;

export class SkyShow {
  constructor(scene, count = 3) {
    this.texts = WISHES.map((w) => textPoints(w, 40)); this.shells = 8; this.per = 170; this.nText = Math.max(...this.texts.map((x) => x.length)); const n = this.nText + this.shells * this.per;
    this.pool = Array.from({ length: count }, () => {
      const g = new THREE.BufferGeometry(), at = (k) => new THREE.BufferAttribute(new Float32Array(n * k), k);
      const a = { start: at(3), end: at(3), color: at(3), info: at(4) };
      g.setAttribute('position', a.start); g.setAttribute('aStart', a.start); g.setAttribute('aEnd', a.end); g.setAttribute('aColor', a.color); g.setAttribute('aInfo', a.info);
      const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { uT: { value: 99 }, uPx: { value: 600 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
      const o = new THREE.Points(g, m); o.frustumCulled = false; scene.add(o); return { o, a, t: 99, booms: [] };
    });
  }
  // center: 文字中心；right: 文字从左到右的世界方向
  // o: { wish: 第几句祝福, scale: 整体缩放, at: 各发礼花的位置 [横, 纵, 延迟, 半径], depth: 是否被前景遮挡 }
  launch(center, right, { wish = 0, scale = 1, at = SHOTS, depth: occlude = false } = {}) {
    const s = this.pool.reduce((a, b) => (b.t > a.t ? b : a)), { start, end, color, info } = s.a, c = new THREE.Color(); let i = 0;
    const put = (x, y, z, X, Y, Z, col, delay, type, size) => { start.setXYZ(i, x, y, z); end.setXYZ(i, X, Y, Z); color.setXYZ(i, col.r, col.g, col.b); info.setXYZW(i, delay, type, size, Math.random()); i++; };
    const depth = new THREE.Vector3().crossVectors(right, new THREE.Vector3(0, 1, 0));
    s.o.material.depthTest = occlude; const text = this.texts[wish];
    text.forEach(([x, y]) => {
      c.setHSL((0.93 + ((x + 20) / 40) * 0.62) % 1, 1, 0.56);
      put(center.x, center.y, center.z, center.x + right.x * x * scale, center.y + y * scale, center.z + right.z * x * scale, c, 0.35, 1, 0.44 * scale);
    });
    while (i < this.nText) put(0, 0, 0, 0, 0, 0, c, 1e3, 1, 0); // 两句话点数不同，多余的点藏起来
    s.booms = [];
    // 第一发在文字中心炸开，其余在文字上方和两侧依次绽放
    at.map(([x, y, d, r]) => [x * scale, y * scale, d, r * scale]).forEach(([ox, oy, dl, R], k) => {
      const X = center.x + right.x * ox + depth.x * 5, Y = center.y + oy, Z = center.z + right.z * ox + depth.z * 5, h1 = Math.random(), h2 = (h1 + 0.12 + Math.random() * 0.3) % 1; s.booms.push(dl);
      for (let j = 0; j < this.per; j++) {
        const y = 1 - (j + 0.5) / this.per * 2, q = Math.sqrt(1 - y * y), a = j * 2.39996, inner = j % 3 === 0; let r = R * (inner ? 0.55 : 1) * (0.94 + Math.random() * 0.12);
        if (k % 3 === 2) r *= 0.65 + 0.35 * Math.abs(Math.sin(a * 2.5)); // 花瓣形
        c.setHSL(inner ? h2 : h1, 1, 0.58); put(X, Y, Z, X + Math.cos(a) * q * r, Y + y * r, Z + Math.sin(a) * q * r, c, dl, 0, scale);
      }
    });
    for (const k of Object.values(s.a)) k.needsUpdate = true;
    s.t = 0;
  }
  clear() { for (const s of this.pool) s.t = 99; }
  // 返回 { night: 是否需要夜幕, booms: 本帧炸开的数量 }
  update(dt, px) {
    let night = false, booms = 0;
    for (const s of this.pool) {
      const p = s.t; s.t += dt; s.o.visible = p < SHOW_TIME; if (!s.o.visible) continue;
      s.o.material.uniforms.uT.value = s.t; s.o.material.uniforms.uPx.value = px; if (s.t < SHOW_TIME - 0.9) night = true;
      for (const b of s.booms) if (p <= b && s.t > b) booms++;
    }
    return { night, booms };
  }
}
