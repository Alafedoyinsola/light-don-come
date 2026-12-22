// The page's state and operations. The page's own buttons and the assistant call the same
// methods, so both follow one set of rules. Everything is kept in this browser only.
import { BANDS, DISCOS, bandCheck, bandRules, lagosNow, toMinutes } from "./rules.js";
import { DEFAULT_BACKUP, estimateBackup, normaliseBackup } from "./backup.js";
import { buildLetter } from "./letter.js";

const KEY = "light-don-come.v1";
const MAX_ENTRIES = 2000;
const UNDO_KEPT = 20;

export class LightPage {
  constructor({ storage = null, now = () => lagosNow() } = {}) {
    this.storage = storage;
    this.now = now;
    this.listeners = new Set();
    this.undoStack = [];
    this.state = this.load();
  }

  load() {
    const fresh = { version: 0, profile: { disco: "IE", band: "A" }, entries: [], nextId: 1, backup: { ...DEFAULT_BACKUP }, letter: null };
    try {
      const saved = JSON.parse(this.storage?.getItem(KEY) ?? "null");
      if (saved && Array.isArray(saved.entries)) {
        if (Array.isArray(saved.undo)) this.undoStack = saved.undo.slice(-UNDO_KEPT);
        const { undo, ...rest } = saved;
        return { ...fresh, ...rest, letter: null };
      }
    } catch { /* a broken save starts fresh */ }
    return fresh;
  }

  save() {
    try {
      // Undo is kept with the log, so a removal can be undone after a reload too.
      const { letter, ...keep } = this.state;
      this.storage?.setItem(KEY, JSON.stringify({ ...keep, undo: this.undoStack.slice(-UNDO_KEPT) }));
    } catch { /* storage full or blocked: the page still works for this visit */ }
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  change(label, mutate) {
    const { letter, ...before } = this.state;
    this.undoStack.push({ label, before: JSON.stringify({ ...before, letter }) });
    if (this.undoStack.length > 50) this.undoStack.shift();
    mutate(this.state);
    this.state.version += 1;
    this.save();
    for (const fn of this.listeners) fn(this.getState());
    return this.getState();
  }

  /** Undo the last change made by the page or the assistant. */
  undo() {
    const last = this.undoStack.pop();
    if (!last) return { ok: false, reason: "Nothing to undo." };
    const version = this.state.version + 1;
    this.state = { ...JSON.parse(last.before), version };
    this.save();
    for (const fn of this.listeners) fn(this.getState());
    return { ok: true, undone: last.label, state: this.getState() };
  }

  /** The whole picture: profile, log check, backup estimate and the last letter. */
  getState() {
    const s = this.state;
    const now = this.now();
    const lastEntry = [...s.entries].sort((a, b) => toMinutes(b.at) - toMinutes(a.at))[0] ?? null;
    return {
      version: s.version,
      now,
      profile: { ...s.profile, discoName: DISCOS[s.profile.disco].name, minimumHours: BANDS[s.profile.band] },
      lightNow: lastEntry ? lastEntry.state : "unknown",
      lastEntry,
      entryCount: s.entries.length,
      recentEntries: [...s.entries].sort((a, b) => toMinutes(b.at) - toMinutes(a.at)).slice(0, 12),
      check: bandCheck(s.entries, s.profile.band, s.profile.disco, now),
      backup: estimateBackup(s.backup),
      letter: s.letter,
      canUndo: this.undoStack.length > 0,
    };
  }

  setProfile({ disco, band }) {
    if (disco !== undefined && !DISCOS[disco]) return { ok: false, field: "disco", reason: `Unknown company "${disco}".` };
    if (band !== undefined && !BANDS[band]) return { ok: false, field: "band", reason: `Unknown band "${band}".` };
    return this.change("profile", (s) => {
      if (disco !== undefined) s.profile.disco = disco;
      if (band !== undefined) s.profile.band = band;
    });
  }

  /** Record that light came ("on") or went ("off"), now or at a given Lagos time. */
  logLight({ state, at }) {
    if (state !== "on" && state !== "off") return { ok: false, field: "state", reason: 'state must be "on" (light came) or "off" (light went).' };
    const when = at ?? this.now();
    const min = toMinutes(when);
    if (!Number.isFinite(min)) return { ok: false, field: "at", reason: "Time must look like 2026-12-22T18:30 (Lagos time)." };
    if (min > toMinutes(this.now()) + 1) return { ok: false, field: "at", reason: "That time is in the future." };
    if (min < toMinutes(this.now()) - 60 * 24 * 60) return { ok: false, field: "at", reason: "Only the last 60 days can be logged." };
    if (this.state.entries.some((e) => e.at === when)) return { ok: false, field: "at", reason: `There is already an entry at ${when}. Remove it first to change it.` };
    if (this.state.entries.length >= MAX_ENTRIES) return { ok: false, field: "at", reason: "The log is full. Remove old entries first." };
    return this.change(`logged light ${state === "on" ? "came" : "went"} at ${when}`, (s) => {
      s.entries.push({ id: s.nextId++, state, at: when });
    });
  }

  removeEntry({ id }) {
    if (!this.state.entries.some((e) => e.id === id)) return { ok: false, field: "id", reason: `No entry with id ${id}.` };
    return this.change(`removed entry ${id}`, (s) => { s.entries = s.entries.filter((e) => e.id !== id); });
  }

  setBackup(changes) {
    const merged = { ...this.state.backup, ...changes };
    const checked = normaliseBackup(merged);
    if (!checked.ok) return checked;
    return this.change("backup setup", (s) => { s.backup = merged; });
  }

  /** Estimate with the saved setup, changed by any values given, without saving them. */
  estimate(changes = {}) {
    return estimateBackup({ ...this.state.backup, ...changes });
  }

  rules({ band }) { return bandRules(band); }

  /** Write the complaint letter into the page's letter box. Nothing is sent anywhere. */
  draftLetter(details) {
    const today = this.now().slice(0, 10);
    const result = buildLetter(bandCheck(this.state.entries, this.state.profile.band, this.state.profile.disco, this.now()), details, today);
    if (!result.ok) return result;
    return this.change("drafted letter", (s) => { s.letter = { text: result.text, nextSteps: result.nextSteps }; });
  }

  clearAll() {
    return this.change("cleared the log", (s) => { s.entries = []; s.letter = null; });
  }
}
