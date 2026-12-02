const PREFIX = 'toby:';

function storage() {
  return globalThis.localStorage;
}

export function load(key, fallback) {
  try {
    const raw = storage().getItem(PREFIX + key);
    if (raw === null || raw === undefined) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    storage().setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: keep the app running without persisting.
  }
}

export function keys() {
  try {
    const s = storage();
    const out = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && k.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
    }
    return out;
  } catch {
    return [];
  }
}

// Like save(), but reports whether the value was actually stored.
export function saveChecked(key, value) {
  try {
    const s = storage();
    const text = JSON.stringify(value);
    s.setItem(PREFIX + key, text);
    return s.getItem(PREFIX + key) === text;
  } catch {
    return false;
  }
}
