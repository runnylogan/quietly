import test from "node:test";
import assert from "node:assert/strict";

const data = {};
let race = null;
// Save a rule while another writer sits between its read (the nth of the rules) and its write.
const saveDuringRead = (read, name) => new Promise((started) => { race = { read, started, message: 'AddCustomRule|' + JSON.stringify({ [name]: {} }) }; });
const local = {
    get(defaults, cb) { const out = Object.fromEntries(Object.keys(defaults).map(k => [k, structuredClone(k in data ? data[k] : defaults[k])])); let wait = 5;
        if ("customRuleLists" in defaults && race && --race.read === 0) { wait = 100; const r = race; race = null; r.saved = send(r.message); r.started(r.saved); }
        setTimeout(() => cb(out), wait); },
    set(obj, cb) { setTimeout(() => { Object.assign(data, structuredClone(obj)); cb && cb(); }, 5); },
    remove(keys, cb) { cb && cb(); }
};
let onMessage, onInstalled;
const shownOn = {};
const gone = async ({ tabId }) => { if (tabId === 99) throw new Error("No tab with id: 99"); };
const action = {
    getBadgeText: async (b) => { await gone(b); return shownOn[b.tabId] || ""; },
    setBadgeText: async (b) => { await gone(b); shownOn[b.tabId] = b.text; },
    setBadgeBackgroundColor: gone
};
const opened = [];
const noop = () => {};
globalThis.chrome = {
    storage: { local, sync: local, onChanged: { addListener: noop } },
    runtime: { onMessage: { addListener: (f) => { onMessage = f; } }, getURL: (p) => p,
        onInstalled: { addListener: (f) => { onInstalled = f; } } },
    action,
    tabs: { onUpdated: { addListener: noop }, create: ({ url }) => opened.push(url) }
};
globalThis.fetch = async () => ({ json: async () => ({}) });
await import("../Extension/background.js");

const send = (msg, sender = { tab: { id: 1, url: "https://fallback.test/" } }) => new Promise((resolve) => {
    if (onMessage(msg, sender, resolve) !== true) setTimeout(resolve, 100);
});

test("two rules saved back to back are both kept, and are stored before the reply", async () => {
    const a = send('AddCustomRule|{"auto:a.test:x":{}}');
    const b = send('AddCustomRule|{"auto:a.test:x:open":{}}');
    await Promise.all([a, b]);
    assert.deepEqual(Object.keys(data.customRuleLists).sort(), ["auto:a.test:x", "auto:a.test:x:open"]);
});

test("a rule that could not be stored is not reported as saved", async (t) => {
    const set = local.set;
    local.set = (obj, cb) => setTimeout(() => { chrome.runtime.lastError = { message: "QuotaExceededError" }; cb(); delete chrome.runtime.lastError; }, 5);
    t.after(() => { local.set = set; });
    const answer = (msg) => new Promise((resolve) => onMessage(msg, {}, resolve));
    assert.deepEqual(await answer('AddCustomRule|{"lost":{}}'), { ok: false, error: "QuotaExceededError" });
    assert.equal(data.customRuleLists.lost, undefined);
    assert.deepEqual(await answer("DeleteCustomRule|lost"), { ok: false, error: "QuotaExceededError" });
    local.set = set;
    assert.deepEqual(await answer('AddCustomRule|{"kept":{}}'), { ok: true });
});

test("a restore stops when the safety snapshot cannot be written", async (t) => {
    const set = local.set;
    local.set = (obj, cb) => { if (!("ruleBackups" in obj)) return set(obj, cb);
        setTimeout(() => { chrome.runtime.lastError = { message: "QuotaExceededError" }; cb(); delete chrome.runtime.lastError; }, 5); };
    t.after(() => { local.set = set; });
    const Backup = await import("../Extension/Backup.js");
    data.customRuleLists = { mine: { detectors: [], methods: [] } };
    delete data.ruleBackups;
    await assert.rejects(Backup.applyBackup({ format: "consent-o-matic-backup", version: 1, customRuleLists: {} }, "replace"), /safety copy.*QuotaExceededError/);
    assert.deepEqual(Object.keys(data.customRuleLists), ["mine"]);
});

