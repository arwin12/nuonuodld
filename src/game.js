// 对战逻辑：角色物理、技能、子弹、咸鱼道具、机器人 AI、粒子
import * as THREE from 'three';
import { clamp, lerp, damp, rand, pick, angDiff, candy, mesh, sfx } from 'nono/kit';
import { EggModel, woodSkin, TargetModel, makeFish, makeRocket, makeBomb } from 'nono/models';
import { SkyShow } from 'nono/fireworks';
import { WEAPONS, DIFFS } from 'nono/store';

export const CFG = {
  flyTime: 10, flyUses: 3, flyUp: 6.5, flyMaxY: 15, flyRange: 80, // 翅膀：时长、每局次数、上升速度、最高高度、离场地中心最远距离
  time: 150, hp: 100, speed: 8.2, jump: 11.2, gravity: 28, radius: 0.68, height: 1.75,
  reload: 1.25, bulletSpeed: 42, // 各武器数值见 store.js
  rollTime: 0.62, rollSpeed: 17.5, rollCd: 1.7, rollDmg: 24,
  slamDmg: 22, slamR: 3.6, fishUses: 5, fishDmg: 34, fishRange: 3.3, fishThrow: 45, respawn: 3,
  healDelay: 3, healTime: 5, healAmount: 50, // 回血：先等待 3s，再持续 5s
  fwHold: 10, fwDmg: 10, fwTie: 1.1, fwRespawn: 32, // 烟花：持有 10s 自动释放；命中扣 10% 血
  ccTime: 3, snowDmg: 90, snowR0: 1.65, snowR1: 3.45, snowSpeed: 17, snowCd: 8, snowWeaken: 0.05, // 雪球：扣 90% 血，并使对方攻击力 -5%（可叠加，重生后恢复）
  snowBlast: 7, // 雪球命中后爆开，冰冻这个半径内的其他敌人（只冻不掉血）
  bombDmg: 65, bombSize: 2, bombR: 6.5, bombCd: 10, bombMin: 4, bombMax: 20, // 炸弹：范围内敌人扣 65% 血（50% 再增强 30%），弹体放大到 2 倍
  fearR: 8.5, fearCd: 12, fearDmg: 30, // 恐惧：定住 3s 并扣 30% 血
  puppetLife: 3, puppetCd: 12, // 木偶替身：复制珈宁当前的血量、攻击力、武器，存在 3s
};
const PUPPET_AI = { aggr: 2.2, err: 0.45 }; // 玩家的木偶不受难度影响，出场就开火
const boss = (f) => f?.owner || f; // 木偶的战绩、阵营都算主人的
const ally = (a, b) => boss(a) === boss(b);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

