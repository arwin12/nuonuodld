// 入口：渲染、镜头、输入、界面
import * as THREE from 'three';
import { RoomEnvironment } from 'three/room-environment';
import { clamp, lerp, damp, angDiff, sfx, rand } from 'nono/kit';
import { World } from 'nono/world';
import { NightWorld } from 'nono/night';
import { RangeWorld } from 'nono/range';
import { createTraining } from 'nono/training';
import { DIFFS, MAPS, save, persist, loadout } from 'nono/store';
import { createShop, refreshCoins, coin } from 'nono/shop';
import { Game, CFG } from 'nono/game';
import { WISHES } from 'nono/fireworks';
import { FIXED, makeRoster, nameColor } from 'nono/models';

const $ = (id) => document.getElementById(id);
let touch = matchMedia('(pointer: coarse)').matches;
// 平板（短边 ≥ 600）：按钮和摇杆放大，按拇指能舒服够到的位置摆放
const layout = () => { document.body.classList.toggle('touch', touch); document.body.classList.toggle('tablet', touch && Math.min(innerWidth, innerHeight) >= 600); };
document.body.classList.toggle('hosted', /\.netlify\.app$/.test(location.hostname)); // 托管平台会在右下角加标识，按钮整体上移让开
layout();
addEventListener('pointerdown', (e) => { const now = e.pointerType !== 'mouse'; if (now !== touch) { touch = now; layout(); } }, true); // 二合一设备 / iPad 外接鼠标：用什么就切到什么操作
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
let ratio = Math.min(devicePixelRatio, touch ? (document.body.classList.contains('tablet') ? 1.75 : 1.5) : 2); renderer.setPixelRatio(ratio);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene(); scene.fog = new THREE.Fog('#d9e8ff', 120, 400);
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35;
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 600);
const hemi = new THREE.HemisphereLight('#e3efff', '#ffb3cc', 0.7); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff0d2', 3.0); sun.position.set(34, 40, 14); sun.castShadow = true;
sun.shadow.mapSize.set(touch ? 1024 : 2048, touch ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 5, far: 130 }); sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 4; scene.add(sun);

scene.add(sun.target);
// 阴影范围跟随玩家，并按阴影贴图像素对齐，避免移动时边缘抖动
const sunOff = sun.position.clone(), sunQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(sunOff, new THREE.Vector3(), new THREE.Vector3(0, 1, 0))), sunQi = sunQ.clone().invert();
function sunFollow(p) { const u = 72 / sun.shadow.mapSize.x, v = sun.target.position.set(p.x, 0, p.z).applyQuaternion(sunQi); v.x = Math.round(v.x / u) * u; v.y = Math.round(v.y / u) * u; v.applyQuaternion(sunQ); sun.position.copy(v).add(sunOff); }

const build = (id) => (id === 'train' ? new RangeWorld(scene) : id === 'night' ? new NightWorld(scene) : new World(scene));
let world = build(save.map), builtMap = save.map;
const newRoster = () => makeRoster(DIFFS[save.diff].enemies + 1);
let roster = newRoster(), tryOn = null; // tryOn: 商城试穿搭配，null 表示用已装备的
let partyT = 1.8; // 大厅下一场烟花的倒计时
let state = 'menu', sel = 0, cd = 0, camYaw = 0, camPitch = 0.22, shake = 0, camDist = 7, endT = 0;
const key = {}, fireSrc = { mouse: false, btn: false }, stick = { x: 0, y: 0, id: null };

