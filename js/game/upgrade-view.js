import { applyUpgrade, getUpgradeQuote } from '../core/progression.js';
import { GEM_LABELS } from './narrative-data.js';

const NAMES = { speed: '移动更快', bulletSize: '投射刃更宽、更有力', shootingSpeed: '攻击更快', health: '生命上限提升', shield: '获得一层护盾' };
const SIGNS = { speed: '↗', bulletSize: '✦', shootingSpeed: '»', health: '+', shield: '◇' };
const PATHS = { tempo: '更快释放', burst: '单发爆发', crit: '单发强化', control: '回旋穿透', pierce: '连续贯穿' };
const CATALYSTS = { attack_core: '强攻协议密钥', speed_core: '迅捷协议密钥', precision_core: '精准协议密钥', magnet_core: '引力协议密钥' };
export const escapeUpgradeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const esc = escapeUpgradeText;
const pct = (before, after) => Math.round((after / before - 1) * 100);

// Derive benefits from the same upgrade operation on copies, never a second growth table.
export function regularUpgradePresentation(quote, progression) {
  const next = { ...progression };
  if (!quote.capped) applyUpgrade(next, { [quote.gemType]: quote.cost }, quote.id);
  let benefit = '已达上限';
  if (!quote.capped) {
    if (quote.id === 'speed') benefit = `移动速度 +${pct(progression.speed, next.speed)}%`;
    if (quote.id === 'shootingSpeed') benefit = `基础攻击间隔缩短 ${-pct(progression.shootCooldownMs, next.shootCooldownMs)}%`;
    if (quote.id === 'health') benefit = '最大生命 +20，同时恢复 20 生命';
    if (quote.id === 'shield') benefit = '增加 1 层护盾，抵挡一次伤害';
    if (quote.id === 'bulletSize') {
      benefit = `刃幅 +${pct(progression.bladeSizeMultiplier ?? 1, next.bladeSizeMultiplier)}% · 伤害倍率 +${pct(progression.bladeDamageMultiplier ?? 1, next.bladeDamageMultiplier)}%`;
      const pierce = next.bladePierceBonus - (progression.bladePierceBonus ?? 0);
      if (pierce > 0) benefit += ` · 贯穿 +${pierce}`;
    }
  }
  return { title: NAMES[quote.id] ?? quote.label, benefit, sign: SIGNS[quote.id] ?? '+' };
}

export function weaponActionState(gems, weapon) {
  if (!weapon) return { ready: false, label: '暂无武器' };
  if (weapon.masteryState === 'active') return { ready: false, label: '武器已完全成长', complete: true };
  if (weapon.masteryState === 'ready') {
    const ready = weapon.masteries.some(item => (gems.advanced ?? 0) >= item.cost);
    return { ready, label: ready ? '可选择专精' : '专精材料不足' };
  }
  if (weapon.evolutionState === 'ready') {
    const ready = weapon.level >= weapon.maxLevel || Boolean(weapon.forgeQuote?.affordable);
    return { ready, label: ready ? '可进化' : '进化材料不足' };
  }
  if (!weapon.next) return { ready: false, label: '等待进化密钥' };
  return { ready: Boolean(weapon.forgeQuote?.affordable), label: weapon.forgeQuote?.affordable ? '可升级' : '升级材料不足' };
}

export function weaponBenefitLines(current, next) {
  if (!next) return [];
  const changes = [];
  for (const [key, label, suffix] of [
    ['projectileCount', '每轮弹数', ''], ['damage', '单发伤害', ''],
    ['cooldownMs', '攻击间隔', 'ms'], ['pierce', '贯穿目标数', ''],
    ['projectileSize', '投射物尺寸', 'px'], ['blastRadius', '爆炸半径', 'px'],
    ['chainJumps', '连锁次数', ''], ['zoneRadius', '区域半径', 'px'],
    ['summonCount', '召唤数量', ''], ['dotDps', '持续伤害', '/秒']
  ]) {
    if (Number.isFinite(next[key]) && current[key] !== next[key]) {
      changes.push(`${label} ${current[key] ?? 0} → ${next[key]}${suffix}`);
    }
  }
  return changes;
}

function price(type, held, cost, ready) {
  return `<span class="upgrade-price" data-ready="${ready}"><span><i class="gem ${esc(type)}" aria-hidden="true"></i>花费 <b>${cost}</b> ${esc(GEM_LABELS[type])}</span><small>持有 ${held}${held < cost ? ` · 还差 ${cost - held}` : ' · 材料充足'}</small></span>`;
}

