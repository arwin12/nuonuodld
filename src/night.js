// 夜间地图「月光夜市」：保留中央生日蛋糕，四周换成夜市摊位、灯笼、霓虹舞台与摩天轮
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/rounded-box';
import { World, HILL_H } from 'nono/world';
import { candy, canvasTex, mesh } from 'nono/kit';

const N = { pink: '#c94f9f', deep: '#ff5fb0', cream: '#f3d9a8', mint: '#2fa8a0', blue: '#4468e0', yellow: '#f0a93a', purple: '#6a4bd0', red: '#e0485c', biscuit: '#5d4680', white: '#d9d2f5' };
const THEME = { night: true, palette: N, floor: { base: '#2c2358', a: '#3b2f74', b: '#332966', ring1: '#1f7f8c', ring2: '#7a3aa8', edge: '#ff5fb0' } };
const polar = (deg, r) => [Math.sin(deg * Math.PI / 180) * r, Math.cos(deg * Math.PI / 180) * r];
const LAMPS = [[96, 21], [173, 20.5], [262, 21], [325, 21], [31, 30], [60, 29.5], [121, 30], [150, 29.5], [211, 30], [240, 29.5], [301, 30], [330, 29.5]];
const NAMES = ['烤串', '奶茶', '糖葫芦', '章鱼烧', '棉花糖', '鸡蛋仔', '套圈', '咸鱼铺', '冰粉', '臭豆腐', '捞金鱼', '烟花店'];
const glow = (c, k = 1.1) => candy(c, { glow: k });

export class NightWorld extends World {
  constructor(scene) { super(scene, THEME); }

  floorExtra(c, m, k) { // 灯下的暖色光斑直接画进地面，比真实点光源省得多
    const pool = (x, z, r, rgb, a) => { const X = m + x * k, Y = m + z * k, g = c.createRadialGradient(X, Y, 0, X, Y, r * k); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(X - r * k, Y - r * k, 2 * r * k, 2 * r * k); };
    pool(0, 0, 19, '255,190,120', 0.6); LAMPS.forEach(([d, r]) => pool(...polar(d, r), 7, '255,176,92', 0.75));
    [0, 90, 180, 270].forEach((d, i) => pool(...polar(d, 35), 10, ['120,150,255', '255,110,200', '110,240,220', '255,200,90'][i], 0.6));
  }

