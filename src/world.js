// 「奶油蛋糕竞技场」地图：外观 + 碰撞体
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/rounded-box';
import { candy, canvasTex, mesh, clamp, lerp } from 'nono/kit';

export const ARENA_R = 48, HILL_R = 8.6, HILL_H = 1.6, STEP = 0.38;
const DAY = { pink: '#ff82b6', deep: '#ff5f9e', cream: '#fff0d2', mint: '#5fd9bd', blue: '#5cb4ff', yellow: '#ffc933', purple: '#a184ff', red: '#ff5252', biscuit: '#f0b878', white: '#ffffff' };
const DAY_FLOOR = { base: '#ffd6e5', a: '#ffb3d0', b: '#ffe6e6', ring1: '#86dcc8', ring2: '#a9d4ff', edge: '#ff8fbb' };
let P = DAY; // 当前主题配色，建图前切换
const polar = (deg, r) => [Math.sin(deg * Math.PI / 180) * r, Math.cos(deg * Math.PI / 180) * r];

export class World {
  // theme: { night, palette, floor }，不传则为白天
  constructor(scene, theme = {}) {
    P = theme.palette || DAY; this.floor = theme.floor || DAY_FLOOR; this.isNight = !!theme.night;
    this.root = scene; this.scene = new THREE.Group(); scene.add(this.scene); this.t = 0;
    this.colliders = []; this.pads = []; this.fishSpots = []; this.anim = [];
    this.fwSpots = [[45, 20], [225, 20], [112.5, 37], [292.5, 37]].map(([d, r]) => ({ x: polar(d, r)[0], y: 0, z: polar(d, r)[1], fw: true })); // 烟花补给点
    this.night = this.isNight ? 1 : 0;
    this.spawns = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => polar(22.5 + i * 45, 27)); this.spawns.push(polar(157.5, 38), polar(337.5, 38));
    this.sky(); this.island(); this.hill(); this.cover(); this.outer(); this.islets(); this.scenery(); this.skyLife(); this.batch();
  }

  // ---------- 碰撞 ----------
  local(c, x, z) {
    const dx = x - c.x, dz = z - c.z;
    if (c.kind === 'cyl') return [dx, dz];
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw);
    return [dx * k - dz * s, dx * s + dz * k];
  }
  topAt(c, lz) { return c.slope ? lerp(c.slope[0], c.slope[1], clamp((lz + c.hz) / (2 * c.hz), 0, 1)) : c.top; }
  over(c, lx, lz, pad = 0) { return c.kind === 'cyl' ? lx * lx + lz * lz < (c.r + pad) ** 2 : Math.abs(lx) < c.hx + pad && Math.abs(lz) < c.hz + pad; }
  ground(x, z, feet, pad = 0.12) {
    let h = -Infinity;
    for (const c of this.colliders) {
      const [lx, lz] = this.local(c, x, z);
      if (this.over(c, lx, lz, pad)) { const t = this.topAt(c, lz); if (t <= feet + STEP && t > h) h = t; }
    }
    return h;
  }
  // 点是否在实体内部（子弹/相机/视线）
  solid(x, y, z, pad = 0) {
    for (const c of this.colliders) {
      if (y < c.bot || y > c.top) continue;
      const [lx, lz] = this.local(c, x, z);
      if (this.over(c, lx, lz, pad) && y < this.topAt(c, lz)) return c;
    }
    return null;
  }
  clear(a, b) {
    const n = Math.ceil(a.distanceTo(b) / 0.5);
    for (let i = 1; i < n; i++) { const t = i / n; if (this.solid(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t))) return false; }
    return true;
  }
  // 圆柱体角色与所有墙面的水平推出
  push(pos, vel, r, height) {
    let hit = false;
    for (const c of this.colliders) {
      if (pos.y > c.top || pos.y + height < c.bot) continue;
      const [lx, lz] = this.local(c, pos.x, pos.z);
      let nx, nz, d;
      if (c.kind === 'cyl') {
        const l = Math.hypot(lx, lz) || 1e-4; d = c.r + r - l;
        if (d <= 0 || pos.y >= c.top - STEP) continue;
        nx = lx / l; nz = lz / l;
      } else {
        const qx = clamp(lx, -c.hx, c.hx), qz = clamp(lz, -c.hz, c.hz);
        if (pos.y >= this.topAt(c, qz) - STEP) continue;
        let ax = lx - qx, az = lz - qz, l = Math.hypot(ax, az);
        if (l >= r) continue;
        if (l < 1e-4) { // 中心已在盒内：沿最近面推出
          const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz);
          if (px < pz) { ax = Math.sign(lx) || 1; az = 0; d = px + r; } else { ax = 0; az = Math.sign(lz) || 1; d = pz + r; }
        } else { ax /= l; az /= l; d = r - l; }
        const s = Math.sin(c.yaw), k = Math.cos(c.yaw);
        nx = ax * k + az * s; nz = -ax * s + az * k;
      }
      pos.x += nx * d; pos.z += nz * d;
      const vn = vel.x * nx + vel.z * nz;
      if (vn < 0) { vel.x -= vn * nx * 1.25; vel.z -= vn * nz * 1.25; hit = true; }
    }
    return hit;
  }
  cyl(x, z, r, top, bot) { this.colliders.push({ kind: 'cyl', x, z, r, top, bot }); }
  box(x, z, hx, hz, yaw, top, bot, slope) { this.colliders.push({ kind: 'box', x, z, hx, hz, yaw, top, bot, slope }); }

  // 把不动的纯色网格按方位合并成几个大网格（顶点色），大幅减少绘制次数
  batch() {
    this.scene.updateMatrixWorld(true); const groups = new Map(), used = [];
    const visit = (o) => {
      if (o.userData.dyn) return; for (const c of o.children) visit(c);
      const m = o.material; if (!o.isMesh || o.isInstancedMesh || Array.isArray(m) || m.userData.rim === undefined || m.map || m.transparent || m.side !== THREE.FrontSide || m.emissive.getHex()) return;
      const p = o.getWorldPosition(new THREE.Vector3()), far = Math.hypot(p.x, p.z), sec = far < 1 ? 'c' : (Math.floor((Math.atan2(p.x, p.z) / Math.PI + 1) * 3) % 6) + (far > 70 ? 'f' : '');
      const key = sec + o.castShadow + '|' + m.userData.glow; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(o); used.push(o);
    };
    visit(this.scene);
    const v = new THREE.Vector3(), N = new THREE.Matrix3();
    for (const list of groups.values()) {
      let nv = 0, ni = 0; for (const o of list) { nv += o.geometry.attributes.position.count; ni += (o.geometry.index || o.geometry.attributes.position).count; }
      const P_ = new Float32Array(nv * 3), Q = new Float32Array(nv * 3), C = new Float32Array(nv * 3), I = new Uint32Array(ni); let a = 0, b = 0;
      for (const o of list) {
        const g = o.geometry, p = g.attributes.position, n = g.attributes.normal, c = o.material.color, ix = g.index; N.getNormalMatrix(o.matrixWorld);
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(P_, (a + i) * 3); v.fromBufferAttribute(n, i).applyMatrix3(N).normalize().toArray(Q, (a + i) * 3); C[(a + i) * 3] = c.r; C[(a + i) * 3 + 1] = c.g; C[(a + i) * 3 + 2] = c.b; }
        const k = ix ? ix.count : p.count; for (let i = 0; i < k; i++) I[b++] = a + (ix ? ix.getX(i) : i); a += p.count;
      }
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P_, 3)); G.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); G.setAttribute('color', new THREE.BufferAttribute(C, 3)); G.setIndex(new THREE.BufferAttribute(I, 1));
      const m = mesh(G, candy('#ffffff', { vertexColors: true, glow: list[0].material.userData.glow }), 0, 0, 0, this.scene); m.castShadow = list[0].castShadow;
    }
    for (const o of used) o.removeFromParent();
  }

  dispose() {
    this.root.remove(this.scene);
    this.scene.traverse((o) => { o.geometry?.dispose(); o.dispose?.(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); } });
  }

  // ---------- 外观 ----------
  sky() {
    const m = this.skyMat = new THREE.ShaderMaterial({
      uniforms: { uN: { value: 0 } }, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 p; uniform float uN; float hash(vec3 q){ return fract(sin(dot(q,vec3(127.1,311.7,74.7)))*43758.5453); } void main(){ float h=p.y;
        vec3 top=vec3(.20,.55,.98), mid=vec3(.56,.83,1.), low=vec3(1.,.86,.93), bot=vec3(.80,.87,1.);
        vec3 c=mix(low,mid,smoothstep(0.,.28,h)); c=mix(c,top,smoothstep(.2,.85,h)); c=mix(c,bot,smoothstep(.02,-.35,h));
        vec3 n0=vec3(.05,.05,.21), n1=vec3(.16,.14,.42), n2=vec3(.47,.29,.60);
        vec3 n=mix(n2,n1,smoothstep(0.,.25,h)); n=mix(n,n0,smoothstep(.15,.7,h)); n=mix(n,n1,smoothstep(.02,-.35,h));
        vec3 g=floor(p*150.); n+=step(.9975,hash(g))*smoothstep(.05,.3,h)*.8;
        c=mix(c,n,uN);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`.replace(/vec3\((\.\d+|1\.),(\.\d+|1\.),(\.\d+|1\.)\)/g, (_, r, g, b) => `pow(vec3(${r},${g},${b}),vec3(2.2))`),
    });
    const s = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), m); s.renderOrder = -1; this.scene.add(s);

    const cm = this.cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#cfe0ff', emissiveIntensity: 0.35 });
    const puffs = [];
    const cloud = (x, y, z, s) => { for (let i = 0; i < 7; i++) { const a = i * 2.4; puffs.push([x + Math.cos(a) * s * 0.35 * i * 0.6, y + Math.sin(i * 3.1) * s * 0.12, z + Math.sin(a) * s * 0.3, s * (0.95 - i * 0.08)]); } };
    for (let i = 0; i < 34; i++) { const a = i * 2.39996, r = 62 + (i * 37) % 120; cloud(Math.cos(a) * r, -22 - (i * 13) % 14, Math.sin(a) * r, 11 + (i * 7) % 9); }
    for (let i = 0; i < 13; i++) { const a = i * 0.5 + 0.2, r = 130 + (i * 29) % 70; cloud(Math.cos(a) * r, 20 + (i * 17) % 34, Math.sin(a) * r, 6 + (i * 5) % 5); }
    for (let i = 0; i < 15; i++) { const a = i * 0.42 + 0.05, r = 150 + (i * 41) % 90; cloud(Math.cos(a) * r, 34 + (i * 23) % 52, Math.sin(a) * r, 5 + (i * 3) % 6); } // 高空的小朵云
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), cm, puffs.length), M = new THREE.Matrix4();
    puffs.forEach(([x, y, z, s], i) => im.setMatrixAt(i, M.makeScale(s, s * 0.68, s).setPosition(x, y, z)));
    im.frustumCulled = false; this.scene.add(im); this.clouds = im;
  }

  cake(x, y, z, r, depth, colors) { // 圆形蛋糕岛：奶油顶 + 滴落糖霜 + 饼干层
    const g = new THREE.Group(); g.position.set(x, y, z); this.scene.add(g);
    const v = (a) => a.map((p) => new THREE.Vector2(...p));
    const rim = Math.min(0.5, r * 0.1);
    mesh(new THREE.LatheGeometry(v([[r - 0.1, -1.1], [r + 0.06, -0.9], [r + 0.1, -rim], [r - rim * 0.3, -0.1], [r - rim, 0], [0.01, 0]]), 96), candy(colors[0]), 0, 0, 0, g);
    mesh(new THREE.LatheGeometry(v([[0.01, -depth], [r * 0.5, -depth * 0.95], [r * 0.8, -depth * 0.7], [r * 0.93, -depth * 0.45], [r - 0.25, -0.8]]), 72), candy(colors[1], { roughness: 0.8 }), 0, 0, 0, g);
    const ring = mesh(new THREE.TorusGeometry(r * 0.945, depth * 0.05, 14, 80), candy(colors[2]), 0, -depth * 0.42, 0, g); ring.rotation.x = Math.PI / 2;
    const n = Math.round(r * 3.6), im = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.55, 1, 6, 14), candy(colors[0]), n), M = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, l = 0.7 + 0.75 * Math.abs(Math.sin(i * 12.9));
      im.setMatrixAt(i, M.makeScale(1, l, 0.75).premultiply(new THREE.Matrix4().makeRotationY(a)).setPosition(Math.sin(a) * (r - 0.25), -0.7 - l * 0.5, Math.cos(a) * (r - 0.25)));
    }
    im.castShadow = true; g.add(im);
    return g;
  }

  island() {
    const g = this.cake(0, 0, 0, ARENA_R, 13, [P.pink, P.biscuit, P.cream]);
    this.cyl(0, 0, ARENA_R, 0, -5);
    // 地面：一张大画布，圆环赛道 + 马卡龙格子
    const px = matchMedia('(pointer: coarse)').matches ? 2048 : 4096, tex = canvasTex(px, px, (c, w) => {
      const m = w / 2, k = m / 47.4, F = this.floor;
      c.fillStyle = F.base; c.fillRect(0, 0, w, w);
      const s = 2.6 * k;
      for (let i = -19; i < 19; i++) for (let j = -19; j < 19; j++) {
        c.fillStyle = (i + j) & 1 ? F.a : F.b; c.beginPath(); const q = w / 4096; c.roundRect(m + i * s + 3 * q, m + j * s + 3 * q, s - 6 * q, s - 6 * q, 26 * q); c.fill();
      }
      const arc = (r, lw, col, dash) => { c.strokeStyle = col; c.lineWidth = lw * k; c.setLineDash(dash ? dash.map((d) => d * k) : []); c.beginPath(); c.arc(m, m, r * k, 0, 7); c.stroke(); };
      arc(11.6, 2.3, F.ring1); arc(12.85, 0.2, '#ffffff'); arc(10.35, 0.2, '#ffffff'); arc(11.6, 0.18, '#ffffff', [1.1, 0.9]);
      arc(33, 2.6, F.ring2); arc(34.4, 0.2, '#ffffff'); arc(31.6, 0.2, '#ffffff'); arc(33, 0.18, '#ffffff', [1.1, 0.9]);
      arc(46.6, 1.7, F.edge); arc(46.6, 1.7, '#ffffff', [1.6, 1.6]);
      c.setLineDash([]);
      for (let i = 0; i < this.spawns.length; i++) { // 出生点徽章
        const [x, z] = this.spawns[i], X = m + x * k, Y = m + z * k;
        c.fillStyle = [P.yellow, P.pink, P.mint, P.blue, P.purple, '#ffb27a', P.red, P.deep][i % 8]; c.beginPath(); c.arc(X, Y, 1.5 * k, 0, 7); c.fill();
        c.strokeStyle = '#fff'; c.lineWidth = 9; c.stroke(); c.fillStyle = '#fff'; c.beginPath();
        for (let j = 0; j < 10; j++) { const r = (j % 2 ? 0.42 : 0.95) * k, a = j * Math.PI / 5; c.lineTo(X + Math.sin(a) * r, Y - Math.cos(a) * r); } c.fill();
      }
      this.floorExtra?.(c, m, k);
    });
    const f = new THREE.Mesh(new THREE.CircleGeometry(47.4, 128), candy('#ffffff', { map: tex, roughness: 0.6, rim: 0.08, ...(this.isNight && { emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.42 }) }));
    f.rotation.x = -Math.PI / 2; f.position.y = 0.012; f.receiveShadow = true; g.add(f);
    // 边缘矮护栏（留出缺口，方便把对手撞下去）
    const cols = [P.white, P.deep], rb = new RoundedBoxGeometry(3.0, 0.85, 0.7, 5, 0.3);
    for (const base of [0, 22, 68, 90, 112, 135, 158, 180, 202, 248, 270, 292, 315, 338]) for (let i = -1; i <= 1; i++) {
      const d = base + i * 3.75, [x, z] = polar(d, 47.1), yaw = d * Math.PI / 180;
      mesh(rb, candy(cols[(i + 2) % 2]), x, 0.4, z, this.scene).rotation.y = yaw;
      this.box(x, z, 1.5, 0.35, yaw, 0.82, 0);
    }
  }

  hill() { // 中央高台 + 四向坡道 + 旋转糖棍
    const v = [[HILL_R + 0.05, 0], [HILL_R + 0.05, HILL_H - 0.35], [HILL_R - 0.1, HILL_H - 0.08], [HILL_R - 0.4, HILL_H], [0.01, HILL_H]].map((p) => new THREE.Vector2(...p));
    mesh(new THREE.LatheGeometry(v, 72), candy(P.mint), 0, 0, 0, this.scene);
    const band = mesh(new THREE.TorusGeometry(HILL_R, 0.16, 12, 80), candy(P.white), 0, 0.7, 0, this.scene); band.rotation.x = Math.PI / 2;
    const tex = canvasTex(1024, 1024, (c) => {
      c.fillStyle = '#d9fbf1'; c.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#fff7d6' : '#ffe08a'; c.beginPath(); c.moveTo(512, 512); c.arc(512, 512, 470, i * Math.PI / 8, (i + 1) * Math.PI / 8); c.fill(); }
      c.strokeStyle = '#fff'; c.lineWidth = 22; c.beginPath(); c.arc(512, 512, 470, 0, 7); c.stroke();
    });
    const top = new THREE.Mesh(new THREE.CircleGeometry(HILL_R - 0.4, 64), candy('#fff', { map: tex, rim: 0.08, roughness: 0.6 })); top.rotation.x = -Math.PI / 2; top.position.y = HILL_H + 0.012; top.receiveShadow = true; this.scene.add(top);
    this.cyl(0, 0, HILL_R, HILL_H, 0);
    const L = 4.6, sh = new THREE.Shape(); sh.moveTo(-L / 2, 0); sh.lineTo(L / 2, 0); sh.lineTo(-L / 2, HILL_H);
    const wedge = new THREE.ExtrudeGeometry(sh, { depth: 3.4, bevelEnabled: false }).translate(0, 0, -1.7).rotateY(-Math.PI / 2); // 坡向 +z 降低
    const chev = canvasTex(256, 512, (c) => { c.fillStyle = '#ffe9a8'; c.fillRect(0, 0, 256, 512); c.strokeStyle = '#ffb84d'; c.lineWidth = 34; c.lineCap = c.lineJoin = 'round'; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(60, 100 + i * 125); c.lineTo(128, 45 + i * 125); c.lineTo(196, 100 + i * 125); c.stroke(); } });
    for (let i = 0; i < 4; i++) {
      const d = i * 90, [x, z] = polar(d, HILL_R - 0.1 + L / 2), yaw = d * Math.PI / 180;
      mesh(wedge, candy(P.yellow), x, 0, z, this.scene).rotation.y = yaw;
      const g = new THREE.Group(); g.position.set(x, HILL_H / 2 + 0.015, z); g.rotation.y = yaw; this.scene.add(g);
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(3.2, Math.hypot(L, HILL_H)), candy('#fff', { map: chev, rim: 0.05 })); pl.rotation.x = -Math.PI / 2 + Math.atan2(HILL_H, L); pl.receiveShadow = true; g.add(pl);
      this.box(x, z, 1.7, L / 2, yaw, HILL_H, 0, [HILL_H, 0]);
    }
    this.birthdayCake();
    // 旋转糖棍：从蛋糕底层两侧伸出
    const stripe = canvasTex(512, 64, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 64); c.fillStyle = '#ff5f7e'; for (let i = -1; i < 9; i++) { c.beginPath(); c.moveTo(i * 64, 64); c.lineTo(i * 64 + 32, 64); c.lineTo(i * 64 + 64, 0); c.lineTo(i * 64 + 32, 0); c.fill(); } }, [1, 4.4]);
    this.bar = new THREE.Group(); this.bar.userData.dyn = true; this.bar.position.y = HILL_H + 0.62; this.scene.add(this.bar);
    const bg = new THREE.CapsuleGeometry(0.27, 15.2, 10, 20), uv = bg.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i); uv.setXY(i, uv.getY(i) * 2, u); }
    const b = mesh(bg, candy('#fff', { map: stripe }), 0, 0, 0, this.bar); b.rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.46, 24, 16), candy(P.yellow), s * 7.85, 0, 0, this.bar);
    this.barLen = 8.2; this.barAng = 0; this.barW = 1.5;
  }

  birthdayCake() { // 双层生日蛋糕，文字环绕一圈，任何方向都能看到
    const s = this.scene, Y = HILL_H, R1 = 5.2, H1 = 3.1, R2 = 3.4, H2 = 3.1, small = matchMedia('(pointer: coarse)').matches;
    const tier = (r, y, h, base, icing, text, repeat, size, ink, ty0) => {
      const k = (small ? 2048 : 4096) / (2 * Math.PI * r), tex = canvasTex(small ? 2048 : 4096, Math.round(h * k), (c, w, ht) => {
        c.fillStyle = base; c.fillRect(0, 0, w, ht);
        c.font = `900 ${size * k}px "Yuanti SC","YouYuan","PingFang SC","Microsoft YaHei",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
        for (let i = 0; i <= repeat; i++) { // 首尾各画半幅，正好在接缝处拼上
          const x = i / repeat * w, ty = ht * ty0;
          c.lineWidth = size * k * 0.2; c.strokeStyle = '#ffffff'; c.strokeText(text, x, ty); c.fillStyle = ink; c.fillText(text, x, ty);
          c.save(); c.translate(x + w / repeat / 2, ty); const q = size * k * 0.4; c.fillStyle = '#ff4f7e'; c.beginPath(); c.moveTo(0, q * 0.9); c.bezierCurveTo(-q * 1.7, -q * 0.3, -q * 0.7, -q * 1.3, 0, -q * 0.4); c.bezierCurveTo(q * 0.7, -q * 1.3, q * 1.7, -q * 0.3, 0, q * 0.9); c.fill(); c.restore();
        }
      });
      tex.wrapS = THREE.RepeatWrapping;
      mesh(new THREE.CylinderGeometry(r, r, h, 96, 1, true), candy('#ffffff', { map: tex, rim: 0.1, ...(this.isNight && { emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.55 }) }), 0, y + h / 2, 0, s);
      const v = [[r + 0.02, -0.35], [r + 0.16, -0.22], [r + 0.12, 0.02], [r - 0.15, 0.14], [0.01, 0.14]].map((p) => new THREE.Vector2(...p));
      mesh(new THREE.LatheGeometry(v, 80), candy(icing), 0, y + h, 0, s);
      const n = Math.round(r * 5.4), im = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.42, 0.4, 6, 12), candy(icing), n), M = new THREE.Matrix4();
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, l = 0.45 + 0.42 * Math.abs(Math.sin(i * 7.7)); im.setMatrixAt(i, M.makeScale(1, l, 0.38).premultiply(new THREE.Matrix4().makeRotationY(a)).setPosition(Math.sin(a) * r, y + h - 0.14 - l * 0.3, Math.cos(a) * r)); }
      im.castShadow = true; s.add(im);
      const m = Math.round(r * 6), dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 14, 10), candy(P.white), m); // 底边奶油裱花
      for (let i = 0; i < m; i++) { const a = i / m * Math.PI * 2; dots.setMatrixAt(i, M.makeScale(1, 0.85, 1).setPosition(Math.sin(a) * (r + 0.08), y + 0.18, Math.cos(a) * (r + 0.08))); }
      dots.castShadow = true; s.add(dots); this.cyl(0, 0, r, y + h + 0.1, y);
    };
    tier(R1, Y, H1, '#fff3dc', P.pink, '祝川川生日快乐！', 4, 0.92, '#2f7fe0', 0.6);
    tier(R2, Y + H1, H2, '#ffd3e4', P.white, '祝诺诺生日快乐！', 3, 0.8, '#e8317c', 0.55);
    const berry = candy('#ff3b50'), leaf = candy('#6fcf62'), cream = candy('#ffffff');
    const deco = (r, y, n, off) => { for (let i = 0; i < n; i++) { const a = (i + off) / n * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r; mesh(new THREE.SphereGeometry(0.36, 18, 12), cream, x, y + 0.12, z, s).scale.y = 0.6; const b = mesh(new THREE.ConeGeometry(0.27, 0.5, 18), berry, x, y + 0.5, z, s); b.rotation.x = Math.PI; mesh(new THREE.SphereGeometry(0.17, 10, 8), leaf, x, y + 0.76, z, s).scale.y = 0.35; } };
    deco(R1 - 0.75, Y + H1 + 0.14, 12, 0.5); deco(R2 - 0.6, Y + H1 + H2 + 0.14, 9, 0);
    const top = Y + H1 + H2 + 0.14, wax = [P.yellow, P.blue, P.red, P.mint, P.purple]; this.flames = [];
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2, x = Math.sin(a) * 1.35, z = Math.cos(a) * 1.35;
      mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.4, 14), candy(wax[i]), x, top + 0.7, z, s); const f = mesh(new THREE.SphereGeometry(0.17, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffb42e' }), x, top + 1.68, z, s); f.castShadow = false; this.flames.push(f);
    }
    this.anim.push((t) => this.flames.forEach((f, i) => { const k = 1 + 0.14 * Math.sin(t * 13 + i * 2); f.scale.set(0.85, 1.7 * k, 0.85); }));
  }

  cover() {
    const s = this.scene, block = (deg, r, w, h, d, col, col2, tw = 0) => {
      const [x, z] = polar(deg, r), yaw = deg * Math.PI / 180 + tw;
      const m = mesh(new RoundedBoxGeometry(w, h, d, 6, 0.28), candy(col), x, h / 2, z, s); m.rotation.y = yaw;
      const c = mesh(new RoundedBoxGeometry(w + 0.12, 0.42, d + 0.12, 5, 0.2), candy(col2), x, h - 0.2, z, s); c.rotation.y = yaw;
      this.box(x, z, w / 2, d / 2, yaw, h, 0);
    };
    block(28, 14.6, 4.2, 1.7, 1.5, P.blue, P.white); block(62, 15, 2, 2.6, 2, P.purple, P.yellow, 0.3);
    block(118, 14.6, 4.2, 1.7, 1.5, P.yellow, P.white); block(152, 15, 2, 2.6, 2, P.mint, P.pink, 0.2);
    block(208, 14.6, 4.2, 1.7, 1.5, P.purple, P.white); block(242, 15, 2, 2.6, 2, P.blue, P.yellow, 0.3);
    block(298, 14.6, 4.2, 1.7, 1.5, P.mint, P.white); block(332, 15, 2, 2.6, 2, P.red, P.cream, 0.2);
    // 棒棒糖树
    const swirl = (a, b) => canvasTex(256, 256, (c) => { c.fillStyle = a; c.fillRect(0, 0, 256, 256); c.strokeStyle = b; c.lineWidth = 20; c.lineCap = 'round'; c.beginPath(); for (let i = 0; i < 160; i++) { const t = i * 0.13, r = t * 6.2; c.lineTo(128 + Math.cos(t) * r, 128 + Math.sin(t) * r); } c.stroke(); });
    [[96, 20, '#ff8fbb', '#fff'], [173, 19.5, '#8ccbff', '#fff'], [262, 20, '#ffd75e', '#fff'], [325, 21, '#b9a2ff', '#fff']].forEach(([d, r, a, b], i) => {
      const [x, z] = polar(d, r);
      mesh(new THREE.CylinderGeometry(0.17, 0.2, 3, 16), candy('#fff'), x, 1.5, z, s);
      const g = new THREE.Group(); g.userData.dyn = true; g.position.set(x, 3.7, z); g.rotation.y = d * Math.PI / 180; s.add(g);
      const face = candy('#fff', { map: swirl(a, b) }), disc = mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.42, 40), [candy(a), face, face], 0, 0, 0, g); disc.rotation.x = Math.PI / 2;
      const t = mesh(new THREE.TorusGeometry(1.2, 0.24, 14, 40), candy(a), 0, 0, 0, g); t.name = 'lolly' + i;
      this.anim.push((time) => { g.rotation.z = Math.sin(time * 1.3 + i) * 0.07; });
      this.cyl(x, z, 0.3, 4.8, 0);
    });
    // 弹跳垫
    this.pad(...polar(90, 16.6), 0, 1.35, P.yellow, () => [0, 16.5, 0]);
    this.pad(...polar(270, 16.6), 0, 1.35, P.yellow, () => [0, 16.5, 0]);
    for (const d of [0, 180]) this.fishSpots.push({ x: polar(d, 17.5)[0], y: 0, z: polar(d, 17.5)[1] });
    for (const d of [45, 225]) this.fishSpots.push({ x: polar(d, 11.4)[0], y: 0, z: polar(d, 11.4)[1] });
  }

  outer() { // 外圈：四座纸杯蛋糕高台 + 掩体群 + 回场弹射垫
    const s = this.scene, H = 1.6, L = 4.4;
    const wedge = new THREE.ExtrudeGeometry((() => { const h = new THREE.Shape(); h.moveTo(-L / 2, 0); h.lineTo(L / 2, 0); h.lineTo(-L / 2, H); return h; })(), { depth: 3, bevelEnabled: false }).translate(0, 0, -1.5).rotateY(-Math.PI / 2);
    [[0, P.blue], [90, P.pink], [180, P.purple], [270, P.yellow]].forEach(([d, col]) => {
      const [x, z] = polar(d, 35), v = [[4.05, 0], [4.35, H - 0.4], [4.3, H - 0.12], [4, H], [0.01, H]].map((q) => new THREE.Vector2(...q));
      mesh(new THREE.LatheGeometry(v, 56), candy(col), x, 0, z, s);
      const ring = mesh(new THREE.TorusGeometry(4.25, 0.17, 12, 60), candy(P.white), x, H - 0.3, z, s); ring.rotation.x = Math.PI / 2;
      const top = mesh(new THREE.CircleGeometry(3.7, 48), candy(P.cream, { rim: 0.05 }), x, H + 0.012, z, s); top.rotation.x = -Math.PI / 2; top.castShadow = false;
      this.cyl(x, z, 4.3, H, 0); this.fishSpots.push({ x, y: H, z });
      for (const o of [90, 270]) { // 沿环道方向的两条坡
        const a = (d + o) * Math.PI / 180, rx = x + Math.sin(a) * (4.1 + L / 2), rz = z + Math.cos(a) * (4.1 + L / 2);
        mesh(wedge, candy(P.white), rx, 0, rz, s).rotation.y = a; this.box(rx, rz, 1.5, L / 2, a, H, 0, [H, 0]);
      }
      this.pad(...polar(d + 14, 42), 0, 1.35, P.yellow, () => { const [ux, uz] = polar(d + 14, 1); return [-ux * 14, 16, -uz * 14]; }, 1.1);
    });
    const block = (deg, r, w, h, dp, col, cap, tw = 0) => {
      const [x, z] = polar(deg, r), yaw = deg * Math.PI / 180 + tw;
      mesh(new RoundedBoxGeometry(w, h, dp, 6, 0.28), candy(col), x, h / 2, z, s).rotation.y = yaw; mesh(new RoundedBoxGeometry(w + 0.12, 0.42, dp + 0.12, 5, 0.2), candy(cap), x, h - 0.2, z, s).rotation.y = yaw;
      this.box(x, z, w / 2, dp / 2, yaw, h, 0);
    };
    const C = [P.red, P.mint, P.blue, P.purple, P.yellow, P.pink];
    for (let q = 0; q < 4; q++) {
      const b = 45 + q * 90;
      block(b, 25.5, 5, 1.7, 1.5, C[q], P.white); block(b - 9, 35.5, 2.2, 2.8, 2.2, C[(q + 1) % 6], P.cream, 0.3); block(b + 9, 35.5, 4.4, 1.6, 1.5, C[(q + 2) % 6], P.white, 0.5);
      block(b + 20, 42, 4.2, 1.7, 1.5, C[(q + 3) % 6], P.white); block(b - 20, 41, 2, 2.4, 2, C[(q + 4) % 6], P.yellow, 0.4);
      for (const [o, r, k] of [[-14, 30, 0], [15, 29.5, 1], [-26, 44, 2]]) { // 软糖树
        const [x, z] = polar(b + o, r), c = C[(q + k * 2) % 6];
        mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.8, 14), candy(P.biscuit), x, 0.9, z, s);
        for (const [y, rr] of [[2.1, 1.15], [3.1, 0.85], [3.9, 0.5]]) mesh(new THREE.SphereGeometry(rr, 26, 18), candy(c), x, y, z, s).scale.y = 0.72;
        this.cyl(x, z, 0.36, 4, 0);
      }
    }
  }

  pad(x, z, y, r, col, vel, air = 0.95) {
    const g = new THREE.Group(); g.userData.dyn = true; g.position.set(x, y, z); this.scene.add(g);
    const base = mesh(new THREE.TorusGeometry(r, 0.2, 14, 40), candy(P.white), 0, 0.12, 0, g); base.rotation.x = Math.PI / 2;
    const top = mesh(new THREE.SphereGeometry(r, 32, 12, 0, 7, 0, 1.57), candy(col, { emissive: col, emissiveIntensity: 0.15 }), 0, 0.05, 0, g); top.scale.y = 0.24;
    const [vx, , vz] = vel(), dir = Math.hypot(vx, vz) > 1;
    const sh = new THREE.Shape(); [[0, 0.62], [0.55, 0], [0.24, 0], [0.24, -0.5], [-0.24, -0.5], [-0.24, 0], [-0.55, 0]].forEach((p, i) => sh[i ? 'lineTo' : 'moveTo'](p[0] * r * 0.9, p[1] * r * 0.9));
    const ar = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelSize: 0.03, bevelThickness: 0.03 }), candy('#fff', { emissive: '#fff', emissiveIntensity: 0.3 }), 0, 0.42, 0, g);
    ar.castShadow = false; ar.rotation.order = 'YXZ'; ar.rotation.x = -Math.PI / 2; ar.rotation.y = dir ? Math.atan2(vx, vz) + Math.PI : 0;
    const p = { x, z, y, r, vel, air, sq: 0 }; this.pads.push(p);
    this.anim.push((t, dt) => { p.sq = Math.max(0, p.sq - dt * 3); g.scale.y = 1 - 0.6 * Math.sin(p.sq * Math.PI) * p.sq; ar.position.y = 0.42 + (dir ? 0 : 0.08 * Math.sin(t * 5)); });
  }

  islets() { // 两座悬浮小岛，由发射垫往返
    for (const [d, cols] of [[45, [P.blue, '#e5a566', P.cream]], [225, [P.purple, '#e5a566', P.cream]]]) {
      const Y = 3, [x, z] = polar(d, 59), [ux, uz] = polar(d, 1);
      this.cake(x, Y, z, 4.6, 4, cols); this.cyl(x, z, 4.6, Y, Y - 2);
      this.pad(ux * 44, uz * 44, 0, 1.4, P.red, () => [ux * 15.4, 17, uz * 15.4]);
      this.pad(ux * 55.9, uz * 55.9, Y, 1.05, P.red, () => [-ux * 12.5, 17, -uz * 12.5], 1.4);
      this.fishSpots.push({ x: ux * 61.2, y: Y, z: uz * 61.2 });
      for (const o of [-1, 1]) {
        const cx = x + uz * o * 3.3, cz = z - ux * o * 3.3;
        mesh(new THREE.ConeGeometry(0.75, 1.9, 24), candy(P.mint), cx, Y + 1.25, cz, this.scene); mesh(new THREE.ConeGeometry(0.55, 1.3, 24), candy('#b6f0e2'), cx, Y + 2.15, cz, this.scene);
        mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 12), candy(P.biscuit), cx, Y + 0.2, cz, this.scene); this.cyl(cx, cz, 0.55, Y + 2.6, Y);
      }
    }
  }

  scenery() {
    const s = this.scene;
    [P.red, '#ffb14d', P.yellow, '#8fe08a', P.blue, P.purple].forEach((c, i) => { // 彩虹
      const m = mesh(new THREE.TorusGeometry(98 - i * 4, 2.1, 12, 80, Math.PI), new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, emissive: c, emissiveIntensity: 0.35, transparent: true }), 0, -30, -165, s); (this.rainbow ??= []).push(m.material); m.castShadow = m.receiveShadow = false;
    });
    const strip = (a, b) => canvasTex(512, 64, (c) => { for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? a : b; c.fillRect(i * 512 / 12, 0, 43, 64); } });
    [[-48, 14, -40, P.red, '#fff', 1], [52, 19, -30, P.yellow, P.deep, 1.2], [38, 10, 56, P.blue, '#fff', 0.9], [-58, 22, 30, P.purple, P.yellow, 1.1], [0, 27, 75, P.mint, '#fff', 1]].forEach(([x, y, z, a, b, k], i) => {
      const g = new THREE.Group(); g.userData.dyn = true; g.scale.setScalar(k); s.add(g); const pts = [];
      for (let j = 0; j <= 20; j++) { const t = j / 20, an = Math.PI * (1 - t) ; pts.push(new THREE.Vector2(Math.max(0.6 * (1 - t), Math.sin(an) * 4.6), -Math.cos(Math.PI * t) * 5.4 + (t < 0.5 ? -(1 - 2 * t) * 1.4 : 0))); }
      mesh(new THREE.LatheGeometry(pts, 36), candy('#fff', { map: strip(a, b) }), 0, 0, 0, g);
      mesh(new RoundedBoxGeometry(1.9, 1.5, 1.9, 4, 0.3), candy('#d99a5b'), 0, -9.3, 0, g);
      for (const [cx, cz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), candy('#a86f3c'), cx * 0.8, -7.4, cz * 0.8, g);
      this.anim.push((t) => { g.position.set(x * 1.75 + Math.sin(t * 0.15 + i) * 4, y * 1.2 + Math.sin(t * 0.5 + i * 2) * 1.2, z * 1.75); });
    });
    for (const [x, y, z, r, c] of [[-92, -8, -92, 14, [P.mint, P.biscuit, P.cream]], [108, -5, 24, 11, [P.yellow, P.biscuit, P.cream]], [-86, -10, 92, 12, [P.white, '#c98a5e', P.pink]]]) {
      this.cake(x, y, z, r, r * 0.8, c); mesh(new THREE.SphereGeometry(r * 0.24, 24, 16), candy(P.red), x, y + r * 0.2, z, s);
      for (let i = 0; i < 5; i++) { const a = i * 1.256; mesh(new THREE.ConeGeometry(r * 0.13, r * 0.3, 16), candy('#fff'), x + Math.cos(a) * r * 0.6, y + r * 0.15, z + Math.sin(a) * r * 0.6, s); }
    }
  }

  // 天空里的小生命：白天是鸟群、气球和小飞机，夜晚是流星
  skyLife() {
    const s = this.scene, M = new THREE.Matrix4(), A = new THREE.Matrix4(), C = new THREE.Color(), inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; s.add(m); return m; };
    if (this.isNight) {
      const stars = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.ConeGeometry(0.32, 26, 6).translate(0, 13, 0), new THREE.MeshBasicMaterial({ color: '#dfe8ff', transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending })); m.userData.dyn = true; s.add(m); return [m, i]; });
      this.anim.push((t) => { for (const [m, i] of stars) { const T = 7 + i * 3.7, q = t / T + i * 0.37, k = (q % 1) * T / 1.1, a = Math.floor(q) * 2.4 + i * 2.1; m.visible = k < 1; if (!m.visible) continue; const x = Math.sin(a) * 200, z = -Math.abs(Math.cos(a)) * 90 - 130; m.position.set(x - k * 70, 118 - k * 42, z); m.rotation.z = -1.03; m.material.opacity = Math.sin(k * Math.PI) * 0.9; } });
      return;
    }
    // 鸟群：人字形队列，翅膀扇动
    const birds = [], flock = (n, r, y, v, a0, k) => { for (let i = 0; i < n; i++) { const side = (i % 2 ? 1 : -1) * Math.ceil(i / 2); birds.push({ r, y, v, a0, k, x: side * 2.3, z: -Math.abs(side) * 2, p: i * 0.7 + a0 }); } };
    flock(7, 88, 34, 0.055, 2.75, 1.15); flock(5, 70, 26, -0.075, 3.9, 0.95); flock(5, 105, 46, 0.045, 0.4, 1.3); flock(3, 62, 21, 0.09, 5.4, 0.8);
    const mat = () => new THREE.MeshStandardMaterial({ roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0.18 }), nb = birds.length, body = inst(new THREE.SphereGeometry(0.42, 12, 9).scale(0.75, 0.75, 1.9), mat(), nb), beak = inst(new THREE.ConeGeometry(0.15, 0.5, 8).rotateX(Math.PI / 2).translate(0, 0, 0.98), new THREE.MeshStandardMaterial({ color: '#ffa53a' }), nb);
    const wg = (d) => new THREE.SphereGeometry(1, 12, 8).scale(0.95, 0.07, 0.4).translate(d * 0.95, 0.08, 0), wings = [-1, 1].map((d) => [inst(wg(d), mat(), nb), d]);
    birds.forEach((b, i) => { C.set(['#ffffff', '#ffe3ee', '#dcefff', '#fff3cf'][i % 4]); body.setColorAt(i, C); wings.forEach(([m]) => m.setColorAt(i, C)); });
    this.anim.push((t) => {
      birds.forEach((b, i) => {
        const a = b.a0 + b.v * t, d = Math.sign(b.v), yaw = d > 0 ? a + Math.PI / 2 : a - Math.PI / 2, sy = Math.sin(yaw), cy = Math.cos(yaw), glide = Math.sin(t * 0.5 + b.a0) > 0.45 ? 0.25 : 1;
        M.makeRotationY(yaw).scale(new THREE.Vector3(b.k, b.k, b.k)).setPosition(Math.sin(a) * b.r + (b.x * cy + b.z * sy) * b.k, b.y + Math.sin(t * 0.7 + b.a0) * 1.6 + Math.sin(t * 2 + b.p) * 0.25, Math.cos(a) * b.r + (-b.x * sy + b.z * cy) * b.k);
        body.setMatrixAt(i, M); beak.setMatrixAt(i, M); const f = Math.sin(t * 9 + b.p) * 0.6 * glide + 0.12; for (const [m, q] of wings) m.setMatrixAt(i, A.makeRotationZ(q * f).premultiply(M));
      });
      for (const m of [body, beak, wings[0][0], wings[1][0]]) m.instanceMatrix.needsUpdate = true;
    });
    // 缓缓升空的彩色气球
    const nq = 12, bal = inst(new THREE.SphereGeometry(1, 18, 14).scale(1, 1.2, 1), new THREE.MeshStandardMaterial({ roughness: 0.25, emissive: '#ffffff', emissiveIntensity: 0.08 }), nq), str = inst(new THREE.CylinderGeometry(0.03, 0.03, 3, 5).translate(0, -2.6, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), nq);
    for (let i = 0; i < nq; i++) bal.setColorAt(i, C.set([P.red, P.yellow, P.blue, P.purple, P.mint, P.pink][i % 6]));
    this.anim.push((t) => { for (let i = 0; i < nq; i++) { const a = i * 2.4 + 0.5, r = 60 + (i * 17) % 40; M.makeRotationZ(Math.sin(t + i) * 0.08).setPosition(Math.sin(a) * r + Math.sin(t * 0.4 + i) * 2, (i * 11 + t * 1.3) % 92 - 12, Math.cos(a) * r); bal.setMatrixAt(i, M); str.setMatrixAt(i, M); } bal.instanceMatrix.needsUpdate = str.instanceMatrix.needsUpdate = true; });
    // 小飞机，拖着一串彩旗
    const g = new THREE.Group(); g.userData.dyn = true; s.add(g); const red = candy(P.red), wh = candy('#ffffff'), yl = candy(P.yellow);
    mesh(new THREE.CapsuleGeometry(0.75, 2.6, 8, 18).rotateX(Math.PI / 2), red, 0, 0, 0, g); mesh(new RoundedBoxGeometry(6.6, 0.16, 1.3, 3, 0.07), wh, 0, 0.75, 0.4, g); mesh(new RoundedBoxGeometry(6.2, 0.16, 1.2, 3, 0.07), yl, 0, -0.55, 0.4, g);
    for (const x of [-2.2, 2.2]) mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 6), wh, x, 0.1, 0.4, g); mesh(new RoundedBoxGeometry(2.4, 0.13, 0.8, 3, 0.06), wh, 0, 0.15, -1.9, g); mesh(new RoundedBoxGeometry(0.13, 1.1, 0.8, 3, 0.06), yl, 0, 0.65, -1.95, g);
    const prop = mesh(new RoundedBoxGeometry(2.2, 0.2, 0.08, 2, 0.04), wh, 0, 0, 2.2, g); mesh(new THREE.SphereGeometry(0.24, 12, 10), yl, 0, 0, 2.2, g);
    const flags = Array.from({ length: 9 }, (_, i) => { const f = mesh(new THREE.ConeGeometry(0.62, 1.3, 3).scale(1, 1, 0.14).rotateY(Math.PI / 2).rotateX(Math.PI), candy([P.pink, P.yellow, P.mint, P.blue, P.purple][i % 5]), 0, 0, -4 - i * 1.35, g); return f; });
    const rope = mesh(new THREE.CylinderGeometry(0.035, 0.035, 13, 5).rotateX(Math.PI / 2), wh, 0, 0.55, -8.6, g); rope.castShadow = false; g.traverse((o) => { o.castShadow = o.receiveShadow = false; });
    this.anim.push((t) => { const a = 3.55 + t * 0.085, r = 84; g.position.set(Math.sin(a) * r, 40 + Math.sin(t * 0.4) * 2.5, Math.cos(a) * r); g.rotation.set(0, a + Math.PI / 2, 0.16); prop.rotation.z = t * 28; flags.forEach((f, i) => { f.position.y = -0.1 + Math.sin(t * 5 - i * 0.7) * 0.16; f.position.x = Math.sin(t * 4 - i * 0.6) * 0.14; }); });
  }

  update(dt) {
    this.t += dt; this.barAng += this.barW * dt; this.bar.rotation.y = this.barAng;
    this.clouds.rotation.y += dt * 0.004;
    for (const f of this.anim) f(this.t, dt);
  }
}
