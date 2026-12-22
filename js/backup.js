// Battery and generator arithmetic. Every input comes from the visitor; the only defaults
// are starting points shown on the page, each one editable.

// Typical running watts, labelled as typical on the page. The label on the appliance decides.
export const APPLIANCES = {
  led_bulb: { label: "LED bulb", watts: 10 },
  fan: { label: "Standing fan", watts: 70 },
  tv: { label: "TV (32 inch LED)", watts: 60 },
  decoder: { label: "TV decoder", watts: 20 },
  router: { label: "Wi-Fi router", watts: 10 },
  phone: { label: "Phone charging", watts: 10 },
  laptop: { label: "Laptop", watts: 60 },
  fridge: { label: "Fridge (average while running)", watts: 150 },
  freezer: { label: "Chest freezer (average while running)", watts: 200 },
};
export const APPLIANCE_IDS = Object.keys(APPLIANCES);

// Share of a battery's rated capacity that is usually drawn before recharging, as a
// starting point. Visitors can change it to their battery maker's figure.
export const CHEMISTRY = {
  lithium: { label: "Lithium (LiFePO4)", usablePercent: 90 },
  lead_acid: { label: "Lead-acid / tubular", usablePercent: 50 },
};

export const DEFAULT_BACKUP = {
  batteryVolts: 24,
  batteryAh: 200,
  chemistry: "lithium",
  usablePercent: 90,
  inverterEfficiencyPercent: 90,
  loads: [
    { id: "led_bulb", count: 4 },
    { id: "fan", count: 2 },
    { id: "tv", count: 1 },
    { id: "router", count: 1 },
  ],
  outageHours: 6,
  generatorLitresPerHour: null,
  petrolNairaPerLitre: null,
};

const round1 = (x) => Math.round(x * 10) / 10;

/** Check and complete a backup setup. Returns {ok:true, setup} or {ok:false, reason, field}. */
export function normaliseBackup(input) {
  const s = { ...DEFAULT_BACKUP, ...input };
  const num = (field, min, max, allowNull = false) => {
    const v = s[field];
    if (allowNull && (v === null || v === undefined || v === "")) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < min || n > max) throw { field, reason: `${field} must be a number from ${min} to ${max}.` };
    return n;
  };
  try {
    const setup = {
      batteryVolts: num("batteryVolts", 1, 1000),
      batteryAh: num("batteryAh", 1, 100000),
      chemistry: CHEMISTRY[s.chemistry] ? s.chemistry : (() => { throw { field: "chemistry", reason: `chemistry must be one of ${Object.keys(CHEMISTRY).join(", ")}.` }; })(),
      usablePercent: num("usablePercent", 1, 100),
      inverterEfficiencyPercent: num("inverterEfficiencyPercent", 1, 100),
      outageHours: num("outageHours", 0, 24 * 7),
      generatorLitresPerHour: num("generatorLitresPerHour", 0, 100, true),
      petrolNairaPerLitre: num("petrolNairaPerLitre", 0, 1000000, true),
      loads: [],
    };
    if (!Array.isArray(s.loads)) throw { field: "loads", reason: "loads must be a list." };
    for (const l of s.loads) {
      const known = APPLIANCES[l.id];
      const watts = l.watts ?? known?.watts;
      const count = Number(l.count ?? 1);
      if (!known && !(Number(watts) > 0)) throw { field: "loads", reason: `Unknown appliance "${l.id}": give its watts.` };
      if (!(Number(watts) > 0 && Number(watts) <= 20000)) throw { field: "loads", reason: `Watts for ${l.id} must be from 1 to 20000.` };
      if (!(Number.isInteger(count) && count >= 0 && count <= 100)) throw { field: "loads", reason: `Count for ${l.id} must be a whole number from 0 to 100.` };
      if (count > 0) setup.loads.push({ id: l.id, label: l.label ?? known?.label ?? l.id, watts: Number(watts), count });
    }
    return { ok: true, setup };
  } catch (e) {
    if (e && e.field) return { ok: false, reason: e.reason, field: e.field };
    throw e;
  }
}

/** How long the battery carries the load, and what the generator costs instead. */
export function estimateBackup(input) {
  const checked = normaliseBackup(input);
  if (!checked.ok) return checked;
  const s = checked.setup;
  const loadWatts = s.loads.reduce((sum, l) => sum + l.watts * l.count, 0);
  const storedWh = s.batteryVolts * s.batteryAh;
  const deliverableWh = storedWh * (s.usablePercent / 100) * (s.inverterEfficiencyPercent / 100);
  const hours = loadWatts > 0 ? deliverableWh / loadWatts : null;
  const result = {
    ok: true,
    setup: s,
    loadWatts,
    batteryStoredWh: Math.round(storedWh),
    deliverableWh: Math.round(deliverableWh),
    batteryHours: hours === null ? null : round1(hours),
    coversOutage: hours === null ? null : hours >= s.outageHours,
    shortfallHours: hours === null ? null : round1(Math.max(0, s.outageHours - hours)),
    generator: null,
    assumptions: [
      `${s.usablePercent}% of the battery's rated capacity is used before recharging.`,
      `The inverter delivers ${s.inverterEfficiencyPercent}% of what it draws.`,
      "Appliance watts are typical running figures unless you changed them; the label on each appliance decides.",
      "The battery starts the outage full.",
    ],
  };
  if (s.generatorLitresPerHour !== null && s.petrolNairaPerLitre !== null) {
    const perOutage = s.generatorLitresPerHour * s.outageHours * s.petrolNairaPerLitre;
    result.generator = {
      litresPerOutage: round1(s.generatorLitresPerHour * s.outageHours),
      nairaPerOutage: Math.round(perOutage),
      nairaFor30Outages: Math.round(perOutage * 30),
      note: "Uses the fuel rate and petrol price you entered, for an outage of the length above.",
    };
  }
  return result;
}
