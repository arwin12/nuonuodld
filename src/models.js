// 蛋形角色、玩具枪、咸鱼的程序化模型
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/rounded-box';
import { candy, canvasTex, mesh, damp, clamp, lerp } from 'nono/kit';
import { skinFx, skinMaterial, makeAura } from 'nono/skins';

// 四名固定角色，各带一个专属技能；其余角色每局随机生成
export const FIXED = [
  { id: 'nono', style: 'nono', name: '诺诺', body: '#ffd34e', light: '#fff6dc', accent: '#ff5a5f', limb: '#ffbf2e', tag: '专属技能：雪球', special: 'snow' },
  { id: 'zhenguo', style: 'zhenguo', name: '榛果', body: '#c98a52', light: '#fff0d8', accent: '#a066ff', limb: '#a86a38', tag: '专属技能：恐惧', special: 'fear' },
  { id: 'chuanchuan', style: 'chuanchuan', name: '川川', body: '#4fa8ff', light: '#eef8ff', accent: '#ff7a2f', limb: '#2f86e6', tag: '专属技能：炸弹', special: 'bomb' },
  { id: 'jianing', style: 'jianing', name: '珈宁', body: '#ff9cc2', light: '#fff4f8', accent: '#2fc7b0', limb: '#f2709f', tag: '专属技能：木偶替身', special: 'puppet' },
];
export const woodSkin = (s) => ({ ...s, id: 'puppet', name: s.name + '的木偶', body: '#d9a566', light: '#f6e0b8', accent: '#b5743a', limb: '#a8692f', special: null, wood: true });
const NAMES = ['布丁', '蛙蛙', '小飞', '团团', '喵喵', '泡芙', '麻薯', '豆包', '年糕', '可乐', '芝士', '汤圆', '柚子', '奶盖', '薯条', '波波', '丸子', '曲奇'];
const PALETTES = [ // [身体, 浅色, 点缀, 四肢]
  ['#ff9ec4', '#fff1f6', '#ff5f9e', '#ff82b2'], ['#7ddb6c', '#f3ffe2', '#ff9f43', '#5cc64e'], ['#62bdff', '#eef8ff', '#ffd23f', '#3fa3f2'], ['#f4f4fb', '#ffffff', '#58d3b4', '#4a4a5c'],
  ['#ff9d5c', '#fff3e4', '#8d6bff', '#f58540'], ['#b79bff', '#f6f0ff', '#ffd23f', '#9a7af0'], ['#5fdcc4', '#ecfffa', '#ff6f91', '#3cc4aa'], ['#ff7b7b', '#fff0ec', '#4fb8ff', '#ee5a5a'], ['#c5e45a', '#fbffe6', '#ff7bb0', '#a5c93a'],
];
const STYLES = ['buding', 'wawa', 'xiaofei', 'tuantuan', 'miaomiao'];
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
export function makeRoster(size) {
  const n = shuffle(NAMES), c = shuffle(PALETTES), st = shuffle(STYLES);
  return [...FIXED, ...Array.from({ length: size - FIXED.length }, (_, i) => ({ id: 'rnd' + i, style: st[i % st.length], name: n[i], body: c[i][0], light: c[i][1], accent: c[i][2], limb: c[i][3] }))];
}
export const nameColor = (s) => (s.body === '#f4f4fb' ? '#7fe6cc' : s.id === 'zhenguo' ? '#f0b070' : s.body);

const H = 1.62, R = 0.76;
const profR = (t) => R * Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.9) * (1 + 0.1 * Math.cos(Math.PI * t));
const profY = (t) => H * (1 - Math.cos(Math.PI * t)) / 2;
// 蛋壳表面上的点（phi=0 为正面 +z）
const surf = (phi, t, out = 0) => new THREE.Vector3(Math.sin(phi) * (profR(t) + out), profY(t), Math.cos(phi) * (profR(t) + out));

const G = {};
function geos() {
  if (G.egg) return G;
  const pts = [];
  for (let i = 0; i <= 36; i++) pts.push(new THREE.Vector2(i === 0 || i === 36 ? 0.0001 : profR(i / 36), profY(i / 36)));
  G.egg = new THREE.LatheGeometry(pts, 48, Math.PI);
  G.ball = new THREE.SphereGeometry(1, 24, 18);
  G.lo = new THREE.SphereGeometry(1, 12, 9);
  G.arm = new THREE.CapsuleGeometry(0.115, 0.2, 6, 14).translate(0, -0.14, 0);
  G.bar = new THREE.CapsuleGeometry(0.026, 0.13, 4, 8);
  return G;
}
const EYE = new THREE.MeshStandardMaterial({ color: '#2b1c2e', roughness: 0.12 });
const WHITE = new THREE.MeshBasicMaterial({ color: '#ffffff' });