test("a full store drops old snapshots rather than refusing the restore", async (t) => {
    const set = local.set;
    // Room for two snapshots and no more.
    local.set = (obj, cb) => { if (!(obj.ruleBackups?.length > 2)) return set(obj, cb);
        setTimeout(() => { chrome.runtime.lastError = { message: "QuotaExceededError" }; cb(); delete chrome.runtime.lastError; }, 5); };
    t.after(() => { local.set = set; });
    const Backup = await import("../Extension/Backup.js");
    const kept = { detectors: [], methods: [] };
    data.customRuleLists = { mine: kept };
    data.ruleBackups = ["newer", "older"].map((id) => ({ id, backup: { customRuleLists: { [id]: kept } } }));
    await Backup.applyBackup({ format: "consent-o-matic-backup", version: 1, customRuleLists: {} }, "replace");
    assert.deepEqual(data.customRuleLists, {});
    assert.deepEqual(data.ruleBackups.map((s) => Object.keys(s.backup.customRuleLists)[0]), ["mine", "newer"]);
});

test("a restore whose settings are refused does not report success", async (t) => {
    const set = local.set;
    t.after(() => { local.set = set; });
    const Backup = await import("../Extension/Backup.js");
    const backup = { format: "consent-o-matic-backup", version: 1, customRuleLists: { restored: { detectors: [], methods: [] } },
        ruleLists: ["https://lists.test/a.json"], consentValues: { A: true }, generalSettings: { hideInsteadOfPIP: true } };
    for (const refused of ["ruleLists", "consentValues", "generalSettings"]) {
        local.set = (obj, cb) => { if (!(refused in obj)) return set(obj, cb);
            setTimeout(() => { chrome.runtime.lastError = { message: "QuotaExceededError" }; cb(); delete chrome.runtime.lastError; }, 5); };
        data.customRuleLists = {};
        for (const key of ["ruleLists", "consentValues", "generalSettings"]) delete data[key];
        await assert.rejects(Backup.applyBackup(backup, "replace"), /rules were restored, but not all the settings: QuotaExceededError/, refused);
        assert.deepEqual(Object.keys(data.customRuleLists), ["restored"]);
        assert.deepEqual(["ruleLists", "consentValues", "generalSettings"].filter((key) => !(key in data)), [refused], "the others are still written");
    }
});

test("a full store does not push deleted rules out of history", async (t) => {
    const set = local.set;
    local.set = (obj, cb) => { if (!(obj.ruleBackups?.length > 1)) return set(obj, cb);
        setTimeout(() => { chrome.runtime.lastError = { message: "QuotaExceededError" }; cb(); delete chrome.runtime.lastError; }, 5); };
    t.after(() => { local.set = set; });
    const Backup = await import("../Extension/Backup.js");
    const kept = { detectors: [], methods: [] };
    data.customRuleLists = { mine: kept };
    data.ruleBackups = [{ id: 1, backup: { customRuleLists: { mine: kept, deleted: kept } } }];
    await assert.rejects(Backup.snapshotLocal("auto"), /QuotaExceededError/);
    assert.equal(data.ruleBackups[0].id, 1);
});

test("only a full store trims the history, and a restore that fails puts it back", async (t) => {
    const set = local.set;
    t.after(() => { local.set = set; });
    const refuse = (when, message) => { local.set = (obj, cb) => { if (!when(obj)) return set(obj, cb);
        setTimeout(() => { chrome.runtime.lastError = { message }; cb(); delete chrome.runtime.lastError; }, 5); }; };
    const Backup = await import("../Extension/Backup.js");
    const kept = { detectors: [], methods: [] };
    const restore = () => Backup.applyBackup({ format: "consent-o-matic-backup", version: 1, customRuleLists: {} }, "replace");
    const history = () => data.ruleBackups.map((s) => s.id);
    data.customRuleLists = { mine: kept };
    data.ruleBackups = [2, 1].map((id) => ({ id, backup: { customRuleLists: { ["old" + id]: kept } } }));

    refuse((obj) => obj.ruleBackups?.length > 2, "Something went wrong");
    await assert.rejects(restore(), /safety copy/);
    assert.deepEqual(history(), [2, 1]);

    // Room for one copy, and then the rules themselves are refused.
    refuse((obj) => obj.ruleBackups?.length > 1 && obj.ruleBackups[0].id !== 2 || "customRuleLists" in obj, "QuotaExceededError");
    await assert.rejects(restore(), /QuotaExceededError/);
    assert.deepEqual(history(), [2, 1]);
});

