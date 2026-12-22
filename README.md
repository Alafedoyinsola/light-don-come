# Light Don Come

**Is your electricity band being honoured?** An open agentic website for Nigerian electricity customers.

Nigerian customers pay by tariff band, and NERC's Service-Based Tariff promises each band a minimum number of hours of supply a day: **A 20, B 16, C 12, D 8, E 4**. Most people have no record of what they actually get. Light Don Come ("the light has come", in Nigerian Pidgin) lets a customer:

1. **Log their light:** one tap when light comes and when it goes, or type an earlier time.
2. **Check their band:** hours per day, the 7-day average, the band that level of supply really matches, and the days in a row below the minimum. For Band A it quotes NERC's May 2026 orders: an explanation is due after 2 failing days, and the feeder is automatically downgraded after 7.
3. **Plan their backup:** how long an inverter battery carries what they keep on, and what a generator costs per outage at the fuel rate and petrol price they enter.
4. **Write the complaint:** the written complaint NERC asks customers to take to their company's Customer Care Unit, with their own log as evidence, plus the escalation steps (Forum office, then NERC).

Everything stays in the visitor's browser. The site sends nothing to any company or regulator.

## The agents

The page runs a two-agent network in the visitor's browser on the visitor's own model key (Otari or OpenRouter, connected from **⚙ AI model settings**; OpenRouter offers a free model):

| Agent | Job | Site actions it calls |
| --- | --- | --- |
| `light_don_come_assistant` (front) | Logs light, reads the check, plans backup, undoes changes; answers in English or Pidgin | `get_light_state`, `set_band`, `log_light`, `remove_log_entry`, `set_backup`, `estimate_backup`, `undo_last_change`, and `rights_desk` |
| `rights_desk` | The band rules, Band A service rules, complaint steps and the letter | `get_band_rules`, `get_light_state`, `draft_complaint_letter` |

Every number comes from tested page code (`js/rules.js`, `js/backup.js`, `js/letter.js`), never from the model. The page's own buttons and the assistant call the same `LightPage` methods (`js/page.js`), and every change has **Undo**, kept with the log so it survives a reload. Nothing is irreversible, so no action needs a confirmation dialog.

## Callable by other agentic sites

Network URL: `<site>/light_don_come`. Through `bridge/bridge-actions.js` any site may run two read-only actions:

- `get_band_rules {band}`: a band's minimum hours, the Band A service rules, complaint steps and sources.
- `estimate_backup {...}`: battery hours and generator cost for the numbers the caller sends.

Neither reads a visitor's saved log, band or setup.

## Sources

- NERC FAQ, Electricity tariffs (band minimums): https://nerc.gov.ng/faq/electricity-tariffs/
- NERC FAQ, Complaints and redress procedure: https://nerc.gov.ng/faq/complaints-and-redress-procedure/
- NERC Forum offices: https://nerc.gov.ng/forum-offices/
- Supplementary Order to the MYTO for Ikeja Electric, effective 1 May 2026, sections c to e: https://nerc.gov.ng/wp-content/uploads/2026/05/IE_MYTO_MAY_2026.pdf
- Supplementary Order to the MYTO for Eko Electric, effective 1 May 2026: https://nerc.gov.ng/wp-content/uploads/2026/05/EKEDP_MYTO_MAY_2026.pdf

The Band A rules have been read only in the Ikeja Electric and Eko Electric orders; for other companies the site says so instead of assuming. Appliance wattages are labelled as typical and editable. The site does not know petrol prices or generator fuel use: the visitor enters them.

## Run and test

Needs Node.js 22 or newer. From this folder:

```shell
node --test "tests/*.test.mjs"
```

Serve it with any static server that sends `Access-Control-Allow-Origin: *` on `agent-manifest.json`, `links.json`, `light_don_come.network.json`, `agent-mcp.json`, `.well-known/` and `bridge/`. The network is built from `light_don_come.hocon` with the Open Agentic Web `agentify-website` skill's `build_network.mjs`; `runtime/` is that skill's browser runtime, unchanged.

Conformance: `node conformance/check_site.mjs <url>` from the [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) repository gives **Result: PASS** (checked locally with `--local-site`).

## Limits

- The log is the customer's own record, not a meter reading; the company's feeder records decide.
- The site cannot see feeder data, outage schedules or when light will return, and cannot contact any company.
- The network file and its instructions are public, as the spec intends.

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/). Licence: MIT (`runtime/` keeps its own licence, `runtime/LICENSE.txt`).