function skinTex(s) {
  return canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = s.body; g.fillRect(0, 0, w, h);
    const el = (x, y, rx, ry, c, rot = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, 7); g.fill(); };
    // 花纹
    if (s.style === 'wawa') for (const [x, y, r] of [[120, 170, 34], [210, 290, 24], [60, 330, 28], [860, 190, 30], [950, 300, 36], [800, 330, 20]]) el(x, y, r, r, s.limb);
    if (s.style === 'miaomiao') { g.fillStyle = s.limb; for (const x of [0, 110, 220, 804, 914]) { g.beginPath(); g.roundRect(x - 14, 90, 30, 170, 15); g.fill(); } }
    if (s.style === 'buding') for (let i = 0; i < 16; i++) el((i % 8) * 128 + (i > 7 ? 64 : 0), i > 7 ? 330 : 400, 14, 14, s.light);
    if (s.style === 'xiaofei') { g.fillStyle = '#ffffff'; g.fillRect(0, 372, w, 26); g.fillStyle = s.accent; g.fillRect(0, 398, w, 14); }
    if (s.style === 'tuantuan') { g.fillStyle = '#4a4a5c'; g.fillRect(0, 350, w, 90); }
    if (s.style === 'zhenguo') { for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#bb7b45' : '#d69a62'; g.beginPath(); g.ellipse(i * 73.2 + 36, 420, 24, 150, 0, 0, 7); g.fill(); } }
    if (s.style === 'nono') { // 特工小西装下摆
      g.fillStyle = '#3d4a7a'; g.fillRect(0, 338, w, 174);
      g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(462, 336); g.lineTo(562, 336); g.lineTo(512, 440); g.fill();
      el(512, 462, 7, 7, '#ffd34e'); el(512, 488, 7, 7, '#ffd34e');
    }
    if (s.style === 'chuanchuan') { // 爆破工程师：反光背心 + 胸前「川」字徽章
      g.fillStyle = '#ff7a2f'; g.fillRect(0, 338, w, 174); g.fillStyle = '#ffe45c'; g.fillRect(0, 372, w, 16); g.fillRect(0, 462, w, 16);
      el(512, 382, 50, 50, '#ffffff'); g.fillStyle = '#1f5fc0'; for (const [x, y, l] of [[482, 356, 50], [507, 360, 42], [532, 354, 58]]) { g.beginPath(); g.roundRect(x, y, 10, l, 5); g.fill(); }
    }
    if (s.style === 'jianing') { // 蓬蓬裙：波浪花边 + 圆点
      const skirt = s.wood ? '#b5743a' : '#2fc7b0', lace = s.wood ? '#f0d2a0' : '#ffffff'; g.fillStyle = skirt; g.fillRect(0, 352, w, 160); for (let i = 0; i < 16; i++) el(i * 64 + 32, 352, 33, 20, lace);
      g.fillStyle = skirt; g.fillRect(0, 336, w, 14); for (let i = 0; i < 12; i++) el(i * 85.33 + 42, 412 + (i % 2) * 34, 9, 9, lace);
    }
    if (s.wood) { // 木纹
      g.lineWidth = 4; g.strokeStyle = 'rgba(120,70,25,.38)'; for (let y = 12; y < 512; y += 23) { g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x / 1024 * Math.PI * 6 + y * 0.09) * 9 + Math.sin(x / 1024 * Math.PI * 14 + y) * 3); g.stroke(); }
      for (const [x, y] of [[180, 190], [860, 250], [720, 130]]) for (const r of [8, 18, 29]) { g.beginPath(); g.ellipse(x, y, r * 1.5, r, 0, 0, 7); g.stroke(); }
    }
    // 脸
    el(512, 218, 142, 108, s.light);
    if (s.style === 'tuantuan') { el(452, 208, 40, 50, '#4a4a5c', 0.35); el(572, 208, 40, 50, '#4a4a5c', -0.35); }
    // 腮红 + 嘴
    const blush = (x) => { const r = g.createRadialGradient(x, 256, 2, x, 256, 30); r.addColorStop(0, 'rgba(255,110,130,.75)'); r.addColorStop(1, 'rgba(255,110,130,0)'); g.fillStyle = r; g.fillRect(x - 32, 224, 64, 64); };
    blush(412); blush(612);
    g.fillStyle = '#a5293f'; g.beginPath(); g.arc(512, 250, 20, 0, Math.PI); g.closePath(); g.fill();
    g.save(); g.clip(); el(512, 270, 13, 11, '#ff7f93'); g.restore();
    g.strokeStyle = '#6b2136'; g.lineWidth = 5; g.lineJoin = 'round'; g.stroke();
    if (s.wood) { g.strokeStyle = '#7a4518'; g.lineWidth = 5; for (const x of [482, 542]) { g.beginPath(); g.moveTo(x, 250); g.lineTo(x + (x < 512 ? -4 : 4), 324); g.stroke(); } } // 木偶下巴缝
  });
}