function renderRegular(gems, progression, draft) {
  const charges = draft.charges ?? 0;
  const quotes = (draft.options ?? []).map(id => getUpgradeQuote(progression, gems, id)).filter(Boolean);
  if (charges <= 0 || !quotes.length) {
    const complete = ['speed', 'bulletSize', 'shootingSpeed', 'health', 'shield'].every(id => getUpgradeQuote(progression, gems, id).capped);
    return `<div class="upgrade-empty"><span aria-hidden="true">${complete ? '✓' : '◇'}</span><h3>${complete ? '角色强化已完成' : '下一关，还能继续变强'}</h3><p>${complete ? '全部能力已达上限。' : '等待清关机会：清理下一关后，再从新选项中选择一项。'}</p><p>武器升级独立计算，不占清关机会。</p></div>`;
  }
  return `<div class="upgrade-section-intro"><h3>${draft.firstGuide ? '先选一个，感受变强' : '这次想怎样变强？'}</h3><p>${draft.firstGuide ? '二选一' : `${quotes.length === 3 ? '三' : quotes.length}选一`} · 每次消耗 1 次清关机会和对应材料。</p></div>
    <div class="upgrade-choice-grid">${quotes.map(quote => {
      const copy = regularUpgradePresentation(quote, progression);
      return `<article class="upgrade-choice" data-affordable="${quote.affordable}">
        <div class="upgrade-choice-heading"><span class="upgrade-glyph" aria-hidden="true">${copy.sign}</span><div><h4>${esc(copy.title)}</h4><small>${esc(quote.label)} · Lv.${quote.level}${quote.capped ? ' MAX' : ` → ${quote.level + 1}`}</small></div></div>
        <p class="upgrade-benefit">${esc(copy.benefit)}</p>
        ${quote.capped ? '<p>已达上限</p>' : price(quote.gemType, quote.held, quote.cost, quote.affordable)}
        <button class="upgrade-option" data-upgrade="${quote.id}" data-material-ready="${quote.affordable}" data-affordable="${quote.affordable}" ${quote.affordable ? '' : 'disabled'}>${quote.capped ? '已达上限' : quote.affordable ? '选择此强化' : `还差 ${quote.missing} 枚${esc(GEM_LABELS[quote.gemType])}`}</button>
        <details class="upgrade-details"><summary>数值与材料来源</summary><p>${esc(quote.currentValue)}${quote.nextValue ? ` → ${esc(quote.nextValue)}` : ''}</p><p>${esc(quote.sourceHint)}</p>${quote.gemType === 'ultimate' ? '<p>与武器升级共用奥术晶核。</p>' : ''}</details>
      </article>`;
    }).join('')}</div>`;
}

function statDetails(current, next, scope) {
  return `<details class="upgrade-details"><summary>完整数值与计算口径</summary><p>${['damage', 'projectileCount', 'cooldownMs', 'projectileSize', 'pierce', 'estimatedDps'].map((key, i) => {
    const label = ['单发伤害', '每轮弹数', '攻击间隔（ms）', '投射物尺寸（px）', '贯穿目标数', '理论输出（每秒）'][i];
    return `${label}：${current[key]}${next ? ` → ${next[key]}` : ''}`;
  }).join('<br>')}</p><p>${scope === 'fixed' ? '含本局固定强化和共鸣；不含威胁、反击等临时加成。' : '武器基础数值。'}理论输出不代表对所有目标的实际伤害。</p></details>`;
}

function effectPreview(current, next) {
  const lines = weaponBenefitLines(current, next);
  if (!next) return '';
  // A count diagram, not a simulated trajectory; valid for every weapon class.
  const count = next.projectileCount;
  return `<div class="upgrade-effect-preview"><span class="upgrade-shot-count" aria-hidden="true">${Array.from({ length: Math.min(8, count) }, () => '<i></i>').join('')}${count > 8 ? '+' : ''}</span><span>每轮 ${count} 发</span></div><ul class="upgrade-deltas">${lines.map(line => `<li>${esc(line)}</li>`).join('')}</ul>`;
}

