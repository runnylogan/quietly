// Promise forms of chrome.storage, written with callbacks so they work in every browser.
const get = (area, key, fallback) => new Promise((r) => chrome.storage[area].get({ [key]: fallback }, (v) => r(v[key])));
const set = (area, key, value) => new Promise((r) => chrome.storage[area].set({ [key]: value }, () => r()));

// A write the browser refused (no room left, say) only shows in lastError: for data that must not be lost in silence.
const setOrThrow = (area, key, value) => new Promise((resolve, reject) => chrome.storage[area].set({ [key]: value }, () => {
    const error = chrome.runtime?.lastError;
    if (error) reject(new Error(error.message)); else resolve();
}));
export const localSetOrThrow = (key, value) => setOrThrow("local", key, value);
export const syncSetOrThrow = (key, value) => setOrThrow("sync", key, value);

export const localGet = (key, fallback) => get("local", key, fallback);
export const localSet = (key, value) => set("local", key, value);
export const localSetAll = (values) => new Promise((r) => chrome.storage.local.set(values, () => r()));
export const localRemove = (keys) => new Promise((r) => chrome.storage.local.remove(keys, () => r()));
export const syncGet = (key, fallback) => get("sync", key, fallback);
export const syncSet = (key, value) => set("sync", key, value);
