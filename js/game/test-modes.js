// Session-local switches. Taint is independent of their current state.
export class TestModes {
  constructor() { this.reset(); }
  reset() {
    this.god = this.crown = this.tainted = this.inRun = false;
    this.cancelActivation();
  }
  cancelActivation() { this.generation = (this.generation ?? 0) + 1; this.loading = false; }
  beginRun(testOrigin = false) {
    if (this.inRun) { this.god = false; this.crown = false; }
    this.cancelActivation();
    this.inRun = true;
    this.tainted = testOrigin || this.god || this.crown;
  }
  toggle(flag) {
    if (!['god', 'crown'].includes(flag)) return false;
    this[flag] = !this[flag];
    if (this.inRun && this[flag]) this.tainted = true;
    return true;
  }
  getView() {
    const active = [this.god && '无限生命', this.crown && '终焉星冕'].filter(Boolean).join(' + ');
    return { god: this.god, crown: this.crown, tainted: this.tainted, loading: this.loading,
      label: this.tainted ? `测试局 · ${active || '本局不保存成绩'}` : active ? `下局测试 · ${active}` : '' };
  }
}

export function parseTestCode(value) {
  return { IDDQD: 'god', IDKFA: 'crown' }[String(value ?? '').trim().toUpperCase()] ?? null;
}

export function saveTestPreference(storage, profileKey, key, value, allowedKeys) {
  if (!allowedKeys.includes(key) || typeof value !== 'boolean') return false;
  try {
    if (!storage?.getItem || !storage?.setItem) return false;
    const raw = storage.getItem(profileKey);
    const profile = raw === null ? {} : JSON.parse(raw);
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return false;
    profile.settings = { ...profile.settings, [key]: value };
    storage.setItem(profileKey, JSON.stringify(profile));
    return storage.getItem(profileKey) === JSON.stringify(profile);
  } catch { return false; }
}