// ---------- 界面 ----------
const labels = new Map(); let lastSong = -99, flash = 0;
const pop = (cls, text, p, life = 900) => {
  const v = p.clone().project(camera); if (v.z > 1) return;
  const e = document.createElement('div'); e.className = 'pop ' + cls; e.textContent = text;
  e.style.left = (v.x * 0.5 + 0.5) * innerWidth + rand(-18, 18) + 'px'; e.style.top = (0.5 - v.y * 0.5) * innerHeight + 'px';
  $('pops').append(e); setTimeout(() => e.remove(), life);
};
const toast = (html, cls = '') => { const t = $('toast'); t.innerHTML = html; t.className = 'show ' + cls; clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ''), 1700); };
const isPad = () => document.body.classList.contains('tablet');
const VERB = { bullet: '打败', roll: '滚飞', slam: '压扁', fish: '用咸鱼拍飞', bar: '击败', fall: '推下蛋糕', snow: '用雪球砸倒', bomb: '用炸弹炸飞', firework: '用烟花送走', fear: '吓晕' };
const SPEC = { snow: { name: '雪球', cd: CFG.snowCd, icon: '#i-snow' }, fear: { name: '恐惧', cd: CFG.fearCd, icon: '#i-fear' }, bomb: { name: '炸弹', cd: CFG.bombCd, icon: '#i-bomb' }, puppet: { name: '木偶', cd: CFG.puppetCd, icon: '#i-puppet' } };
const RANK_COIN = [100, 80, 65, 50, 40, 30, 25, 20, 15, 10], KILL_COIN = 5; // 结算金币：名次奖励 + 每次淘汰奖励，再乘难度倍率
const near = (f) => f.isPlayer || f.pos.distanceTo(game.player.pos) < 22;
const hooks = {
  shot(n) { if (training.on) training.shot(n); },
  damage(t, from, d, kind) {
    if (training.on && from?.isPlayer) training.damage(t, d);
    if (from?.isPlayer) { pop(d > 15 ? 'dmg big' : 'dmg', d, t.center().add(new THREE.Vector3(0, 1, 0)), 750); const x = $('cross'); x.classList.remove('hit'); void x.offsetWidth; x.classList.add('hit'); }
    if (t.isPlayer) { $('hurt').classList.remove('on'); void $('hurt').offsetWidth; $('hurt').classList.add('on'); if (kind !== 'bullet') shake = Math.max(shake, 0.4); }
  },
  ko(t, by, kind) {
    if (t.tg) { training.ko(t); return; }
    const e = document.createElement('div'); e.className = 'feed' + (t.isPlayer || by?.isPlayer ? ' me' : '');
    const n = (f) => `<b style="color:${nameColor(f.skin)}">${f.name}</b>`;
    e.innerHTML = by ? `${n(by)} ${kind === 'fish' ? '🐟 ' : ''}${VERB[kind]} ${n(t)}` : `${n(t)} ${kind === 'fall' ? '掉下了蛋糕' : '被糖棍扫晕了'}`;
    $('feeds').prepend(e); while ($('feeds').children.length > 5) $('feeds').lastChild.remove(); setTimeout(() => e.remove(), 5000);
    if (by?.isPlayer && by !== t) toast(`${kind === 'fish' ? '🐟 咸鱼制裁' : '淘汰'} <b>${t.name}</b> +1`, 'kill');
    if (t.isPlayer) { $('dead').classList.add('on'); $('deadBy').textContent = by ? `被 ${by.name} ${VERB[kind]}` : kind === 'fall' ? '不小心掉下了蛋糕' : '被糖棍扫晕了'; }
    if (!training.on) renderBoard();
  },
  respawn(f) { if (f.isPlayer) { $('dead').classList.remove('on'); camYaw = f.yaw; } },
  word(p, w, by) { if (!by || near(by)) pop('word', w, p.clone().add(new THREE.Vector3(0, 1.1, 0)), 1000); },
  // 烟花文字放在哪片天空：与玩家有关的放在镜头正前方，其他的按升空方位
  skySpot(p, mine) {
    camera.getWorldDirection(dir); let dx = dir.x, dz = dir.z; if (!mine) { dx = p.x - camera.position.x; dz = p.z - camera.position.z; }
    const l = Math.hypot(dx, dz) || 1, D = innerWidth < innerHeight ? 78 : 50; dx /= l; dz /= l;
    return { center: new THREE.Vector3(camera.position.x + dx * D, Math.max(12.8, camera.position.y + D * 0.18), camera.position.z + dz * D), right: new THREE.Vector3(-dz, 0, dx) };
  },
  showStart() { if (world.t - lastSong > 7) { lastSong = world.t; sfx.play('birthday'); } },
  pickup(f, fw) { if (f.isPlayer && fw) toast('获得 <b>烟花</b>！打中对手就能拴住并点燃', 'fish'); else if (f.isPlayer) toast(touch ? '获得 <b>咸鱼</b>！「射击」拍击，「咸鱼」投掷' : '获得 <b>咸鱼</b>！左键拍击，E 键投掷', 'fish'); },
  weaken(t) { if (t.isPlayer) toast(`被雪球削弱，攻击力只剩 <b>${Math.round(t.atk * 100)}%</b>`); else pop('weak', '攻击力 -5%', t.center().add(new THREE.Vector3(0, 0.2, 0)), 1200); },
  shake(f, a) { if (f.isPlayer) shake = Math.max(shake, a); },
  notice(f, t) { if (f.isPlayer) toast(t); },
  end() { finish(); },
};
const game = new Game(scene, world, hooks);
const training = createTraining({ game, pop, toast });

