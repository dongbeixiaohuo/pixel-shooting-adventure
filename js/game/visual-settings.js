export const VISUAL_SETTING_KEYS = Object.freeze(['reduceShake', 'reduceFlashes', 'reduceBackgroundMotion']);

export function normalizeVisualSettings(settings) {
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
  return Object.fromEntries(VISUAL_SETTING_KEYS.map((key) => [
    key, typeof settings?.[key] === 'boolean' ? settings[key] : reducedMotion
  ]));
}
