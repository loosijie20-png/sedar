# Sedar — Product Requirements Document

Nov 29, 2026 · Loo

## Overview

Sedar is a Chrome extension that curbs laptop doomscrolling by tracking only what you said you would do and how long you stayed, then making you reflect. It never reads the pages you visit.

**Problem.** Infinite feeds remove natural stopping points, so a quick check turns into an hour without the user noticing. Built-in screen time limits can be dismissed in one tap, and hard blocking pushes users to bypass or uninstall.

**Evidence**

- **A jury has agreed platforms are built to be addictive.** In March 2026, a Los Angeles jury concluded that Instagram and YouTube were deliberately built to be addictive, and that their executives knew this and failed to protect their youngest users ([NPR](https://www.npr.org/2026/03/25/nx-s1-5746125/meta-youtube-social-media-trial-verdict)). It was the first of more than 1,500 similar cases to reach trial ([CNN via AOL](https://www.aol.com/finance/meta-youtube-found-liable-social-184531680.html)). Meta and Google are appealing.
- **Most pickups are autopilot.** 66% of 2,000 smartphone users said they pick up their phones without a specific reason (Virgin Media O2 survey, reported by [WIBC](https://wibc.com/889355/phone-scrolling-causes-many-to-miss-lifes-biggest-moments/)).
- **iPhone Screen Time is a speed bump, not a wall.** At an app limit, users can choose One More Minute, Remind Me in 15 Minutes or Ignore Limit for Today. Even with Block at End of Limit on, One More Minute remains ([AirDroid](https://www.airdroid.com/ios-parental/disable-one-more-minute-screen-time-iphone-ipad/)). Parents report teens tapping One More Minute again and again ([Apple Community](https://discussions.apple.com/thread/253661766?page=1)).
- **Awareness beats willpower.** Psychiatrist and neuroscientist Dr. Jud Brewer (Brown University) explains that habits run on reward-based learning: trigger, behavior, reward. Willpower depends on the prefrontal cortex, which goes offline under stress and fatigue, exactly when people doomscroll. His fix: map the loop, then pay close attention to what the behavior actually delivers, so its reward value drops and the habit loosens without forced restriction ([Dr. Jud](https://drjud.com/how-to-break-a-bad-habit-neuroscience/)). Sedar applies this directly: the intent card and live timer map the loop, and the overtime check and Target met? check make you notice whether the session did what you planned.

**The bet.** Self-awareness, not lockouts. You state an intent, watch a live timer against it, see the page drain to grey when you overstay, read your own reason, and check every session against your target. A simple summary shows where your time went and how often you met your targets.

**Context.** Built for the Road-To-DevFest George Town 2026 Buildathon (Open Topic) in a 4-hour window, 2:30–6:30 PM on 29 Nov 2026. Judging covers 1–2 declared key features: Problem & Impact 30%, Key Features 40%, Uniqueness 30%. Stack: built with Antigravity; the extension calls no external APIs.

**How Sedar differs**

- **Privacy line:** knows only the site, your stated intent and time. Never page content, titles or URLs.
- **Reflection, not policing:** AI focus tools judge pages against a work task. Leisure scrolling has no task, so Sedar asks whether the session met the target you set.
- **Your own words:** a reminder you wrote yourself replaces external guilt.

**Goals**

- Make time and intent visible while browsing, without reading pages.
- Force a moment of reflection at three points: entry, overtime and exit. Each costs one tap.
- Show a simple summary of planned vs actual time and how often targets were met, computed on the device.
- Ship a working, demo-ready prototype in 4 hours.

**Non-goals**

- Blocking or locking any site.
- Reading or classifying page content, titles or URLs.
- Mobile apps, accounts, sync or a backend.
- Calendar, social or buddy features.

## Target users and user stories

The first users are students and young professionals who lose evenings to feeds on their laptops and have already tried, and bypassed, screen time limits.

**Primary persona:** a 21-year-old university student in Penang. Opens YouTube "for one video" at 11 PM and looks up at 1 AM. Feels bad afterwards, but limits feel like being told off, so they get dismissed.

**User stories**

1. As a user, I want to say why I'm opening a site, so I stay conscious of what I came for.
2. As a user, I want to see how long I've been here against what I planned, so time doesn't disappear.
3. As a user, I want a clear but non-blocking signal when I overstay, so I choose to stop rather than being forced.
4. As a user, I want to see my own written reason for changing at the moment I'm most stuck, so the reminder feels like mine.
5. As a user, I want to say in one tap whether a session met my target, so I can see where I drift.
6. As a user, I want a short, non-judgmental summary of when I miss my targets, so I can change the pattern.
7. As a privacy-conscious user, I want proof that the extension never reads my pages, so I can trust it.

## Key features and requirements

Sedar declares two key features for judging. Feature 1 runs during the session; Feature 2 closes the loop afterwards.

### Feature 1 — Say it, see it

State your intent when you open a distracting site. A live timer tracks you against the time you set. When you overstay, the page drains to grey and your own words remind you why you started.

| ID | Requirement | Acceptance |
| --- | --- | --- |
| F1.1 Intent card | On a tracked site with no active session, ask "What are you here for?" with a text field and 4 chips. No skip button. | Appears once per session; one tap or Enter starts it |
| F1.2 Time budget | Each chip sets a default time (reply a message 5 min, watch one video 15, look something up 10, take a break 15); a typed intent defaults to 15 min; user adjusts with −/+ before starting | Starts in one tap; time stays adjustable until the timer starts |
| F1.3 Live timer pill | Draggable pill shows label, elapsed and planned time; counts active time only | Pauses on tab switch, window blur or idle; survives reload |
| F1.4 Overtime check | Past planned time, pill asks "Still on it?" with Done, +5 min, New intent | Each option works in one tap or one key |
| F1.5 Grey fade | Past planned time, page desaturates from 0 to full grey over max(planned, 5) min; each +5 min makes it 2× faster | Never blocks clicks, scrolling or layout |
| F1.6 Text reminder | At 2× planned time, show a reminder card once with the user's typed intent and their typed "why" in large text; one tap dismisses it | Shows once per session; never blocks the page |

### Feature 2 — Target met?

One tap after every session says whether it met your target. A simple summary report shows where your time went and how often you met your targets, computed on your laptop.

| ID | Requirement | Acceptance |
| --- | --- | --- |
| F2.1 Exit check | On Done, pill asks "Did this session meet your target?" Yes / No (keys 1 / 2) | Answer saved to the session as met or missed |
| F2.2 Summary report | Popup report for today and the last 7 days: planned vs actual minutes, on-target and missed-target minutes, minutes per site and number of overruns, computed locally | Numbers match the stored sessions |

## End-to-end user flow

```mermaid
flowchart LR
  A[Open a tracked site] --> B["① Intent card<br/>Say why you are here"]
  B --> C["Time budget<br/>You set the minutes"]
  C --> D["Live timer pill<br/>Active time only"]
  D -- past budget --> E["② Overtime check<br/>Still on it?"]
  E -- +5 min --> D
  E -- New intent --> B
  E -- ignored --> F["Page fades to grey<br/>Your reason at 2x time"]
  E -- Done --> G["③ Target met?<br/>One tap: yes or no"]
  G --> H["Summary report<br/>Time and targets"]
```

Every session passes three one-tap reflection points (①②③), and nothing is ever blocked. Choosing New intent at the overtime check reopens the intent card. A tab closed without an answer gets the step 3 question on the next tracked site.

## Privacy and data model

Sedar knows only the site, what you said and how long you stayed. Everything is stored locally and nothing leaves the laptop.

| Data | Stored locally | Never touched |
| --- | --- | --- |
| Site (hostname only) | Yes | |
| Intent text you typed | Yes | |
| Planned and actual minutes, hour, extensions | Yes | |
| Target met (yes / no) | Yes | |
| Typed "why" | Yes | |
| Page content, titles, full URLs, history | | Never read |

**Rules**

- The content script reads only `location.hostname`.
- All data lives in `chrome.storage.local`; no backend, no account.
- Sedar makes no network requests at all, verifiable in DevTools.
- Pitch line: "Most AI focus extensions judge you by reading your pages. Sedar only knows what you said and how long you stayed."

**Data model** (`chrome.storage.local`)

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

## Technical architecture

The build spec lives in `GEMINI.md` at the project root, which Antigravity loads as workspace rules. It covers files, permissions, data model, feature behaviour, implementation notes and setup for the ui-ux-pro-max design skill.

## UX and accessibility requirements

Sedar should feel like a mirror, not a cop: calm, quick and impossible to mistake for punishment.

- **One tap per reflection.** Entry, overtime and exit each take one tap or one key. Anything heavier gets the extension disabled.
- **No shame colours or words.** Neutral grey turning amber; never red. Copy avoids waste, addicted, bad, should.
- **Never block.** Every overlay leaves the page clickable and scrollable.
- **Small footprint.** Pill sits bottom-right, draggable, and collapses to a dot.
- **Readable.** System font; pill text 14 px, 18 px with large text on; high contrast in light and dark.
- **Keyboard.** All controls focusable; keys 1 and 2 answer the exit check; Enter submits an intent.
- **Screen readers.** Pill text sits in an `aria-live="polite"` region; buttons carry labels.
- **Motion.** Respect `prefers-reduced-motion`: the grey fade steps instead of animating smoothly.
- **Reading.** The text reminder uses large type and high contrast, and sits in the `aria-live` region so screen readers announce it.
