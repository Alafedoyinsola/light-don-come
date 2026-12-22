// Registers Light Don Come's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Every action wraps a LightPage method: the page's buttons call the same methods.
// Nothing here is irreversible: nothing is sent, paid or booked, and every change has Undo.
import { App } from "./js/app.js";
import { BAND_IDS, DISCO_IDS } from "./js/rules.js";
import { BACKUP_PROPERTIES } from "./js/schemas.js";

class SiteActions {
  static registerActions(actions) {
    for (const a of SiteActions.ALL()) actions.register(a);
  }

  static ALL() {
    return [
      {
        name: "get_light_state",
        description: "Read the visitor's band and company, whether light is on now, the hours of light per day for the last 14 days, the 7-day average, the days in a row below the band minimum, the notes on what the rules say, the backup estimate and the drafted letter. Call it before answering about the visitor's supply, backup or letter, and again in each turn: the visitor also uses the page.",
        effect: "read",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        execute: () => App.page.getState(),
      },
      {
        name: "get_band_rules",
        description: "Read NERC's minimum daily hours for a tariff band, the Band A service rules this site has read, the complaint steps and the sources. Call it for any question about what a band promises or how to complain.",
        effect: "read",
        inputSchema: {
          type: "object", additionalProperties: false, required: ["band"],
          properties: { band: { type: "string", enum: BAND_IDS, description: "Tariff band A to E." } },
        },
        execute: (args) => App.page.rules(args),
      },
      {
        name: "set_band",
        description: "Call it only when the visitor asks or tells you their company or band. Sets the distribution company and tariff band on the page. Undo is on the page.",
        effect: "write",
        inputSchema: {
          type: "object", additionalProperties: false,
          properties: {
            disco: { type: "string", enum: DISCO_IDS, description: "IE is Ikeja Electric, EKEDP is Eko Electric, AEDC Abuja, IBEDC Ibadan, EEDC Enugu, PHED Port Harcourt, BEDC Benin, JED Jos, KAEDCO Kaduna, KEDCO Kano, YEDC Yola, ABA Aba Power." },
            band: { type: "string", enum: BAND_IDS },
          },
        },
        execute: (args) => App.page.setProfile(args),
      },
      {
        name: "log_light",
        description: "Call it only when the visitor asks or reports a change. Adds one entry to the light log: light came (on) or went (off), now or at a Lagos time they state. Call it once per change they report, oldest first. Never invent times. Undo is on the page.",
        effect: "write",
        inputSchema: {
          type: "object", additionalProperties: false, required: ["state"],
          properties: {
            state: { type: "string", enum: ["on", "off"], description: "on = light came, off = light went." },
            at: { type: "string", minLength: 16, maxLength: 16, description: "Lagos time as YYYY-MM-DDTHH:MM. Leave it out for now. Work out dates like 'yesterday' from the now field of website_get_light_state." },
          },
        },
        execute: (args) => App.page.logLight(args),
      },
      {
        name: "remove_log_entry",
        description: "Call it only when the visitor asks or says an entry is wrong. Removes one log entry by its id from website_get_light_state. Undo is on the page.",
        effect: "write",
        inputSchema: {
          type: "object", additionalProperties: false, required: ["id"],
          properties: { id: { type: "integer", minimum: 1 } },
        },
        execute: (args) => App.page.removeEntry(args),
      },
      {
        name: "set_backup",
        description: "Call it only when the visitor asks to update the page. Saves their battery, inverter, appliances, outage length or generator details on the page, and return the new estimate. Give only the fields they stated; the rest keep their page values. Undo is on the page.",
        effect: "write",
        inputSchema: { type: "object", additionalProperties: false, properties: BACKUP_PROPERTIES },
        execute: (args) => App.page.setBackup(args),
      },
      {
        name: "estimate_backup",
        description: "Work out how long the battery lasts and what a generator costs, using the page's saved setup with any fields you give replaced, without saving them. Use it for what-if questions.",
        effect: "read",
        inputSchema: { type: "object", additionalProperties: false, properties: BACKUP_PROPERTIES },
        execute: (args) => App.page.estimate(args),
      },
      {
        name: "draft_complaint_letter",
        description: "Call it only when the visitor asks. Writes the complaint letter to the visitor's distribution company into the page's letter box, from their log. Needs their name and supply address; account number and feeder are optional. Ask for missing details first. It sends nothing: the visitor prints or copies it.",
        effect: "write",
        inputSchema: {
          type: "object", additionalProperties: false, required: ["name", "address"],
          properties: {
            name: { type: "string", minLength: 1, maxLength: 80 },
            address: { type: "string", minLength: 1, maxLength: 200 },
            account: { type: "string", maxLength: 40 },
            feeder: { type: "string", maxLength: 80 },
          },
        },
        execute: (args) => App.page.draftLetter(args),
      },
      {
        name: "undo_last_change",
        description: "Call it only when the visitor asks. Undoes the last change to the page, by the visitor or by you.",
        effect: "write",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        execute: () => App.page.undo(),
      },
    ];
  }
}

export const registerActions = SiteActions.registerActions;