function accessory(s, body) {
  const g = geos(), top = H;
  const acc = candy(s.accent), main = candy(s.body), lite = candy(s.light), dark = candy('#4a4a5c');
  const add = (geo, mat, x, y, z, p = body) => mesh(geo, mat, x, y, z, p);
  if (s.style === 'nono') { // 特工礼帽 + 领结 + 耳麦
    const hat = new THREE.Group(); hat.position.set(0, top - 0.2, -0.05); hat.rotation.set(-0.12, 0, 0.1); body.add(hat);
    const navy = candy('#3d4a7a');
    const brim = new THREE.LatheGeometry([[0.01, 0], [0.5, -0.02], [0.74, 0.05], [0.77, 0.09], [0.72, 0.1], [0.48, 0.05], [0.01, 0.06]].map((p) => new THREE.Vector2(...p)), 40);
    add(brim, navy, 0, 0, 0, hat);
    add(new THREE.LatheGeometry([[0.47, 0], [0.46, 0.2], [0.41, 0.36], [0.3, 0.42], [0.01, 0.38]].map((p) => new THREE.Vector2(...p)), 40), navy, 0, 0, 0, hat);
    add(new THREE.CylinderGeometry(0.478, 0.485, 0.11, 40, 1, true), acc, 0, 0.09, 0, hat);
    for (const sx of [-1, 1]) {
      const b = add(new THREE.ConeGeometry(0.13, 0.22, 18), acc, sx * 0.11, 0.5, 0.775);
      b.rotation.z = sx * Math.PI / 2; b.scale.z = 0.6;
    }
    add(g.ball, acc, 0, 0.5, 0.79).scale.setScalar(0.06);
  } else if (s.style === 'zhenguo') { // 榛子壳帽 + 叶子 + 松鼠尾巴
    const cap = new THREE.Group(); cap.position.y = top - 0.36; body.add(cap); const shell = candy('#8a5530'), leaf = candy('#7fc75a');
    add(new THREE.SphereGeometry(0.6, 36, 14, 0, 7, 0, 1.5), shell, 0, 0, 0, cap).scale.set(1.06, 0.8, 1.06);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, l = add(g.ball, i % 2 ? leaf : candy('#9bdc72'), Math.sin(a) * 0.62, 0.02, Math.cos(a) * 0.62, cap); l.scale.set(0.15, 0.2, 0.07); l.rotation.set(0, a, 0); }
    const stem = add(new THREE.CapsuleGeometry(0.055, 0.16, 6, 10), shell, 0.03, 0.55, 0, cap); stem.rotation.z = -0.25;
    const lf = add(g.ball, leaf, 0.2, 0.6, 0, cap); lf.scale.set(0.19, 0.04, 0.1); lf.rotation.z = 0.35;
    const fur = candy('#b57440'); [[0.36, -0.86, 0.24], [0.6, -1.06, 0.3], [0.92, -1.1, 0.34], [1.22, -0.98, 0.3], [1.36, -0.78, 0.2]].forEach(([y, z, r], i) => { add(g.ball, i === 4 ? candy('#f0c794') : fur, 0, y, z).scale.setScalar(r); });
  } else if (s.style === 'chuanchuan') { // 安全帽 + 头灯
    const hat = new THREE.Group(); hat.position.set(0, top - 0.36, -0.03); hat.rotation.x = -0.1; body.add(hat); const shell = candy('#ffc928');
    add(new THREE.SphereGeometry(0.62, 40, 16, 0, 7, 0, 1.55), shell, 0, 0, 0, hat).scale.set(1.02, 0.9, 1.05);
    const brim = add(new THREE.CylinderGeometry(0.71, 0.74, 0.06, 40), shell, 0, 0.02, 0.07, hat); brim.scale.z = 1.08;
    for (const x of [-0.19, 0, 0.19]) { const r = add(new THREE.TorusGeometry(0.565, 0.045, 10, 30, Math.PI * 0.86), x ? shell : acc, x, 0.01, 0, hat); r.rotation.set(0, Math.PI / 2, 0); r.rotateZ(Math.PI * 0.07); r.scale.setScalar(x ? 0.96 : 1.02); }
    const lamp = add(new THREE.CylinderGeometry(0.15, 0.17, 0.12, 24), dark, 0, 0.24, 0.62, hat); lamp.rotation.x = Math.PI / 2 - 0.25;
    const bulb = add(g.ball, candy('#fff6c8', { emissive: '#ffe27a', emissiveIntensity: 0.9 }), 0, 0.255, 0.68, hat); bulb.scale.set(0.115, 0.115, 0.06);
  } else if (s.style === 'jianing') { // 丸子头 + 蝴蝶结；木偶多一副提线架
    const hair = candy(s.wood ? '#8a5226' : '#6b3a4e'), bow = candy(s.wood ? '#f0d2a0' : '#2fc7b0'), pin = candy(s.wood ? '#d9a566' : '#ffd23f');
    const cap = add(new THREE.SphereGeometry(0.62, 40, 18, 0, 7, 0, 1.4), hair, 0, top - 0.44, -0.07); cap.scale.set(1.04, 0.86, 1.03); cap.rotation.x = -0.2;
    for (const [x, r] of [[-0.3, 0.5], [-0.1, 0.18], [0.12, -0.2], [0.31, -0.52]]) { const l = add(g.ball, hair, x, top - 0.27, 0.42 - Math.abs(x) * 0.25); l.scale.set(0.14, 0.085, 0.1); l.rotation.z = r; }
    for (const sx of [-1, 1]) {
      add(g.ball, hair, sx * 0.44, top + 0.05, -0.08).scale.setScalar(0.24); const b = new THREE.Group(); b.position.set(sx * 0.38, top - 0.12, 0.2); b.rotation.z = -sx * 0.35; body.add(b);
      for (const k of [-1, 1]) { const l = add(new THREE.ConeGeometry(0.1, 0.18, 16), bow, k * 0.09, 0, 0, b); l.rotation.z = k * Math.PI / 2; l.scale.z = 0.55; } add(g.ball, pin, 0, 0, 0.02, b).scale.setScalar(0.055);
    }
    if (s.wood) {
      const bar = candy('#8a5226'), str = new THREE.MeshBasicMaterial({ color: '#fff4dc' }), c = new THREE.Group(); c.position.y = top + 1.0; body.add(c);
      add(new RoundedBoxGeometry(1.3, 0.09, 0.13, 3, 0.04), bar, 0, 0, 0, c); add(new RoundedBoxGeometry(0.13, 0.09, 0.8, 3, 0.04), bar, 0, 0.02, 0, c);
      for (const [x, l] of [[-0.58, 1.5], [0.58, 1.5], [0, 0.85]]) add(new THREE.CylinderGeometry(0.014, 0.014, l, 5), str, x, -l / 2, 0, c);
    }
  } else if (s.style === 'buding') { // 兔耳
    for (const sx of [-1, 1]) {
      const e = new THREE.Group(); e.position.set(sx * 0.27, top - 0.1, 0); e.rotation.z = -sx * 0.22; body.add(e);
      add(g.ball, main, 0, 0.32, 0, e).scale.set(0.15, 0.42, 0.1);
      add(g.ball, lite, 0, 0.32, 0.05, e).scale.set(0.085, 0.31, 0.07);
    }
    const bow = add(g.ball, acc, 0.3, top - 0.06, 0.28); bow.scale.setScalar(0.07);
    for (const sx of [-1, 1]) add(g.ball, acc, 0.3 + sx * 0.13, top - 0.06 - sx * 0.03, 0.26).scale.set(0.12, 0.09, 0.06);
    add(g.ball, lite, 0, 0.35, -0.72).scale.setScalar(0.17);
  } else if (s.style === 'wawa') { // 蛙眼 + 围巾
    for (const sx of [-1, 1]) {
      add(g.ball, main, sx * 0.34, top - 0.1, 0.12).scale.setScalar(0.23);
      add(g.ball, lite, sx * 0.34, top - 0.07, 0.22).scale.setScalar(0.165);
      add(g.ball, EYE, sx * 0.34, top - 0.05, 0.345).scale.setScalar(0.075);
    }
    const sc = add(new THREE.TorusGeometry(0.74, 0.085, 12, 40), acc, 0, 0.5, 0); sc.rotation.x = Math.PI / 2;
    const tail = add(new RoundedBoxGeometry(0.2, 0.42, 0.09, 4, 0.04), acc, 0.42, 0.33, 0.68); tail.rotation.set(-0.15, 0.5, 0.15);
  } else if (s.style === 'xiaofei') { // 竹蜻蜓帽 + 护目镜
    const cap = add(new THREE.SphereGeometry(0.56, 32, 12, 0, 7, 0, 1.25), acc, 0, top - 0.5, 0); cap.scale.set(1, 0.98, 1);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.24, 8), dark, 0, top + 0.13, 0);
    const p = new THREE.Group(); p.position.y = top + 0.25; p.name = 'spin'; body.add(p);
    for (const sx of [-1, 1]) add(g.ball, candy(sx > 0 ? '#ff6b6b' : '#fff'), sx * 0.24, 0, 0, p).scale.set(0.25, 0.025, 0.09);
    add(g.ball, candy('#ff6b6b'), 0, 0, 0, p).scale.setScalar(0.06);
  } else if (s.style === 'tuantuan') { // 熊猫耳 + 头带
    for (const sx of [-1, 1]) add(g.ball, dark, sx * 0.42, top - 0.14, 0).scale.set(0.2, 0.2, 0.14);
    const leaf = candy('#58d3b4');
    for (const sx of [-1, 1]) { const l = add(g.ball, leaf, sx * 0.12, top + 0.1, 0.02); l.scale.set(0.15, 0.05, 0.08); l.rotation.z = sx * 0.6; }
  } else { // 猫耳 + 披风领 + 尾巴
    for (const sx of [-1, 1]) {
      const e = add(new THREE.ConeGeometry(0.21, 0.36, 24), main, sx * 0.37, top - 0.05, 0); e.rotation.z = -sx * 0.4; e.scale.z = 0.6;
      const i = add(new THREE.ConeGeometry(0.12, 0.22, 24), candy('#ffc9c9'), sx * 0.365, top - 0.06, 0.07); i.rotation.z = -sx * 0.4; i.scale.z = 0.5;
    }
    const sc = add(new THREE.TorusGeometry(0.74, 0.08, 12, 40), acc, 0, 0.5, 0); sc.rotation.x = Math.PI / 2;
    add(g.ball, candy('#ffd34e'), 0, 0.42, 0.82).scale.setScalar(0.1);
    const c = new THREE.CatmullRomCurve3([[0, 0.3, -0.7], [0, 0.3, -1], [0.05, 0.55, -1.15], [0.12, 0.82, -1.05]].map((p) => new THREE.Vector3(...p)));
    add(new THREE.TubeGeometry(c, 16, 0.075, 10), main, 0, 0, 0);
    add(g.ball, lite, 0.12, 0.84, -1.05).scale.setScalar(0.1);
  }
}