test("the toolbar shows what happened on each page a tab loads", async () => {
    const from = async (msg, frameId = 0, tabId = 7) => {
        await send(msg, { tab: { id: tabId, url: "https://a.test/" }, frameId });
        await new Promise((r) => setTimeout(r, 30));
        return shownOn[tabId] || "";
    };
    const tick = "\u2714", cross = "\u2717", search = "\uD83D\uDD0E";

    assert.equal(await from("Searching"), search);
    assert.equal(await from("NothingFound", 3), search, "an advert's frame finding nothing says nothing about the page");
    assert.equal(await from("NothingFound"), "");
    assert.equal(await from("Searching", 3), "", "nor does its looking");
    assert.equal(await from("CMPError", 3), cross, "a banner in a frame can fail");
    assert.equal(await from("NothingFound"), cross, "and the page finding nothing does not hide that");
    assert.equal(await from('HandledCMP|{"cmp":"x","clicks":1,"url":"a.test"}'), tick);
    assert.equal(await from("CMPError", 3), tick);
    assert.equal(await from("NewPage", 3), tick, "a frame loading is not a new page");
    assert.equal(await from("NewPage"), "");
    assert.equal(await from("Searching"), search, "the next page starts afresh");

    // Back or Forward restored a handled page from memory: the browser has dropped its badge.
    shownOn[7] = "";
    assert.equal(await from("ShowHandled"), tick);

    // The browser drops the badge of a closed tab: nothing may be left unhandled.
    assert.equal(await from("Searching", 0, 99), "");
});

test("recent activity records the site from the content script's bare host", async () => {
    await send('HandledCMP|{"cmp":"x","clicks":1,"url":"www.bbc.co.uk:8443"}');
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(data.handledLog[0].host, "www.bbc.co.uk");
});

const rule = { detectors: [], methods: [] };
const Backup = await import("../Extension/Backup.js");

test("a rule saved while bundled rules are being seeded is kept", async () => {
    data.customRuleLists = {}; data.bundledRulesVersion = 0; delete data.bundledSeeded;
    const saved = saveDuringRead(1, "during-seed");
    await Backup.seedBundledRules({ bundled: rule }, 1);
    await (await saved);
    assert.deepEqual(Object.keys(data.customRuleLists).sort(), ["bundled", "during-seed"]);
});

test("a rule saved while a backup is being restored is kept", async () => {
    data.customRuleLists = { mine: rule };
    const saved = saveDuringRead(2, "during-restore"); // the first read is the safety snapshot
    await Backup.applyBackup({ format: "consent-o-matic-backup", version: 1, customRuleLists: { restored: rule } }, "merge");
    await (await saved);
    assert.deepEqual(Object.keys(data.customRuleLists).sort(), ["during-restore", "mine", "restored"]);
});

// The options page restores in its own context, so the queue has to be a browser-wide lock.
test("saving, restoring and seeding all take the same lock", async () => {
    const taken = [];
    Object.defineProperty(globalThis.navigator, "locks", { configurable: true, value: { request: (name, fn) => { taken.push(name); return fn(); } } });
    await send('AddCustomRule|{"locked":{}}');
    await Backup.applyBackup({ format: "consent-o-matic-backup", version: 1, customRuleLists: { restored: rule } }, "merge");
    data.bundledRulesVersion = 0;
    await Backup.seedBundledRules({ bundled: rule }, 1);
    delete globalThis.navigator.locks;
    assert.equal(taken.length, 3);
    assert.equal(new Set(taken).size, 1);
});

test("an update that pauses the backup opens the options page", async (t) => {
    let granted = [];
    globalThis.browser = { permissions: { getAll: async () => ({ data_collection: granted }) } };
    t.after(() => { delete globalThis.browser; });
    const after = async (reason) => { opened.length = 0; await onInstalled({ reason }); return opened; };

    data.backupRemote = { enabled: false };
    assert.deepEqual(await after("update"), [], "backup is off");
    data.backupRemote = { enabled: true, repo: "me/private-rules", token: "tok" };
    assert.deepEqual(await after("install"), []);
    assert.deepEqual(await after("update"), ["options.html#rulesListTab"]);
    assert.deepEqual(await after("update"), [], "declined once: not reopened by every later update");
    delete data.backupConsentShown;
    granted = ["browsingActivity"];
    assert.deepEqual(await after("update"), [], "already allowed");
});
