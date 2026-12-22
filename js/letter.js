// Builds the written complaint NERC asks customers to take to their company's Customer
// Care Unit. The site only shows the text: the visitor prints or copies it.
import { BANDS, DISCOS, COMPLAINT_STEPS } from "./rules.js";

const clean = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The letter text, or {ok:false, reason, field} when the log or details are not enough. */
export function buildLetter(check, details, today) {
  const name = clean(details.name, 80);
  const address = clean(details.address, 200);
  const account = clean(details.account, 40);
  const feeder = clean(details.feeder, 80);
  if (!name) return { ok: false, field: "name", reason: "The letter needs the customer's name." };
  if (!address) return { ok: false, field: "address", reason: "The letter needs the supply address." };
  const days = check.days.filter((d) => d.complete);
  if (!days.length) {
    return { ok: false, field: "log", reason: "The log has no complete day yet. Log when light comes and goes for at least one full day first." };
  }
  const company = DISCOS[check.disco]?.name ?? check.disco;
  const below = days.filter((d) => d.belowMinimum).length;
  const table = days.map((d) => `  ${d.date}: ${d.hoursOn} hours${d.belowMinimum ? " (below minimum)" : ""}`).join("\n");
  const asks = [
    `restore supply to at least the Band ${check.band} minimum of ${BANDS[check.band]} hours a day;`,
    check.band === "A"
      ? "publish the explanation and restoration timeline required when a Band A feeder misses its committed level, and, if it continues, apply the downgrade to the recorded level of supply as your Supplementary Order provides;"
      : "review my band and charges in line with NERC's Service-Based Tariff rules if this level of supply continues;",
    "acknowledge this complaint in writing and give me its reference number.",
  ];
  const text = [
    `${today}`,
    "",
    "The Head, Customer Care Unit",
    company,
    "",
    "Dear Sir/Madam,",
    "",
    `COMPLAINT: SUPPLY BELOW THE BAND ${check.band} MINIMUM`,
    "",
    `I am a Band ${check.band} customer at ${address}${account ? ` (account/meter number ${account})` : ""}${feeder ? `, on the ${feeder} feeder` : ""}.`,
    `NERC's Service-Based Tariff sets a minimum of ${BANDS[check.band]} hours of supply a day for Band ${check.band}.`,
    "",
    `I have kept a record of when supply came and went. On ${below} of the ${days.length} complete days below, supply was under that minimum:`,
    table,
    check.average7 !== null ? `\nAverage over the last ${check.averageDays} complete days: ${check.average7} hours a day.` : "",
    "",
    "I ask that you:",
    ...asks.map((a, i) => `  ${i + 1}. ${a}`),
    "",
    "This record is my own log, kept as supply changed. I am happy to compare it with your feeder records.",
    "",
    "Yours faithfully,",
    "",
    name,
  ].join("\n");
  return { ok: true, text, nextSteps: COMPLAINT_STEPS, daysCovered: days.length, daysBelow: below };
}
