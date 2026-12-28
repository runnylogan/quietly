import test from "node:test";
import assert from "node:assert/strict";
import { area, waitFor } from "./helpers.mjs";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";

const local = area(), sync = area();

test("allowing consent with Save backs up straight away", async () => {
    const dom = new JSDOM(await readFile(new URL("../Extension/options.html", import.meta.url), "utf8"), { url: "https://ext.invalid/options.html" });
    let granted = [];
    const pushed = [];
    Object.assign(globalThis, {
        window: dom.window, document: dom.window.document, location: dom.window.location, NodeFilter: dom.window.NodeFilter, Node: dom.window.Node, DOMParser: dom.window.DOMParser,
        chrome: { storage: { local, sync, onChanged: { addListener() {} } }, i18n: { getMessage: (k) => k }, runtime: { sendMessage() {}, getURL: (p) => p, getManifest: () => ({ version: "0" }) } },
        browser: { permissions: {
            getAll: async () => ({ data_collection: granted, origins: ["<all_urls>"], permissions: ["tabs", "activeTab", "storage"] }),
            request: async (p) => { if (p.data_collection) granted = p.data_collection; return true; }
        } },
        fetch: async (url, init = {}) => {
            if (!String(url).startsWith("https://api.github.com/")) throw new Error("no network");
            if (init.method === "PUT") pushed.push(url);
            return { ok: init.method === "PUT", status: init.method === "PUT" ? 200 : 404, json: async () => ({}) };
        }
    });
    const GDPRConfig = (await import("../Extension/GDPRConfig.js")).default;
    await GDPRConfig.setCustomRuleLists({ "taught:a.test:x": { detectors: [], methods: [] } });
    await import("../Extension/options.js");
    await waitFor(() => document.querySelector("#remoteBranch").value);

    const field = (id) => document.querySelector("#" + id);
    field("remoteRepo").value = "me/private-rules";
    field("remoteToken").value = "tok";
    field("remoteEnabled").checked = true;
    field("remoteForm").dispatchEvent(new dom.window.Event("submit", { cancelable: true }));
    await waitFor(() => /Backup/.test(field("remoteStatus").textContent));

    assert.equal(pushed.length, 2);
    assert.match(field("remoteStatus").textContent, /Backup/);
});

test("the options page opens on the backup panel and says backup is paused", async () => {
    globalThis.browser.permissions.getAll = async () => ({ data_collection: [], origins: ["<all_urls>"], permissions: ["tabs", "activeTab", "storage"] });
    const html = await readFile(new URL("../Extension/options.html", import.meta.url), "utf8");
    const dom = new JSDOM(html, { url: "https://ext.invalid/options.html#rulesListTab" });
    Object.assign(globalThis, { window: dom.window, document: dom.window.document, location: dom.window.location });
    await import("../Extension/options.js?again");
    const status = () => document.querySelector("#remoteStatus").textContent;
    await waitFor(() => /paused/.test(status()));

    assert.match(status(), /paused.*Save/);
    assert.equal(document.querySelector("#rulesListTab").style.display, "block");
});

test("a rule that could not be deleted is said to be still there", async () => {
    const dom = new JSDOM(await readFile(new URL("../Extension/options.html", import.meta.url), "utf8"), { url: "https://ext.invalid/options.html" });
    const alerts = [];
    Object.assign(globalThis, { window: dom.window, document: dom.window.document, location: dom.window.location, confirm: () => true, alert: (m) => alerts.push(m) });
    globalThis.chrome.runtime.sendMessage = (m, cb) => {
        if (m === "GetCustomRuleList") cb({ "taught:a.test:x": {} });
        if (m.startsWith("DeleteCustomRule|")) cb({ ok: false, error: "QuotaExceededError" });
    };
    await import("../Extension/options.js?delete");
    await waitFor(() => document.querySelector("#customRuleList button"));
    document.querySelector("#customRuleList button").click();
    assert.match(alerts.join(), /Couldn’t delete the rule.*QuotaExceededError/);
});

