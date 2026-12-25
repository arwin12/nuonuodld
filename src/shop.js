// 夜市商城界面：分类、卡片、购买与装备；缩略图由真实 3D 模型即时渲染
import * as THREE from 'three';
import { CATALOG, WEAPONS, save, owned, equipped, equip, buy, loadout } from 'nono/store';
import { EggModel, makeBlaster, FIXED } from 'nono/models';
import { candy, mesh, sfx } from 'nono/kit';

const $ = (id) => document.getElementById(id);
const TABS = { prop: '道具', skin: '皮肤', weapon: '武器' };
export const coin = '<svg class="coin" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#ffc928" stroke="#b97a0a" stroke-width="2"/><path d="M12 6l1.800 3.900 4.200.5-3.100 2.900.8 4.200-3.700-2.100-3.700 2.100.8-4.200L6 10.400l4.200-.5z" fill="#fff3b8"/></svg>';

let thumbs = null;
function renderThumbs(renderer, env) {
  thumbs = {}; const S = 200, sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50), size = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio(), out = document.createElement('canvas'); out.width = out.height = S; const g = out.getContext('2d');
  sc.background = new THREE.Color('#4a3a94'); sc.environment = env; sc.environmentIntensity = 0.5; sc.add(new THREE.HemisphereLight('#fff', '#c9a5ff', 1.3)); const l = new THREE.DirectionalLight('#fff3dc', 2.4); l.position.set(-3, 5, 6); sc.add(l);
  renderer.setPixelRatio(1); renderer.setSize(S, S, false);
  for (const [kind, items] of Object.entries(CATALOG)) for (const id of Object.keys(items)) {
    const o = new THREE.Group(); sc.add(o);
    if (kind === 'weapon') { const w = makeBlaster('#ff5a5f', id); w.rotation.set(0.25, -1.05, 0); w.position.y = -0.05; o.add(w); cam.position.set(0, 0, 2.6); cam.lookAt(0, 0.03, 0); } else {
      const m = new EggModel(FIXED[0], { skin: kind === 'skin' ? id : 'none', weapon: 'candy', props: kind === 'prop' ? [id] : [] }); const pose = { speed: 0, grounded: true, swing: -1, cheer: true, hasFish: false }; m.t = 1; m.update(1.3, pose); m.blink = 2; m.update(0.001, pose); m.root.rotation.y = 0.25; o.add(m.root);
      const cols = ['#ff5a5a', '#ffa53a', '#ffe14d', '#5fe08a', '#4fb8ff', '#a77bff'];
      if (id === 'trail') { m.root.position.x = 0.5; cols.forEach((c, i) => { for (let k = 0; k < 6; k++) mesh(new THREE.SphereGeometry(0.17 - k * 0.018, 10, 8), candy(c, { glow: 0.3 }), -0.35 - k * 0.27, 1.75 - i * 0.27, -0.7, o); }); }
      if (id === 'confetti') for (let i = 0; i < 46; i++) { const c = mesh(new THREE.BoxGeometry(0.13, 0.09, 0.02), candy(cols[i % 6], { glow: 0.3 }), Math.sin(i * 7.3) * 1.35, 1.15 + Math.cos(i * 4.1) * 1.2, i % 4 ? -0.9 : 1, o); c.rotation.set(i, i * 2, i * 3); }
      if (kind === 'prop' && id !== 'trail' && id !== 'confetti' && id !== 'firefly' && id !== 'wings') { cam.position.set(0, id === 'crown' ? 2.5 : 1.5, 4.6); cam.lookAt(0, id === 'crown' ? 2.1 : 1.35, 0); } else { cam.position.set(0, 1.5, 5.5); cam.lookAt(0, 1.15, 0); }
    }
    renderer.render(sc, cam); g.drawImage(renderer.domElement, 0, 0, S, S); thumbs[kind + id] = out.toDataURL('image/webp', 0.9); sc.remove(o);
    o.traverse((x) => { if (x.isMesh) { x.geometry.dispose(); x.material.map?.dispose(); x.material.dispose(); } });
  }
  renderer.setPixelRatio(pr); renderer.setSize(size.x, size.y, false);
}

export function refreshCoins() { for (const e of document.querySelectorAll('[data-coins]')) e.innerHTML = coin + save.coins; }

// onPreview(look, tab)：把试穿搭配交给主场景里的角色
export function createShop({ renderer, env, onPreview, onClose }) {
  let tab = 'prop', focus = null;
  const lookOf = () => { if (!focus) return loadout(); if (tab === 'prop') return loadout({ props: [...new Set([...save.props, focus])] }); return loadout({ [tab]: focus }); };
  const say = (t, bad) => { $('shopMsg').textContent = t; $('shopMsg').classList.toggle('bad', !!bad); };
  function draw() {
    $('shopTabs').innerHTML = Object.entries(TABS).map(([k, n]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('');
    $('shopGrid').innerHTML = Object.entries(CATALOG[tab]).map(([id, it]) => {
      const own = owned(tab, id), on = equipped(tab, id), label = !own ? `${coin}${it.price}` : on ? (tab === 'prop' ? '卸下' : '使用中') : '装备';
      const extra = tab === 'weapon' ? `<small class="stat">射速 ${(1 / it.gap).toFixed(1)}/秒 · 单发 ${it.pellets > 1 ? `${it.dmg}×${it.pellets}` : it.dmg} · 弹匣 ${it.mag}</small>` : '';
      return `<article data-id="${id}" class="${on ? 'on' : ''}${focus === id ? ' focus' : ''}"><img src="${thumbs[tab + id]}" alt=""><h3>${it.name}</h3><p>${it.desc}</p>${extra}<button data-act="${id}" class="${own ? (on ? 'using' : 'own') : save.coins < it.price ? 'poor' : 'price'}" ${on && tab !== 'prop' ? 'disabled' : ''}>${label}</button></article>`;
    }).join('');
    refreshCoins();
  }
  const note = () => say(tab === 'weapon' ? '所有武器的每秒伤害和装弹时间都一样，只是手感不同' : tab === 'skin' ? '点一下卡片就能试穿，皮肤只改变外观' : '道具可以同时装备多个');
  $('shopTabs').onclick = (e) => { const t = e.target.dataset.tab; if (!t) return; tab = t; focus = null; sfx.play('ui'); note(); draw(); onPreview(lookOf(), tab); };
  $('shopGrid').onclick = (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act, card = e.target.closest('article'); if (!card) return; focus = card.dataset.id;
    if (act) {
      const it = CATALOG[tab][act];
      if (!owned(tab, act)) { if (buy(tab, act)) { sfx.play('kill'); say(`买到「${it.name}」，已经装备好了`); } else { sfx.play('bonk'); say(`还差 ${it.price - save.coins} 金币，多打几局就够了`, true); } } else { equip(tab, act); sfx.play('pickup'); say(equipped(tab, act) ? `已装备「${it.name}」` : `已卸下「${it.name}」`); if (!equipped(tab, act)) focus = null; }
    } else sfx.play('ui');
    draw(); onPreview(lookOf(), tab);
  };
  $('shopBack').onclick = () => { sfx.play('ui'); onClose(); };
  return { open() { if (!thumbs) renderThumbs(renderer, env); focus = null; note(); draw(); onPreview(lookOf(), tab); } };
}
