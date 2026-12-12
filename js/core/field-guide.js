import guide from './field-guide.json' with { type: 'json' };

// Only campaign and survival show the codex. Native source modules and Node
// use the same data directly. Production fetches a hashed, optional asset.
let entries = import.meta.env?.DEV === false ? null : guide;
let pending;

export function guideText(id) {
  return entries?.[id];
}

export function loadFieldGuide() {
  if (entries || pending) return;
  pending = fetch(new URL('./field-guide.json', import.meta.url))
    .then(response => response.ok ? response.json() : null)
    .then(data => { entries = data; })
    .catch(() => { /* Keep gameplay available. Opening the codex retries. */ })
    .finally(() => { pending = null; });
}
