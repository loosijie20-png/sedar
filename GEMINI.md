# Sedar: Antigravity workspace rules

Sedar is a Chrome extension (Manifest V3) that curbs doomscrolling. It tracks only what the user said they would do and how long they stayed, then makes them reflect. It never reads the pages they visit.

Two declared key features:
- **F1 "Say it, see it"**: intent card, time budget, live timer pill, overtime check, grey fade, text reminder.
- **F2 "Target met?"**: exit check and a simple summary report.

## Hard rules (never break)

1. **Privacy.** The content script may read only `location.hostname`. Never read page content, titles, full URLs or history.
2. **No network.** The extension makes no network requests at all: no APIs, CDNs, web fonts, analytics or remote images. No API keys anywhere.
3. **Stack.** Plain HTML, CSS and JavaScript. No framework, no build step, no backend. Store everything in `chrome.storage.local`.
4. **Never block.** Overlays never stop clicks, scrolling or layout on the host page.
5. **Calm tone.** Neutral grey turning amber, never red. UI copy never uses the words waste, addicted, bad or should.
6. **Work in steps.** Build one step from "Build order" at a time, then stop so the user can test.

## Files

| File | Responsibility |
| --- | --- |
| `manifest.json` | Permissions: `storage`, `idle`, `alarms`. Host permissions: tracked sites only |
| `background.js` | Module service worker: session lifecycle, idle state |
| `content.js` | Shadow-DOM pill, intent card, overtime check, grey overlay, text reminder, exit check; reads only the hostname |
| `options.html/js` | Site toggles, "why" text, large text, demo speed, seed and clear data |
| `popup.html/js` | Summary report |

**Tracked sites** (each toggleable in Options): youtube.com, reddit.com, x.com, twitter.com, instagram.com, tiktok.com, facebook.com.

## Data model (`chrome.storage.local`)

```json
{
  "settings": {
    "sites": { "youtube.com": true, "reddit.com": true, "x.com": true },
    "whyText": "", "largeText": false, "demoSpeed": 1
  },
  "sessions": [{
    "id": "", "domain": "youtube.com", "intent": "watch one video", "label": "One video",
    "plannedMin": 15, "startedAt": 0, "endedAt": 0, "activeSec": 0,
    "extensions": 0, "hour": 23, "rating": "met | missed | null"
  }]
}
```

## Feature specs

| ID | Behaviour | Acceptance |
| --- | --- | --- |
| F1.1 Intent card | On a tracked site with no active session: "What are you here for?" with a text field and 4 chips ("Reply a message", "Watch one video", "Look something up", "Take a 15-min break"). No skip button. | Once per session; one tap or Enter starts it |
| F1.2 Time budget | Each chip sets a default time (reply a message 5 min, watch one video 15, look something up 10, take a break 15); a typed intent defaults to 15 min; user adjusts with −/+ before starting. Label = the chip name, or the first 4 words of a typed intent | Starts in one tap; time stays adjustable until the timer starts |
| F1.3 Timer pill | Draggable, bottom-right: `label · elapsed / planned`; counts active time only | Pauses on tab switch, window blur or idle; survives reload |
| F1.4 Overtime check | Past planned time the pill asks "Still on it?": Done / +5 min / New intent | Each option is one tap or one key |
| F1.5 Grey fade | Page desaturates 0 → 1 over max(planned, 5) min; each +5 min makes it 2× faster | Never blocks clicks, scrolling or layout |
| F1.6 Text reminder | At 2× planned time, show a card once with the typed intent and the typed "why" in large text; one tap dismisses it | Once per session; never blocks the page |
| F2.1 Exit check | On Done the pill asks "Did this session meet your target?" Yes / No (keys 1 / 2) | Answer saved to the session as `met` or `missed` |
| F2.2 Summary report | Popup with two tabs, Today and Last 7 days: planned vs actual minutes, on-target minutes (actual minutes of `met` sessions), missed-target minutes (actual minutes of `missed` sessions), minutes per site, number of overruns. All computed locally, plain numbers and simple bars, calm wording | Numbers match stored sessions |

