// Connects the page's controls to LightPage. Exports App so the assistant's actions use
// the same page object as the buttons.
import { BANDS, DISCOS, SOURCES } from "./rules.js";
import { APPLIANCES, CHEMISTRY } from "./backup.js";
import { LightPage } from "./page.js";

let storage = null;
try { storage = globalThis.localStorage ?? null; } catch { storage = null; }

export const App = { page: new LightPage({ storage }) };

const doc = globalThis.document;
const $ = (id) => doc.getElementById(id);
const naira = (n) => "₦" + Number(n).toLocaleString("en-NG");

function el(tag, attrs = {}, text) {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

function say(id, result, ok = "") {
  $(id).textContent = result && result.ok === false ? result.reason : ok;
  $(id).className = "message" + (result && result.ok === false ? " bad" : "");
}

function fillSelect(sel, options, value) {
  sel.replaceChildren(...Object.entries(options).map(([v, label]) => {
    const o = el("option", { value: v }, label);
    if (v === value) o.selected = true;
    return o;
  }));
}

function render(state) {
  const { profile, check, backup } = state;
  fillSelect($("disco"), Object.fromEntries(Object.entries(DISCOS).map(([k, d]) => [k, d.name])), profile.disco);
  fillSelect($("band-select"), Object.fromEntries(Object.entries(BANDS).map(([b, h]) => [b, `Band ${b}`])), profile.band);
  $("minimum").textContent = `Band ${profile.band} promises at least ${profile.minimumHours} hours of light a day.`;

  const now = { on: "on (light don come)", off: "off (light don go)", unknown: "not logged yet" }[state.lightNow];
  $("light-now").textContent = now + (state.lastEntry ? ` since ${state.lastEntry.at.replace("T", " ")}` : "");
  $("light-now").className = state.lightNow;

  const body = $("days-body");
  body.replaceChildren(...[...check.days].reverse().map((d) => {
    const tr = el("tr");
    tr.append(el("td", {}, d.date));
    const bar = el("td");
    const meter = el("span", { class: "bar", style: `--w:${Math.min(100, (d.hoursOn / 24) * 100)}%` });
    bar.append(meter, el("span", {}, ` ${d.hoursOn} h${d.complete ? "" : ` (so far, ${d.hoursKnown} h logged)`}`));
    tr.append(bar);
    tr.append(el("td", { class: d.belowMinimum ? "below" : d.complete ? "met" : "" }, d.complete ? (d.belowMinimum ? "Below minimum" : "Met") : "Day not complete"));
    return tr;
  }));
  if (!check.days.length) {
    const tr = el("tr");
    tr.append(el("td", { colspan: "3" }, "Tap a button above when light comes or goes."));
    body.replaceChildren(tr);
  }

  const parts = [];
  if (check.average7 !== null) parts.push(`Average over the last ${check.averageDays} complete days: ${check.average7} h a day (Band ${profile.band} minimum: ${check.minimum} h).`);
  if (check.recordedBand) parts.push(`That level of supply matches Band ${check.recordedBand}.`);
  else if (check.average7 !== null) parts.push("That is below even the Band E minimum.");
  if (check.completeDays) parts.push(`Days in a row below your minimum: ${check.failingStreak}.`);
  $("summary").textContent = parts.join(" ");
  $("notes").replaceChildren(...check.notes.map((n) => {
    const li = el("li", {}, n.text + " ");
    if (n.source) li.append(el("a", { href: SOURCES[n.source].url, target: "_blank", rel: "noopener" }, "Source"));
    return li;
  }));

  $("entries").replaceChildren(...state.recentEntries.map((e) => {
    const li = el("li", {}, `${e.at.replace("T", " ")}: light ${e.state === "on" ? "came" : "went"} `);
    const b = el("button", { type: "button", class: "quiet", "data-id": String(e.id) }, "Remove");
    li.append(b);
    return li;
  }));
  $("undo").disabled = !state.canUndo;

  const s = App.page.state.backup;
  for (const f of ["batteryVolts", "batteryAh", "usablePercent", "inverterEfficiencyPercent", "outageHours", "generatorLitresPerHour", "petrolNairaPerLitre"]) {
    if (doc.activeElement !== $(f)) $(f).value = s[f] ?? "";
  }
  fillSelect($("chemistry"), Object.fromEntries(Object.entries(CHEMISTRY).map(([k, c]) => [k, c.label])), s.chemistry);
  $("loads").replaceChildren(...Object.entries(APPLIANCES).map(([id, a]) => {
    const count = s.loads.find((l) => l.id === id)?.count ?? 0;
    const lab = el("label", { class: "load" }, `${a.label} (${a.watts} W) `);
    const inp = el("input", { type: "number", min: "0", max: "100", step: "1", "data-load": id, "aria-label": `How many: ${a.label}` });
    inp.value = String(count);
    lab.append(inp);
    return lab;
  }));
  const out = $("backup-result");
  if (backup.ok) {
    const lines = [`Load: ${backup.loadWatts} W. Usable energy: ${backup.deliverableWh} Wh of ${backup.batteryStoredWh} Wh stored.`];
    if (backup.batteryHours === null) lines.push("Add something to keep on to see how long the battery lasts.");
    else lines.push(backup.coversOutage
      ? `Your battery lasts about ${backup.batteryHours} hours: enough for a ${backup.setup.outageHours}-hour outage.`
      : `Your battery lasts about ${backup.batteryHours} hours: ${backup.shortfallHours} hours short of a ${backup.setup.outageHours}-hour outage.`);
    if (backup.generator) lines.push(`Generator: ${backup.generator.litresPerOutage} litres, about ${naira(backup.generator.nairaPerOutage)} per outage, or ${naira(backup.generator.nairaFor30Outages)} for 30 such outages, at the fuel rate and price you entered.`);
    out.replaceChildren(...lines.map((t) => el("p", {}, t)), el("p", { class: "hint" }, "Assumes: " + backup.assumptions.join(" ")));
  }

  if (state.letter) {
    $("letter-out").hidden = false;
    $("letter-text").value = state.letter.text;
    $("steps").replaceChildren(...state.letter.nextSteps.map((t) => el("li", {}, t)));
  } else $("letter-out").hidden = true;
}

function backupFromForm() {
  const v = (id) => $(id).value === "" ? null : Number($(id).value);
  const loads = [...doc.querySelectorAll("[data-load]")].map((i) => ({ id: i.dataset.load, count: Number(i.value || 0) })).filter((l) => l.count > 0);
  return {
    batteryVolts: v("batteryVolts"), batteryAh: v("batteryAh"), chemistry: $("chemistry").value,
    usablePercent: v("usablePercent"), inverterEfficiencyPercent: v("inverterEfficiencyPercent"), outageHours: v("outageHours"),
    generatorLitresPerHour: v("generatorLitresPerHour"), petrolNairaPerLitre: v("petrolNairaPerLitre"), loads,
  };
}

function start() {
  const page = App.page;
  $("sources").replaceChildren(...Object.values(SOURCES).map((s) => {
    const li = el("li");
    li.append(el("a", { href: s.url, target: "_blank", rel: "noopener" }, s.title));
    return li;
  }));
  page.onChange(render);
  render(page.getState());

  $("disco").addEventListener("change", (e) => page.setProfile({ disco: e.target.value }));
  $("band-select").addEventListener("change", (e) => page.setProfile({ band: e.target.value }));
  $("came").addEventListener("click", () => say("log-message", page.logLight({ state: "on" }), "Logged: light came."));
  $("went").addEventListener("click", () => say("log-message", page.logLight({ state: "off" }), "Logged: light went."));
  $("past").addEventListener("submit", (e) => {
    e.preventDefault();
    say("log-message", page.logLight({ state: $("past-state").value, at: $("past-at").value.slice(0, 16) }), "Added to the log.");
  });
  $("entries").addEventListener("click", (e) => {
    const id = e.target.dataset?.id;
    if (id) say("log-message", page.removeEntry({ id: Number(id) }), "Entry removed. Undo brings it back.");
  });
  $("clear").addEventListener("click", () => {
    if (globalThis.confirm?.("Clear every entry in your log? Undo can bring it back until you leave the page.")) page.clearAll();
  });
  $("undo").addEventListener("click", () => say("log-message", page.undo(), "Undone."));
  $("backup-form").addEventListener("change", () => say("backup-message", page.setBackup(backupFromForm()), ""));
  $("chemistry").addEventListener("change", (e) => page.setBackup({ usablePercent: CHEMISTRY[e.target.value].usablePercent }));
  $("letter-form").addEventListener("submit", (e) => {
    e.preventDefault();
    say("letter-message", page.draftLetter({ name: $("l-name").value, address: $("l-address").value, account: $("l-account").value, feeder: $("l-feeder").value }), "Letter written below. Check it, then print or copy it.");
  });
  $("copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("letter-text").value); say("letter-message", null, "Copied."); }
    catch { $("letter-text").select(); say("letter-message", null, "Select all and copy the text."); }
  });
  $("print").addEventListener("click", () => globalThis.print());
  // Refresh "today" each minute; unref lets Node tests exit.
  setInterval(() => render(page.getState()), 60_000).unref?.();
}

if (doc?.getElementById("band")) start();