export function makeBlaster(color, kind = 'candy') {
  const g = new THREE.Group(), G_ = geos(), a = candy(color), w = candy('#ffffff'), d = candy('#5a5f7d');
  const tor = (r, t, m, y, z) => { const o = mesh(new THREE.TorusGeometry(r, t, 12, 28), m, 0, y, z, g); o.castShadow = false; return o; };
  const grip = mesh(new RoundedBoxGeometry(0.12, 0.24, 0.14, 3, 0.05), a, 0, -0.12, 0, g); grip.rotation.x = 0.25;
  if (kind === 'bubble') { // 泡泡机：大圆环 + 泡泡液罐
    mesh(new RoundedBoxGeometry(0.2, 0.24, 0.46, 4, 0.08), candy('#6fd4ff'), 0, 0.05, 0.1, g); tor(0.24, 0.045, candy('#ff8fd0'), 0.08, 0.5); tor(0.13, 0.025, w, 0.08, 0.5);
    mesh(G_.ball, new THREE.MeshPhysicalMaterial({ color: '#c9f4ff', roughness: 0.02, transparent: true, opacity: 0.45 }), 0, 0.08, 0.56, g).scale.set(0.2, 0.2, 0.12); mesh(new THREE.CapsuleGeometry(0.1, 0.14, 6, 14), new THREE.MeshPhysicalMaterial({ color: '#7dffe0', roughness: 0.05, transparent: true, opacity: 0.8 }), 0, 0.28, 0.06, g);
  } else if (kind === 'popcorn') { // 红白条纹爆米花桶
    const st = canvasTex(256, 32, (c) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#ff4f5e' : '#ffffff'; c.fillRect(i * 16, 0, 16, 32); } });
    mesh(new THREE.CylinderGeometry(0.26, 0.15, 0.56, 24, 1, true).rotateX(Math.PI / 2), candy('#fff', { map: st, side: THREE.DoubleSide }), 0, 0.07, 0.32, g); mesh(new RoundedBoxGeometry(0.2, 0.22, 0.24, 3, 0.07), candy('#ffd23f'), 0, 0.05, -0.02, g);
    for (let i = 0; i < 11; i++) { const q = i * 2.4, r = i ? 0.17 : 0; mesh(G_.lo, candy(i % 3 ? '#fff6d0' : '#ffe08a'), Math.cos(q) * r, 0.07 + Math.sin(q) * r, 0.6 + (i % 2) * 0.04, g).scale.setScalar(0.085); }
  } else if (kind === 'rainbow') { // 彩虹射线枪
    mesh(new RoundedBoxGeometry(0.2, 0.22, 0.4, 4, 0.08), w, 0, 0.05, 0.05, g); mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.62, 16).rotateX(Math.PI / 2), w, 0, 0.07, 0.44, g);
    ['#ff5a5a', '#ffa53a', '#ffe14d', '#5fe08a', '#4fb8ff', '#a77bff'].forEach((c, i) => tor(0.17 - i * 0.014, 0.035, candy(c, { glow: 0.5 }), 0.07, 0.2 + i * 0.095)); mesh(G_.ball, candy('#ffffff', { glow: 0.8 }), 0, 0.07, 0.78, g).scale.setScalar(0.07);
  } else if (kind === 'donut') { // 甜甜圈炮
    mesh(new RoundedBoxGeometry(0.24, 0.26, 0.42, 4, 0.09), candy('#c98a52'), 0, 0.05, 0.06, g); tor(0.21, 0.115, candy('#e8b06a'), 0.08, 0.4).scale.z = 0.9; tor(0.21, 0.112, candy('#ff8fc4'), 0.08, 0.45).scale.z = 0.8;
    for (let i = 0; i < 14; i++) { const q = i * 2.399, r = 0.17 + (i % 3) * 0.04, m = mesh(G_.bar, candy(['#fff', '#ffe14d', '#6fd4ff', '#8dff9a'][i % 4]), Math.cos(q) * r, 0.08 + Math.sin(q) * r, 0.545, g); m.scale.setScalar(0.42); m.rotation.z = q * 3; m.castShadow = false; }
  } else {
    mesh(new RoundedBoxGeometry(0.2, 0.24, 0.5, 4, 0.08), w, 0, 0.05, 0.12, g); mesh(G_.ball, new THREE.MeshPhysicalMaterial({ color, roughness: 0.08, transparent: true, opacity: 0.8 }), 0, 0.24, 0.05, g).scale.set(0.14, 0.14, 0.18);
    mesh(new THREE.CylinderGeometry(0.1, 0.085, 0.3, 20).rotateX(Math.PI / 2), a, 0, 0.06, 0.46, g); tor(0.11, 0.045, a, 0.06, 0.62); mesh(new THREE.CircleGeometry(0.08, 16), d, 0, 0.06, 0.625, g).castShadow = false;
  }
  return g;
}

// 咸鱼：原点在鱼尾握把，鱼头朝 +y
let fishProto;
export function makeFish() {
  if (fishProto) return fishProto.clone();
  const f = new THREE.Group();
  const geo = new THREE.SphereGeometry(1, 40, 28), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = (y + 1) / 2;                       // 0 尾 → 1 头
    const w = lerp(0.3, 1, Math.pow(clamp(t * 1.5, 0, 1), 0.8));
    p.setXYZ(i, x * 0.46 * w, y * 0.98, z * 0.19 * w);
  }
  geo.computeVertexNormals();
  // 按侧面投影 UV，贴上鳞片/背腹渐变
  const uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + 0.5, (p.getY(i) + 1) / 2);
  const tex = canvasTex(512, 1024, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0.05, '#5d8198'); gr.addColorStop(0.38, '#93b4bf'); gr.addColorStop(0.62, '#e2dcc0'); gr.addColorStop(1, '#fff3d6');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.lineWidth = 5; g.strokeStyle = 'rgba(70,100,120,.35)';
    for (let r = 0; r < 13; r++) for (let c = 0; c < 9; c++) { g.beginPath(); g.arc(c * 62 + (r % 2) * 31, 340 + r * 46, 30, 0.1, Math.PI - 0.1); g.stroke(); }
    g.strokeStyle = 'rgba(70,90,110,.7)'; g.lineWidth = 9; g.beginPath(); g.arc(256, 130, 190, 0.35, Math.PI - 0.35); g.stroke();
    g.fillStyle = '#fff'; for (let i = 0; i < 70; i++) g.fillRect((i * 137) % 512, 330 + (i * 211) % 640, 9, 9); // 盐粒
  });
  const skin = candy('#ffffff', { map: tex, roughness: 0.35 });
  const fin = candy('#e8a45c', { side: THREE.DoubleSide }), dark = candy('#4b3444');
  mesh(geo, skin, 0, 1.2, 0, f);
  const shape = (pts) => { const s = new THREE.Shape(); s.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) s.quadraticCurveTo(...pts[i]); return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -0.025); };
  mesh(shape([[0, 0.34], [-0.3, 0.2, -0.46, -0.16], [-0.2, -0.1, 0, 0.06], [0.2, -0.1, 0.46, -0.16], [0.3, 0.2, 0, 0.34]]), fin, 0, 0, 0, f);
  mesh(shape([[-0.34, 0.8], [-0.72, 1.0, -0.66, 1.42], [-0.5, 1.5, -0.4, 1.5], [-0.42, 1.1, -0.34, 0.8]]), fin, 0, 0, 0, f);
  mesh(shape([[0.3, 0.8], [0.58, 0.85, 0.56, 1.1], [0.45, 1.12, 0.38, 1.1]]), fin, 0, 0, 0, f);
  for (const s of [-1, 1]) {
    const e = mesh(G.ball, candy('#ffffff'), -0.06, 1.78, s * 0.135, f); e.scale.set(0.13, 0.13, 0.06);
    // 死鱼眼：X
    for (const r of [-1, 1]) { const b = mesh(geos().bar, dark, -0.06, 1.78, s * 0.198, f); b.rotation.z = r * Math.PI / 4; b.scale.set(0.9, 0.75, 0.9); }
    const pf = mesh(G.ball, fin, 0.08, 1.35, s * 0.2, f); pf.scale.set(0.1, 0.19, 0.03); pf.rotation.set(s * 0.4, 0, 0.5);
  }
  const lip = mesh(new THREE.TorusGeometry(0.1, 0.045, 10, 20), candy('#f0a08a'), 0.02, 2.15, 0, f); lip.rotation.x = Math.PI / 2; lip.scale.y = 0.8;
  mesh(G.lo, dark, 0.02, 2.14, 0, f).scale.set(0.08, 0.03, 0.06);
  // 草绳
  const rope = mesh(new THREE.TorusGeometry(0.13, 0.04, 8, 20), candy('#d9b36c'), 0, 0.33, 0, f); rope.rotation.x = Math.PI / 2;
  fishProto = f;
  return f.clone();
}

