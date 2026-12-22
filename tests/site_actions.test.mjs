// The site's own rules, arithmetic, letter, every page action and the shared bridge reads.
// Run: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { StubDocument } from "./stub_document.mjs";
import { StubOption } from "./stub_option.mjs";
import { BANDS, bandCheck, dailyHours, toMinutes, lagosNow, bandForHours } from "../js/rules.js";
import { estimateBackup } from "../js/backup.js";
import { LightPage } from "../js/page.js";

const BASE = "http://localhost:8080";
globalThis.document = StubDocument.fromHtml(await readFile(new URL("../index.html", import.meta.url), "utf8"), `${BASE}/`);
globalThis.Option = StubOption;
const { App } = await import("../js/app.js");
const { registerActions } = await import("../site-actions.js");
const bridge = await import("../bridge/bridge-actions.js");

const scope = { base: BASE, network: "light_don_come" };

async function registryOf(module, register = (r, d) => r.register(scope, d)) {
  const registry = new ActionRegistry();
  await module.registerActions({ register: (d) => register(registry, d) });
  return registry;
}

async function run(registry, name, args) {
  const ref = registry.catalog(scope).find((e) => e.name === name)?.ref;
  assert.ok(ref, `${name} is registered`);
  const plan = registry.prepare({ kind: "action", action: ref, arguments: args });
  return (await registry.execute(plan, async () => true, "test"))[0].result;
}

/** A page with a fixed clock and three days of light from 06:00 to 18:00. */
function twelveHourDays(now = "2026-12-20T08:00") {
  const p = new LightPage({ now: () => now });
  p.logLight({ state: "off", at: "2026-12-17T00:00" });
  for (const d of ["17", "18", "19"]) {
    p.logLight({ state: "on", at: `2026-12-${d}T06:00` });
    p.logLight({ state: "off", at: `2026-12-${d}T18:00` });
  }
  return p;
}

test("NERC's band minimums are A 20, B 16, C 12, D 8, E 4 hours", () => {
  assert.deepEqual(BANDS, { A: 20, B: 16, C: 12, D: 8, E: 4 });
  assert.equal(bandForHours(12), "C");
  assert.equal(bandForHours(19.9), "B");
  assert.equal(bandForHours(3.9), null);
});

test("Lagos time: wall clock round-trips and impossible dates are refused", () => {
  assert.equal(toMinutes("2026-02-30T10:00"), NaN);
  assert.equal(toMinutes("2026-12-20T24:00"), NaN);
  assert.equal(lagosNow(Date.UTC(2026, 11, 20, 23, 30)), "2026-12-21T00:30");
});

test("hours per day count only logged time, and a day is complete only when fully covered", () => {
  const days = dailyHours([
    { state: "on", at: "2026-12-18T12:00" },
    { state: "off", at: "2026-12-19T03:00" },
    { state: "on", at: "2026-12-19T09:30" },
  ], "2026-12-20T06:00");
  assert.deepEqual(days.map((d) => [d.date, d.hoursOn, d.hoursKnown, d.complete]), [
    ["2026-12-18", 12, 12, false],
    ["2026-12-19", 17.5, 24, true],
    ["2026-12-20", 6, 6, false],
  ]);
  assert.equal(days[1].outagesStarted, 1);
});

test("band check: average, failing streak, recorded band and Band A notes", () => {
  const check = twelveHourDays().getState().check;
  assert.equal(check.average7, 12);
  assert.equal(check.averageDays, 3);
  assert.equal(check.failingStreak, 3);
  assert.equal(check.recordedBand, "C");
  const notes = check.notes.map((n) => n.text);
  assert.ok(notes.some((t) => t.includes("2 or more days in a row")));
  assert.ok(!notes.some((t) => t.includes("7 or more days")));
  assert.ok(check.notes.filter((n) => n.source).every((n) => n.source === "IE"));
});

test("band check: a company whose order this site has not read gets no Band A claims", () => {
  const p = twelveHourDays();
  p.setProfile({ disco: "KEDCO" });
  const notes = p.getState().check.notes.map((n) => n.text);
  assert.ok(notes[0].startsWith("This site has read the Band A service rules only in"));
  assert.ok(!notes.some((t) => t.includes("must publish an explanation")));
});

test("band check: a band whose minimum is met has no shortfall note and no streak", () => {
  const p = twelveHourDays();
  p.setProfile({ band: "C" });
  const check = p.getState().check;
  assert.equal(check.failingStreak, 0);
  assert.ok(!check.notes.some((n) => n.text.includes("60 days")));
  p.setProfile({ band: "B" });
  assert.ok(p.getState().check.notes.some((n) => n.text.includes("60 days")));
});

