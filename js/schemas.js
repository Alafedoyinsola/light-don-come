// Argument schemas shared by the page's actions and the bridge.
import { APPLIANCE_IDS, CHEMISTRY } from "./backup.js";

/** The backup fields, shared by set_backup and estimate_backup. */
export const BACKUP_PROPERTIES = {
  batteryVolts: { type: "number", minimum: 1, maximum: 1000, description: "Battery bank voltage, such as 12, 24 or 48." },
  batteryAh: { type: "number", minimum: 1, maximum: 100000, description: "Battery bank capacity in amp-hours." },
  chemistry: { type: "string", enum: Object.keys(CHEMISTRY), description: "lithium or lead_acid (includes tubular)." },
  usablePercent: { type: "number", minimum: 1, maximum: 100, description: "Share of rated capacity used before recharging. Give it only if the visitor states it." },
  inverterEfficiencyPercent: { type: "number", minimum: 1, maximum: 100, description: "Only if the visitor states it." },
  outageHours: { type: "number", minimum: 0, maximum: 168, description: "Length of the outage to plan for, in hours." },
  loads: {
    type: "array",
    maxItems: 30,
    description: `The appliances kept on. Use these ids where they fit: ${APPLIANCE_IDS.join(", ")}. For anything else give a short id, a label and its watts.`,
    items: {
      type: "object",
      additionalProperties: false,
      required: ["id", "count"],
      properties: {
        id: { type: "string", maxLength: 40 },
        count: { type: "integer", minimum: 0, maximum: 100 },
        watts: { type: "number", minimum: 1, maximum: 20000, description: "Only for appliances not in the list, or when the visitor gives the watts." },
        label: { type: "string", maxLength: 60 },
      },
    },
  },
  generatorLitresPerHour: { type: "number", minimum: 0, maximum: 100, description: "Generator fuel use from the visitor. Never assume it." },
  petrolNairaPerLitre: { type: "number", minimum: 0, maximum: 1000000, description: "The petrol price the visitor pays. Never assume it." },
};
