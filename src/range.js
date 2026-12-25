// 训练场地图：左侧固定靶、右侧移动靶、前方技能靶群，另有高台靶
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/rounded-box';
import { World } from 'nono/world';
import { candy, canvasTex, mesh } from 'nono/kit';

const FLOOR = { base: '#c9ecff', a: '#aee0f7', b: '#dcf5ff', ring1: '#dcf5ff', ring2: '#aee0f7', edge: '#ff8fbb' };
const FONT = '"Yuanti SC","YouYuan","PingFang SC","Microsoft YaHei",sans-serif';
export const LINE = 28; // 射击线 z 坐标，玩家面朝 -z
const FIX = [[-9, 18], [-16, 18], [-6, 12], [-12.5, 12], [-19, 12], [-9, 4], [-16, 4], [-12.5, -6]];
const HIGH = [[-28, 8, 1.6], [-30, -3, 2.6]];
const POD = [0, -22]; // 技能靶群中心
const osc = (a, b, v) => (t) => { const l = Math.abs(b - a), s = (t * v) % (2 * l); return a + Math.sign(b - a) * (s < l ? s : 2 * l - s); };

export class RangeWorld extends World {
  constructor(scene) { super(scene, { floor: FLOOR }); }

  hill() { // 中央不放蛋糕，糖棍移到场外
    this.spawns = [[0, LINE], [2.4, LINE]]; this.bar = new THREE.Group(); this.bar.position.y = -500; this.barLen = 0; this.barAng = 0; this.barW = 0;
    this.fwSpots = [{ x: 9, y: 0, z: 31, fw: true }]; this.fishSpots.push({ x: -9, y: 0, z: 31 }, { x: -13, y: 0, z: 31 });
  }

  floorExtra(c, m, k) {
    const X = (x) => m + x * k, Y = (z) => m + z * k, line = (z, x0, x1, col, w) => { c.strokeStyle = col; c.lineWidth = w * k; c.beginPath(); c.moveTo(X(x0), Y(z)); c.lineTo(X(x1), Y(z)); c.stroke(); };
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineCap = 'round'; line(LINE - 2.6, -24, 24, '#ff6fa8', 0.35);
    for (const d of [10, 20, 30, 40]) { const z = LINE - d; line(z, -24, 24, 'rgba(255,255,255,.95)', 0.16); c.fillStyle = '#3f8fc4'; c.font = `900 ${1.5 * k}px ${FONT}`; c.fillText(d + ' 米', X(0), Y(z + 1.2)); }
    c.strokeStyle = '#ffc933'; c.lineWidth = 0.5 * k; c.setLineDash([1.2 * k, 0.9 * k]); // 移动靶轨道
    for (const [z, a, b] of [[17, 5, 21], [9, 5, 21], [1, 5, 21]]) { c.beginPath(); c.moveTo(X(a), Y(z)); c.lineTo(X(b), Y(z)); c.stroke(); }
    c.beginPath(); c.moveTo(X(27), Y(16)); c.lineTo(X(27), Y(-10)); c.stroke(); c.beginPath(); c.arc(X(15), Y(-11), 5 * k, 0, 7); c.stroke(); c.setLineDash([]);
    c.fillStyle = 'rgba(255,111,168,.28)'; c.beginPath(); c.arc(X(POD[0]), Y(POD[1]), 6.5 * k, 0, 7); c.fill(); c.strokeStyle = '#ff6fa8'; c.lineWidth = 0.3 * k; c.stroke();
  }

  sign(x, y, z, text, sub, col, w = 6.4) {
    const s = this.scene, tex = canvasTex(768, 256, (c) => { c.fillStyle = col; c.fillRect(0, 0, 768, 256); c.strokeStyle = '#fff'; c.lineWidth = 12; c.beginPath(); c.roundRect(16, 16, 736, 224, 44); c.stroke(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.font = `900 104px ${FONT}`; c.fillText(text, 384, 104); c.font = `700 44px ${FONT}`; c.fillText(sub, 384, 194); });
    const e = candy(col), f = candy('#fff', { map: tex, rim: 0.05 }); mesh(new THREE.BoxGeometry(w, w / 3, 0.22), [e, e, e, e, f, e], x, y, z, s);
    for (const a of [-1, 1]) { mesh(new THREE.CylinderGeometry(0.12, 0.15, y, 12), candy('#ffffff'), x + a * w * 0.36, y / 2, z - 0.1, s); this.cyl(x + a * w * 0.36, z - 0.1, 0.15, y, 0); }
  }

  cover() {
    const s = this.scene, box = (x, z, w, h, d, col, cap) => { mesh(new RoundedBoxGeometry(w, h, d, 5, 0.22), candy(col), x, h / 2, z, s); mesh(new RoundedBoxGeometry(w + 0.12, 0.3, d + 0.12, 4, 0.14), candy(cap), x, h - 0.14, z, s); this.box(x, z, w / 2, d / 2, 0, h, 0); };
    for (const x of [-20, -13, 13, 20]) box(x, LINE - 3.4, 4.6, 0.95, 0.9, x < 0 ? '#5cb4ff' : '#ffc933', '#ffffff'); // 射击台
    for (const [x, z, h] of HIGH) box(x, z, 3.4, h, 3.4, '#a184ff', '#ffc933');
    this.sign(-12.5, 5.6, -12, '固定靶', '打中靶心得 10 环', '#4a9be8'); this.sign(15, 5.6, -19, '移动靶', '算好提前量再开火', '#f0912e'); this.sign(0, 5.6, -31, '技能靶', '一次命中越多越好', '#e8558f');
    this.pad(8.5, -22, 0, 1.35, '#ffc933', () => [0, 16.5, 0]);
    // 背景挡板
    for (let i = -6; i <= 6; i++) { const a = Math.PI + i * 0.155, x = Math.sin(a) * 42, z = Math.cos(a) * 42, c = ['#ff82b6', '#ffc933', '#5fd9bd', '#5cb4ff', '#a184ff'][(i + 10) % 5], h = 3 + (i & 1 ? 0.8 : 0), m = mesh(new RoundedBoxGeometry(6, h, 1, 5, 0.3), candy(c), x, h / 2, z, s); m.rotation.y = a; this.box(x, z, 3, 0.5, a, h, 0); }
  }
  outer() {} islets() {}

  targets() { // kind: fix 固定 / move 移动 / egg 技能木偶
    const out = [], still = (x, y, z) => () => [x, y, z];
    for (const [x, z] of FIX) out.push({ kind: 'fix', name: '固定靶', path: still(x, 0, z) }); for (const [x, z, y] of HIGH) out.push({ kind: 'fix', name: '高台靶', path: still(x, y, z) });
    [[17, 2.6, '慢速靶'], [9, 5, '中速靶'], [1, 8, '快速靶']].forEach(([z, v, name]) => { const f = osc(5, 21, v); out.push({ kind: 'move', name, path: (t) => [f(t), 0, z] }); });
    const g = osc(16, -10, 6); out.push({ kind: 'move', name: '往返靶', path: (t) => [27, 0, g(t)] }); out.push({ kind: 'move', name: '绕圈靶', path: (t) => [15 + Math.cos(t * 1.1) * 5, 0, -11 + Math.sin(t * 1.1) * 5] });
    for (let i = 0; i < 7; i++) { const a = i * Math.PI / 3, r = i ? 3.1 : 0; out.push({ kind: 'egg', name: '木头蛋', path: still(POD[0] + Math.sin(a) * r, 0, POD[1] + Math.cos(a) * r) }); }
    return out;
  }
}
