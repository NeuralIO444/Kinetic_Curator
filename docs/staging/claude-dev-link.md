# A link that opens KC1 with Dev mode on

**Asked by Matt, 2026-12-23**: "I don't think DEV is on iPad", then "Special link with it on?"

**Before.** The DEV tab shows on the published site only after Dev mode is switched on in Settings. That button sits in the footer, which is cut off on his iPad.

**Now.**

| Address | What it does |
| --- | --- |
| `?dev=1` | turns Dev mode on |
| `?dev=startup` | turns it on and opens DEV at X-RAY, where the launch times are |
| `?dev=<tab id>` | turns it on and opens that DEV tab (`taste`, `megamind`, …) |
| `?dev=0` or `?dev=off` | turns it off again |

- It writes the same saved preference as the Settings switch, so the DEV tab stays after the link is closed. The switch is unchanged, and Dev mode is still off by default.
- The panel opens after the first picture is up, so its own download is not counted in the times it shows.

- A stage that shows nothing for a minute keeps the tab you are on.
- The DEV panel lost a request for a tab when it was already open or still loading (`DevPanel.jsx` used it up while rendering, and React can throw a render away). Fixed, because the link meets that case every second visit.

**Checked.** `devPanel.selfcheck` (address cases, read before the first render). In the built app at 1376 × 894 with touch: `?dev=startup` shows "Startup: first picture after …", a plain reload keeps DEV, `?dev=0` removes it.

**Choice for Matt.** The link leaves Dev mode on until it is switched off.