  stall(deg, r, i, turn = 0) { // 摊位：柜台可当掩体，顶棚可以站人
    const s = this.scene, [x, z] = polar(deg, r), yaw = deg * Math.PI / 180 + turn, g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; s.add(g);
    const cols = [[N.red, '#fff0d8'], [N.blue, '#e8f0ff'], [N.mint, '#eafff8'], [N.yellow, '#fff6da'], [N.pink, '#ffeaf6'], [N.purple, '#f0eaff']][i % 6], W = 4, D = 1.5;
    const wood = candy('#8a5a3c'), at = (lx, lz) => [x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z - Math.sin(yaw) * lx + Math.cos(yaw) * lz];
    mesh(new RoundedBoxGeometry(W, 1.15, D, 4, 0.14), wood, 0, 0.575, 0, g); mesh(new RoundedBoxGeometry(W + 0.2, 0.16, D + 0.2, 3, 0.07), candy(cols[1]), 0, 1.15, 0, g);
    for (const a of [-1, 1]) for (const b of [-1, 1]) mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.9, 10), wood, a * (W / 2 - 0.12), 1.45, b * (D / 2 - 0.1), g);
    for (let k = 0; k < 8; k++) { // 条纹顶棚
      const p = mesh(new RoundedBoxGeometry(W / 8 + 0.06, 0.2, D + 1.1, 2, 0.08), candy(cols[k % 2]), -W / 2 + (k + 0.5) * W / 8, 2.95, 0, g); p.rotation.x = 0;
      for (const b of [-1, 1]) mesh(new THREE.SphereGeometry(W / 16, 10, 8), candy(cols[k % 2]), -W / 2 + (k + 0.5) * W / 8, 2.82, b * (D / 2 + 0.52), g);
    }
    const col = ['#ff6fae', '#6fd0ff', '#7dffcf', '#ffd35a', '#ff8a5a', '#c79bff'][i % 6], name = NAMES[i % NAMES.length];
    const tex = canvasTex(512, 144, (c) => { c.fillStyle = '#1a1238'; c.fillRect(0, 0, 512, 144); c.strokeStyle = col; c.lineWidth = 8; c.beginPath(); c.roundRect(12, 12, 488, 120, 30); c.stroke(); c.font = '900 84px "Yuanti SC","YouYuan","PingFang SC","Microsoft YaHei",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = col; c.shadowBlur = 24; c.fillStyle = '#fff'; c.fillText(name, 256, 74); });
    const sign = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff', emissiveMap: tex, emissiveIntensity: 1.15 }), dark = candy('#1a1238');
    mesh(new THREE.BoxGeometry(2.6, 0.74, 0.16), [dark, dark, dark, dark, sign, sign], 0, 3.45, 0, g);
    for (const a of [-1, 1]) { const l = mesh(new THREE.SphereGeometry(0.24, 14, 10), glow('#ff6a3a', 0.95), a * 1.6, 2.42, D / 2 + 0.4, g); l.scale.y = 0.85; l.castShadow = false; }
    for (let k = 0; k < 4; k++) mesh(new THREE.SphereGeometry(0.2, 12, 10), candy(['#ff7a5a', '#ffd35a', '#7ddb8c', '#ff9ecb'][(k + i) % 4]), -1.3 + k * 0.86, 1.36, 0.1, g);
    this.box(x, z, W / 2, D / 2, yaw, 1.23, 0); this.box(x, z, W / 2, D / 2 + 0.55, yaw, 3.05, 2.85);
    for (const a of [-1, 1]) { const [px, pz] = at(a * (W / 2 - 0.12), 0); this.cyl(px, pz, 0.12, 2.85, 1.23); }
  }

  mushroom(deg, r, col, k = 1) {
    const [x, z] = polar(deg, r), s = this.scene; mesh(new THREE.CylinderGeometry(0.3 * k, 0.42 * k, 1.9 * k, 16), glow('#b9d8ff', 0.25), x, 0.95 * k, z, s);
    const cap = mesh(new THREE.SphereGeometry(1.3 * k, 28, 14, 0, 7, 0, 1.6), glow(col, 0.55), x, 1.75 * k, z, s); cap.scale.y = 0.75;
    for (let i = 0; i < 6; i++) { const a = i * 1.05; mesh(new THREE.SphereGeometry(0.17 * k, 10, 8), glow('#fff6d8', 0.8), x + Math.sin(a) * 0.95 * k, 2.32 * k, z + Math.cos(a) * 0.95 * k, s).castShadow = false; }
    this.cyl(x, z, 0.42 * k, 2.4 * k, 0);
  }

  cover() {
    const s = this.scene; [28, 62, 118, 152, 208, 242, 298, 332].forEach((d, i) => this.stall(d, 15.8, i, i % 2 ? 0.15 : 0));
    LAMPS.forEach(([d, r], i) => { // 灯笼路灯
      const [x, z] = polar(d, r); mesh(new THREE.CylinderGeometry(0.1, 0.16, 4.2, 12), candy('#4b3a86'), x, 2.1, z, s); mesh(new THREE.TorusGeometry(0.55, 0.07, 8, 20, Math.PI), candy('#4b3a86'), x + 0.55, 4.15, z, s);
      const g = new THREE.Group(); g.userData.dyn = true; g.position.set(x + 1.1, 4.1, z); s.add(g); const col = i % 3 === 0 ? '#ff5a4a' : i % 3 === 1 ? '#ffb03a' : '#ff6fb0';
      const l = mesh(new THREE.SphereGeometry(0.52, 20, 14), glow(col, 0.95), 0, -0.6, 0, g); l.scale.y = 0.85; l.castShadow = false;
      for (const y of [-0.18, -1.02]) mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 16), candy('#ffcf5a'), 0, y, 0, g); mesh(new THREE.CylinderGeometry(0.05, 0.1, 0.45, 8), candy('#ffcf5a'), 0, -1.3, 0, g);
      this.anim.push((t) => { g.rotation.z = Math.sin(t * 1.4 + i) * 0.1; }); this.cyl(x, z, 0.25, 4.6, 0);
    });
    this.pad(...polar(90, 16.6), 0, 1.35, N.yellow, () => [0, 16.5, 0]); this.pad(...polar(270, 16.6), 0, 1.35, N.yellow, () => [0, 16.5, 0]);
    for (const d of [0, 180]) this.fishSpots.push({ x: polar(d, 17.5)[0], y: 0, z: polar(d, 17.5)[1] });
    for (const d of [45, 225]) this.fishSpots.push({ x: polar(d, 11.4)[0], y: 0, z: polar(d, 11.4)[1] });
    // 串灯：蛋糕顶到各摊位
    const pts = []; [28, 62, 118, 152, 208, 242, 298, 332].forEach((d) => { const [x, z] = polar(d, 15.8); for (let i = 1; i < 15; i++) { const t = i / 15; pts.push([x * t, 8.6 + (3.7 - 8.6) * t - Math.sin(Math.PI * t) * 0.9, z * t]); } });
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial(), pts.length), M = new THREE.Matrix4(), C = new THREE.Color();
    pts.forEach((p, i) => { im.setMatrixAt(i, M.makeTranslation(...p)); im.setColorAt(i, C.set(['#ffd35a', '#ff7ab0', '#7de8ff', '#a8ff9a'][i % 4])); }); s.add(im);
  }

  outer() {
    const s = this.scene, H = HILL_H, L = 4.4, neon = ['#6f8cff', '#ff6fc8', '#5ff0da', '#ffc84a'];
    const h = new THREE.Shape(); h.moveTo(-L / 2, 0); h.lineTo(L / 2, 0); h.lineTo(-L / 2, H);
    const wedge = new THREE.ExtrudeGeometry(h, { depth: 3.2, bevelEnabled: false }).translate(0, 0, -1.6).rotateY(-Math.PI / 2);
    [0, 90, 180, 270].forEach((d, i) => { // 霓虹舞台：内外两侧上坡，带发光拱门
      const [x, z] = polar(d, 35), yaw = d * Math.PI / 180;
      mesh(new THREE.CylinderGeometry(4.4, 4.7, H, 8).rotateY(Math.PI / 8), candy('#43358a'), x, H / 2, z, s).rotation.y = yaw;
      for (const y of [0.35, H - 0.12]) { const t = mesh(new THREE.TorusGeometry(4.5, 0.09, 6, 8).rotateX(Math.PI / 2), glow(neon[i], 1.2), x, y, z, s); t.rotation.y = yaw; t.castShadow = false; }
      this.cyl(x, z, 4.35, H, 0); this.fishSpots.push({ x, y: H, z });
      for (const o of [0, 180]) { const a = (d + o) * Math.PI / 180, q = 4.0 + L / 2, rx = x + Math.sin(a) * q, rz = z + Math.cos(a) * q; mesh(wedge, candy('#6a57b8'), rx, 0, rz, s).rotation.y = a; this.box(rx, rz, 1.6, L / 2, a, H, 0, [H, 0]); }
      const arch = mesh(new THREE.TorusGeometry(3.1, 0.16, 10, 40, Math.PI), glow(neon[i], 1.2), x, H, z, s); arch.rotation.y = yaw; arch.castShadow = false;
      const arch2 = mesh(new THREE.TorusGeometry(2.7, 0.09, 8, 40, Math.PI), glow('#fff4d0', 1), x, H, z, s); arch2.rotation.y = yaw; arch2.castShadow = false;
      this.pad(...polar(d + 14, 42), 0, 1.35, N.yellow, () => { const [ux, uz] = polar(d + 14, 1); return [-ux * 14, 16, -uz * 14]; }, 1.1);
    });
    for (let q = 0; q < 4; q++) {
      const b = 45 + q * 90; this.stall(b, 25.5, 8 + q); this.stall(b + 9, 35.5, q + 3, 0.4); this.stall(b + 20, 42, q, Math.PI);
      this.mushroom(b - 9, 35.5, neon[(q + 1) % 4], 1.25); this.mushroom(b - 20, 41, neon[(q + 2) % 4], 1); this.mushroom(b - 26, 44, neon[(q + 3) % 4], 0.7);
    }
  }

  scenery() {
    const s = this.scene; this.rainbow = [];
    // 月亮
    const mt = canvasTex(512, 256, (c) => { c.fillStyle = '#fff3c9'; c.fillRect(0, 0, 512, 256); for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(226,196,130,${0.25 + (i % 3) * 0.12})`; c.beginPath(); c.arc((i * 97) % 512, 30 + (i * 61) % 196, 8 + (i * 7) % 22, 0, 7); c.fill(); } });
    const moon = mesh(new THREE.SphereGeometry(20, 40, 28), new THREE.MeshBasicMaterial({ map: mt, fog: false }), -70, 88, -205, s); moon.castShadow = moon.receiveShadow = false;
    const gt = canvasTex(256, 256, (c) => { const g = c.createRadialGradient(128, 128, 40, 128, 128, 128); g.addColorStop(0, 'rgba(255,236,180,.75)'); g.addColorStop(1, 'rgba(255,236,180,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); });
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, transparent: true, depthWrite: false, fog: false })); halo.scale.setScalar(95); halo.position.set(-69, 87, -202); s.add(halo);
    // 摩天轮
    const wheel = new THREE.Group(), R = 34; wheel.userData.dyn = true; wheel.position.set(48, 20, -118); wheel.rotation.y = -0.35; s.add(wheel); const spin = new THREE.Group(); wheel.add(spin);
    const cols = ['#ff6fae', '#ffd35a', '#6fe0ff', '#9dff9a', '#c79bff', '#ff8a5a'], lit = (c) => new THREE.MeshBasicMaterial({ color: c, fog: false });
    for (const [r, w, c] of [[R, 0.6, '#ff7ac0'], [R - 3, 0.3, '#ffe08a'], [9, 0.4, '#7fd8ff']]) spin.add(new THREE.Mesh(new THREE.TorusGeometry(r, w, 8, 90), lit(c)));
    const cabins = []; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, sp = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, R * 2, 6), lit('#8a7fe0')); if (i < 6) { sp.rotation.z = a; spin.add(sp); } const c = new THREE.Mesh(new THREE.SphereGeometry(2.7, 16, 12), lit(cols[i % 6])); wheel.add(c); cabins.push([c, a]); }
    for (const a of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1, 60, 8), lit('#5b4bb0')); leg.position.set(a * 11, -28, 0); leg.rotation.z = a * 0.38; wheel.add(leg); }
    this.anim.push((t) => { spin.rotation.z = t * 0.12; for (const [c, a] of cabins) c.position.set(Math.cos(a + t * 0.12) * R, Math.sin(a + t * 0.12) * R - 2.6, 0); });
    // 孔明灯
    const n = 70, im = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 0.72, 1.7, 10), new THREE.MeshBasicMaterial({ color: '#ffb052', fog: false }), n), M = new THREE.Matrix4(); im.frustumCulled = false; s.add(im);
    const seeds = Array.from({ length: n }, (_, i) => { const a = i * 2.4, r = 56 + (i * 37) % 95; return [Math.sin(a) * r, (i * 53) % 90, Math.cos(a) * r, 0.8 + (i % 4) * 0.22]; });
    this.anim.push((t) => { seeds.forEach(([x, y, z, k], i) => im.setMatrixAt(i, M.makeScale(k, k, k).setPosition(x + Math.sin(t * 0.3 + i) * 2, (y + t * 1.1) % 90 - 14, z))); im.instanceMatrix.needsUpdate = true; });
    for (const [x, y, z, r, c] of [[-92, -8, -92, 14, [N.mint, N.biscuit, N.pink]], [108, -5, 24, 11, [N.pink, N.biscuit, N.cream]], [-86, -10, 92, 12, [N.blue, N.biscuit, N.pink]]]) { this.cake(x, y, z, r, r * 0.8, c); for (let i = 0; i < 7; i++) { const a = i * 0.9; mesh(new THREE.BoxGeometry(2, 3 + (i * 5) % 7, 2), glow(cols[i % 6], 0.5), x + Math.cos(a) * r * 0.5, y + 2, z + Math.sin(a) * r * 0.5, s); } }
  }
}