// 烟花火箭：原点在箭尾，朝 +y
let rocketProto;
export function makeBomb() { // 圆滚滚的卡通炸弹
  const b = new THREE.Group(), g = geos(), dark = candy('#33334a');
  mesh(g.ball, dark, 0, 0, 0, b).scale.setScalar(0.46); mesh(new THREE.TorusGeometry(0.455, 0.045, 10, 36), candy('#ff5a3c'), 0, 0, 0, b).rotation.x = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.14, 18), candy('#8a8aa0'), 0, 0.47, 0, b);
  const f = mesh(new THREE.TorusGeometry(0.15, 0.032, 8, 16, Math.PI * 0.6), candy('#e8c48a'), 0.15, 0.53, 0, b); f.rotation.z = Math.PI * 0.4;
  mesh(g.lo, candy('#ffd23f', { emissive: '#ff8a1f', emissiveIntensity: 1.2 }), 0.2, 0.7, 0, b).scale.setScalar(0.1);
  for (const x of [-0.14, 0.14]) mesh(g.lo, WHITE, x, 0.12, 0.42, b).scale.set(0.075, 0.1, 0.05);
  return b;
}
export function makeRocket() {
  if (rocketProto) return rocketProto.clone();
  const f = new THREE.Group(), red = candy('#ff4f6d'), gold = candy('#ffd23f'), g = geos();
  const wrap = canvasTex(256, 128, (c) => { c.fillStyle = '#7a4bff'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#ffe066'; for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { c.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 9 : 21, a = k * Math.PI / 5; c.lineTo(32 + i * 64 + Math.sin(a) * r, 34 + j * 60 - Math.cos(a) * r); } c.fill(); } });
  mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.85, 24), candy('#ffffff', { map: wrap }), 0, 0.75, 0, f);
  mesh(new THREE.ConeGeometry(0.29, 0.45, 24), red, 0, 1.39, 0, f); mesh(new THREE.TorusGeometry(0.2, 0.045, 8, 24).rotateX(Math.PI / 2), gold, 0, 0.35, 0, f); mesh(new THREE.TorusGeometry(0.2, 0.045, 8, 24).rotateX(Math.PI / 2), gold, 0, 1.15, 0, f);
  for (let i = 0; i < 3; i++) { const a = i * 2.094, m = mesh(new RoundedBoxGeometry(0.05, 0.34, 0.24, 2, 0.02), red, Math.sin(a) * 0.27, 0.42, Math.cos(a) * 0.27, f); m.rotation.y = a; }
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 8), candy('#d9b36c'), 0, 0.05, 0, f); mesh(g.lo, new THREE.MeshBasicMaterial({ color: '#ffc13b' }), 0, 0.28, 0, f).scale.setScalar(0.085);
  rocketProto = f; return f.clone();
}

// 训练靶：圆靶（固定 / 带轮子）与木头蛋，接口与 EggModel 一致
const boardTex = (a, b) => canvasTex(512, 512, (g) => { for (let i = 0; i < 6; i++) { g.fillStyle = i === 5 ? '#ffd23f' : i % 2 ? b : a; g.beginPath(); g.arc(256, 256, 256 * (6 - i) / 6, 0, 7); g.fill(); } g.fillStyle = '#7a3a00'; g.font = '900 52px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('10', 256, 260); });
export class TargetModel {
  constructor(kind) {
    const g = geos(); this.root = new THREE.Group(); this.tip = new THREE.Group(); this.root.add(this.tip); this.kind = kind; this.t = Math.random() * 6; this.a = this.v = this.flash = this.fall = this.recoil = 0;
    if (kind === 'egg') this.shell = mesh(g.egg, candy('#ffffff', { map: skinTex({ style: 'target', wood: true, body: '#dca968', light: '#f6e0b8', accent: '#b5743a', limb: '#a8692f' }) }), 0, 0.05, 0, this.tip);
    if (kind === 'egg') for (const s of [-1, 1]) { const e = mesh(g.lo, EYE, 0, 0, 0, this.tip); e.position.copy(surf(s * 0.37, 0.592, 0.01)); e.position.y += 0.05; e.scale.set(0.09, 0.13, 0.05); }
    else {
      const mv = kind === 'move', side = candy(mv ? '#ff9f2e' : '#4a9be8'), face = candy('#ffffff', { map: boardTex(mv ? '#ff8a3c' : '#4a9be8', '#ffffff'), rim: 0.05 });
      this.shell = mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.16, 48).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), [side, face, side], 0, 1.05, 0, this.tip); this.face = face;
      mesh(new THREE.TorusGeometry(1.02, 0.07, 10, 48), candy('#ffffff'), 0, 1.05, 0, this.tip); mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.0, 12), candy('#ffffff'), 0, 0.3, -0.14, this.tip);
      mesh(new RoundedBoxGeometry(1.1, 0.18, 0.8, 3, 0.08), side, 0, mv ? 0.24 : 0.09, -0.05, this.root); if (mv) this.wheels = [[-0.4, 0.3], [0.4, 0.3], [-0.4, -0.4], [0.4, -0.4]].map(([x, z]) => mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 16).rotateX(Math.PI / 2), candy('#4a4a5c'), x, 0.16, z, this.root));
    }
    this.mat = this.face || this.shell.material;
    const no = (m) => { m.visible = false; m.castShadow = false; return m; };
    this.ice = no(mesh(new RoundedBoxGeometry(2.2, 2.3, 1.7, 3, 0.2), new THREE.MeshPhysicalMaterial({ color: '#9fe2ff', transparent: true, opacity: 0.5, roughness: 0.06, emissive: '#4fb8ff', emissiveIntensity: 0.18, depthWrite: false }), 0, 1.1, 0, this.root));
    this.ghost = no(mesh(g.ball, candy('#8f5bff', { glow: 0.6 }), 0, 2.6, 0, this.root)); this.ghost.scale.set(0.3, 0.34, 0.28); for (const s of [-1, 1]) mesh(g.lo, WHITE, s * 0.35, 0.15, 0.9, this.ghost).scale.set(0.24, 0.3, 0.14);
    this.rope = no(mesh(new THREE.TorusGeometry(1.06, 0.07, 8, 32).rotateX(Math.PI / 2), candy('#d9a95c'), 0, 1.0, 0, this.root));
  }
  kick(v) { this.v += v * 0.9; }
  update(dt, s) {
    this.t += dt; this.fall = damp(this.fall, s.tumble ? 1 : 0, s.tumble ? 14 : 9, dt); this.ice.visible = !!s.frozen; this.ghost.visible = !!s.fear; this.rope.visible = !!s.tied;
    if (!s.frozen) { this.v += (-this.a * 220 - this.v * 9) * dt; this.a = clamp(this.a + this.v * dt, -0.6, 0.6); }
    this.tip.rotation.x = this.a * 0.8 - this.fall * 1.5; this.tip.position.x = s.fear ? Math.sin(this.t * 60) * 0.06 : 0; if (s.fear) this.ghost.position.y = 2.6 + Math.sin(this.t * 5) * 0.1;
    this.flash = Math.max(0, this.flash - dt * 6); this.mat.emissive.setRGB(this.flash * 0.7, this.flash * 0.6, this.flash * 0.4); this.wheels?.forEach((w) => { w.rotation.z -= s.speed * dt * 4; });
  }
}

