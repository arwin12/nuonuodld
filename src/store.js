// 难度、商城目录、金币与装备存档（localStorage）
export const DIFFS = {
  rookie: { name: '菜鸟', tip: '3 名敌人，几乎不还手', enemies: 3, dmg: 0.25, err: 3.2, aggr: 0.2, coin: 0.6, islet: 1 },
  easy: { name: '简单', tip: '5 名敌人，攻击较弱', enemies: 5, dmg: 0.45, err: 1.9, aggr: 0.5, coin: 0.8, islet: 1 },
  normal: { name: '中等', tip: '7 名敌人，攻击稍弱', enemies: 7, dmg: 0.62, err: 1.25, aggr: 0.85, coin: 1, islet: 1 },
  hard: { name: '困难', tip: '7 名敌人，火力全开', enemies: 7, dmg: 0.75, err: 1, aggr: 1, coin: 1.3, islet: 1 },
  hell: { name: '地狱', tip: '9 名敌人，攻击很强，小岛道具减少 30%', enemies: 9, dmg: 1.15, err: 0.6, aggr: 1.5, coin: 1.8, islet: 0.7 },
};
export const MAPS = { day: { name: '生日派对岛', tip: '阳光明媚的蛋糕岛' }, night: { name: '月光夜市', tip: '夜里视线模糊，戴上夜视镜就能看清' } };

// 武器：每秒伤害、每匣总伤害、装弹时间全部一致，只改变手感
export const WEAPONS = {
  candy: { name: '糖果枪', price: 0, desc: '标准手感，攻守均衡', gap: 0.14, dmg: 5, mag: 24, speed: 42, pellets: 1, spread: 0.014, size: [1, 1, 1.9], life: 1.1 },
  bubble: { name: '泡泡机', price: 150, desc: '大颗泡泡，射速慢、单发重', gap: 0.28, dmg: 10, mag: 12, speed: 36, pellets: 1, spread: 0.012, size: [2, 2, 2], life: 1.25, color: '#9fe8ff' },
  popcorn: { name: '爆米花喷筒', price: 180, desc: '一次喷出 5 粒，近距离更准', gap: 0.42, dmg: 3, mag: 8, speed: 40, pellets: 5, spread: 0.075, size: [1.1, 1.1, 1.1], life: 0.8, color: '#fff0b8' },
  rainbow: { name: '彩虹射线', price: 220, desc: '连绵不断的细密光束', gap: 0.07, dmg: 2.5, mag: 48, speed: 46, pellets: 1, spread: 0.02, size: [0.7, 0.7, 3.6], life: 1.0, color: 'rainbow' },
  donut: { name: '甜甜圈炮', price: 240, desc: '沉甸甸的大甜甜圈，命中很过瘾', gap: 0.42, dmg: 15, mag: 8, speed: 34, pellets: 1, spread: 0.008, size: [2.3, 2.3, 0.9], life: 1.3, color: '#ff8fc4' },
};
export const SKINS = {
  none: { name: '原味', price: 0, desc: '最初的模样' },
  gold: { name: '黄金蛋', price: 200, desc: '鎏金流淌，星芒环绕，背后圣光绽放' },
  crystal: { name: '幻彩冰晶', price: 260, desc: '棱面随角度变幻虹彩，冰晶碎片环绕' },
  aurora: { name: '流光极光', price: 300, desc: '三层极光幕布绕身起舞' },
  lava: { name: '熔岩之心', price: 340, desc: '岩浆在裂缝中奔涌，周身烈焰升腾' },
  galaxy: { name: '星河漫游', price: 400, desc: '银河流转，星环与小行星相伴' },
};
export const PROPS = {
  goggles: { name: '夜视镜', price: 120, desc: '夜间地图不再模糊，视野清晰' },
  trail: { name: '彩虹尾迹', price: 80, desc: '奔跑和翻滚时留下彩虹' },
  confetti: { name: '庆功彩带', price: 90, desc: '淘汰对手时炸开漫天彩带' },
  crown: { name: '寿星皇冠', price: 110, desc: '头顶悬浮一顶发光皇冠' },
  firefly: { name: '萤火虫伙伴', price: 130, desc: '两只小萤火虫绕着你飞' },
  wings: { name: '天使翅膀', price: 600, desc: '跳起后再按一次跳跃就能飞，每次 10 秒，每局 3 次' },
};
export const CATALOG = { prop: PROPS, skin: SKINS, weapon: WEAPONS };

const KEY = 'nono-squad-save';
const base = { coins: 200, own: { prop: [], skin: ['none'], weapon: ['candy'] }, skin: 'none', weapon: 'candy', props: [], diff: 'normal', map: 'day' };
function load() {
  let d = {}; try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* 无痕模式等情况下只在本次有效 */ }
  const s = { ...base, ...d, own: { ...base.own, ...(d.own || {}) } };
  // 防止旧存档或损坏存档引用不存在的内容
  s.coins = Number.isFinite(s.coins) ? Math.max(0, Math.floor(s.coins)) : base.coins;
  for (const k of ['prop', 'skin', 'weapon']) s.own[k] = [...new Set([...base.own[k], ...(Array.isArray(s.own[k]) ? s.own[k] : [])])].filter((id) => CATALOG[k][id]);
  if (!s.own.skin.includes(s.skin)) s.skin = 'none'; if (!s.own.weapon.includes(s.weapon)) s.weapon = 'candy';
  s.props = (Array.isArray(s.props) ? s.props : []).filter((id) => s.own.prop.includes(id));
  if (!DIFFS[s.diff]) s.diff = 'normal'; if (!MAPS[s.map]) s.map = 'day';
  s.sens = Number.isFinite(s.sens) ? Math.min(2, Math.max(0.4, s.sens)) : 1;
  return s;
}
export const save = load();
export const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* 同上 */ } };
// 一次性补发金币：每个编号每份存档只发一次；以后要再发，加一行新编号即可
const GIFTS = { 'gift-20261225': 200, 'gift-20261225-2': 200 };
save.gifts = Array.isArray(save.gifts) ? save.gifts : [];
for (const [id, n] of Object.entries(GIFTS)) if (!save.gifts.includes(id)) { save.gifts.push(id); save.coins += n; persist(); }
export const owned = (kind, id) => save.own[kind].includes(id);
export const equipped = (kind, id) => (kind === 'prop' ? save.props.includes(id) : save[kind] === id);
export function equip(kind, id) {
  if (!owned(kind, id)) return;
  if (kind === 'prop') save.props = save.props.includes(id) ? save.props.filter((x) => x !== id) : [...save.props, id]; else save[kind] = id;
  persist();
}
export function buy(kind, id) {
  const it = CATALOG[kind][id]; if (owned(kind, id) || save.coins < it.price) return false;
  save.coins -= it.price; save.own[kind].push(id); equip(kind, id); persist(); return true;
}
export const loadout = (over = {}) => ({ skin: save.skin, weapon: save.weapon, props: [...save.props], ...over });