test("7 days in a row below Band A brings the downgrade note", () => {
  const p = new LightPage({ now: () => "2026-12-20T08:00" });
  p.logLight({ state: "off", at: "2026-12-12T00:00" });
  for (let d = 12; d <= 19; d++) {
    p.logLight({ state: "on", at: `2026-12-${d}T08:00` });
    p.logLight({ state: "off", at: `2026-12-${d}T20:00` });
  }
  const check = p.getState().check;
  assert.equal(check.failingStreak, 8);
  assert.ok(check.notes.some((n) => n.text.includes("automatically downgraded to the recorded level of supply")));
});

test("log refuses future times, duplicates, bad states and bad times, changing nothing", () => {
  const p = twelveHourDays();
  const v = p.getState().version;
  assert.match(p.logLight({ state: "on", at: "2026-12-20T09:00" }).reason, /future/);
  assert.match(p.logLight({ state: "on", at: "2026-12-18T06:00" }).reason, /already an entry/);
  assert.equal(p.logLight({ state: "maybe" }).field, "state");
  assert.equal(p.logLight({ state: "on", at: "yesterday" }).field, "at");
  assert.match(p.logLight({ state: "on", at: "2026-09-01T10:00" }).reason, /60 days/);
  assert.equal(p.getState().version, v);
});

test("backup arithmetic: 24 V x 200 Ah lithium, 250 W, 90% and 90%", () => {
  const r = estimateBackup({ batteryVolts: 24, batteryAh: 200, chemistry: "lithium", usablePercent: 90, inverterEfficiencyPercent: 90, outageHours: 6, loads: [{ id: "led_bulb", count: 4 }, { id: "fan", count: 2 }, { id: "tv", count: 1 }, { id: "router", count: 1 }] });
  assert.equal(r.loadWatts, 250);
  assert.equal(r.batteryStoredWh, 4800);
  assert.equal(r.deliverableWh, 3888);
  assert.equal(r.batteryHours, 15.6);
  assert.equal(r.coversOutage, true);
  assert.equal(r.generator, null);
});

test("generator cost uses only the visitor's fuel rate and price", () => {
  const r = estimateBackup({ outageHours: 5, generatorLitresPerHour: 1.5, petrolNairaPerLitre: 1100 });
  assert.deepEqual([r.generator.litresPerOutage, r.generator.nairaPerOutage, r.generator.nairaFor30Outages], [7.5, 8250, 247500]);
  assert.equal(estimateBackup({ generatorLitresPerHour: 1.5 }).generator, null);
});

test("backup refuses bad input with the field, and unknown appliances need watts", () => {
  assert.equal(estimateBackup({ batteryVolts: 0 }).field, "batteryVolts");
  assert.equal(estimateBackup({ chemistry: "nuclear" }).field, "chemistry");
  assert.equal(estimateBackup({ loads: [{ id: "pumping_machine", count: 1 }] }).field, "loads");
  assert.equal(estimateBackup({ loads: [{ id: "pumping_machine", label: "Water pump", watts: 750, count: 1 }] }).loadWatts, 750);
});

test("the letter needs a name, an address and a complete day, and quotes the log", () => {
  const empty = new LightPage({ now: () => "2026-12-20T08:00" });
  assert.equal(empty.draftLetter({ name: "A", address: "B" }).field, "log");
  const p = twelveHourDays();
  assert.equal(p.draftLetter({ address: "B" }).field, "name");
  assert.equal(p.draftLetter({ name: "A" }).field, "address");
  const text = p.draftLetter({ name: "Test Customer", address: "1 Test Road, Ikeja", account: "0000" }).letter.text;
  assert.match(text, /^2026-12-20\n\nThe Head, Customer Care Unit\nIkeja Electric/);
  assert.match(text, /On 3 of the 3 complete days below, supply was under that minimum/);
  assert.match(text, /2026-12-18: 12 hours \(below minimum\)/);
  assert.match(text, /account\/meter number 0000/);
  assert.match(text, /Test Customer$/);
});

test("undo restores the state before the last change", () => {
  const p = twelveHourDays();
  const before = p.getState().check;
  p.removeEntry({ id: 2 });
  assert.notDeepEqual(p.getState().check, before);
  assert.equal(p.undo().ok, true);
  assert.deepEqual(p.getState().check, before);
});

