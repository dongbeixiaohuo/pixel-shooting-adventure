// Derived from the three selected ranks. Different pick orders always converge.
const twin = { name: '雷火双星', detail: '焰轮出手时，两颗雷星追击' };
const sun = { name: '巡日焰灵', detail: '焰灵环绕，走位时也会自动开火' };
const mirror = { name: '镜返星雨', detail: '格挡、抵伤或裂时斩射出三枚镜刃' };
const trio = { name: '三相共鸣', detail: '双星追击、焰灵和镜返同时生效' };

export const evolutions = [
  { name: '赤焰天陨', detail: '裂时斩引落陨星，炸开整片火海' },
  { name: '万雷归一', detail: '裂时斩唤来三重落雷，跨屏连锁' },
  { name: '千镜幻影', detail: '裂时斩召出两道分身，交叉追斩' },
  { name: trio.name, detail: '三相共鸣，裂时斩连发镜刃、落雷和陨星', art: '时空主宰' }
];

export function fusionOf({ power, pierce, vitality, rush }) {
  if (rush) {
    if (power === 3) return evolutions[0];
    if (pierce === 3) return evolutions[1];
    if (vitality === 3) return evolutions[2];
  }
  if (power && pierce && vitality && rush) return evolutions[3];
  if (power && pierce) return vitality ? trio : twin;
  if (vitality && (power || pierce)) return power ? sun : mirror;
  return null;
}

// World time controls both the muzzle and sprite, even during afterglow.
export function sunPosition(player, worldMs) {
  const angle = worldMs / 390;
  return { x: player.x + player.width / 2 + Math.cos(angle) * 41,
    y: player.y + player.height / 2 + Math.sin(angle) * 30 };
}

export function fireSparks(game, kind) {
  const m = game.quickRun?.breaker;
  if (!m || game.testModes?.crown || game.tutorial?.active) return;
  const sun = kind === 'sun', mirror = kind === 'mirror';
  const now = game.worldTimeMs;
  if (sun && (!m.power || !m.vitality || now < m.sunAt)) return;
  if (mirror && (!m.pierce || !m.vitality || now < m.mirrorAt)) return;
  const p = game.player;
  const origin = sun ? sunPosition(p, now) : { x: p.x + p.width / 2, y: p.y + p.height / 2 };
  const target = game.getNearestEntityTarget(origin);
  if (!target) return;
  if (sun) m.sunAt = now + 640;
  if (mirror) m.mirrorAt = now + 380;
  const aim = Math.atan2(target.y + target.height / 2 - origin.y, target.x + target.width / 2 - origin.x);
  const colors = sun ? ['#ff9435'] : mirror ? ['#52ffc8', '#c2a1ff', '#52ffc8'] : ['#b583ff', '#ff8c35'];
  game.pushPlayerProjectiles(colors.map((color, i) => {
    const a = aim + (i - (colors.length - 1) / 2) * (mirror ? 0.98 : 1.64);
    return { owner: 'player', weaponId: 'basic_knife', triggered: true, spark: kind, sweep: true, color,
      x: origin.x - 4, y: origin.y - 4, width: 8, height: 8, radius: 4,
      vx: Math.cos(a) * 530, vy: Math.sin(a) * 530, homingStrength: 7.5, homingRange: 960,
      ageMs: 0, lifeMs: 1860, damage: sun ? 4 : 3, pierceLeft: 1,
      visualType: 'spirit_bolt', trail: [], trailMaxSegments: 10 };
  }));
  if (!sun) game.audio?.playAccent?.('spark', 230, mirror ? 990 : 740, 0.12, 0.032);
}