test("a restore that only lost its settings says so plainly and lists the new safety copy", async (t) => {
    const dom = new JSDOM(await readFile(new URL("../Extension/options.html", import.meta.url), "utf8"), { url: "https://ext.invalid/options.html" });
    Object.assign(globalThis, { window: dom.window, document: dom.window.document, location: dom.window.location });
    const rule = { detectors: [], methods: [] };
    await new Promise((r) => local.set({ customRuleLists: { now: rule }, ruleBackups: [{ id: 1, reason: "auto", ruleCount: 1,
        backup: { format: "consent-o-matic-backup", version: 1, customRuleLists: { then: rule }, ruleLists: ["https://lists.test/a.json"], consentValues: { A: true }, generalSettings: { hideInsteadOfPIP: true } } }] }, r));
    const set = sync.set;
    sync.set = (obj, cb) => { if (!("generalSettings" in obj)) return set(obj, cb);
        chrome.runtime.lastError = { message: "QuotaExceededError" }; cb(); delete chrome.runtime.lastError; };
    t.after(() => { sync.set = set; });
    await import("../Extension/options.js?restore");
    const rows = () => document.querySelectorAll("#snapshotList li button");
    await waitFor(() => rows().length === 1);
    await waitFor(() => document.querySelector("ul.categorylist li input"));
    document.querySelector("#backupReplace").checked = true;
    rows()[0].click();
    const status = () => document.querySelector("#backupStatus").textContent;
    await waitFor(() => /QuotaExceededError/.test(status()) && rows().length === 2);

    assert.match(status(), /^The rules were restored, but not all the settings/);
    assert.equal(rows().length, 2);
    // What was restored is on screen, so that the next click does not save the old choices back.
    const allowed = () => document.querySelector("ul.categorylist #A").checked;
    await waitFor(allowed);
    assert.equal(allowed(), true);
    await waitFor(() => /lists\.test/.test(document.querySelector(".rulelist").textContent));
});

test("a setting or rule list that could not be saved is said so, and the page shows what is stored", async (t) => {
    const dom = new JSDOM(await readFile(new URL("../Extension/options.html", import.meta.url), "utf8"), { url: "https://ext.invalid/options.html" });
    const alerts = [];
    Object.assign(globalThis, { window: dom.window, document: dom.window.document, location: dom.window.location, alert: (m) => alerts.push(m) });
    const set = sync.set;
    sync.set = (obj, cb) => { chrome.runtime.lastError = { message: "QuotaExceededError" }; cb(); delete chrome.runtime.lastError; };
    t.after(() => { sync.set = set; });
    await import("../Extension/options.js?settings");
    const $ = (s) => document.querySelector(s);
    await waitFor(() => $("ul.categorylist li input") && $("ul.flags li input") && $(".rulelist li button"));
    const said = async () => { await waitFor(() => alerts.length); await new Promise((r) => setTimeout(r, 30)); assert.equal(alerts.length, 1, "told once"); assert.match(alerts.shift(), /Couldn’t save.*QuotaExceededError/); };

    for (const list of ["ul.categorylist", "ul.flags"]) {
        const input = $(list + " li input"), before = input.checked;
        $(list + " li").click();
        await said();
        await waitFor(() => input.checked === before);
        assert.equal(input.checked, before, list);
        assert.equal($(list + " li .knob").getAttribute("aria-checked"), String(before), list);
    }

    const form = $("#hideOrPip"), shown = form.elements.hideOrPip.value;
    form.elements.hideOrPip.value = shown === "pip" ? "hide" : "pip";
    form.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    await said();
    await waitFor(() => form.elements.hideOrPip.value === shown);
    assert.equal(form.elements.hideOrPip.value, shown);

    $("#newurl").value = "https://lists.test/new.json";
    $("#urladd").click();
    await said();
    assert.equal($("#newurl").value, "https://lists.test/new.json");

    $(".rulelist li button").click();
    await said();

    $("#clearDebugFlags").click();
    await said();
});

test("unticking Detect unknown banners is saved on its own", async () => {
    const dom = new JSDOM(await readFile(new URL("../Extension/options.html", import.meta.url), "utf8"), { url: "https://ext.invalid/options.html" });
    Object.assign(globalThis, { window: dom.window, document: dom.window.document, location: dom.window.location });
    await new Promise((r) => sync.set({ generalSettings: {} }, r));
    await import("../Extension/options.js?discovery");
    const box = document.querySelector("#discoveryEnabled");
    await waitFor(() => box.checked);
    box.click();
    const saved = () => new Promise((r) => sync.get({ generalSettings: {} }, (v) => r(v.generalSettings)));
    await new Promise((r) => setTimeout(r, 30));
    assert.equal((await saved()).discoveryEnabled, false);
});