function renderWeapon(gems, weapon, pendingMastery) {
  if (!weapon) return '';
  const state = weaponActionState(gems, weapon);
  const phase = weapon.masteryState === 'active' ? 3 : weapon.evolutionState === 'active' ? 2 : weapon.evolutionState === 'ready' || !weapon.next ? 1 : 0;
  const title = weapon.evolution?.name && weapon.evolutionState === 'active' ? weapon.evolution.name : weapon.name;
  let actions = '';
  if (state.complete) {
    actions = `<div class="upgrade-complete"><strong>✓ 武器已完全成长</strong><p>最终专精：${esc(weapon.mastery.name)} · 本局已锁定</p></div>`;
  } else if (weapon.masteryState === 'ready') {
    actions = `<h3>最后一步：选择专精</h3><p class="upgrade-section-note">只消耗魂质碎片，不占清关机会。最终专精不可逆，确认后本局不能更改。</p><div class="upgrade-route-grid">${weapon.masteries.map(item => {
      const ready = (gems.advanced ?? 0) >= item.cost;
      return `<article class="upgrade-route"><h4>${esc(item.name)}</h4><p>${item.id === 'overdrive' ? '强化单次攻击，攻击间隔更长。' : '更快释放，追加贯穿。'}</p>${effectPreview(weapon.current, item.preview)}${price('advanced', gems.advanced ?? 0, item.cost, ready)}<button type="button" data-upgrade="mastery:${esc(item.id)}" ${ready ? '' : 'disabled'}>选择${esc(item.name)}</button></article>`;
    }).join('')}</div>`;
    const selected = weapon.masteries.find(item => item.id === pendingMastery);
    if (selected) actions += `<div class="upgrade-confirm" role="group" aria-labelledby="masteryConfirmTitle" tabindex="-1"><h4 id="masteryConfirmTitle">确认锁定「${esc(selected.name)}」？</h4><p>花费 ${selected.cost} 枚魂质碎片，确认后本局不可更改。</p><div><button type="button" data-confirm-mastery="${esc(selected.id)}">确认专精</button><button type="button" data-cancel-mastery="${esc(selected.id)}">再想想</button></div></div>`;
  } else if (weapon.evolutionState === 'ready') {
    actions = `<h3>选择你的进化方向</h3><p class="upgrade-section-note">${weapon.next ? '升级至 Lv.5 并进化，只收一次升级材料。' : '已经满级，进化不重复收费。'}以下对比当前装备，展示本次完整变化。</p><div class="upgrade-route-grid">${weapon.routes.map(route => `<article class="upgrade-route"><small>${esc(PATHS[route.path] ?? '武器进化')}</small><h4>${esc(route.name)}</h4>${effectPreview(weapon.current, route.preview)}${weapon.next ? price('ultimate', weapon.forgeQuote.held, weapon.forgeQuote.cost, state.ready) : '<p class="upgrade-free">密钥已获得 · 本次免费</p>'}<button type="button" data-upgrade="weapon:${esc(route.id)}" ${state.ready ? '' : 'disabled'}>${weapon.next ? '升级并进化' : '选择进化'} · ${esc(route.name)}</button><details class="upgrade-details"><summary>形态特性与取舍</summary><p>${esc(route.summary)}</p><p>相对未进化的 Lv.5：${esc(route.tradeoff?.summary)}</p></details></article>`).join('')}</div>`;
  } else if (weapon.next) {
    const quote = weapon.forgeQuote;
    actions = `<h3>Lv.${weapon.level} → Lv.${weapon.next.level}</h3>${effectPreview(weapon.current, weapon.next)}${price('ultimate', quote.held, quote.cost, quote.affordable)}<button class="primary-forge-action" data-upgrade="weapon" data-ready="${quote.affordable}" ${quote.affordable ? '' : 'disabled'}>${quote.affordable ? `升级至 Lv.${weapon.next.level}` : `还差 ${quote.missing} 枚奥术晶核`}</button><p class="upgrade-section-note">只消耗材料，不占清关机会。与攻击速度强化共用奥术晶核。</p><details class="upgrade-details"><summary>材料从哪里来？${weapon.level < 4 ? ' / 后续成长' : ''}</summary><p>${esc(quote.sourceHint)}。重复武器棱核转化为 1 枚奥术晶核。</p>${weapon.level < 4 ? `<p>Lv.5 后使用${esc(CATALYSTS[weapon.catalyst?.id] ?? '对应密钥')}选择进化，再解锁最终专精。</p>` : ''}</details>${weapon.next.level === weapon.maxLevel ? `<p class="upgrade-section-note">先升满级；${esc(CATALYSTS[weapon.catalyst?.id] ?? '对应密钥')}未获得，获得后再选择进化，不重复收费。</p>` : ''}`;
  } else {
    actions = `<div class="upgrade-empty"><h3>等级已满，等待进化</h3><p>还需${esc(CATALYSTS[weapon.catalyst?.id] ?? '对应密钥')}，通过 Boss 战解锁。获得后再来选择进化，不重复收取升级材料。</p></div>`;
  }
  return `<div class="weapon-upgrade-card" data-ready="${state.ready}" style="--branch-color:${esc(weapon.branchColor ?? '#5ee7ff')}"><div class="upgrade-weapon-heading"><div class="weapon-art" data-art="${esc(weapon.artKey ?? 'blade')}" aria-hidden="true"><span class="weapon-art-a"></span><span class="weapon-art-b"></span></div><div><small>当前装备 · ${esc(weapon.branchName)}</small><h3>${esc(title)} <span>Lv.${weapon.level}</span></h3><span class="weapon-action-status" data-ready="${state.ready}" data-complete="${Boolean(state.complete)}">${esc(state.label)}</span></div></div><ol class="upgrade-stages" aria-label="武器成长进度">${['升级', '进化', '专精'].map((label, i) => `<li ${i === Math.min(phase, 2) ? 'aria-current="step"' : ''} data-done="${phase > i}">${i + 1}. ${label}</li>`).join('')}</ol>${actions}${statDetails(weapon.current, weapon.next, weapon.current.scope ?? weapon.scope)}</div>`;
}

export function renderUpgradeContent({ gems, progression, weapon, draft, section, pendingMastery }) {
  return `<section id="characterUpgradePane" role="tabpanel" aria-labelledby="characterUpgradeTab" tabindex="0" ${section === 'character' ? '' : 'hidden'}>${renderRegular(gems, progression, draft)}</section>${weapon ? `<section id="weaponUpgradePane" role="tabpanel" aria-labelledby="weaponUpgradeTab" tabindex="0" ${section === 'weapon' ? '' : 'hidden'}>${renderWeapon(gems, weapon, pendingMastery)}</section>` : ''}`;
}