export class EggModel {
  constructor(skin, look = { skin: 'none', weapon: 'candy', props: [] }) {
    const fx = skinFx(look.skin); this.look = look; this.fx = fx;
    const g = geos();
    this.skin = skin; this.t = Math.random() * 10; this.blink = 2;
    this.root = new THREE.Group();
    this.squash = new THREE.Group(); this.root.add(this.squash);
    this.ball = new THREE.Group(); this.ball.position.y = 0.95; this.squash.add(this.ball);
    const body = this.body = new THREE.Group(); body.position.y = -0.95 + 0.14; this.ball.add(body);
    this.shell = mesh(g.egg, fx ? skinMaterial(look.skin, skinTex(skin)) : candy('#ffffff', { map: skinTex(skin), roughness: 0.34 }), 0, 0, 0, body);

    this.eyes = new THREE.Group(); this.dizzy = new THREE.Group(); body.add(this.eyes, this.dizzy);
    for (const s of [-1, 1]) {
      const p = surf(s * 0.37, 0.592, 0.0), e = new THREE.Group();
      e.position.copy(p); e.rotation.set(-0.1, s * 0.37, 0); this.eyes.add(e);
      const b = mesh(g.ball, EYE, 0, 0, 0, e); b.scale.set(0.095, 0.14, 0.045); b.castShadow = false;
      const h1 = mesh(g.lo, WHITE, 0.026, 0.055, 0.038, e); h1.scale.set(0.035, 0.042, 0.015); h1.castShadow = false;
      const h2 = mesh(g.lo, WHITE, -0.03, -0.055, 0.036, e); h2.scale.set(0.017, 0.02, 0.012); h2.castShadow = false;
      const d = new THREE.Group(); d.position.copy(surf(s * 0.37, 0.592, 0.03)); d.rotation.copy(e.rotation); this.dizzy.add(d);
      for (const r of [-1, 1]) { const k = mesh(g.bar, EYE, 0, 0, 0, d); k.rotation.z = r * Math.PI / 4; k.scale.set(1.2, 1.2, 1); k.castShadow = false; }
    }
    this.dizzy.visible = false;
    accessory(skin, body);
    this.spin = body.getObjectByName('spin');

    const limb = candy(fx ? fx.limb : skin.limb, { glow: fx ? 0.15 : 0 }), pack = candy(skin.accent);
    this.pack = mesh(new RoundedBoxGeometry(0.62, 0.56, 0.3, 5, 0.12), pack, 0, 0.72, -0.8, body);
    if (skin.style === 'jianing' || skin.style === 'miaomiao' || skin.style === 'zhenguo' || skin.style === 'buding') this.pack.visible = false;

    this.feet = []; this.arms = [];
    for (const s of [-1, 1]) {
      const f = new THREE.Group(); f.position.set(s * 0.3, 0.3, 0); this.squash.add(f);
      mesh(g.ball, limb, 0, -0.17, 0.07, f).scale.set(0.2, 0.14, 0.27);
      this.feet.push(f);
      const a = new THREE.Group(); a.position.set(s * 0.72, 0.86, 0.08); this.squash.add(a);
      mesh(g.arm, limb, 0, 0, 0, a);
      mesh(g.ball, candy(skin.style === 'tuantuan' ? '#4a4a5c' : skin.light), 0, -0.3, 0, a).scale.setScalar(0.145);
      this.arms.push(a);
    }
    // 右手 = -x（面朝 +z）
    this.gun = makeBlaster(skin.accent, look.weapon); this.gun.position.set(0, -0.34, 0.06); this.gun.rotation.x = Math.PI / 2;
    this.arms[0].add(this.gun);
    this.fishPivot = new THREE.Group(); this.fishPivot.rotation.order = 'YXZ'; this.fishPivot.position.set(-0.78, 0.8, 0.2); this.squash.add(this.fishPivot);
    this.fish = makeFish(); this.fishPivot.add(this.fish); this.fishPivot.visible = false;

    this.stars = new THREE.Group(); this.stars.position.y = 2.15; this.root.add(this.stars); this.stars.visible = false;
    const sm = new THREE.MeshStandardMaterial({ color: '#ffe14d', emissive: '#ffb400', emissiveIntensity: 0.6 });
    const st = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.07 : 0.16, a = i * Math.PI / 5; st[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
    const sg = new THREE.ExtrudeGeometry(st, { depth: 0.04, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, m = mesh(sg, sm, Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62, this.stars); m.rotation.y = -a + Math.PI / 2; }

    this.shield = new THREE.Mesh(new THREE.SphereGeometry(1.25, 32, 20), new THREE.MeshPhysicalMaterial({ color: '#c9f2ff', transparent: true, opacity: 0.28, roughness: 0.05, depthWrite: false }));
    this.shield.position.y = 0.95; this.shield.visible = false; this.root.add(this.shield);

    const has = (id) => look.props.includes(id);
    if (has('goggles')) { // 夜视镜：透明绿镜片，不挡表情
      const rim = candy('#3b4160'), lens = new THREE.MeshPhysicalMaterial({ color: '#5dff9a', emissive: '#2bff7a', emissiveIntensity: 0.35, transparent: true, opacity: 0.34, roughness: 0.05, depthWrite: false });
      for (const s of [-1, 1]) { const o = new THREE.Group(); o.position.copy(surf(s * 0.37, 0.592, 0.05)); o.rotation.set(-0.1, s * 0.37, 0); body.add(o); mesh(new THREE.TorusGeometry(0.185, 0.042, 12, 30), rim, 0, 0, 0, o); mesh(new THREE.CircleGeometry(0.175, 28), lens, 0, 0, 0.02, o).castShadow = false; }
      const st = mesh(new THREE.TorusGeometry(profR(0.592) - 0.005, 0.03, 8, 48), rim, 0, profY(0.592), 0, body); st.rotation.x = Math.PI / 2;
    }
    if (has('crown')) {
      const gold = candy('#ffcf3a', { glow: 0.35, metalness: 0.4, roughness: 0.25 }), c = this.crown = new THREE.Group(); this.root.add(c);
      mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.17, 30, 1, true), candy('#ffcf3a', { glow: 0.35, side: THREE.DoubleSide }), 0, 0, 0, c); mesh(new THREE.TorusGeometry(0.33, 0.04, 8, 30).rotateX(Math.PI / 2), gold, 0, -0.08, 0, c);
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, x = Math.sin(a) * 0.35, z = Math.cos(a) * 0.35; mesh(new THREE.ConeGeometry(0.11, 0.26, 12), gold, x, 0.19, z, c); mesh(g.lo, candy(['#ff5a7a', '#5ad0ff', '#7dff9a'][i % 3], { glow: 0.6 }), x, 0.34, z, c).scale.setScalar(0.055); }
    }
    if (has('wings')) { // 天使翅膀：三层羽毛，平时收拢，飞行时展开扇动
      this.pack.visible = false; this.wingOpen = 0.3; const W = [candy('#ffffff', { glow: 0.22 }), candy('#ffd9ea', { glow: 0.25 }), candy('#ffd65c', { glow: 0.35 })];
      this.wings = [-1, 1].map((d) => {
        const o = new THREE.Group(); o.position.set(d * 0.24, 1.08, -0.74); this.squash.add(o);
        for (const [n, len, wide, a0, a1, z, mt] of [[7, 1.65, 0.17, 0.95, -0.85, -0.05, W[0]], [5, 1.05, 0.15, 0.85, -0.65, 0.02, W[1]], [4, 0.6, 0.13, 0.75, -0.45, 0.08, W[2]]]) for (let i = 0; i < n; i++) {
          const q = i / (n - 1), a = lerp(a0, a1, q), l = len * (1 - q * 0.5), f = mesh(g.ball, mt, d * Math.cos(a) * l * 0.5, Math.sin(a) * l * 0.5, z - q * 0.03, o); f.scale.set(l * 0.55, wide, 0.05); f.rotation.z = d * a;
        }
        return o;
      });
    }
    if (has('firefly')) { this.flies = [0, 1].map((i) => { const o = new THREE.Group(); this.root.add(o); mesh(g.lo, candy(i ? '#9dffb0' : '#ffe86a', { glow: 1.2 }), 0, 0, 0, o).scale.setScalar(0.1); const h = mesh(g.lo, new THREE.MeshBasicMaterial({ color: i ? '#7dff9a' : '#ffe14d', transparent: true, opacity: 0.25, depthWrite: false }), 0, 0, 0, o); h.scale.setScalar(0.22); h.castShadow = false; for (const s of [-1, 1]) { const w = mesh(g.lo, WHITE, s * 0.1, 0.07, 0, o); w.scale.set(0.09, 0.02, 0.05); w.rotation.z = s * 0.5; w.castShadow = false; } return o; }); }
    this.rocket = makeRocket(); this.rocket.position.set(0.42, 0.75, -0.72); this.rocket.rotation.z = -0.35; this.rocket.visible = false; this.squash.add(this.rocket);
    this.ropes = new THREE.Group(); this.ropes.visible = false; this.root.add(this.ropes);
    for (const y of [0.82, 1.0, 1.18]) mesh(new THREE.TorusGeometry(0.8, 0.055, 8, 36).rotateX(Math.PI / 2), candy('#d9a95c'), 0, y, 0, this.ropes);
    // 冰冻冰块 / 恐惧小幽灵
    this.ice = mesh(new RoundedBoxGeometry(1.95, 2.25, 1.95, 4, 0.22), new THREE.MeshPhysicalMaterial({ color: '#9fe2ff', transparent: true, opacity: 0.5, roughness: 0.06, emissive: '#4fb8ff', emissiveIntensity: 0.18, depthWrite: false }), 0, 1.06, 0, this.root); this.ice.visible = false;
    this.ghost = new THREE.Group(); this.ghost.visible = false; this.root.add(this.ghost);
    const gm = new THREE.MeshStandardMaterial({ color: '#8f5bff', emissive: '#7a3cff', emissiveIntensity: 0.55, roughness: 0.4 });
    mesh(g.ball, gm, 0, 0, 0, this.ghost).scale.set(0.3, 0.32, 0.28);
    for (let i = -1; i <= 1; i++) mesh(g.lo, gm, i * 0.18, -0.26, 0, this.ghost).scale.set(0.11, 0.17, 0.16);
    for (const e of [-1, 1]) mesh(g.lo, WHITE, e * 0.11, 0.05, 0.25, this.ghost).scale.set(0.07, 0.1, 0.04);
    mesh(g.lo, EYE, 0, -0.12, 0.26, this.ghost).scale.set(0.06, 0.08, 0.04);

