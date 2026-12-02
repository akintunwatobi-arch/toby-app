// Saved data can be corrupt or restored from an odd file. These helpers keep a bad value from crashing a tab.
export const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const asObject = (v) => (isObj(v) ? v : {});
export const asArray = (v, isValid = () => true) => (Array.isArray(v) ? v.filter((x) => { try { return isValid(x); } catch { return false; } }) : []);
