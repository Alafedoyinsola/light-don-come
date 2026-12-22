// The facts this site relies on, and the arithmetic over a visitor's own light log.
// Every rule here is quoted from a NERC page or order listed in SOURCES. Nothing else.

export const SOURCES = {
  bands: {
    title: "NERC FAQ: Electricity tariffs (Service-Based Tariff)",
    url: "https://nerc.gov.ng/faq/electricity-tariffs/",
  },
  complaints: {
    title: "NERC FAQ: Complaints and redress procedure",
    url: "https://nerc.gov.ng/faq/complaints-and-redress-procedure/",
  },
  forums: {
    title: "NERC Forum offices",
    url: "https://nerc.gov.ng/forum-offices/",
  },
  IE: {
    title: "NERC Supplementary Order to the MYTO for Ikeja Electric, effective 1 May 2026",
    url: "https://nerc.gov.ng/wp-content/uploads/2026/05/IE_MYTO_MAY_2026.pdf",
  },
  EKEDP: {
    title: "NERC Supplementary Order to the MYTO for Eko Electric, effective 1 May 2026",
    url: "https://nerc.gov.ng/wp-content/uploads/2026/05/EKEDP_MYTO_MAY_2026.pdf",
  },
};

// NERC FAQ: "Under the SBT, consumers are classified in Bands A to E".
export const BANDS = { A: 20, B: 16, C: 12, D: 8, E: 4 };
export const BAND_IDS = Object.keys(BANDS);

// `checked` names the source whose Band A rules this site has read for that company.
export const DISCOS = {
  AEDC: { name: "Abuja Electricity Distribution Company" },
  ABA: { name: "Aba Power" },
  BEDC: { name: "Benin Electricity Distribution Company" },
  EEDC: { name: "Enugu Electricity Distribution Company" },
  EKEDP: { name: "Eko Electricity Distribution Company (Eko Electric)", checked: "EKEDP" },
  IBEDC: { name: "Ibadan Electricity Distribution Company" },
  IE: { name: "Ikeja Electric", checked: "IE" },
  JED: { name: "Jos Electricity Distribution" },
  KAEDCO: { name: "Kaduna Electric" },
  KEDCO: { name: "Kano Electricity Distribution Company" },
  PHED: { name: "Port Harcourt Electricity Distribution Company" },
  YEDC: { name: "Yola Electricity Distribution Company" },
};
export const DISCO_IDS = Object.keys(DISCOS);

const DAY = 1440;
const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Minutes since 1970 for a Lagos wall-clock time "YYYY-MM-DDTHH:MM" (Lagos has no DST). */
export function toMinutes(at) {
  const m = WALL.exec(at);
  if (!m) return NaN;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const t = Date.UTC(y, mo - 1, d, h, mi);
  const back = new Date(t);
  if (back.getUTCDate() !== d || back.getUTCMonth() !== mo - 1 || h > 23 || mi > 59) return NaN;
  return t / 60000;
}

/** The Lagos wall-clock string for minutes since 1970. */
export function fromMinutes(min) {
  return new Date(min * 60000).toISOString().slice(0, 16);
}

/** The current Lagos wall-clock time (UTC+1), to the minute. */
export function lagosNow(nowMs = Date.now()) {
  return fromMinutes(Math.floor(nowMs / 60000) + 60);
}

const round1 = (x) => Math.round(x * 10) / 10;

/**
 * Hours of light per calendar day from a log of "light came" / "light went" entries.
 * A day counts as complete only when it has ended and the log covers all of it.
 */
export function dailyHours(entries, now) {
  const nowMin = toMinutes(now);
  const sorted = [...entries].sort((a, b) => toMinutes(a.at) - toMinutes(b.at));
  const spans = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = toMinutes(sorted[i].at);
    const end = i + 1 < sorted.length ? toMinutes(sorted[i + 1].at) : nowMin;
    const on = sorted[i].state === "on";
    // An outage starts when light goes after a known "on" stretch, not at the log's first entry.
    const startsOutage = !on && i > 0 && sorted[i - 1].state === "on";
    if (end > start) spans.push({ start, end, on, startsOutage });
  }
  if (!spans.length) return [];
  const first = Math.floor(spans[0].start / DAY) * DAY;
  const days = [];
  for (let d = first; d <= nowMin; d += DAY) {
    let on = 0, known = 0, outages = 0;
    for (const s of spans) {
      const overlap = Math.min(s.end, d + DAY) - Math.max(s.start, d);
      if (overlap <= 0) continue;
      known += overlap;
      if (s.on) on += overlap;
      else if (s.startsOutage && s.start >= d && s.start < d + DAY) outages += 1;
    }
    days.push({
      date: fromMinutes(d).slice(0, 10),
      hoursOn: round1(on / 60),
      hoursKnown: round1(known / 60),
      outagesStarted: outages,
      complete: d + DAY <= nowMin && known >= DAY,
    });
  }
  return days;
}

