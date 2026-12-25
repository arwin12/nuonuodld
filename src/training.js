// 训练场面板：命中统计、60 秒挑战、训练选项
import { sfx } from 'nono/kit';
import { WEAPONS, save, persist } from 'nono/store';

const $ = (id) => document.getElementById(id), LEN = 60;
export function createTraining({ game, pop, toast }) {
  const S = { on: false, noCd: false, assist: true, weapon: null };
  let st, ch = null, uiT = 0; // ch: 进行中的挑战
  const zero = () => ({ shots: 0, hits: 0, tens: 0, ko: 0, dmg: 0, log: [], best: 0, score: 0 });
  st = zero();
  const pct = (s) => (s.shots ? Math.round(s.hits / s.shots * 100) : 0);
  const add = (k, n = 1) => { st[k] += n; if (ch) ch[k] += n; };
  function draw() {
    const now = game.world.t, s = ch || st; st.log = st.log.filter(([t]) => now - t < 3); const dps = Math.round(st.log.reduce((a, [, d]) => a + d, 0) / 3); st.best = Math.max(st.best, dps); if (ch) ch.best = Math.max(ch.best, dps);
    $('tStats').innerHTML = (ch ? `<p class="big"><span>得分</span><b>${ch.score}</b></p>` : '') + [['命中率', pct(s) + '%'], ['10 环', s.tens], ['击倒', s.ko], ['每秒伤害', dps], ['最高秒伤', s.best]].map(([a, b]) => `<p><span>${a}</span><b>${b}</b></p>`).join('');
    $('time').textContent = ch ? `0:${String(Math.ceil(ch.left)).padStart(2, '0')}` : '训练场'; $('time').classList.toggle('low', !!ch && ch.left <= 10);
    const lab = (id, t, on) => { const e = $(id); e.querySelector('span').textContent = t; e.classList.toggle('on', !!on); };
    lab('tGo', ch ? '结束挑战' : '60 秒挑战', ch); lab('tCd', S.noCd ? '无冷却：开' : '无冷却：关', S.noCd); lab('tAim', S.assist ? '辅助瞄准：开' : '辅助瞄准：关', S.assist); lab('tHero', game.player.skin.name); lab('tGun', game.player.w.name);
  }
  function finish(show) {
    const c = ch; ch = null; if (!c || !show) { draw(); return; } const old = save.trainBest || 0, rec = c.score > old; if (rec) { save.trainBest = c.score; persist(); }
    sfx.play('end'); $('tResult').innerHTML = `<h2>${rec ? '新纪录！' : '挑战结束'}</h2><b>${c.score}</b><p>命中率 ${pct(c)}% · 10 环 ${c.tens} 次 · 击倒 ${c.ko} 个</p><p>最高纪录 ${Math.max(old, c.score)}</p>`; $('tResult').classList.add('on'); clearTimeout(finish.t); finish.t = setTimeout(() => $('tResult').classList.remove('on'), 6000); draw();
  }
  return Object.assign(S, {
    enter() { S.on = game.training = true; ch = null; st = zero(); document.body.classList.add('train'); $('tResult').classList.remove('on'); draw(); },
    leave() { S.on = game.training = false; ch = null; S.weapon = null; document.body.classList.remove('train'); $('tResult').classList.remove('on'); $('time').classList.remove('low'); },
    challenge() { if (ch) { finish(false); toast('挑战已取消'); return; } ch = { ...zero(), left: LEN }; S.noCd = false; /* 挑战统一用正常冷却，成绩才有可比性 */ $('tResult').classList.remove('on'); sfx.play('go'); toast('60 秒内尽量多得分，移动靶得分<b>翻倍</b>'); draw(); },
    cooldown() { if (ch) { toast('挑战中技能要正常冷却'); return; } S.noCd = !S.noCd; sfx.play('ui'); draw(); }, aim() { S.assist = !S.assist; sfx.play('ui'); draw(); },
    clear() { st = zero(); sfx.play('ui'); draw(); },
    nextWeapon() { const k = Object.keys(WEAPONS); S.weapon = k[(k.indexOf(game.player.look.weapon) + 1) % k.length]; return S.weapon; },
    cancel() { ch = null; },
    shot(n) { add('shots', n); },
    damage(t, d) {
      if (!t.tg) return; const ring = game.ringHit, k = t.tg.kind === 'move' ? 2 : 1; add('dmg', d); st.log.push([game.world.t, d]);
      if (ring) { add('hits'); if (ring === 10) add('tens'); if (t.tg.kind !== 'egg') { const p = t.center(); p.y += 1.7; pop('ring' + (ring === 10 ? ' ten' : ''), ring + ' 环', p, 800); } }
      if (ch) ch.score += Math.round((ring || d / 3) * k);
    },
    ko(t) { add('ko'); if (ch) ch.score += t.tg.kind === 'move' ? 40 : 20; draw(); },
    tick(dt) {
      if (!S.on) return; const p = game.player; if (S.noCd) p.specCd = Math.min(p.specCd, 0.35);
      if (ch && (ch.left -= dt) <= 0) finish(true); if ((uiT -= dt) <= 0) { uiT = 0.15; draw(); }
    },
  });
}
