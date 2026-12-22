// The reads Light Don Come shares with other agent websites. They run in a hidden frame on
// this site when another site's assistant calls this network.
//
// Both answer from public rules and the caller's own numbers only. They never read a
// visitor's saved log, band or setup from this browser, so any site may call them.
import { BAND_IDS, bandRules } from "../js/rules.js";
import { DEFAULT_BACKUP, estimateBackup } from "../js/backup.js";
import { BACKUP_PROPERTIES } from "../js/schemas.js";

class BridgeActions {
  /** Public facts and arithmetic only, so every site may ask. */
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.bandRulesAction());
    actions.register(BridgeActions.estimateAction());
  }

  static bandRulesAction() {
    return {
      name: "get_band_rules",
      description: "Read NERC's minimum daily hours for a Nigerian electricity tariff band (A to E), the Band A service rules this site has read in NERC's May 2026 orders, the complaint steps and the sources. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object", additionalProperties: false, required: ["band"],
        properties: { band: { type: "string", enum: BAND_IDS } },
      },
      execute: (args) => bandRules(args.band),
    };
  }

  static estimateAction() {
    return {
      name: "estimate_backup",
      description: "Work out how many hours a battery and inverter carry a set of appliances, whether that covers an outage, and, if fuel use and petrol price are given, what a generator costs per outage. Uses only the numbers given, with this site's stated starting points for any left out. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", additionalProperties: false, properties: BACKUP_PROPERTIES },
      execute: (args) => estimateBackup({ ...DEFAULT_BACKUP, ...args }),
    };
  }
}

export const registerActions = BridgeActions.registerActions;
