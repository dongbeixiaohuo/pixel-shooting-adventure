const PROFILE_ROWS = [
  ['basic_knife', 'blade', 760, -420, 0.42, 90, 45, 'triangle'],
  ['combat_knife', 'heavy-blade', 390, -250, 0.58, 180, 90, 'saw'],
  ['pierce_lance', 'lance', 620, -180, 0.32, 150, 70, 'triangle'],
  ['orbit_blade', 'orbit', 510, 170, 0.18, 220, 90, 'sine'],
  ['scatter_fang', 'scatter', 680, -330, 0.65, 120, 70, 'square'],
  ['pulse_rifle', 'rifle', 240, 90, 0.24, 85, 38, 'square'],
  ['void_repeater', 'void-rifle', 190, -80, 0.20, 110, 42, 'square'],
  ['thunder_bow', 'electric-bow', 430, 480, 0.12, 260, 100, 'triangle'],
  ['chrono_cannon', 'cannon', 82, -34, 0.78, 420, 160, 'sine'],
  ['singularity_lotus', 'gravity', 150, -70, 0.15, 360, 130, 'sine'],
  ['starfall_staff', 'magic', 540, 310, 0.08, 260, 90, 'triangle'],
  ['prism_beam', 'beam', 690, 120, 0.06, 480, 180, 'sine'],
  ['rune_codex', 'rune', 470, -110, 0.10, 320, 120, 'triangle'],
  ['spirit_bell', 'bell', 740, -20, 0.02, 520, 170, 'sine'],
  ['corrosive_hex', 'curse', 135, 95, 0.28, 380, 135, 'saw']
];

export const WEAPON_AUDIO_PROFILES = Object.freeze(Object.fromEntries(
  PROFILE_ROWS.map(([id, type, baseHz, sweep, noise, durationMs, cooldownMs, wave]) => [
    id,
    Object.freeze({ id, type, baseHz, sweep, noise, durationMs, cooldownMs, wave, gain: 0.72 })
  ])
));

export const SHARED_AUDIO_CUES = Object.freeze([
  'combat:enemy-hit',
  'combat:enemy-kill',
  'combat:player-hit',
  'combat:shield-hit',
  'combat:critical',
  'combat:perfect-dodge',
  'progression:draft-ready',
  'progression:upgrade-success',
  'progression:forge-ready',
  'progression:forge',
  'progression:missing',
  'progression:evolve',
  'event:clear',
  'event:boss-enter',
  'event:boss-kill',
  'event:low-health',
  'event:reveal-common',
  'event:reveal-rare',
  'event:reveal-mythic',
  'ui:open',
  'ui:close',
  'ui:focus',
  'ui:confirm',
  'ui:deny'
]);

export const SHARED_AUDIO_PROFILES = Object.freeze({
  'combat:enemy-hit': cue(260, -90, 0.42, 85, 'impact'),
  'combat:enemy-kill': cue(180, -120, 0.62, 190, 'impact'),
  'combat:player-hit': cue(110, -45, 0.70, 240, 'impact'),
  'combat:shield-hit': cue(820, -260, 0.16, 170, 'glass'),
  'combat:critical': cue(960, 380, 0.22, 150, 'spark'),
  'combat:perfect-dodge': cue(520, 620, 0.08, 320, 'spark'),
  'progression:draft-ready': cue(440, 440, 0.02, 300, 'ui'),
  'progression:upgrade-success': cue(520, 520, 0.04, 360, 'ui'),
  'progression:forge-ready': cue(330, 330, 0.12, 260, 'metal'),
  'progression:forge': cue(120, -30, 0.58, 420, 'metal'),
  'progression:missing': cue(170, -80, 0.08, 180, 'deny'),
  'progression:evolve': cue(240, 780, 0.08, 680, 'spark'),
  'event:clear': cue(390, 520, 0.08, 520, 'event'),
  'event:boss-enter': cue(72, -18, 0.46, 760, 'event'),
  'event:boss-kill': cue(96, 620, 0.58, 900, 'event'),
  'event:low-health': cue(86, 0, 0.03, 260, 'alarm'),
  'event:reveal-common': cue(420, 240, 0.04, 460, 'reveal'),
  'event:reveal-rare': cue(520, 420, 0.04, 620, 'reveal'),
  'event:reveal-mythic': cue(620, 720, 0.06, 820, 'reveal'),
  'ui:open': cue(420, 120, 0.01, 100, 'ui'),
  'ui:close': cue(360, -100, 0.01, 90, 'ui'),
  'ui:focus': cue(640, 40, 0.01, 70, 'ui'),
  'ui:confirm': cue(520, 260, 0.01, 140, 'ui'),
  'ui:deny': cue(180, -60, 0.02, 140, 'deny')
});

function cue(baseHz, sweep, noise, durationMs, type) {
  return Object.freeze({ baseHz, sweep, noise, durationMs, type, wave: 'triangle', gain: 0.68, cooldownMs: 45 });
}