## Implementation notes

- **Timer state:** persist `startedAt` and accumulated `activeSec`. MV3 service workers are killed when idle, so never trust an in-memory counter.
- **Active time:** count only when the tab is visible, the window is focused and the user is not idle. `background.js` runs `chrome.idle` (60 s) and messages content scripts.
- **Session end:** Done, tab close, or tab hidden for more than 10 minutes.
- **Unanswered sessions:** if a session ends without an exit check (tab closed, timed out), the next intent card on any tracked site first asks "Did your last session meet your target?"
- **Isolation:** render every piece of UI inside one Shadow DOM host so site CSS cannot break it.
- **Grey fade:** a fixed full-viewport div with `pointer-events: none` and `backdrop-filter: grayscale(g)`, z-index just below the pill. Never touch site CSS.
- **Text reminder:** a card in the same Shadow DOM as the pill. No audio, no microphone.
- **Demo mode:** `demoSpeed` 60 makes one real second count as one minute. "Seed demo data" writes 3 days, about 15 sessions: late-night youtube.com "watch one video", planned 10–15, actual 40–70, 2–3 extensions, mostly missed; daytime instagram.com "reply a message", planned 5, actual 4–8, mostly met.

## UI design: use the ui-ux-pro-max skill

Source: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill

**Setup (once, in the project root):**
```bash
npm install -g ui-ux-pro-max-cli
uipro init --ai antigravity    # installs to .agents/skills/ui-ux-pro-max/
```
Antigravity discovers `.agents/skills/*/SKILL.md` automatically. If the folder is missing, run the setup above before any UI work.

**Before building or restyling any UI** (pill, intent card, overtime check, text reminder, exit check, popup, options):
1. Read `.agents/skills/ui-ux-pro-max/SKILL.md`.
2. Generate and save the design system once:
   ```bash
   python3 .agents/skills/ui-ux-pro-max/scripts/search.py "calm digital wellbeing browser extension" --design-system --persist -p "Sedar"
   ```
   This writes `design-system/sedar/MASTER.md`. Read it before styling each component.
3. For specific questions, search by domain, for example:
   ```bash
   python3 .agents/skills/ui-ux-pro-max/scripts/search.py "non-blocking overlay toast" --domain ux
   python3 .agents/skills/ui-ux-pro-max/scripts/search.py "calm neutral amber" --domain color
   ```

**Sedar's rules beat skill output.** When the skill suggests something that conflicts with the hard rules:
- Use a system font stack. Never load Google Fonts or any web font.
- Use plain CSS inside the Shadow DOM. No Tailwind, no CDN, no component library.
- Keep the grey → amber palette. No red.

## UX and accessibility

- One tap or one key for every reflection moment.
- Pill text 14 px, 18 px with large text on. WCAG AA contrast in light and dark.
- All controls keyboard-focusable with a visible `:focus-visible` outline. Keys 1 / 2 answer the exit check; Enter submits an intent.
- Pill text sits in an `aria-live="polite"` region; buttons carry labels.
- Respect `prefers-reduced-motion`: the grey fade steps instead of animating smoothly.

## Build order

1. Scaffold + Options page. Done when settings save and reload.
2. F1.3 timer pill + session storage. Done when it pauses on tab switch and survives reload.
3. F1.1–F1.2 intent card + time budget. Done when a chip starts a session in one tap.
4. F1.4–F1.5 overtime check + grey fade. Done when YouTube stays clickable while grey.
5. F2.1–F2.2 exit check + summary report. Done when the report shows correct totals on seeded data.
6. F1.6 text reminder, then polish, accessibility and demo mode.

**Final checks:** DevTools Network shows no requests from the extension. Closing a tab mid-session leads to the exit check on the next tracked site.