/** The highest band whose minimum the given daily hours reach, or null below Band E. */
export function bandForHours(hours) {
  return BAND_IDS.find((b) => hours >= BANDS[b]) ?? null;
}

/**
 * How the log compares with the band: the last complete days, their average, and how
 * many complete days in a row (up to the latest) fell below the band's minimum.
 */
export function bandCheck(entries, band, disco, now) {
  const minimum = BANDS[band];
  const days = dailyHours(entries, now);
  const complete = days.filter((d) => d.complete);
  const last7 = complete.slice(-7);
  const average = last7.length ? round1(last7.reduce((s, d) => s + d.hoursOn, 0) / last7.length) : null;
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const d = days[i];
    if (!d.complete) {
      if (i === days.length - 1) continue; // today, still running
      break;
    }
    if (d.hoursOn < minimum) streak++;
    else break;
  }
  return {
    band,
    minimum,
    disco,
    days: days.slice(-14).map((d) => ({ ...d, belowMinimum: d.complete ? d.hoursOn < minimum : null })),
    completeDays: complete.length,
    average7: average,
    averageDays: last7.length,
    recordedBand: average === null ? null : bandForHours(average),
    failingStreak: streak,
    notes: bandNotes(band, disco, streak, average, last7.length),
  };
}

/** Plain statements of what the rules say about this situation, each with its source. */
export function bandNotes(band, disco, streak, average, averageDays) {
  const notes = [];
  const checked = DISCOS[disco]?.checked;
  if (band === "A") {
    if (!checked) {
      notes.push({
        text: "This site has read the Band A service rules only in NERC's May 2026 orders for Ikeja Electric and Eko Electric. Your company's order may have the same rules: check its order on nerc.gov.ng.",
        source: "bands",
      });
    } else {
      notes.push({
        text: `${DISCOS[disco].name} must publish on its website, by 10:00 am the next day, the rolling 7-day average daily hours of supply on each Band A feeder.`,
        source: checked,
      });
      if (streak >= 2) {
        notes.push({
          text: "Your log shows the Band A level missed for 2 or more days in a row. The order says the company must then publish an explanation on its website by 10:00 am the next day, and tell affected customers when service will be restored.",
          source: checked,
        });
      }
      if (streak >= 7) {
        notes.push({
          text: "Your log shows 7 or more days in a row below Band A. The order says a Band A feeder that misses the committed level for 7 consecutive days is automatically downgraded to the recorded level of supply.",
          source: checked,
        });
      }
    }
  } else if (averageDays && average !== null && average < BANDS[band]) {
    notes.push({
      text: "NERC says that when a company fails to deliver the minimum hours, its performance is evaluated over 60 days, and after verification the rates for that area are adjusted to the service delivered.",
      source: "bands",
    });
  }
  notes.push({
    text: "This log is your own record, kept in this browser. It is evidence you can show, not a meter reading: the company's feeder records decide.",
    source: null,
  });
  return notes;
}

/** The rules for one band, as other sites may ask for them. */
export function bandRules(band) {
  if (!BANDS[band]) return { ok: false, reason: `Unknown band "${band}". Use one of ${BAND_IDS.join(", ")}.` };
  return {
    ok: true,
    band,
    minimumHoursPerDay: BANDS[band],
    allBands: BANDS,
    // Each rule carries its own source, so a model cannot pair a rule with the wrong one.
    bandAServiceRules: band === "A" ? BAND_A_RULES.map((rule) => ({ rule, source: BAND_A_SOURCE })) : [],
    complaintSteps: COMPLAINT_STEPS.map((step, i) => ({ step, source: i === 1 ? SOURCES.forums.title : SOURCES.complaints.title })),
    sources: band === "A" ? [SOURCES.bands, SOURCES.IE, SOURCES.EKEDP] : [SOURCES.bands],
  };
}

// As written in the May 2026 orders for Ikeja Electric and Eko Electric (sections c to e).
const BAND_A_SOURCE = `${SOURCES.IE.title}; ${SOURCES.EKEDP.title}`;

export const BAND_A_RULES = [
  "Every day, the company publishes on its website, by 10:00 am the next day, the rolling 7-day average daily hours of supply on each Band A feeder.",
  "After 2 consecutive days below the committed level on a Band A feeder, it publishes an explanation by 10:00 am the next day and tells affected customers when service will be restored.",
  "After 7 consecutive days below the committed level, the feeder is automatically downgraded to the recorded level of supply.",
  "Read in the orders for Ikeja Electric and Eko Electric only; other companies' orders may differ.",
];

export const COMPLAINT_STEPS = [
  "Write a complaint to your distribution company's nearest Customer Care Unit and keep the acknowledgement. NERC expects the company to resolve it within 15 working days, depending on how complex it is.",
  "If you are not satisfied, take it to the nearest NERC Forum office (or by letter or email where there is none).",
  "If you are dissatisfied with the Forum's resolution, contact NERC's head office with the details.",
];