test("every page action runs through the runtime and changes the page the buttons use", async () => {
  App.page.now = () => "2026-12-20T08:00";
  App.page.clearAll();
  const r = await registryOf({ registerActions });
  await run(r, "set_band", { disco: "EKEDP", band: "B" });
  assert.equal(document.getElementById("minimum").textContent, "Band B promises at least 16 hours of light a day.");
  await run(r, "log_light", { state: "off", at: "2026-12-18T00:00" });
  await run(r, "log_light", { state: "on", at: "2026-12-18T09:00" });
  await run(r, "log_light", { state: "off", at: "2026-12-18T21:00" });
  let s = await run(r, "get_light_state", {});
  assert.equal(s.profile.discoName, "Eko Electricity Distribution Company (Eko Electric)");
  assert.equal(s.check.days[0].hoursOn, 12);
  assert.equal(s.entryCount, 3);
  const wrong = s.recentEntries.find((e) => e.at === "2026-12-18T21:00").id;
  s = await run(r, "remove_log_entry", { id: wrong });
  assert.equal(s.entryCount, 2);
  assert.equal((await run(r, "remove_log_entry", { id: 9999 })).ok, false);
  const what = await run(r, "estimate_backup", { batteryAh: 100 });
  assert.equal(what.setup.batteryAh, 100);
  assert.equal(App.page.state.backup.batteryAh, 200, "estimate_backup saves nothing");
  s = await run(r, "set_backup", { batteryAh: 100, generatorLitresPerHour: 1, petrolNairaPerLitre: 1000 });
  assert.equal(s.backup.setup.batteryAh, 100);
  assert.match(document.getElementById("backup-result").children.map((c) => c.textContent).join(" "), /Generator: 6 litres/);
  await assert.rejects(run(r, "set_backup", { batteryVolts: -1 }), /Invalid arguments/, "the runtime refuses it before the page");
  assert.equal(App.page.setBackup({ batteryVolts: -1 }).field, "batteryVolts", "the page refuses it too");
  await run(r, "log_light", { state: "on", at: "2026-12-19T06:00" });
  await run(r, "log_light", { state: "off", at: "2026-12-19T09:00" });
  s = await run(r, "draft_complaint_letter", { name: "Test Customer", address: "1 Test Road, Lekki" });
  assert.match(s.letter.text, /Eko Electricity Distribution Company/);
  assert.equal(document.getElementById("letter-out").hidden, false);
  const rules = await run(r, "get_band_rules", { band: "A" });
  assert.equal(rules.minimumHoursPerDay, 20);
  assert.equal(rules.bandAServiceRules.length, 4);
  assert.ok(rules.bandAServiceRules.every((r) => r.source.includes("Ikeja Electric") && r.source.includes("Eko Electric")));
  assert.match(rules.complaintSteps[0].source, /Complaints and redress/);
  const undone = await run(r, "undo_last_change", {});
  assert.equal(undone.undone, "drafted letter");
  assert.equal(document.getElementById("letter-out").hidden, true);
});

test("the bridge shares only two reads, with every site, and never the visitor's log", async () => {
  const defs = [];
  await bridge.registerActions({ register: (d) => defs.push(d) });
  assert.deepEqual(defs.map((d) => [d.name, d.effect, d.availability, d.callerOrigins]), [
    ["get_band_rules", "read", "bridge", ["*"]],
    ["estimate_backup", "read", "bridge", ["*"]],
  ]);
  App.page.setBackup({ batteryAh: 999 });
  const est = defs[1].execute({ batteryVolts: 12, batteryAh: 100, loads: [{ id: "fan", count: 1 }] });
  assert.equal(est.setup.batteryAh, 100);
  assert.equal(defs[1].execute({}).setup.batteryAh, 200, "uses the stated starting point, not this browser's saved setup");
  const source = await readFile(new URL("../bridge/bridge-actions.js", import.meta.url), "utf8");
  assert.ok(!/page\.js|app\.js|localStorage/.test(source), "the bridge must not load the page state");
  assert.equal(defs[0].execute({ band: "D" }).minimumHoursPerDay, 8);
});

test("a removal can still be undone after the page is reloaded", () => {
  const box = new Map();
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  const now = () => "2026-12-20T08:00";
  const first = new LightPage({ storage, now });
  first.logLight({ state: "on", at: "2026-12-19T06:00" });
  first.logLight({ state: "off", at: "2026-12-19T18:00" });
  first.removeEntry({ id: 2 });
  const reloaded = new LightPage({ storage, now });
  assert.equal(reloaded.getState().entryCount, 1);
  assert.equal(reloaded.getState().canUndo, true);
  assert.equal(reloaded.undo().undone, "removed entry 2");
  assert.equal(new LightPage({ storage, now }).getState().entryCount, 2);
});
