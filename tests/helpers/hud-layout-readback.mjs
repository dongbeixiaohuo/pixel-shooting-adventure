// Self-contained DOM measurement, also runnable in the CI browser context.
export function readHudLayout({ allowHeaderScroll = false } = {}) {
  const issues = [];
  const visible = (el) => {
    if (!el || !el.getClientRects().length || el.closest('.hidden, [hidden]')) return false;
    if (getComputedStyle(el).visibility !== 'visible') return false;
    for (let parent = el; parent; parent = parent.parentElement)
      if (Number(getComputedStyle(parent).opacity) === 0) return false;
    return true;
  };
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    let x = r.x, y = r.y, right = r.right, bottom = r.bottom;
    for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const style = getComputedStyle(parent), box = parent.getBoundingClientRect();
      if (style.display === 'contents') continue;
      if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
        x = Math.max(x, box.left); right = Math.min(right, box.right);
      }
      if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) {
        y = Math.max(y, box.top); bottom = Math.min(bottom, box.bottom);
      }
    }
    return { x, y, right, bottom, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
  };
  const fields = [...document.querySelectorAll('.hud-group > *, #timeBadge, #rankedRunStatus, #quickProgress, #tutorialPanel, .threat-panel')]
    .filter(visible).map(el => ({ label: el.id || el.textContent.trim(), ...rect(el) })).filter(r => r.width && r.height);
  const hud = document.querySelector('.hud');
  if (!visible(hud)) issues.push('Gameplay HUD is missing');
  const header = document.querySelector('.combat-header');
  if (!allowHeaderScroll && getComputedStyle(header).display !== 'contents'
    && header.scrollHeight > header.clientHeight + 1) issues.push('Normal-size status requires scrolling');
  if (!matchMedia('(any-pointer: coarse)').matches && innerWidth / innerHeight >= 2 && innerHeight <= 500) {
    const battlefield = document.getElementById('gameCanvas').getBoundingClientRect();
    if (hud.getBoundingClientRect().right > battlefield.left - 4)
      issues.push('Wide keyboard HUD covers the battlefield instead of its left gutter');
    if (document.querySelector('.battle-guidance').getBoundingClientRect().left < battlefield.right + 4)
      issues.push('Wide keyboard guidance covers the battlefield instead of its right gutter');
  }
  if (visible(header) && header.scrollWidth > header.clientWidth + 1) issues.push('Combat header content overflows');
  if (visible(hud) && hud.scrollWidth > hud.clientWidth + 1) issues.push('HUD content overflows its panel');
  for (const field of fields) {
    if (field.x < -1 || field.right > innerWidth + 1) issues.push(`${field.label} outside viewport`);
    if (field.y < -1 || field.bottom > innerHeight + 1) issues.push(`${field.label} outside viewport height`);
  }
  const landscape = visible(document.getElementById('landscapeScene'));
  const extraCues = landscape ? ', #riftMeter, .time-resources, #edgeCues, #testModeBadge' : '';
  const cues = [...document.querySelectorAll('.hud, #timeBadge, #rankedRunStatus, #quickProgress, #tutorialPanel, .threat-panel, #messageLine, .mobile-control-button, [data-mobile-joystick]' + extraCues)]
    .filter(visible).map(el => ({ label: el.id || el.dataset.inputCode || el.className, ...rect(el) })).filter(r => r.width && r.height);
  const canvas = document.getElementById('gameCanvas');
  const battlefield = rect(canvas);
  for (const id of ['healthValue', 'timeBadge']) {
    const field = document.getElementById(id), box = rect(field);
    if (!allowHeaderScroll && (!visible(field) || !box.width || !box.height)) issues.push(`${id} is not readable`);
  }
  if (canvas.width !== 800 || canvas.height !== 600) issues.push('Logical battlefield size changed');
  if (battlefield.width < 280 || battlefield.height < 210) issues.push('Battlefield is too small or collapsed');
  if (Math.abs(battlefield.width / battlefield.height - 4 / 3) > 0.005) issues.push('Battlefield aspect ratio changed');
  for (const cue of cues) {
    if (cue.x < -1 || cue.right > innerWidth + 1 || cue.y < -1 || cue.bottom > innerHeight + 1)
      issues.push(`${cue.label} outside viewport`);
    if (Math.min(cue.right, battlefield.right) - Math.max(cue.x, battlefield.x) > 1
      && Math.min(cue.bottom, battlefield.bottom) - Math.max(cue.y, battlefield.y) > 1)
      issues.push(`${cue.label} covers the playable battlefield`);
  }
  for (const button of document.querySelectorAll('.hud button, #tutorialPanel button, .mobile-control-button')) {
    if (!visible(button) || button.disabled) continue;
    const box = rect(button);
    if (!box.width || !box.height) continue;
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    if (!button.contains(hit)) issues.push(`${button.id || button.dataset.inputCode} is not pointer-accessible`);
  }
  for (let i = 0; i < cues.length; i += 1) {
    for (const b of cues.slice(i + 1)) {
      const a = cues[i];
      if (Math.min(a.right, b.right) - Math.max(a.x, b.x) > 1
        && Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 1) issues.push(`${a.label} overlaps ${b.label}`);
    }
  }
  const count = document.getElementById('upgradeReadyCount');
  if (count?.hidden && count.getClientRects().length) issues.push('Hidden upgrade count is still painted');
  return { issues, viewport: { width: innerWidth, height: innerHeight }, battlefield, fields, cues };
}