function renderBoard() {
  $('board').innerHTML = game.ranking().map((f, i) => `<div class="row${f.isPlayer ? ' me' : ''}"><i>${i + 1}</i><span class="dot" style="background:${f.skin.body}"></span><span class="nm">${f.name}</span><b>${f.kills}</b></div>`).join('');
}
function makeLabels() {
  $('labels').innerHTML = ''; labels.clear();
  for (const f of game.fighters) if (!f.isPlayer) { const e = document.createElement('div'); e.className = 'label'; e.innerHTML = `<span>${f.name}</span><em></em><div><i></i></div>`; $('labels').append(e); labels.set(f, [e, e.querySelector('i'), e.querySelector('em')]); }
}
const tv = new THREE.Vector3();
function hud() {
  const p = game.player; const s = Math.ceil(game.time);
  if (!training.on) { $('time').textContent = `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; $('time').classList.toggle('low', s <= 15); }
  $('hpfill').style.width = p.hp / CFG.hp * 100 + '%'; $('hpfill').classList.toggle('low', p.hp < 35); $('hpnum').textContent = Math.ceil(p.hp);
  $('ammo').textContent = p.fish ? `咸鱼 ×${p.fish}` : p.reloadT > 0 ? '装弹中' : `${p.ammo}/${p.w.mag}`;
  $('bRoll').style.setProperty('--cd', p.rollCd / CFG.rollCd); $('bRoll').querySelector('span').textContent = p.grounded ? '翻滚' : '重压';
  const jb = $('bJump'), left = training.on ? '∞' : p.flyN; jb.classList.toggle('wing', p.wings); jb.classList.toggle('none', p.wings && !left && p.flyT <= 0); jb.dataset.fly = left; jb.style.setProperty('--cd', p.flyT > 0 ? 1 - p.flyT / CFG.flyTime : 0);
  jb.querySelector('span').textContent = !p.wings ? '跳跃' : p.flyT > 0 ? '上升' : !p.grounded && left ? '起飞' : '跳跃';
  $('fly').classList.toggle('on', p.alive && p.flyT > 0); if (p.flyT > 0) { $('fly').querySelector('b').textContent = Math.ceil(p.flyT); $('fly').style.setProperty('--k', p.flyT / CFG.flyTime); $('fly').classList.toggle('low', p.flyT <= 3); $('fly').querySelector('span').textContent = p.flyT <= 3 ? '快落地啦，回到地面上' : touch ? '按住「跳跃」上升，松开滑翔' : '按住空格上升，松开滑翔'; }
  $('bFire').style.setProperty('--cd', p.fish ? 0 : p.reloadT / CFG.reload); $('bFire').querySelector('span').textContent = p.fish ? '拍击' : '射击'; $('bFire').querySelector('use').setAttribute('href', p.fish ? '#i-fish' : '#i-gun');
  const wait = p.healT - CFG.healTime, hb = $('bHeal');
  hb.style.setProperty('--cd', Math.max(0, wait) / CFG.healDelay); hb.querySelector('span').textContent = wait > 0 ? `${Math.ceil(wait)} 秒后` : p.healT > 0 ? `回血 ${Math.ceil(p.healT)}` : '回血';
  hb.classList.toggle('active', p.healT > 0 && wait <= 0); $('hp').classList.toggle('healing', p.healT > 0 && wait <= 0);
  const sb = $('bSpec'), sp = SPEC[p.skin.special]; sb.style.setProperty('--cd', p.specCd / sp.cd); sb.querySelector('span').textContent = p.specCd > 0 ? Math.ceil(p.specCd) : sp.name;
  $('fw').classList.toggle('on', p.fw > 0); if (p.fw > 0) { $('fw').querySelector('b').textContent = Math.ceil(p.fw); $('fw').style.setProperty('--k', p.fw / CFG.fwHold); }
  const cc = p.alive && (p.tied > 0 ? 'tied' : p.frozen > 0 ? 'ice' : p.fear > 0 ? 'fear' : ''); $('status').className = cc || ''; if (cc) $('status').querySelector('b').textContent = cc === 'tied' ? '被烟花拴住了！' : `${cc === 'ice' ? '被冰冻' : '被恐惧'} ${Math.max(p.frozen, p.fear).toFixed(1)}`;
  $('bFish').classList.toggle('off', !p.fish);
  if (!p.alive) $('deadT').textContent = Math.max(1, Math.ceil(p.respawnT));
  for (const [f, [e, bar, em]] of labels) {
    tv.copy(f.pos); tv.y += f.skin.style === 'buding' ? 2.75 : 2.5; const d = tv.distanceTo(camera.position); tv.project(camera);
    const vis = f.alive && !(f.tg && f.hp >= CFG.hp) && tv.z < 1 && Math.abs(tv.x) < 1.1 && d < 60; e.style.display = vis ? '' : 'none';
    if (vis) { e.style.transform = `translate(-50%,-100%) translate(${(tv.x * 0.5 + 0.5) * innerWidth}px,${(0.5 - tv.y * 0.5) * innerHeight}px) scale(${clamp(13 / d, 0.55, 1.1)})`; bar.style.width = f.hp + '%'; const wk = f.atk < 1 ? `攻-${Math.round((1 - f.atk) * 100)}%` : ''; if (em.textContent !== wk) em.textContent = wk; }
  }
}
const show = (s) => { state = s; document.body.dataset.state = s; document.body.dataset.map = builtMap; };

// ---------- 菜单 / 结算站位 ----------
function lineup(order) { // order[0] 站 C 位
  game.diff = DIFFS[save.diff]; game.setup(roster, sel, tryOn || loadout());
  const spots = [[0, 19.4], [-2.1, 18.1], [2.1, 18.1], [-3.9, 16.3], [3.9, 16.3], [-1, 15.5], [1.2, 15.5], [5.9, 15.2], [7.7, 14.6], [-2.9, 14.4]];
  order.forEach((idx, i) => { const f = game.fighters[idx]; f.reset(new THREE.Vector3(spots[i][0], 0, spots[i][1]), 0); f.inv = 0; f.cheer = i === 0; });
  world.fishSpots.forEach((_, i) => (game.crates[i].t = i === 0 ? 1e9 : 0));
}
function menu() {
  const stay = state === 'menu'; if (!stay) partyT = 1.4; game.keepShow = stay; // 在大厅里换角色、难度时不打断正在放的烟花
  if (training.on) training.leave(); setMap(save.map); tryOn = null; show('menu'); refreshCoins(); drawOptions(); game.running = false; $('dead').classList.remove('on'); $('labels').innerHTML = ''; labels.clear();
  lineup([sel, ...roster.map((_, i) => i).filter((i) => i !== sel)]);
  $('pickName').textContent = FIXED[sel].name; $('pickTag').textContent = FIXED[sel].tag; $('pickName').style.color = nameColor(FIXED[sel]);
  $('specIcon').setAttribute('href', SPEC[FIXED[sel].special].icon); game.keepShow = false;
}
// 大厅烟花：定时在天空放一场，随机写「诺诺 / 川川生日快乐」
const PARTY = [[0, 0, 0, 8], [-14, 5, 0.5, 7], [15, 4, 0.85, 7], [2, 8, 1.3, 8], [-27, 1, 1.75, 7], [25, -1, 2.1, 6], [-38, 6, 2.6, 8], [9, 7, 3.0, 7]];
function party(dt) {
  if (state !== 'menu' || (partyT -= dt) > 0) return; partyT = 13; const port = innerWidth < innerHeight, low = !port && innerHeight < 500, D = 72, visH = 2 * D * Math.tan(camera.fov * Math.PI / 360), visW = visH * camera.aspect;
  const scale = visW * (port ? 0.86 : low ? 0.33 : 0.47) / 40, nx = port ? 0 : low ? 0.06 : 0.37, ny = port ? 0.68 : low ? 0.78 : 0.64; camera.updateMatrixWorld(); const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), upv = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion); camera.getWorldDirection(dir);
  const c = camera.position.clone().addScaledVector(dir, D).addScaledVector(right, nx * visW / 2).addScaledVector(upv, ny * visH / 2); right.y = 0; right.normalize();
  game.show.launch(c, right, { wish: (Math.random() * WISHES.length) | 0, scale, at: PARTY, depth: true });
}
const seg = (id, items, cur) => { $(id).innerHTML = Object.entries(items).map(([k, v]) => `<button data-k="${k}" class="${k === cur ? 'on' : ''}">${v.name}</button>`).join(''); };
function drawOptions() { seg('diff', DIFFS, save.diff); seg('map', MAPS, save.map); $('diffTip').textContent = DIFFS[save.diff].tip; $('mapTip').textContent = MAPS[save.map].tip; }
$('diff').onclick = (e) => { const k = e.target.dataset.k; if (!k || k === save.diff) return; save.diff = k; persist(); sfx.init(); sfx.play('ui'); roster = newRoster(); menu(); };
let switching = false;
$('map').onclick = (e) => {
  const k = e.target.dataset.k; if (!k || k === save.map || switching) return; save.map = k; persist(); sfx.init(); sfx.play('ui'); switching = true; $('loading').textContent = `正在前往${MAPS[k].name}…`; $('loading').style.display = 'grid';
  requestAnimationFrame(() => setTimeout(() => { setMap(k); menu(); $('loading').style.display = 'none'; switching = false; }, 30)); // 先让加载画面显示出来
};
function setMap(id) { if (id === builtMap) return; world.dispose(); world = build(id); builtMap = id; game.setWorld(world); lastSong = -99; }
// 商城：只留玩家角色在台上试穿
const shop = createShop({ renderer, env: scene.environment, onClose: () => menu(), onPreview(l, tab) {
  tryOn = l; lineup([sel, ...roster.map((_, i) => i).filter((i) => i !== sel)]); game.fighters.forEach((f) => { f.model.root.visible = f.isPlayer; });
  const p = game.player; if (tab === 'weapon') { p.cheer = false; p.reset(p.pos.clone(), 0.95); p.inv = 0; p.aimT = 1e9; }
} });
function openShop() { sfx.init(); sfx.play('ui'); show('shop'); shop.open(); }
$('shopBtn').onclick = openShop; $('endShop').onclick = () => { roster = newRoster(); menu(); openShop(); };

function start() {
  sfx.init(); sfx.play('ui'); tryOn = null; game.diff = DIFFS[save.diff]; game.setup(roster, sel, loadout()); makeLabels(); renderBoard(); $('feeds').innerHTML = ''; $('dead').classList.remove('on');
  camYaw = game.player.yaw; camPitch = 0.2; cd = 3.6; show('play'); $('count').textContent = ''; $('hud').classList.add('intro'); camAt.set(game.player.pos.x, 1.95, game.player.pos.z); camDist = 7; lock();
}
function finish() {
  sfx.play('end'); show('finish'); endT = 1.8; fireSrc.mouse = fireSrc.btn = false; $('dead').classList.remove('on');
}
function results() {
  if (document.pointerLockElement) document.exitPointerLock();
  const rank = game.ranking(), data = rank.map((f) => ({ n: f.name, k: f.kills, d: f.deaths, me: f.isPlayer, c: f.skin.body })), me = data.findIndex((d) => d.me);
  const mul = DIFFS[save.diff].coin, pay = (i) => Math.round(((RANK_COIN[i] ?? 10) + data[i].k * KILL_COIN) * mul), earn = pay(me); save.coins += earn; persist(); refreshCoins();
  $('earnHow').textContent = `第 ${me + 1} 名 ${RANK_COIN[me] ?? 10}，淘汰 ${data[me].k} 次 ${data[me].k * KILL_COIN}，${DIFFS[save.diff].name}难度 ×${mul}`; $('earnAll').textContent = `现有 ${save.coins}`;
  $('earn').textContent = '+0'; const t0 = performance.now(), tick = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 900); $('earn').textContent = `+${Math.round(earn * (1 - (1 - k) ** 3))}`; if (k === 1) { clearInterval(tick); sfx.play('pickup'); } }, 40);
  lineup(rank.map((f) => game.fighters.indexOf(f))); show('end'); $('labels').innerHTML = ''; labels.clear();
  $('endTitle').textContent = me === 0 ? '任务完成！' : `第 ${me + 1} 名`; $('endSub').textContent = me === 0 ? '你就是本场最强特工' : `本场最强特工：${data[0].n}`;
  $('endList').innerHTML = data.map((d, i) => `<div class="row${d.me ? ' me' : ''}"><i>${i + 1}</i><span class="dot" style="background:${d.c}"></span><span class="nm">${d.n}</span><b>淘汰 ${d.k}</b><small>倒下 ${d.d}</small><u>${coin}${pay(i)}</u></div>`).join('');
}
// ---------- 训练场 ----------
const loading = (text, fn) => { $('loading').textContent = text; $('loading').style.display = 'grid'; requestAnimationFrame(() => setTimeout(() => { fn(); $('loading').style.display = 'none'; }, 30)); };
function startTraining(keep) { // keep: 换角色 / 武器时保留位置与视角
  const at = keep && game.player.alive ? game.player.pos.clone() : null, look = loadout(training.weapon ? { weapon: training.weapon } : {}); tryOn = null; cd = 0;
  if (!keep) { setMap('train'); training.enter(); } else training.cancel();
  game.diff = DIFFS.normal; game.setup([FIXED[sel]], 0, look); game.addTargets(world.targets()); makeLabels(); $('feeds').innerHTML = ''; $('dead').classList.remove('on'); $('specIcon').setAttribute('href', SPEC[FIXED[sel].special].icon);
  if (at) { game.player.pos.copy(at); game.player.yaw = camYaw; } else { camYaw = Math.PI; camPitch = 0.16; camDist = 7; } game.player.inv = 0; camAt.set(game.player.pos.x, game.player.pos.y + 1.95, game.player.pos.z);
  $('hud').classList.remove('intro'); $('count').textContent = ''; $('count').classList.remove('on'); show('play'); game.running = true; if (!keep) { toast(touch ? '左边固定靶，右边移动靶，前方练技能' : '左边固定靶，右边移动靶，前方练技能 · 按 T 开始挑战'); lock(); }
}
const TRAIN = { tGo: () => training.challenge(), tCd: () => training.cooldown(), tAim: () => training.aim(), tClr: () => training.clear(), tHero: () => { sel = (sel + 1) % FIXED.length; sfx.play('ui'); startTraining(true); }, tGun: () => { training.nextWeapon(); sfx.play('ui'); startTraining(true); } };
const TKEY = { KeyT: 'tGo', KeyC: 'tCd', KeyV: 'tAim', KeyX: 'tClr', Digit1: 'tHero', Digit2: 'tGun' };
for (const [id, fn] of Object.entries(TRAIN)) $(id).onclick = () => { if (state === 'play' && training.on) fn(); };
$('trainBtn').onclick = () => { sfx.init(); sfx.play('ui'); loading('正在布置训练场…', () => startTraining()); };
const change = (d) => { sel = (sel + d + FIXED.length) % FIXED.length; sfx.init(); sfx.play('ui'); menu(); };
$('prev').onclick = () => change(-1); $('next').onclick = () => change(1); $('start').onclick = start; const reroll = () => { roster = newRoster(); }; $('again').onclick = () => { reroll(); start(); }; $('home').onclick = () => { reroll(); menu(); };
$('resume').onclick = () => { show('play'); lock(); }; $('quit').onclick = () => { if (training.on) loading('正在返回大厅…', () => $('home').onclick()); else $('home').onclick(); };
$('mute').onclick = () => { $('mute').textContent = sfx.toggle() ? '🔇' : '🔊'; }; $('pauseBtn').onclick = pause;
function dropTouch() { stick.id = lookId = null; stick.x = stick.y = 0; $('stick').classList.remove('on'); $('stick').style.cssText = $('knob').style.transform = ''; }
function pause() { if (state !== 'play') return; show('pause'); dropTouch(); fireSrc.mouse = fireSrc.btn = false; Object.keys(key).forEach((k) => (key[k] = false)); if (document.pointerLockElement) document.exitPointerLock(); }

// ---------- 输入 ----------
function lock() { if (touch) return; try { $('c').requestPointerLock()?.catch?.(() => {}); } catch { /* 预览框可能禁用指针锁定，退化为普通鼠标 */ } }
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('blur', () => { Object.keys(key).forEach((k) => (key[k] = false)); fireSrc.mouse = false; });
const act = (a) => { if (state === 'play' && game.running) game.player.ctl[a] = true; };
addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return; key[e.code] = true;
  if (state === 'shop') { if (e.code === 'Escape') menu(); return; }
  if (state === 'menu') { if (e.code === 'ArrowLeft' || e.code === 'KeyA') change(-1); if (e.code === 'ArrowRight' || e.code === 'KeyD') change(1); if (e.code === 'Enter') start(); return; }
  if (e.code === 'Space') act('jump'); if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') act('roll'); if (e.code === 'KeyE') act('item'); if (e.code === 'KeyR') act('reload'); if (e.code === 'KeyQ') act('heal'); if (e.code === 'KeyF') act('special');
  if (training.on && state === 'play' && TKEY[e.code]) TRAIN[TKEY[e.code]]();
  if (e.code === 'KeyM') $('mute').click(); if (e.code === 'Escape' || e.code === 'KeyP') pause();
});
let jumpId = null; // 按住跳跃键的手指，飞行时用来持续上升
addEventListener('keyup', (e) => { key[e.code] = false; });
const look = (dx, dy, k) => { if (state !== 'play') return; camYaw -= dx * k; camPitch = clamp(camPitch + dy * k, -0.45, 1.1); };
addEventListener('mousemove', (e) => { if (!touch) look(clamp(e.movementX, -200, 200), clamp(e.movementY, -200, 200), 0.0024); });
$('c').addEventListener('mousedown', (e) => { if (touch || state !== 'play') return; if (!document.pointerLockElement) lock(); if (e.button === 0) fireSrc.mouse = true; if (e.button === 2) act('roll'); });
addEventListener('mouseup', (e) => { if (e.button === 0) fireSrc.mouse = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
// 触屏：左半屏摇杆，右半屏转视角，按钮按住也能转
let lookId = null, lx = 0, ly = 0;
$('c').addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || state !== 'play') return;
  if (e.clientX < innerWidth * 0.42 && stick.id === null) { stick.id = e.pointerId; stick.R = isPad() ? 74 : 52; stick.ox = e.clientX; stick.oy = e.clientY; $('stick').classList.add('on'); $('stick').style.cssText = `left:${e.clientX}px;top:${e.clientY}px;bottom:auto`; } else if (lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; }
});
addEventListener('pointermove', (e) => {
  if (e.pointerId === stick.id) { const dx = e.clientX - stick.ox, dy = e.clientY - stick.oy, R = stick.R, l = Math.max(1, Math.hypot(dx, dy) / R); stick.x = dx / R / l; stick.y = dy / R / l; $('knob').style.transform = `translate(${stick.x * R}px,${stick.y * R}px)`; }
  if (e.pointerId === lookId) { look(e.clientX - lx, e.clientY - ly, 0.006 * save.sens); lx = e.clientX; ly = e.clientY; }
});
const up = (e) => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; $('stick').classList.remove('on'); $('stick').style.cssText = ''; $('knob').style.transform = ''; } if (e.pointerId === lookId) lookId = null; };
addEventListener('pointerup', up); addEventListener('pointercancel', up);
for (const [id, a] of [['bJump', 'jump'], ['bRoll', 'roll'], ['bFish', 'item'], ['bHeal', 'heal'], ['bSpec', 'special']]) $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); act(a); });
$('bJump').addEventListener('pointerdown', (e) => { jumpId = e.pointerId; if (e.pointerType !== 'mouse' && lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; } });
$('bFire').addEventListener('pointerdown', (e) => { e.preventDefault(); fireSrc.btn = true; fireSrc.id = e.pointerId; if (e.pointerType !== 'mouse' && lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; } });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => { if (e.pointerId === fireSrc.id) fireSrc.btn = false; if (e.pointerId === jumpId) jumpId = null; }); // 只认按住射击的那根手指，松开摇杆不会断火
// iPad / iPhone 浏览器：关掉双指缩放、双击放大、长按菜单和页面回弹
for (const ev of ['gesturestart', 'gesturechange', 'dblclick', 'selectstart']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => { if (!e.target.closest?.('#shopGrid, input')) e.preventDefault(); }, { passive: false });
document.addEventListener('touchend', () => { if (sfx.ctx && sfx.ctx.state !== 'running') sfx.ctx.resume(); }); // 切后台回来后恢复声音
// 触屏转视角灵敏度
$('sens').value = save.sens; $('sens').oninput = () => { save.sens = +$('sens').value; persist(); };
// 全屏（iPad、安卓平板支持；iPhone 不支持时不显示）
const root = document.documentElement, fsOn = () => document.fullscreenElement || document.webkitFullscreenElement, fsReq = root.requestFullscreen || root.webkitRequestFullscreen;
if (fsReq && !navigator.standalone) document.body.classList.add('canfs');
$('fsBtn').onclick = () => { try { const p = fsOn() ? (document.exitFullscreen || document.webkitExitFullscreen).call(document) : fsReq.call(root); p?.catch?.(() => {}); } catch { /* 浏览器拒绝全屏时保持原样 */ } };

// ---------- 镜头 ----------
const camPos = new THREE.Vector3(0, 4, 26), camAt = new THREE.Vector3(), dir = new THREE.Vector3();
function control() {
  const c = game.player.ctl; let x = (key.KeyD || key.ArrowRight ? 1 : 0) - (key.KeyA || key.ArrowLeft ? 1 : 0) + stick.x, y = (key.KeyW || key.ArrowUp ? 1 : 0) - (key.KeyS || key.ArrowDown ? 1 : 0) - stick.y;
  const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; const s = Math.sin(camYaw), k = Math.cos(camYaw); c.mx = s * y - k * x; c.mz = k * y + s * x; c.fire = fireSrc.mouse || fireSrc.btn; c.up = !!key.Space || jumpId !== null;
  // 准星射线 → 瞄准点，带轻微辅助
  camera.getWorldDirection(dir); const o = camera.position, me = game.player, skip = Math.max(1, (me.pos.x - o.x) * dir.x + (me.pos.y + 1 - o.y) * dir.y + (me.pos.z - o.z) * dir.z + 0.8);
  let dist = 70; for (let d = skip; d < 70; d += 0.3) if (world.solid(o.x + dir.x * d, o.y + dir.y * d, o.z + dir.z * d)) { dist = d; break; }
  c.aim.copy(o).addScaledVector(dir, dist); let best = training.on && !training.assist ? 0 : touch ? 2.4 : 1.25, on = false;
  for (const f of game.fighters) if (f !== me && f.owner !== me && f.alive) {
    const q = f.center(), d = tv.copy(q).sub(o).dot(dir); if (d < skip || d > dist + 1.5) continue; const off = tv.addScaledVector(dir, -d).length();
    if (off < best) { best = off; on = true; c.aim.copy(q).addScaledVector(f.vel, d / me.w.speed * 0.8); c.aim.y += 2.5 * (d / me.w.speed) ** 2; }
  }
  $('cross').classList.toggle('on', on);
}
function cameraPlay(dt) {
  const p = game.player, cp = Math.cos(camPitch), k = Math.cos(camYaw), s = Math.sin(camYaw), side = innerWidth < innerHeight ? 0.2 : 0.75;
  const tx = p.pos.x - k * side, tz = p.pos.z + s * side, ty = Math.max(p.pos.y, -3) + 1.95;
  camAt.x = damp(camAt.x, tx, 26, dt); camAt.z = damp(camAt.z, tz, 26, dt); camAt.y = damp(camAt.y, ty, 14, dt);
  let want = innerWidth < innerHeight ? 9 : 7; const bx = -s * cp, by = Math.sin(camPitch), bz = -k * cp;
  for (let d = 0.8; d < want; d += 0.2) if (world.solid(camAt.x + bx * d, camAt.y + by * d - 0.2, camAt.z + bz * d, 0.2)) { want = Math.max(1.2, d - 0.3); break; }
  camDist = want < camDist ? damp(camDist, want, 30, dt) : damp(camDist, want, 5, dt);
  camera.position.set(camAt.x + bx * camDist, camAt.y + by * camDist, camAt.z + bz * camDist);
  shake = Math.max(0, shake - dt * 1.4); const q = shake * shake * 1.4; camera.lookAt(camAt); camera.position.x += rand(-q, q); camera.position.y += rand(-q, q);
  const roll = p.rolling ? 66 : 60; camera.fov = damp(camera.fov, roll, 8, dt); camera.updateProjectionMatrix();
}
// 开场 3 秒：从高空绕蛋糕旋转一圈半，落到玩家身后。k: 0→1
function cameraIntro(k) {
  const e = 1 - (1 - k) ** 2.4, f = camera.position, r1 = Math.hypot(f.x, f.z), a1 = Math.atan2(f.x, f.z);
  dir.copy(camAt); const s = e * e * (3 - 2 * e), a = a1 - (1 - e) * Math.PI * 2.2, r = lerp(25, r1, s), y = lerp(17, f.y, s * s);
  camera.position.set(Math.sin(a) * r, y, Math.cos(a) * r); camera.lookAt(tv.set(0, 4.6, 0).lerp(dir, s ** 3));
}
function cameraStage(dt) {
  if (state === 'shop') { // 商城：近景，角色站在画面右侧（竖屏在上方）
    const port = innerWidth < innerHeight; camera.fov = 40; camera.updateProjectionMatrix(); const wide = clamp(innerWidth / innerHeight, 1.3, 1.8), sx = lerp(-2.12, -2.45, (wide - 1.3) / 0.5), sz = lerp(28.2, 25.6, (wide - 1.3) / 0.5); /* 4:3 的 iPad 画面更窄，镜头退远一些 */ camPos.set(port ? 0 : sx + 0.2 + Math.sin(world.t * 0.4) * 0.15, 1.7, port ? 28.5 : sz); camera.position.lerp(camPos, 1 - Math.exp(-7 * dt)); camera.lookAt(port ? 0 : sx - 0.1, port ? -1.1 : 1.25, 19.4); return;
  }
  const t = world.t * 0.35, port = innerWidth < innerHeight, end = state === 'end'; camera.fov = port ? 58 : 52; camera.updateProjectionMatrix();
  // 横屏时把角色让到右侧，给标题/榜单留位置
  const off = port ? 0 : end ? -2.3 : -2.0; camPos.set(off * 0.7 + Math.sin(t) * 0.5, port ? 3.2 : 1.7, port ? 33 : 26.4); camera.position.lerp(camPos, 1 - Math.exp(-6 * dt)); camera.lookAt(off, port ? (end ? 4.6 : 0.8) : 2.2, 17.6);
}

// ---------- 主循环 ----------
function resize() { layout(); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
function frame(dt) {
  if (state === 'pause') return;
  if (state === 'play' && cd > 0) {
    const a = Math.ceil(cd - 0.6); cd -= dt; const b = Math.ceil(cd - 0.6);
    if (a !== b || !$('count').textContent) { const e = $('count'), go = b <= 0; e.textContent = go ? '出击！' : b; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); sfx.play(go ? 'go' : 'count'); if (go) { game.running = true; if (world.isNight && !game.player.look.props.includes('goggles')) toast('夜色太浓看不清…夜市里有 <b>夜视镜</b>'); else if (game.player.wings) toast('跳起后<b>再按一次跳跃</b>，展翅飞行'); $('hud').classList.remove('intro'); } }
    if (cd <= 0) { game.running = true; $('count').classList.remove('on'); }
  }
  let sdt = dt; if (state === 'finish') { sdt = dt * 0.3; if ((endT -= dt) <= 0) { results(); return; } }
  world.update(sdt); if (state === 'play') control();
  game.update(sdt); if (state === 'play') training.tick(sdt);
  if (state === 'play' || state === 'finish') { cameraPlay(dt); if (state === 'play' && !game.running && cd > 0.6) cameraIntro(clamp(1 - (cd - 0.6) / 3, 0, 1)); hud(); for (const c of game.crates) if (c.g.position.distanceToSquared(camera.position) < 14) c.g.visible = false; // 贴近镜头的泡泡不挡视线
    sky(sdt); } else { cameraStage(dt); sky(sdt); }
  sunFollow(state === 'menu' || state === 'end' || state === 'shop' ? { x: 0, z: 10 } : game.player.pos);
  game.listener.copy(state === 'menu' ? camera.position : game.player.pos);
}
// 放烟花时天色渐暗，结束后恢复白天
const DAY = new THREE.Color('#d9e8ff'), DUSK = new THREE.Color('#4a3f86'), MURK = new THREE.Color('#1c1444'), SUNC = new THREE.Color('#fff0d2'), MOONC = new THREE.Color('#b7c2ff');
let murk = 0; // 夜间地图且没戴夜视镜：0 清晰 → 1 模糊
function sky(dt) {
  party(dt);
  const inGame = state === 'play' || state === 'finish', gog = !!game.player?.look.props.includes('goggles');
  const blind = world.isNight && inGame && game.running && !gog; murk = damp(murk, blind ? 1 : 0, 4, dt);
  document.body.classList.toggle('foggy', blind); document.body.classList.toggle('nv', world.isNight && gog && inGame);
  const s = game.show.update(dt, renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)));
  $('time').style.opacity = s.night ? 0.35 : 1;
  if (s.booms) { flash = 1; sfx.play('boom', state === 'menu' ? 0.28 : 0.8); } document.body.classList.toggle('party', state === 'menu' && s.night); flash = Math.max(0, flash - dt * 2.5);
  world.night = damp(world.night, s.night || game.rockets.some((r) => r.aim) || world.isNight ? 1 : 0, 3.2, dt); const n = world.night;
  world.skyMat.uniforms.uN.value = n; world.cloudMat.color.setRGB(1 - n * 0.62, 1 - n * 0.62, 1 - n * 0.45); world.cloudMat.emissiveIntensity = 0.35 * (1 - n * 0.75); scene.fog.color.lerpColors(DAY, DUSK, n).lerp(MURK, murk); scene.fog.near = lerp(120, 7, murk); scene.fog.far = lerp(400, 62, murk); sun.color.lerpColors(SUNC, MOONC, world.isNight ? 1 : 0); sun.intensity = lerp(3, 0.95, n) + flash * 0.5; hemi.intensity = lerp(0.7, world.isNight ? 1.15 : 0.75, n) * (1 - murk * 0.35) + flash * 0.5; scene.environmentIntensity = lerp(0.35, 0.22, n); for (const m of world.rainbow) { m.opacity = 1 - n * 0.92; } world.cloudMat.emissiveIntensity = lerp(0.35, 0.05, n);
}
// 画面跟不上时自动降低清晰度，保证流畅（旧款 iPad / 手机）
let paceT = 0, paceN = 0;
function pace(dt) {
  if (!touch || state !== 'play' || !game.running) { paceT = paceN = 0; return; } paceT += dt; paceN++;
  if (paceT > 2.5) { if (paceN / paceT < 42 && ratio > 0.9) { ratio = Math.max(0.9, ratio * 0.84); renderer.setPixelRatio(ratio); resize(); } paceT = paceN = 0; }
}
let last = performance.now();
renderer.setAnimationLoop((now) => { const dt = clamp((now - last) / 1000, 0, 0.05); last = now; pace(dt); frame(dt); renderer.render(scene, camera); });
menu(); camera.position.set(0, 9, 40); $('loading').style.display = 'none';
window.__nono = { game, get world() { return world; }, save, camera, start, frame, renderer, get state() { return state; }, look: (y, p) => { camYaw = y; camPitch = p; } };