    if (fx) { this.aura = makeAura(look.skin, g.egg, body); this.root.add(this.aura.root); }
    this.sq = 1; this.sqV = 0; this.rollA = 0; this.lean = 0; this.recoil = 0; this.flash = 0; this.stride = 0;
  }
  kick(v) { this.sqV += v; } // 挤压弹簧冲量，负值 = 压扁
  // s: {speed, grounded, rolling, slam, stun, aiming, pitch, hasFish, swing(0~1|-1), cheer, shield, tumble}
  update(dt, s) {
    if (this.fx) { this.shell.material.userData.uTime.value += dt; this.aura.update(dt, s.grounded); }
    if (this.crown) { this.crown.position.y = (this.skin.style === 'buding' ? 2.75 : 2.5) + Math.sin(this.t * 2) * 0.05; this.crown.rotation.y += dt * 1.2; }
    this.flies?.forEach((o, i) => { const a = performance.now() / 1000 * 1.7 + i * Math.PI; o.position.set(Math.cos(a) * 1.35, 1.25 + Math.sin(a * 1.9) * 0.45, Math.sin(a) * 1.35); });
    this.ice.visible = !!s.frozen; this.ropes.visible = !!s.tied; this.rocket.visible = !!s.firework && !s.rolling && !s.slam;
    if (s.frozen && this.iced) { // 冰冻时动作整个定格
      this.flash = Math.max(0, this.flash - dt * 6); this.shell.material.emissive.setRGB(this.flash, this.flash, this.flash); this.stars.visible = this.ghost.visible = false; return;
    }
    this.iced = !!s.frozen;
    this.ghost.visible = !!s.fear; this.squash.position.x = s.fear ? Math.sin(this.t * 70) * 0.055 : 0;
    if (s.fear) this.ghost.position.set(Math.sin(this.t * 3) * 0.25, 2.65 + Math.sin(this.t * 5) * 0.1, 0);
    this.t += dt;
    if (this.wings) { // 张开角度 + 扇动
      this.wingOpen = damp(this.wingOpen, s.fly ? 1 : s.cheer ? 0.85 : 0.3, 9, dt); const flap = Math.sin(this.t * (s.fly ? 11 : 2.2)) * (s.fly ? 0.42 : 0.07);
      this.wings.forEach((o, i) => { const d = i ? 1 : -1; o.visible = !s.rolling; o.rotation.set(0, d * (1.25 * (1 - this.wingOpen) + 0.12 + flap * 0.8), d * flap * 0.55); o.scale.setScalar(0.72 + 0.28 * this.wingOpen); });
    }
    this.sqV += ((1 - this.sq) * 260 - this.sqV * 13) * dt;
    this.sq = clamp(this.sq + this.sqV * dt, 0.55, 1.45);
    const k = 1 / Math.sqrt(this.sq);
    this.squash.scale.set(k, this.sq, k);

    const run = clamp(s.speed / 8, 0, 1.2) * (s.grounded ? 1 : 0.25);
    this.stride += dt * (5 + s.speed * 1.35) * (s.speed > 0.4 ? 1 : 0);
    const ph = this.stride;
    const round = s.rolling || s.slam;
    if (round) { this.rollA += dt * (s.slam ? 20 : 17); this.ball.rotation.set(this.rollA, 0, 0); }
    else {
      this.rollA = 0;
      const idle = s.speed < 0.4 ? Math.sin(this.t * 2.6) * 0.025 : 0;
      const target = s.stun ? 0.25 * Math.sin(this.t * 14) : run * 0.17;
      this.lean = damp(this.lean, target, 12, dt);
      const tum = s.tumble ? this.t * 13 : 0;
      this.ball.rotation.set(this.lean + tum, s.cheer ? Math.sin(this.t * 6) * 0.25 : 0, Math.sin(ph) * 0.1 * run + (s.cheer ? Math.sin(this.t * 9) * 0.14 : 0));
      this.ball.position.y = 0.95 + Math.abs(Math.cos(ph)) * 0.09 * run + idle + (s.cheer ? Math.abs(Math.sin(this.t * 6)) * 0.22 : 0);
    }
    for (const o of [...this.feet, ...this.arms]) o.visible = !round;
    this.feet.forEach((f, i) => {
      const d = i ? 1 : -1;
      f.rotation.x = s.grounded ? Math.sin(ph) * d * 0.95 * run : 0.5 + d * 0.3;
      f.position.y = 0.3 + (s.grounded ? Math.max(0, Math.cos(ph) * d) * 0.16 * run : 0.02) + (s.cheer ? Math.max(0, Math.sin(this.t * 6) * 0.2) : 0);
      f.position.z = Math.sin(ph) * -d * 0.18 * run;
    });
    this.recoil = damp(this.recoil, 0, 14, dt);
    const [ra, la] = this.arms;
    if (s.cheer) { ra.rotation.set(0, 0, -2.5 + Math.sin(this.t * 12) * 0.3); la.rotation.set(0, 0, 2.5 - Math.sin(this.t * 12) * 0.3); }
    else if (s.fear) { ra.rotation.set(-1.9, 0, 0.55); la.rotation.set(-1.9, 0, -0.55); }
    else if (s.stun || (!s.grounded && !s.fly)) { ra.rotation.set(-0.4, 0, -1.7 + Math.sin(this.t * 22) * 0.35); la.rotation.set(-0.4, 0, 1.7 - Math.sin(this.t * 22) * 0.35); if (s.aiming && !s.stun) ra.rotation.set(-Math.PI / 2 - (s.pitch || 0), 0, 0); }
    else {
      ra.rotation.set(s.aiming ? -Math.PI / 2 - (s.pitch || 0) : -0.85 + Math.sin(ph) * 0.35 * run, 0, s.aiming ? 0 : -0.25);
      la.rotation.set(Math.sin(ph) * -0.9 * run, 0, 0.55 + Math.sin(this.t * 2.6) * 0.05);
    }
    ra.position.z = 0.08 - this.recoil * 0.22;
    this.gun.visible = !s.hasFish && !s.cheer && !s.fear;
    const fp = this.fishPivot; fp.visible = s.hasFish && !round;
    if (fp.visible) {
      this.fish.rotation.y = damp(this.fish.rotation.y, s.swing >= 0 ? Math.PI / 2 : 0.35, 25, dt); // 平时亮出鱼身，拍击时用侧面拍
      if (s.swing >= 0) {
        const e = s.swing < 0.25 ? 0 : 1 - Math.pow(1 - (s.swing - 0.25) / 0.75, 3);
        fp.rotation.set(lerp(1.15, 1.5, e), lerp(-1.9, 1.5, e), 0);
        ra.rotation.set(-1.5, 0, lerp(-1, 0.6, e));
        this.ball.rotation.y = lerp(-0.5, 0.6, e);
      } else { fp.rotation.set(damp(fp.rotation.x, -0.35 + Math.sin(ph * 2) * 0.05 * run, 12, dt), damp(fp.rotation.y, 0, 12, dt), 0.12); ra.rotation.set(-0.7, 0, -0.2); }
    }
    this.blink -= dt; if (this.blink < -0.12) this.blink = 1.5 + Math.random() * 3;
    const hurt = s.stun || s.tumble;
    this.eyes.visible = !hurt; this.dizzy.visible = !!hurt;
    this.eyes.children.forEach((e) => { e.scale.setScalar(s.fear ? 1.3 : 1); if (this.blink < 0 && !s.fear) e.scale.y = 0.12; });
    this.stars.visible = !!s.stun; if (s.stun) this.stars.rotation.y += dt * 6;
    this.shield.visible = !!s.shield; if (s.shield) this.shield.scale.setScalar(1 + Math.sin(this.t * 8) * 0.03);
    this.flash = Math.max(0, this.flash - dt * 6);
    this.shell.material.emissive.setRGB(this.flash, this.flash * 0.75, this.flash * 0.75);
    if (this.spin) this.spin.rotation.y += dt * (6 + s.speed * 3 + (s.grounded ? 0 : 20));
  }
}