class Fighter {
  constructor(game, skin, isPlayer, look, model) {
    this.game = game; this.skin = skin; this.name = skin.name; this.isPlayer = isPlayer;
    this.look = look || { skin: 'none', weapon: 'candy', props: [] }; this.w = WEAPONS[this.look.weapon]; this.fxT = 0;
    this.model = model || new EggModel(skin, this.look); game.scene.add(this.model.root);
    this.pos = V(); this.vel = V(); this.kills = 0; this.deaths = 0; this.wings = this.look.props.includes('wings'); this.flyN = CFG.flyUses; // 飞行次数按整局算，复活不补
    this.ai = { t: 0, target: null, strafe: 1, skill: rand(0.75, 1.15), dirT: 0, off: 0 };
    this.reset(V(), 0);
  }
  reset(p, yaw) {
    this.pos.copy(p); this.vel.set(0, 0, 0); this.yaw = yaw; this.hp = CFG.hp; this.alive = true; this.dying = 0; this.respawnT = 0;
    Object.assign(this, { grounded: true, stun: 0, rollT: 0, rollCd: 0, slam: false, ammo: this.w.mag, atk: 1, reloadT: 0, fireCd: 0, aimT: 0, fish: 0, swingT: -1, swung: false, inv: 2, air: 0, hurtT: 9, lastHit: null, lastHitT: 0, pitch: 0, jumpBuf: 0, coyote: 0, barCd: 0, healT: 0, frozen: 0, fear: 0, tied: 0, fw: 0, specCd: 0, flyT: 0, rollHits: new Set() });
    this.ctl = { mx: 0, mz: 0, jump: false, up: false, fire: false, roll: false, item: false, aim: V(p.x + Math.sin(yaw) * 10, 1, p.z + Math.cos(yaw) * 10) };
    this.model.root.visible = true; this.model.root.scale.setScalar(1);
  }
  get cc() { return this.stun > 0 || this.frozen > 0 || this.fear > 0 || this.tied > 0; } // 任意控制状态：不能移动和出招
  get rolling() { return this.rollT > 0; }
  center() { return V(this.pos.x, this.pos.y + (this.tg ? 1.05 : 0.9), this.pos.z); }
  forward() { return V(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
}

export class Game {
  constructor(scene, world, hooks) {
    this.scene = scene; this.world = world; this.hooks = hooks; this.fighters = []; this.time = CFG.time; this.running = false; this.listener = V();
    // 子弹 / 粒子 / 颜料印
    const dummyCol = new THREE.Color('#fff'), inst = (geo, mat, n) => {
      const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; const z = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < n; i++) { m.setMatrixAt(i, z); m.setColorAt(i, dummyCol); } scene.add(m); return m;
    };
    this.NB = 240; this.bullets = Array.from({ length: this.NB }, () => ({ on: false, p: V(), v: V() })); this.bi = 0;
    this.bMesh = inst(new THREE.SphereGeometry(0.17, 14, 10), new THREE.MeshStandardMaterial({ roughness: 0.15, emissive: '#fff', emissiveIntensity: 0.12 }), this.NB); this.bMesh.castShadow = true;
    this.NP = 700; this.parts = Array.from({ length: this.NP }, () => ({ life: 0, p: V(), v: V() })); this.pi = 0;
    this.pMesh = inst(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: '#fff', emissiveIntensity: 0.08 }), this.NP);
    this.NS = 160; this.splats = Array.from({ length: this.NS }, () => ({ life: 0, p: V() })); this.si = 0;
    const sh = new THREE.Shape(); for (let i = 0; i <= 72; i++) { const a = i / 72 * Math.PI * 2, r = 0.36 + 0.13 * Math.sin(a * 5) + 0.08 * Math.sin(a * 8 + 1); sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    this.sMesh = inst(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), this.NS); this.sMesh.receiveShadow = true;
    this.rings = Array.from({ length: 16 }, () => { const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, depthWrite: false })); m.visible = false; m.userData.t = 1; scene.add(m); return m; });
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.col = new THREE.Color(); this.tmp = V(); this.sc = V();
    // 咸鱼补给泡泡
    this.show = new SkyShow(scene); this.rockets = []; this.diff = DIFFS.normal; this.crates = [];
    this.setWorld(world);
    this.thrown = []; this.balls = []; this.bombs = []; this.bombProto = makeBomb();
    this.markGeo = new THREE.RingGeometry(CFG.bombR - 0.28, CFG.bombR, 56).rotateX(-Math.PI / 2); this.markMat = new THREE.MeshBasicMaterial({ color: '#ff5a3c', transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    this.flashes = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.visible = false; m.userData = { t: 0, size: 1 }; this.scene.add(m); return m; });
    this.snowGeo = new THREE.IcosahedronGeometry(1, 4); const sp = this.snowGeo.attributes.position; for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), k = 1 + 0.05 * Math.sin(x * 7 + y * 3) * Math.cos(z * 6 - y * 4); sp.setXYZ(i, x * k, y * k, z * k); } this.snowGeo.computeVertexNormals();
    this.snowMat = candy('#f4fbff', { roughness: 0.85, emissive: '#9fd8ff', emissiveIntensity: 0.15 });
  }

  setWorld(world) { // 换地图：重建补给点
    const scene = this.scene; this.world = world; for (const c of this.crates) { scene.remove(c.g); c.g.traverse((o) => { o.geometry?.dispose(); }); }
    this.crates = [...world.fishSpots, ...world.fwSpots].map((s) => {
      const g = new THREE.Group(); g.position.set(s.x, s.y + 1.35, s.z); scene.add(g);
      const f = s.fw ? makeRocket() : makeFish(); f.scale.setScalar(s.fw ? 1 : 0.8); f.position.y = s.fw ? -0.75 : -0.95; const h = new THREE.Group(); h.rotation.z = 0.5; h.add(f); g.add(h);
      const b = new THREE.Mesh(new THREE.SphereGeometry(1.2, 28, 20), new THREE.MeshPhysicalMaterial({ color: s.fw ? '#c9a5ff' : '#fff3b8', transparent: true, opacity: 0.34, roughness: 0.03, depthWrite: false })); g.add(b);
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.2, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: s.fw ? '#9b5cff' : '#ffc93c', transparent: true, opacity: 0.8, depthWrite: false })); halo.position.y = -1.31; g.add(halo);
      return { ...s, g, h, halo, t: 0, on: true, islet: s.y > 2.5 };
    });
  }

  setup(roster, playerIdx, look) {
    for (const f of new Set([...this.fighters, ...this.fighters.map((x) => x.puppet).filter(Boolean)])) { this.scene.remove(f.model.root); f.model.root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } } }); }
    this.balls.forEach((b) => this.scene.remove(b.m)); this.balls = []; this.bombs.forEach((b) => this.scene.remove(b.m, b.mark)); this.bombs = [];
    this.rockets.forEach((r) => { this.scene.remove(r.m); this.scene.remove(r.rope); }); this.rockets = []; if (!this.keepShow) this.show.clear();
    this.fighters = roster.map((s, i) => new Fighter(this, s, i === playerIdx, i === playerIdx ? look : null));
    this.player = this.fighters[playerIdx];
    for (const f of [...this.fighters]) if (f.skin.special === 'puppet') { f.puppet = new Fighter(this, woodSkin(f.skin), false, { skin: 'none', weapon: f.look.weapon, props: [] }); f.puppet.owner = f; f.puppet.alive = false; f.puppet.model.root.visible = false; }
    this.thrown.forEach((t) => this.scene.remove(t.m)); this.thrown = [];
    this.bullets.forEach((b) => (b.on = false)); this.splats.forEach((s) => (s.life = 0)); this.crates.forEach((c) => (c.t = 0));
    this.time = CFG.time;
    const order = [this.player, ...this.fighters.filter((f) => f !== this.player)];
    order.forEach((f, i) => { const [x, z] = this.world.spawns[i % this.world.spawns.length]; f.reset(V(x, 0, z), Math.atan2(-x, -z)); });
  }
  addTargets(list) { // 训练场靶子：复用角色的受击逻辑，移动由 path 决定
    for (const s of list) { const f = new Fighter(this, { id: 'target', style: 'target', name: s.name, body: '#ff5a5f', accent: '#ffd23f' }, false, null, new TargetModel(s.kind)); f.reset(V(...s.path(0)), 0); f.inv = 0; f.tg = { ...s, t: 0 }; this.fighters.push(f); }
  }
  stepTarget(f, dt) {
    const g = f.tg; for (const k of ['stun', 'frozen', 'fear', 'tied', 'lastHitT']) f[k] = Math.max(0, f[k] - dt); f.hurtT += dt;
    if (!f.alive) { if ((f.respawnT -= dt) <= 0) { f.alive = true; f.hp = CFG.hp; f.atk = 1; f.stun = 0; this.burst(f.pos, '#fff', 6, 3, 0.18, 1); } } else if (f.hurtT > 4) { f.hp = CFG.hp; f.atk = 1; }
    if (f.alive && !(f.frozen || f.fear || f.tied || f.stun)) g.t += dt;
    const p = g.path(g.t), x = f.pos.x, z = f.pos.z; f.pos.set(p[0], p[1] + (f.tied > 0 ? Math.sin(Math.min(1, (CFG.fwTie - f.tied) / 0.5) * Math.PI / 2) * 2.4 : 0), p[2]); f.vel.set((p[0] - x) / dt, 0, (p[2] - z) / dt); if (f.vel.length() > 20) f.vel.set(0, 0, 0);
    f.yaw = g.kind === 'egg' ? 0 : Math.atan2(this.player.pos.x - f.pos.x, this.player.pos.z - f.pos.z); f.grounded = true;
  }
  ranking() { return this.fighters.filter((f) => !f.owner).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths); }
  vol(p) { return clamp(1.15 - p.distanceTo(this.listener) / 34, 0, 1); }
  snd(n, p) { sfx.play(n, this.vol(p)); }

  // ---------- 特效 ----------
  burst(p, color, n, sp = 5, size = 0.16, up = 3) {
    for (let i = 0; i < n; i++) {
      const o = this.parts[this.pi = (this.pi + 1) % this.NP]; const a = rand(Math.PI * 2), y = rand(-0.4, 1), k = Math.sqrt(1 - y * y * 0.8) * sp * rand(0.4, 1);
      o.p.copy(p); o.v.set(Math.cos(a) * k, y * sp * 0.7 + up, Math.sin(a) * k); o.max = o.life = rand(0.35, 0.8); o.s = size * rand(0.5, 1.2);
      this.pMesh.setColorAt(this.pi, this.col.set(Array.isArray(color) ? pick(color) : color)); this.pMesh.instanceColor.needsUpdate = true;
    }
  }
  splat(p, y, color, s = 1) {
    const o = this.splats[this.si = (this.si + 1) % this.NS]; o.p.set(p.x, y + 0.02 + this.si * 0.0001, p.z); o.life = 9; o.s = s * rand(0.8, 1.4); o.a = rand(6.3); o.age = 0;
    this.sMesh.setColorAt(this.si, this.col.set(color)); this.sMesh.instanceColor.needsUpdate = true;
  }
  ring(p, size, color = '#fff') { const r = this.rings.find((m) => !m.visible) || this.rings[0]; r.visible = true; r.userData = { t: 0, size }; r.material.color.set(color); r.position.copy(p); }

  flash(p, size, color) { const m = this.flashes.find((x) => !x.visible) || this.flashes[0]; m.visible = true; m.userData = { t: 0, size }; m.material.color.set(color); m.position.copy(p); }

  // ---------- 伤害 ----------
  hit(t, from, dmg, kx, ky, kz, stun, kind) {
    if (!t.alive || t.inv > 0 || !this.running || (from && from !== t && ally(from, t))) return false;
    if (from && kind !== 'firework') { if (!boss(from).isPlayer) dmg *= kind === 'snow' || kind === 'bomb' || kind === 'fear' ? Math.min(1, this.diff.dmg) : this.diff.dmg; dmg *= from.atk; } // 难度系数 × 被雪球削弱后的攻击力
    t.hp -= dmg; t.hurtT = 0; t.model.flash = 0.7;
    if (from && from !== t) { t.lastHit = from; t.lastHitT = 6; }
    if (stun) {
      if (t.fish && kind !== 'bullet' && kind !== 'bar') t.fish = Math.max(1, t.fish - 1);
      t.stun = Math.max(t.stun, stun); t.rollT = 0; t.slam = false; t.swingT = -1; t.vel.set(kx, ky, kz); t.grounded = false; t.model.kick(-7); t.air = 0;
    } else { t.vel.x += kx; t.vel.z += kz; t.model.kick(-1.5); }
    this.hooks.damage(t, boss(from), Math.round(dmg), kind);
    if (from && from !== t && from.fw > 0 && kind !== 'firework') this.launchFirework(from, t); // 拿着烟花打中人：点燃并拴住对方
    if (!t.alive) return true;
    if (t.hp <= 0) this.ko(t, from || (t.lastHitT > 0 ? t.lastHit : null), kind);
    return true;
  }
  ko(t, by, kind) {
    if (!t.alive) return; by = boss(by);
    if (t.owner) { this.dropPuppet(t, true); return; }
    if (t.tg) { t.alive = false; t.hp = 0; t.respawnT = 1.5; t.frozen = t.fear = t.tied = t.stun = 0; if (by) by.kills++; this.burst(t.center(), ['#ff5a5f', '#ffd23f', '#fff'], 22, 8, 0.2); this.snd('ko', t.pos); this.hooks.ko(t, by, kind); return; }
    if (t.fw > 0) this.launchFirework(t, null);
    t.alive = false; t.hp = 0; t.tied = 0; t.deaths++; t.respawnT = CFG.respawn; t.dying = kind === 'fall' ? 0.01 : 0.75; t.fish = 0; t.rollT = 0; t.slam = false; t.frozen = t.fear = t.healT = 0;
    if (kind !== 'fall') { t.vel.y = Math.max(t.vel.y, 11); }
    if (by && by !== t) {
      by.kills++; if (by.isPlayer) sfx.play('kill');
      if (by.look.props.includes('confetti')) { const p = t.center(); for (const u of [7, 11]) this.burst(p, ['#ff5a7a', '#ffd23f', '#5ad0ff', '#7dff9a', '#c79bff'], 34, 8, 0.17, u); this.ring(p, 3, '#ffe14d'); }
    }
    this.snd('ko', t.pos); this.hooks.ko(t, by, kind);
  }

  // ---------- 技能 ----------
  fire(f) {
    if (f.fireCd > 0 || f.reloadT > 0 || f.cc || f.rolling || f.slam) return;
    f.aimT = 0.55;
    const o = this.muzzle(f), d = f.ctl.aim.clone().sub(o); if (d.lengthSq() < 0.5) d.copy(f.forward()); d.normalize();
    const w = f.w;
    for (let k = 0; k < w.pellets; k++) {
    const sp = w.spread, e = d.clone(); e.x += rand(-sp, sp); e.y += rand(-sp, sp); e.z += rand(-sp, sp);
    const b = this.bullets[this.bi = (this.bi + 1) % this.NB]; b.on = true; b.p.copy(o); b.v.copy(e).normalize().multiplyScalar(w.speed); b.life = w.life; b.by = f; b.w = w; b.c = w.color === 'rainbow' ? `hsl(${Math.round(this.world.t * 420) % 360},100%,62%)` : w.color || (f.skin.id === 'nono' ? '#ffb21e' : f.skin.accent);
    this.bMesh.setColorAt(this.bi, this.col.set(b.c)); this.bMesh.instanceColor.needsUpdate = true;
    }
    if (f.isPlayer) this.hooks.shot?.(w.pellets);
    f.fireCd += w.gap; f.model.recoil = 1; this.snd('shoot', f.pos);
    if (--f.ammo <= 0) f.reloadT = CFG.reload;
  }
  muzzle(f) { const s = Math.sin(f.yaw), c = Math.cos(f.yaw); return V(f.pos.x - c * 0.6 + s * 0.75, f.pos.y + 0.98, f.pos.z + s * 0.6 + c * 0.75); }
  takeOff(f) {
    if (f.flyT > 0) { f.jumpBuf = 0; if (f.pos.y < CFG.flyMaxY - 1.5) f.vel.y = Math.max(f.vel.y, 5); return; }
    // 快落地时按跳跃是想接着跳，不消耗飞行次数
    if (f.flyN <= 0 || (f.vel.y < 0 && f.pos.y - this.world.ground(f.pos.x, f.pos.z, f.pos.y) < 0.9)) return;
    f.jumpBuf = 0; f.air = 0; f.flyT = CFG.flyTime; if (!this.training) f.flyN--; f.vel.y = 10; f.model.kick(6); this.snd('fly', f.pos);
    this.burst(f.center(), ['#ffffff', '#ffe9a8', '#ffc4e0'], 26, 6, 0.2, 2); this.ring(f.pos.clone().add(V(0, 0.3, 0)), 2.6, '#fff2b8');
    this.hooks.notice(f, this.training ? '展翅起飞！训练场不限次数' : f.flyN ? `展翅起飞！还能再飞 <b>${f.flyN}</b> 次` : '展翅起飞！这是本局<b>最后一次</b>');
  }
  startRoll(f) {
    if (f.cc || f.rolling || f.slam || f.swingT >= 0) return;
    if (!f.grounded && f.coyote <= 0) { // 空中 → 泰山压顶
      if (f.pos.y - this.world.ground(f.pos.x, f.pos.z, f.pos.y) < 0.9) return;
      f.slam = true; f.vel.set(f.vel.x * 0.25, 5, f.vel.z * 0.25); f.slamT = 0.16; this.snd('swing', f.pos); return;
    }
    if (f.rollCd > 0) return;
    const m = Math.hypot(f.ctl.mx, f.ctl.mz); f.rollDir = m > 0.1 ? V(f.ctl.mx / m, 0, f.ctl.mz / m) : f.forward();
    f.rollT = CFG.rollTime; f.rollCd = CFG.rollCd; f.rollHits.clear(); f.yaw = Math.atan2(f.rollDir.x, f.rollDir.z); f.model.kick(-4); this.snd('roll', f.pos);
    this.burst(f.pos, '#ffffff', 7, 3, 0.22, 1);
  }
  swing(f) { if (f.swingT >= 0 || f.cc || f.rolling || f.slam) return; f.swingT = 0; f.swung = false; f.aimT = 0.5; this.snd('swing', f.pos); }
  fishHit(f) {
    f.swung = true; const fw = f.forward(); let n = 0;
    for (const t of this.fighters) {
      if (t === f || !t.alive) continue;
      const dx = t.pos.x - f.pos.x, dz = t.pos.z - f.pos.z, l = Math.hypot(dx, dz) || 0.01;
      if (l < CFG.fishRange && Math.abs(t.pos.y - f.pos.y) < 1.9 && (dx * fw.x + dz * fw.z) / l > 0.1) {
        if (this.hit(t, f, CFG.fishDmg, dx / l * 17, 9.5, dz / l * 17, 1.15, 'fish')) { n++; this.fishFx(t.center(), f); }
      }
    }
    if (n) { f.fish--; this.hooks.shake(f, 0.35); }
    this.burst(f.pos.clone().addScaledVector(fw, 2).add(V(0, 1, 0)), '#ffffff', 5, 4, 0.1);
  }
  fishFx(p, by) { this.snd('fish', p); this.burst(p, ['#fff', '#cfe9f2', '#ffe08a'], 20, 9, 0.17); this.ring(p, 2.6, '#fff2a8'); this.hooks.word(p, pick(['咸鱼拍飞!', '啪叽!', '咸到你了!', '翻身咸鱼!']), by); }
  throwFish(f) {
    if (!f.fish || f.cc || f.rolling || f.slam || f.swingT >= 0) return;
    f.fish = 0; f.aimT = 0.4; const m = new THREE.Group(), k = makeFish(); k.position.y = -1.1; m.add(k); this.scene.add(m);
    const o = this.muzzle(f).add(V(0, 0.3, 0)), d = f.ctl.aim.clone().sub(o).normalize();
    this.thrown.push({ m, p: o, v: d.multiplyScalar(27).add(V(0, 2.2, 0)), life: 2, by: f }); this.snd('swing', f.pos); f.model.kick(3);
  }

  // ---------- 回血 / 专属技能 ----------
  heal(f) {
    if (f.healT > 0 || f.cc) return; if (f.hp >= CFG.hp) { this.hooks.notice(f, '血量已满'); return; }
    f.healT = CFG.healDelay + CFG.healTime; this.snd('pickup', f.pos);
  }
  special(f) {
    if (!f.skin.special || f.specCd > 0 || f.cc || f.rolling || f.slam || f.swingT >= 0) return;
    if (f.skin.special === 'snow') {
      const d = V(f.ctl.aim.x - f.pos.x, 0, f.ctl.aim.z - f.pos.z); if (d.lengthSq() < 0.1) d.copy(f.forward()); d.normalize();
      const m = mesh(this.snowGeo, this.snowMat); this.scene.add(m); f.specCd = CFG.snowCd; f.aimT = 0.5; f.model.kick(4);
      this.balls.push({ m, p: f.pos.clone().addScaledVector(d, 1.4), d, vy: 0, vis: f.pos.y, life: 3, r: CFG.snowR0, by: f, trail: 0 }); this.snd('roll', f.pos);
    } else if (f.skin.special === 'bomb') this.throwBomb(f);
    else if (f.skin.special === 'puppet') this.summon(f);
    else {
      f.specCd = CFG.fearCd; f.model.kick(7); this.snd('fear', f.pos); const o = f.pos.clone().add(V(0, 0.3, 0));
      this.ring(o, CFG.fearR, '#9b5cff'); this.ring(o, CFG.fearR * 0.6, '#d9b8ff'); this.burst(f.center(), ['#9b5cff', '#5b2fa8', '#d9b8ff'], 34, 12, 0.24, 1); this.hooks.word(f.center(), '恐惧!', f); this.hooks.shake(f, 0.3);
      for (const t of this.fighters) if (t !== f && Math.hypot(t.pos.x - f.pos.x, t.pos.z - f.pos.z) < CFG.fearR && Math.abs(t.pos.y - f.pos.y) < 3.5 && this.hit(t, f, CFG.fearDmg * CFG.hp / 100, 0, 0, 0, 0, 'fear')) { this.control(t, f, 'fear'); this.burst(t.center(), ['#9b5cff', '#2b1650', '#d9b8ff'], 16, 7, 0.24, 3); }
    }
  }
  // 木偶替身：站到主人身边，3 秒内自动攻击最近的敌人
  summon(f) {
    const w = this.world, d = f.puppet, fw = f.forward(), r = V(-fw.z, 0, fw.x); if (this.fighters.includes(d)) this.dropPuppet(d);
    let at = null; for (const [x, z] of [[1.7, 0.3], [-1.7, 0.3], [0, 1.8], [0, -1.8]]) {
      const p = f.pos.clone().addScaledVector(r, x).addScaledVector(fw, z), g = w.ground(p.x, p.z, f.pos.y + 0.6); if (Math.abs(g - f.pos.y) > 1.2 && f.grounded) continue; p.y = Math.max(g, f.grounded ? g : f.pos.y);
      if (!w.solid(p.x, p.y + 0.9, p.z, 0.6)) { at = p; break; }
    }
    d.reset(at || f.pos.clone().addScaledVector(r, 0.4), f.yaw); Object.assign(d, { inv: 0, hp: f.hp, atk: f.atk, life: CFG.puppetLife, gone: false }); d.model.iced = false; d.model.kick(9);
    const a = d.ai; a.target = null; a.t = 0; a.seeT = 0; a.burst = CFG.puppetLife; a.skill = 1.2; this.fighters = [...this.fighters.filter((x) => x !== d), d];
    f.specCd = CFG.puppetCd; f.model.kick(5); this.snd('launch', f.pos); const c = d.center(); this.ring(c, 2.4, '#ffd9a0'); this.ring(c, 1.5, '#ff8fb8'); this.burst(c, ['#d9a566', '#f3d9ae', '#ff8fb8', '#fff'], 34, 7, 0.22); this.hooks.word(c, '木偶替身!', f);
  }
  dropPuppet(d, broken) {
    if (!d.alive) return; d.alive = false; d.gone = true; d.model.root.visible = false; const c = d.center();
    this.burst(c, ['#d9a566', '#b5743a', '#f3d9ae'], broken ? 40 : 24, broken ? 10 : 5, 0.26, 4); this.ring(c, 1.8, '#f3d9ae'); this.snd(broken ? 'bonk' : 'pickup', d.pos);
  }
  // 炸弹：抛向准星所指的落点，落地或碰到敌人就爆
  throwBomb(f) {
    const w = this.world, d = V(f.ctl.aim.x - f.pos.x, 0, f.ctl.aim.z - f.pos.z); if (d.lengthSq() < 0.1) d.copy(f.forward());
    const far = clamp(d.length(), CFG.bombMin, CFG.bombMax); d.normalize(); const to = f.pos.clone().addScaledVector(d, far);
    const gy = w.ground(to.x, to.z, Math.max(f.pos.y, f.ctl.aim.y) + 1.5); to.y = gy > -10 ? gy : f.pos.y;
    const m = this.bombProto.clone(), p = f.pos.clone().add(V(0, 2.75, 0)), T = 0.5 + far / 26, v = V((to.x - p.x) / T, (to.y + 0.9 - p.y) / T + CFG.gravity * T / 2, (to.z - p.z) / T); m.position.copy(p); m.scale.setScalar(CFG.bombSize); this.scene.add(m);
    const mark = new THREE.Mesh(this.markGeo, this.markMat); mark.position.copy(to); mark.position.y += 0.08; this.scene.add(mark);
    this.bombs.push({ m, mark, p, v, by: f, life: 4, t: 0 }); f.specCd = CFG.bombCd; f.aimT = 0.5; f.model.kick(5); this.snd('swing', f.pos); this.hooks.word(f.center(), '看炸弹!', f);
  }
  updateBombs(dt) {
    const w = this.world;
    this.bombs = this.bombs.filter((b) => {
      b.life -= dt; b.t += dt; let dead = b.life <= 0; const n = Math.max(1, Math.ceil(b.v.length() * dt / 0.3)), h = dt / n;
      for (let k = 0; k < n && !dead; k++) {
        const oy = b.p.y; b.v.y -= CFG.gravity * h; b.p.addScaledVector(b.v, h); const g = w.ground(b.p.x, b.p.z, Math.max(oy, b.p.y) + 0.3);
        if (b.p.y - 0.9 <= g) { b.p.y = g + 0.9; dead = true; } else if (w.solid(b.p.x, b.p.y, b.p.z) || b.p.y < -13) dead = true;
        for (const t of this.fighters) if (!dead && !ally(t, b.by) && t.alive && t.inv <= 0 && t.center().distanceTo(b.p) < 1.65) dead = true;
      }
      b.m.position.copy(b.p); b.m.rotation.x += dt * 7; b.m.rotation.z += dt * 4; b.mark.scale.setScalar(1 - 0.05 * Math.abs(Math.sin(b.t * 12))); this.burst(b.p, ['#ffd23f', '#ff7b3b'], 1, 1.5, 0.16, 1);
      if (dead) { this.scene.remove(b.m, b.mark); if (b.p.y > -13) this.explode(b.p, b.by); } return !dead;
    });
  }
  explode(p, by) {
    this.flash(p, CFG.bombR, '#ff9a3c'); this.flash(p, CFG.bombR * 0.55, '#fff3c0'); this.ring(p, CFG.bombR, '#ff7b3b'); this.ring(p, CFG.bombR * 0.65, '#ffe14d'); this.snd('boom', p);
    this.burst(p, ['#ff7b3b', '#ffd23f', '#fff2b0', '#ff4d4d'], 95, 19, 0.54, 6); this.burst(p, ['#4a4a5c', '#7a7a8c'], 34, 10, 0.78, 7);
    const w = this.world, s = w.solid(p.x, p.y - 1.05, p.z); if (s && !s.slope) this.splat(p, w.ground(p.x, p.z, p.y + 0.3), '#5a4a55', 5);
    const pl = this.fighters.find((f) => f.isPlayer), far = pl ? pl.pos.distanceTo(p) : 99; if (far < 24) this.hooks.shake(pl, 0.75 * (1 - far / 30));
    this.hooks.word(p.clone(), '轰!!', by);
    for (const t of this.fighters) if (t !== by && t.alive && t.center().distanceTo(p) < CFG.bombR) {
      const dx = t.pos.x - p.x, dz = t.pos.z - p.z, l = Math.hypot(dx, dz) || 1; this.hit(t, by, CFG.bombDmg * CFG.hp / 100, dx / l * 9, 9, dz / l * 9, 0.6, 'bomb');
    }
  }
  // 雪球爆开：冰冻周围其他敌人
  snowBurst(b, hit) {
    const p = b.p.clone(); p.y += 0.4; let n = 0; this.flash(p, CFG.snowBlast, '#7fd0ff'); this.ring(p, CFG.snowBlast, '#9fe2ff'); this.ring(p, CFG.snowBlast * 0.6, '#ffffff');
    this.burst(p, ['#fff', '#cfeeff', '#9fe2ff', '#6fc8ff'], 90, 16, 0.4, 5); this.hooks.shake(b.by, 0.45);
    for (const t of this.fighters) if (!ally(t, b.by) && t !== hit && t.alive && t.inv <= 0 && Math.hypot(t.pos.x - p.x, t.pos.z - p.z) < CFG.snowBlast && Math.abs(t.pos.y - p.y) < 3.5) { this.control(t, b.by, 'frozen'); this.hooks.word(t.center(), '冻住!', b.by); n++; }
    return n;
  }
  // ---------- 烟花 ----------
  launchFirework(f, victim) {
    f.fw = 0; const o = victim || f, m = makeRocket(); m.scale.setScalar(1.25); this.scene.add(m);
    const rope = mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 8), candy('#d9a95c')); rope.visible = false; this.scene.add(rope);
    const p = o.pos.clone().add(V(0, 2.3, 0)); this.rockets.push({ m, rope, p, from: p.clone(), t: 0, victim, by: f, aim: null }); this.snd('launch', p); this.burst(p, ['#ffd23f', '#ff7b3b', '#fff'], 14, 5, 0.14);
    if (victim) {
      this.control(victim, f, 'tied'); victim.tied = CFG.fwTie; victim.stun = 0; victim.vel.set(0, 0, 0); this.hooks.word(victim.center(), '拴住啦!', f);
      this.hit(victim, f, CFG.fwDmg * CFG.hp / 100, 0, 0, 0, 0, 'firework');
    } else this.hooks.notice(f, '烟花升空！');
  }
  updateRockets(dt) {
    this.rockets = this.rockets.filter((r) => {
      r.t += dt; const v = r.victim, held = v && v.alive && v.tied > 0;
      if (r.t < CFG.fwTie) { // 先把人拽离地面
        const k = r.t / CFG.fwTie; if (held) { r.p.set(v.pos.x, v.pos.y + 3.1 + k * 0.8, v.pos.z); } else r.p.y += dt * (4 + 10 * k); r.m.position.copy(r.p); r.m.rotation.z = Math.sin(r.t * 22) * 0.07;
      } else { // 绳子松开，飞向夜空
        if (!r.aim) { r.aim = this.hooks.skySpot(r.p, r.by.isPlayer || !!v?.isPlayer); r.from.copy(r.p); r.m.rotation.set(0, 0, 0); }
        const k = Math.min(1, (r.t - CFG.fwTie) / 0.95), e = k * k * (3 - 2 * k), old = r.p.clone(); r.p.lerpVectors(r.from, r.aim.center, e); r.p.y += Math.sin(k * Math.PI) * 9;
        const d = r.p.clone().sub(old); if (d.lengthSq() > 1e-6) r.m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); r.m.position.copy(r.p); r.m.scale.setScalar(1.25 + k * 1.2);
        if (k >= 1) { this.show.launch(r.aim.center, r.aim.right); this.hooks.showStart(); this.scene.remove(r.m); this.scene.remove(r.rope); return false; }
      }
      r.rope.visible = !!held; if (held) { const a = v.center(), l = Math.max(0.1, r.p.y - a.y); r.rope.position.set(a.x, a.y + l / 2, a.z); r.rope.scale.y = l; }
      this.burst(r.p, ['#ffd23f', '#ff8a3b', '#fff2b0'], 2, 1.4, 0.17, -2); return true;
    });
  }

  weaken(t) { if (!t.alive) return; t.atk = Math.max(0.5, t.atk * (1 - CFG.snowWeaken)); this.hooks.weaken(t); }
  control(t, by, type) { // 冰冻 / 恐惧，固定 3 秒
    if (!t.alive || t.inv > 0 || !this.running || ally(t, by)) return;
    t[type] = CFG.ccTime; t.lastHit = by; t.lastHitT = 6; t.rollT = 0; t.slam = false; t.swingT = -1; t.jumpBuf = 0; t.vel.x = t.vel.z = 0; t.air = 0;
  }
  snowballs(dt) {
    const w = this.world;
    this.balls = this.balls.filter((b) => {
      b.life -= dt; b.r = Math.min(CFG.snowR1, b.r + dt * 1.35); let dead = b.life <= 0; const n = Math.ceil(CFG.snowSpeed * dt / 0.25), h = dt / n;
      for (let k = 0; k < n && !dead; k++) {
        b.vy -= CFG.gravity * h; const oy = b.p.y; b.p.addScaledVector(b.d, CFG.snowSpeed * h); b.p.y += b.vy * h;
        const g = w.ground(b.p.x, b.p.z, Math.max(oy, b.p.y) + 1.6); /* 巨型雪球能碾过矮掩体 */ if (b.p.y <= g || (b.vy <= 0 && b.p.y - g < 0.25)) { b.p.y = g; b.vy = 0; }
        const s = w.solid(b.p.x + b.d.x * 0.9, b.p.y + 2.1, b.p.z + b.d.z * 0.9); if ((s && !s.slope && s.bot < b.p.y + 1) || b.p.y < -13) dead = true;
        for (const t of this.fighters) if (!dead && !ally(t, b.by) && t.alive && t.inv <= 0 && Math.hypot(t.pos.x - b.p.x, t.pos.z - b.p.z) < b.r + 0.65 && t.pos.y < b.p.y + b.r * 2 && t.pos.y + 1.7 > b.p.y) {
          if (this.hit(t, b.by, CFG.snowDmg, 0, 0, 0, 0, 'snow')) { dead = true; this.weaken(t); this.control(t, b.by, 'frozen'); this.snd('freeze', t.pos); this.hooks.word(t.center(), '冻住!', b.by); this.snowBurst(b, t); }
        }
      }
      b.vis = damp(b.vis, b.p.y, 16, dt); b.m.position.set(b.p.x, b.vis + b.r * 0.96, b.p.z); b.m.scale.setScalar(b.r); b.m.rotateOnWorldAxis(this.tmp.set(b.d.z, 0, -b.d.x), CFG.snowSpeed * dt / b.r);
      if ((b.trail -= dt) <= 0) { b.trail = 0.06; this.burst(b.p, ['#fff', '#d8f3ff'], 3, 4, 0.36, 2); if (b.vy === 0 && w.solid(b.p.x, b.p.y - 0.1, b.p.z) && !w.solid(b.p.x, b.p.y - 0.1, b.p.z).slope) this.splat(b.p, b.p.y, '#ffffff', 2.4); }
      if (dead) { this.scene.remove(b.m); this.burst(b.m.position, ['#fff', '#cfeeff', '#9fe2ff'], 60, 13, 0.5); this.snd('splat', b.p); } return !dead;
    });
  }

  // ---------- 主循环 ----------
  update(dt) {
    if (this.running) {
      if (!this.training) this.time -= dt;
      for (const f of this.fighters) if (!f.isPlayer && !f.tg && f.alive) { if (f.owner && (f.life -= dt) <= 0) { this.dropPuppet(f); continue; } this.think(f, dt); }
      if (this.time <= 0) { this.time = 0; this.running = false; this.hooks.end(); }
    }
    const n = Math.max(1, Math.ceil(dt / 0.0112)), h = dt / n;
    for (let i = 0; i < n; i++) { for (const f of this.fighters) this.step(f, h); this.pairs(h); }
    for (const f of this.fighters) if (!f.gone) this.pose(f, dt);
    this.projectiles(dt); this.snowballs(dt); this.updateBombs(dt); this.updateRockets(dt); this.items(dt); this.fx(dt);
    if (this.fighters.some((f) => f.gone)) this.fighters = this.fighters.filter((f) => !f.gone);
  }

  step(f, dt) {
    if (f.gone) return; if (f.tg) return this.stepTarget(f, dt);
    const w = this.world, c = f.ctl, p = f.pos, v = f.vel;
    if (!f.alive) {
      f.respawnT -= dt;
      if (f.dying > 0) { f.dying -= dt; v.y -= CFG.gravity * dt; p.addScaledVector(v, dt); if (f.dying <= 0) { this.burst(f.center(), [f.skin.body, f.skin.accent, '#fff'], 26, 8, 0.24); this.ring(f.center(), 2, f.skin.body); f.model.root.visible = false; } }
      if (f.respawnT <= 0 && this.running) {
        const s = [...w.spawns].sort((a, b) => Math.abs(this.crowd(a) - 17) - Math.abs(this.crowd(b) - 17))[(Math.random() * 2) | 0];
        f.reset(V(s[0], 5, s[1]), Math.atan2(-s[0], -s[1])); f.grounded = false; this.snd('jump', f.pos); this.hooks.respawn(f);
      }
      return;
    }
    for (const k of ['stun', 'rollCd', 'inv', 'air', 'aimT', 'lastHitT', 'barCd', 'jumpBuf', 'coyote', 'frozen', 'fear', 'tied', 'specCd']) f[k] = Math.max(0, f[k] - dt);
    f.hurtT += dt; f.fireCd = Math.max(-0.02, f.fireCd - dt); // 保留零头，保证不同帧率下射速一致
    if (f.fw > 0 && this.running && (f.fw -= dt) <= 0) this.launchFirework(f, null);
    if (f.healT > 0) { // 前 3s 等待，之后 5s 持续回血
      const before = Math.min(f.healT, CFG.healTime); f.healT = Math.max(0, f.healT - dt); const used = before - Math.min(f.healT, CFG.healTime);
      if (used > 0) { f.hp = Math.min(CFG.hp, f.hp + used * CFG.healAmount / CFG.healTime); if (Math.random() < dt * 14) this.burst(f.center().add(V(rand(-0.7, 0.7), rand(-0.6, 0.4), rand(-0.7, 0.7))), ['#7df08a', '#d5ffd0'], 1, 0.8, 0.15, 4); }
    }
    if (f.reloadT > 0 && (f.reloadT -= dt) <= 0) f.ammo = f.w.mag;
    const live = this.running;
    if (live && !f.cc) {
      if (c.jump) f.jumpBuf = 0.12;
      if (c.roll) this.startRoll(f);
      if (c.heal) this.heal(f);
      if (c.special) this.special(f);
      if (c.item) this.throwFish(f);
      if (c.fire) f.fish ? this.swing(f) : this.fire(f);
      if (c.reload && f.ammo < f.w.mag && !f.reloadT) f.reloadT = CFG.reload;
    }
    c.jump = c.roll = c.item = c.reload = c.heal = c.special = false;
    if (f.swingT >= 0) { f.swingT += dt / 0.36; if (!f.swung && f.swingT > 0.45) this.fishHit(f); if (f.swingT >= 1) f.swingT = -1; }

    // 水平运动
    const mx = live ? c.mx : 0, mz = live ? c.mz : 0;
    if (f.rolling) {
      f.rollT -= dt; const m = Math.hypot(mx, mz);
      if (m > 0.1) { f.rollDir.x = damp(f.rollDir.x, mx / m, 2.5, dt); f.rollDir.z = damp(f.rollDir.z, mz / m, 2.5, dt); f.rollDir.normalize(); }
      const s = CFG.rollSpeed * (0.62 + 0.38 * clamp(f.rollT / CFG.rollTime * 1.6, 0, 1)); v.x = f.rollDir.x * s; v.z = f.rollDir.z * s; f.yaw = Math.atan2(v.x, v.z);
      if (Math.random() < dt * 30) this.burst(p, '#fff', 1, 1.5, 0.2, 1);
    } else if (f.cc) { const k = Math.exp(-(f.stun > 0 ? (f.grounded ? 4 : 0.7) : f.grounded ? 9 : 2) * dt); v.x *= k; v.z *= k; }
    else if (f.air <= 0) {
      const sp = CFG.speed * (f.fish ? 0.95 : 1), a = (f.grounded ? 75 : f.flyT > 0 ? 45 : 30) * dt, dx = mx * sp - v.x, dz = mz * sp - v.z, l = Math.hypot(dx, dz);
      if (l > 1e-4) { const k = Math.min(1, a / l); v.x += dx * k; v.z += dz * k; }
    }
    // 朝向
    if (!f.rolling && !f.cc) {
      let ty = null; if (f.aimT > 0 || (c.fire && live)) ty = Math.atan2(c.aim.x - p.x, c.aim.z - p.z); else if (Math.hypot(mx, mz) > 0.1) ty = Math.atan2(mx, mz);
      if (ty !== null) f.yaw += angDiff(ty, f.yaw) * (1 - Math.exp(-(f.aimT > 0 ? 28 : 13) * dt));
    }
    // 竖直运动
    if (f.jumpBuf > 0 && f.coyote > 0 && !f.cc && !f.rolling) { v.y = CFG.jump; f.grounded = false; f.jumpBuf = f.coyote = 0; f.model.kick(5); this.snd('jump', p); this.burst(p, '#fff', 4, 2.5, 0.16, 0.5); }
    if (f.flyT > 0) f.flyT = Math.max(0, f.flyT - dt);
    if (f.jumpBuf > 0 && f.wings && !f.grounded && f.coyote <= 0 && !f.cc && !f.rolling && !f.slam) this.takeOff(f);
    const flying = f.flyT > 0 && live && !f.cc && !f.slam;
    if (flying) { // 按住跳跃上升，松开缓缓滑翔
      v.y = damp(v.y, Math.min(c.up ? CFG.flyUp : -0.5, (CFG.flyMaxY - p.y) * 2), 4, dt);
      const r = Math.hypot(p.x, p.z), out = (p.x * v.x + p.z * v.z) / (r || 1); if (r > CFG.flyRange && out > 0) { v.x -= p.x / r * out; v.z -= p.z / r * out; }
    } else if (f.slam) { if (f.slamT > 0) { f.slamT -= dt; } else v.y = -30; } else if (f.tied > 0) { v.x = v.z = 0; v.y = 4.6; f.grounded = false; } else v.y -= CFG.gravity * dt;
    v.y = Math.max(v.y, -32);
    const py = p.y; p.addScaledVector(v, dt);
    if (w.push(p, v, CFG.radius, CFG.height) && f.rolling && f.rollT < CFG.rollTime - 0.12) { f.rollT = 0; f.model.kick(-5); this.snd('bonk', p); v.x *= 0.5; v.z *= 0.5; v.y = 3.5; f.grounded = false; }
    const g = w.ground(p.x, p.z, Math.max(p.y, py)), was = f.grounded;
    if (v.y <= 0 && (p.y <= g + 0.001 || (was && p.y - g < 0.3))) {
      const imp = -v.y; p.y = g; v.y = 0; f.grounded = true; f.coyote = 0.1;
      if (!was) {
        if (f.slam) this.slamLand(f); else if (imp > 5) { f.model.kick(-Math.min(6, imp * 0.35)); this.burst(p, '#fff', 4, 2.5, 0.16, 0.5); }
      }
      for (const pad of w.pads) if (Math.abs(p.y - pad.y) < 0.5 && Math.hypot(p.x - pad.x, p.z - pad.z) < pad.r + 0.15) {
        const [vx, vy, vz] = pad.vel(); const dir = Math.hypot(vx, vz) > 1;
        if (dir) { p.x = pad.x; p.z = pad.z; v.set(vx, vy, vz); f.air = pad.air; } else v.y = vy;
        f.grounded = false; f.coyote = 0; f.rollT = 0; pad.sq = 1; f.model.kick(8); this.snd('boing', p); this.burst(p, ['#fff', '#ffd75e'], 10, 4, 0.18);
      }
    } else f.grounded = false;
    // 旋转糖棍
    const by = w.bar.position.y; if (!f.barCd && p.y < by + 0.25 && p.y + 1.6 > by - 0.27) {
      const ax = Math.cos(w.barAng), az = -Math.sin(w.barAng), t = clamp(p.x * ax + p.z * az, -w.barLen, w.barLen), qx = p.x - ax * t, qz = p.z - az * t;
      if (Math.hypot(qx, qz) < 0.27 + CFG.radius * 0.85) {
        f.barCd = 0.8; const s = Math.sign(t) || 1; // 切向 = d(ax,az)/dθ
        const tx = -Math.sin(w.barAng) * s, tz = -Math.cos(w.barAng) * s, r = Math.hypot(p.x, p.z) || 1;
        this.hit(f, null, 8, tx * 12 + p.x / r * 5, 8, tz * 12 + p.z / r * 5, 0.7, 'bar'); this.snd('bonk', p); this.hooks.word(f.center(), '咚!', f);
      }
    }
    if (p.y < -13) { this.burst(p, '#fff', 14, 6, 0.4); this.ko(f, f.lastHitT > 0 ? f.lastHit : null, 'fall'); }
  }
  crowd(s) { let d = 99; for (const f of this.fighters) if (f.alive) d = Math.min(d, Math.hypot(f.pos.x - s[0], f.pos.z - s[1])); return d; }

  slamLand(f) {
    f.slam = false; f.model.kick(-9); this.snd('slam', f.pos); this.ring(f.pos.clone().add(V(0, 0.2, 0)), CFG.slamR, '#fff'); this.burst(f.pos, ['#fff', f.skin.body], 18, 8, 0.22, 2); this.hooks.shake(f, 0.4);
    for (const t of this.fighters) if (t !== f && t.alive) {
      const dx = t.pos.x - f.pos.x, dz = t.pos.z - f.pos.z, l = Math.hypot(dx, dz) || 0.01;
      if (l < CFG.slamR && Math.abs(t.pos.y - f.pos.y) < 1.5 && this.hit(t, f, CFG.slamDmg, dx / l * 9, 9, dz / l * 9, 0.9, 'slam')) this.hooks.word(t.center(), '压扁!', f);
    }
  }
  pairs() {
    const F = this.fighters;
    for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) {
      const a = F[i], b = F[j]; if ((a.tg && b.tg) || !a.alive || !b.alive || Math.abs(a.pos.y - b.pos.y) > 1.5) continue;
      let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, l = Math.hypot(dx, dz) || 0.01; const R = CFG.radius * 2 + (a.rolling || b.rolling ? 0.25 : 0);
      if (l >= R) continue; dx /= l; dz /= l; const o = (R - l) / 2; a.pos.x -= dx * o; a.pos.z -= dz * o; b.pos.x += dx * o; b.pos.z += dz * o;
      if (ally(a, b)) continue; const ar = a.rolling, br = b.rolling;
      if (ar && br) { for (const [s, t, k] of [[a, b, 1], [b, a, -1]]) this.hit(t, s, 8, dx * k * 13, 7, dz * k * 13, 0.6, 'roll'); this.bonk(a, b, '对撞!'); }
      else if (ar || br) {
        const s = ar ? a : b, t = ar ? b : a, k = ar ? 1 : -1; if (s.rollHits.has(t)) continue; s.rollHits.add(t);
        if (this.hit(t, s, CFG.rollDmg, dx * k * 8 + s.rollDir.x * 8, 7.5, dz * k * 8 + s.rollDir.z * 8, 0.9, 'roll')) { this.bonk(s, t, '滚滚撞!'); s.rollT = Math.min(s.rollT, 0.12); this.hooks.shake(s, 0.25); }
      }
    }
  }
  bonk(a, b, w) { const p = a.center().lerp(b.center(), 0.5); this.snd('bonk', p); this.burst(p, ['#fff', '#ffe14d', '#ff8fbb'], 16, 7, 0.16); this.ring(p, 1.8, '#ffe14d'); this.hooks.word(p, w, a); }

  pose(f, dt) {
    if (f.alive && (f.fxT -= dt) <= 0 && f.model.root.visible) { // 皮肤星光与彩虹尾迹，仅视觉
      f.fxT = 0.05; const fx = f.model.fx, moving = Math.hypot(f.vel.x, f.vel.z) > 3;
      if (fx) for (let i = moving ? 2 : 1; i--;) this.burst(f.center().add(V(rand(-0.8, 0.8), rand(-0.7, 0.8), rand(-0.8, 0.8))), fx.sparks, 1, 0.7, 0.1, 2.8);
      if (moving && this.running && f.look.props.includes('trail')) for (let i = 0; i < 3; i++) this.burst(f.pos.clone().add(V(rand(-0.25, 0.25), 0.25 + i * 0.35, rand(-0.25, 0.25))), `hsl(${Math.round(this.world.t * 260 + i * 60) % 360},100%,64%)`, 1, 0.3, 0.26, 2);
    }
    if (f.flyT > 0 && f.alive && !f.grounded && Math.random() < dt * 26) this.burst(f.center().add(V(rand(-1.3, 1.3), rand(-0.3, 0.7), rand(-1.3, 1.3))), ['#ffffff', '#ffe9a8', '#ffc4e0'], 1, 0.6, 0.13, 1); // 羽毛光点
    if (f.model.fx && f.alive && this.running && (f.trailT = (f.trailT || 0) - dt) <= 0 && f.grounded && Math.hypot(f.vel.x, f.vel.z) > 3) { f.trailT = 0.16; const k = f.model.fx; f.trailI = (f.trailI || 0) + 1; this.ring(f.pos.clone().add(V(0, 0.12, 0)), f.rolling ? 1.7 : 1, [k.a, k.b, k.c][f.trailI % 3]); } // 皮肤脚印光圈
    const m = f.model; m.root.position.copy(f.pos); m.root.rotation.y = f.yaw;
    const a = f.ctl.aim, d = Math.hypot(a.x - f.pos.x, a.z - f.pos.z), pit = clamp(Math.atan2(a.y - f.pos.y - 0.9, d), -0.9, 0.9);
    const fly = f.stun && !f.grounded;
    m.update(dt, { speed: Math.hypot(f.vel.x, f.vel.z) * (f.stun ? 0.2 : 1), grounded: f.grounded, rolling: f.rolling, slam: f.slam, stun: f.stun > 0, tumble: fly || !f.alive, aiming: f.aimT > 0, pitch: pit, hasFish: f.fish > 0 || f.swingT >= 0, swing: f.swingT, shield: f.inv > 0 && f.alive, cheer: f.cheer, frozen: f.frozen > 0, fear: f.fear > 0, tied: f.tied > 0, firework: f.fw > 0, fly: f.flyT > 0 && !f.grounded && !f.cc && !f.slam });
  }

  rings10(b, t) { // 弹道离靶心的垂直距离 → 5~10 环
    const r = V(t.pos.x - b.p.x, t.pos.y + 1.05 - b.p.y, t.pos.z - b.p.z), d = b.v.clone().normalize(); r.addScaledVector(d, -r.dot(d)); return clamp(10 - Math.floor(r.length() / 0.17), 5, 10);
  }
  projectiles(dt) {
    const w = this.world;
    this.bullets.forEach((b, i) => {
      if (b.on) {
        b.life -= dt; if (b.life <= 0) b.on = false;
        const n = Math.ceil(46 * dt / 0.35), h = dt / n;
        for (let k = 0; k < n && b.on; k++) {
          b.v.y -= 5 * h; b.p.addScaledVector(b.v, h);
          const s = w.solid(b.p.x, b.p.y, b.p.z);
          if (s) {
            b.on = false; this.burst(b.p, b.c, 5, 3, 0.1, 1.5); this.snd('splat', b.p);
            const g = w.ground(b.p.x, b.p.z, b.p.y + 0.3, 0); if (!s.slope && g > -1 && Math.abs(g - b.p.y) < 0.5) this.splat(b.p, g, b.c); break;
          }
          for (const t of this.fighters) {
            if (ally(t, b.by) || !t.alive) continue; const dy = b.p.y - t.pos.y;
            if (dy > -0.1 && dy < 1.95 && Math.hypot(b.p.x - t.pos.x, b.p.z - t.pos.z) < 0.88) {
              b.on = false; const l = Math.hypot(b.v.x, b.v.z) || 1; this.burst(b.p, b.c, 7, 4, 0.13); this.ringHit = t.tg && b.by.isPlayer ? this.rings10(b, t) : 0;
              if (this.hit(t, b.by, b.w.dmg, b.v.x / l * 0.44 * b.w.dmg, 0, b.v.z / l * 0.44 * b.w.dmg, 0, 'bullet')) { if (b.by.isPlayer) sfx.play('hit'); else this.snd('splat', b.p); const g = w.ground(t.pos.x, t.pos.z, t.pos.y); if (g > -1 && Math.random() < 0.4) this.splat(t.pos.clone().add(V(rand(-0.8, 0.8), 0, rand(-0.8, 0.8))), g, b.c, 0.8); }
              this.ringHit = 0; break;
            }
          }
        }
      }
      if (b.on) { this.q.setFromUnitVectors(this.tmp.set(0, 0, 1), this.sc.copy(b.v).normalize()); this.m4.compose(b.p, this.q, this.sc.set(...b.w.size)); } else this.m4.makeScale(0, 0, 0);
      this.bMesh.setMatrixAt(i, this.m4);
    });
    this.bMesh.instanceMatrix.needsUpdate = true;
    this.thrown = this.thrown.filter((o) => {
      o.life -= dt; let dead = o.life <= 0; const n = Math.ceil(30 * dt / 0.4);
      for (let k = 0; k < n && !dead; k++) {
        o.v.y -= 11 * dt / n; o.p.addScaledVector(o.v, dt / n);
        for (const t of this.fighters) if (!dead && !ally(t, o.by) && t.alive && o.p.distanceTo(t.center()) < 1.6) {
          const l = Math.hypot(o.v.x, o.v.z) || 1; dead = true;
          if (this.hit(t, o.by, CFG.fishThrow, o.v.x / l * 20, 11, o.v.z / l * 20, 1.3, 'fish')) { this.fishFx(o.p, o.by); this.hooks.shake(o.by, 0.3); }
        }
        if (!dead && this.world.solid(o.p.x, o.p.y, o.p.z)) { dead = true; this.snd('fish', o.p); this.burst(o.p, ['#fff', '#cfe9f2'], 16, 6, 0.16); }
      }
      o.m.position.copy(o.p); o.m.rotation.set(Math.PI / 2, 0, 0); o.m.rotation.z = -o.life * 18; if (dead) this.scene.remove(o.m); return !dead;
    });
  }

  items(dt) {
    for (const c of this.crates) {
      if (c.t > 0) c.t -= dt; c.on = c.t <= 0;
      const s = c.on ? 1 : 0, k = damp(c.g.scale.x, s, 8, dt); c.g.scale.setScalar(Math.max(0.001, k)); c.g.visible = k > 0.02;
      c.g.position.y = c.y + 1.35 + Math.sin(this.world.t * 2 + c.x) * 0.12; c.halo.position.y = c.y + 0.04 - c.g.position.y; c.h.rotation.y += dt * 1.6;
      if (!c.on || !this.running) continue;
      for (const f of this.fighters) if (f.alive && !f.owner && (c.fw ? !f.fw : !f.fish) && Math.hypot(f.pos.x - c.x, f.pos.z - c.z) < 1.7 && Math.abs(f.pos.y - c.y) < 2) {
        if (c.fw) f.fw = CFG.fwHold; else f.fish = CFG.fishUses; c.t = this.training ? 3 : (c.fw ? CFG.fwRespawn : 11) / (c.islet ? this.diff.islet : 1); c.on = false; this.snd('pickup', f.pos); this.burst(c.g.position, ['#fff3b8', '#fff', '#ffc93c'], 18, 5, 0.15); f.model.kick(4); this.hooks.pickup(f, c.fw); break;
      }
    }
  }

  fx(dt) {
    this.parts.forEach((o, i) => {
      if (o.life > 0) { o.life -= dt; o.v.y -= 14 * dt; o.p.addScaledVector(o.v, dt); const s = o.s * clamp(o.life / o.max * 1.6, 0, 1); this.m4.makeScale(s, s, s).setPosition(o.p); } else this.m4.makeScale(0, 0, 0);
      this.pMesh.setMatrixAt(i, this.m4);
    }); this.pMesh.instanceMatrix.needsUpdate = true;
    this.splats.forEach((o, i) => {
      if (o.life > 0) { o.life -= dt; o.age += dt; const s = o.s * Math.min(1, o.age * 9 + 0.3) * clamp(o.life, 0, 1); this.m4.makeRotationY(o.a).scale(this.sc.set(s, s, s)).setPosition(o.p); } else this.m4.makeScale(0, 0, 0);
      this.sMesh.setMatrixAt(i, this.m4);
    }); this.sMesh.instanceMatrix.needsUpdate = true;
    for (const r of this.rings) if (r.visible) { const u = r.userData; u.t += dt * 2.8; const e = 1 - (1 - u.t) ** 3; r.scale.setScalar(Math.max(0.01, u.size * e)); r.material.opacity = 0.9 * (1 - u.t); if (u.t >= 1) r.visible = false; }
    for (const m of this.flashes) if (m.visible) { const u = m.userData; u.t += dt * 3.2; m.scale.setScalar(u.size * (0.25 + 0.75 * (1 - (1 - Math.min(1, u.t)) ** 3))); m.material.opacity = 0.55 * Math.max(0, 1 - u.t) ** 1.4; if (u.t >= 1) m.visible = false; }
  }

  // ---------- 机器人 ----------
  think(f, dt) {
    const D = f.owner?.isPlayer ? PUPPET_AI : this.diff, a = f.ai, c = f.ctl, w = this.world, p = f.pos; a.t -= dt; a.dirT -= dt;
    c.fire = false;
    if (f.cc) return;
    if (f.hp < 55 && !f.healT && Math.random() < dt * 1.5) c.heal = true;
    if (a.t <= 0 || !a.target || !a.target.alive) {
      a.t = rand(0.8, 1.8); let best = null, bs = 1e9;
      for (const t of this.fighters) if (!ally(t, f) && t.alive) {
        const chasers = this.fighters.filter((o) => o !== f && !o.isPlayer && o.ai.target === t).length;
        const s = p.distanceTo(t.pos) + chasers * 7 + rand(5) + (t === f.lastHit && f.lastHitT > 0 ? -5 : 0) + Math.abs(t.pos.y - p.y) * 2; if (s < bs) { bs = s; best = t; }
      }
      a.target = best; a.err = rand(0.2, 1.1) / a.skill * D.err * (w.isNight ? 1.2 : 1); a.ang = rand(6.3); if (Math.random() < 0.5) a.strafe *= -1; a.range = rand(6, 11);
      a.fishGoal = this.crates.filter((k) => k.on && (k.fw ? !f.fw : !f.fish) && Math.abs(k.y - p.y) < 2).map((k) => [Math.hypot(k.x - p.x, k.z - p.z), k]).filter((k) => k[0] < 16).sort((x, y) => x[0] - y[0])[0]?.[1];
      if (Math.random() < 0.35 / D.aggr) a.fishGoal = null;
    }
    const t = a.target; let gx = 0, gz = 0;
    if (p.y > 2.5 && Math.hypot(p.x, p.z) > 52 && f.grounded) { // 在小岛上：坐弹射垫返回
      const pad = w.pads.filter((q) => q.y > 1).sort((x, y) => Math.hypot(x.x - p.x, x.z - p.z) - Math.hypot(y.x - p.x, y.z - p.z))[0]; gx = pad.x - p.x; gz = pad.z - p.z;
    } else if (a.fishGoal && a.fishGoal.on) { gx = a.fishGoal.x - p.x; gz = a.fishGoal.z - p.z; }
    if (t) {
      const dx = t.pos.x - p.x, dz = t.pos.z - p.z, d = Math.hypot(dx, dz) || 0.01, see = this.canSee(f, t, dt);
      const lead = d / CFG.bulletSpeed * 0.8, wob = this.world.t * 2.3 + a.ang;
      c.aim.set(t.pos.x + t.vel.x * lead + Math.cos(wob) * a.err, t.pos.y + 0.9 + Math.sin(wob * 1.3) * a.err * 0.4, t.pos.z + t.vel.z * lead + Math.sin(wob) * a.err);
      if (!gx && !gz) {
        if (f.fish) { gx = dx; gz = dz; }
        else { const k = !see || d > a.range + 2 ? 1 : d < a.range - 2.5 ? -0.7 : 0; gx = dx / d * k - dz / d * a.strafe * 0.8; gz = dz / d * k + dx / d * a.strafe * 0.8; }
      }
      if (f.skin.special && !f.specCd && see && t.inv <= 0 && !t.frozen && !t.fear) {
        if (f.skin.special === 'puppet' ? d < 15 && Math.random() < dt * 0.8 * D.aggr : f.skin.special === 'bomb' ? d > 5 && d < 17 && Math.random() < dt * 0.8 * D.aggr : f.skin.special === 'snow' ? d > 3 && d < 15 && Math.abs(t.pos.y - p.y) < 1 && Math.random() < dt * 0.9 * D.aggr : d < CFG.fearR - 1.5 && Math.random() < dt * 1.2 * D.aggr) c.special = true;
      }
      if (f.fish) { if (d < 2.7 && Math.abs(t.pos.y - p.y) < 1.6) c.fire = Math.random() < dt * 9 * D.aggr; else if (see && d > 5 && d < 13 && Math.random() < dt * 0.45 * D.aggr) c.item = true; }
      else if (see && d < 19 && t.inv <= 0) { a.burst = (a.burst ?? 0) - dt; if (a.burst < -rand(0.4, 1) / D.aggr) a.burst = rand(0.5, 1.2); c.fire = a.burst > 0; }
      if (see && d < 6.5 && d > 1.5 && f.grounded && !f.fish && !f.rollCd && Math.random() < dt * 1.3 * D.aggr && this.safe(p, dx / d, dz / d, 7)) { c.mx = dx / d; c.mz = dz / d; c.roll = true; return; }
      if (!f.grounded && !f.slam && d < 2.6 && p.y - t.pos.y > 1.2 && Math.random() < dt * 8) c.roll = true;
      if (d < 7 && f.grounded && Math.random() < dt * 0.4) c.jump = true;
    }
    const l = Math.hypot(gx, gz); if (l < 0.05) { c.mx = c.mz = 0; return; } gx /= l; gz /= l;
    // 绕障 + 避免掉落
    let ok = false;
    for (const r of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.7]) {
      const q = r * a.strafe, s = Math.sin(q), k = Math.cos(q), x = gx * k - gz * s, z = gx * s + gz * k; if (!this.safe(p, x, z, 2.2)) continue;
      const b = w.solid(p.x + x * 1.5, p.y + STEP_H, p.z + z * 1.5, 0.5);
      if (b && !b.slope) { if (r === 0 && b.top - p.y < 1.8 && f.grounded && Math.random() < 0.5) c.jump = true; else continue; }
      gx = x; gz = z; ok = true; break;
    }
    if (!ok && f.grounded) { const r = Math.hypot(p.x, p.z) || 1; gx = -p.x / r; gz = -p.z / r; }
    if (f.air > 0) return;
    c.mx = damp(c.mx, gx, 12, dt); c.mz = damp(c.mz, gz, 12, dt);
    // 跳过糖棍
    if (f.grounded && p.y > 1.2 && Math.hypot(p.x, p.z) < 9) { const an = Math.atan2(-p.z, p.x), rel = ((an - w.barAng) % Math.PI + Math.PI) % Math.PI; if (rel < 0.55 && Math.random() < 0.7) c.jump = true; }
  }
  canSee(f, t, dt) { const a = f.ai; a.seeT = (a.seeT ?? 0) - dt; if (a.seeT <= 0) { a.seeT = 0.18; a.see = this.world.clear(f.center(), t.center()); } return a.see; }
  safe(p, x, z, d) { for (const k of [0.5, 1]) if (this.world.ground(p.x + x * d * k, p.z + z * d * k, p.y + 1, 0) < p.y - 5) return false; return true; }
}
const STEP_H = 0.45;
