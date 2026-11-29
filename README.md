# Sedar

> **"Most AI focus extensions judge you by reading your pages. Sedar only knows what you said and how long you stayed."**

Sedar is a mindful Chrome extension (Manifest V3) designed to curb doomscrolling. Rather than monitoring page content or blocking websites, Sedar tracks only what you set out to do and how long you stayed, guiding reflection without surveillance.

---

## Key Features

### F1: "Say it, see it"
- **Intent Card**: When opening a tracked site (YouTube, Reddit, X/Twitter, Instagram, TikTok, Facebook), declares intent in one tap via presets or custom text.
- **Time Budget**: Adjustable minute stepper before starting.
- **Live Timer Pill**: Floating, draggable timer counting active time only (pauses on tab switch, window blur, or idle).
- **Overtime Reflection**: Prompts *"Still on it?"* with one-tap/one-key choices: **Done (1)**, **+5 min (2)**, or **New intent (3)**.
- **Grey Fade**: The page subtly desaturates from color to monochrome over planned time while keeping the site fully clickable and scrollable.
- **Text Reminder**: At 2× planned time, presents your original intent and personal "Why" in large text to gently ground your focus.

### F2: "Target met?"
- **Exit Check**: When finishing, asks *"Did this session meet your target?"* (**Yes / No**, keys **1 / 2**). Unanswered sessions from closed tabs are seamlessly resolved on your next visit.
- **Summary Report**: Extension popup with **Today** and **Last 7 days** breakdowns:
  - Planned vs. actual minutes
  - On-target minutes vs. missed-target minutes
  - Number of overruns past budget
  - Proportional time breakdown by site

---

## Quick Start for Judges (30-Second Test)

### Step 1: Load the Extension into Chrome
1. Clone this repository or download and extract [`sedar-v1.0.0.zip`](./sedar-v1.0.0.zip).
2. Open Google Chrome and navigate to `chrome://extensions`.
3. In the top-right corner, toggle **Developer mode** to **ON**.
4. Click **Load unpacked** (top-left) and select this project folder.
5. Sedar is now active!

### Step 2: Test Live Intent & Overtime
1. Open [youtube.com](https://www.youtube.com).
2. Notice the **"What are you here for?"** intent card.
3. Tap **"Watch one video (15m)"** (or type a custom intent).
4. A floating timer pill appears at bottom-right showing active time.
5. Click **Done** on the pill — notice the reflection prompt:
   > *"Did this session meet your target?"* **Yes (1) / No (2)**
6. Press <kbd>1</kbd> for Yes or <kbd>2</kbd> for No.

### Step 3: Inspect the Summary Report & Seed Demo Data
1. Right-click the Sedar icon (or open the popup gear icon) and select **Options**.
2. Under **Data & Testing**, click **Seed demo data** to populate 3 days of realistic usage (late-night YouTube overruns, quick daytime Instagram replies).
3. Under **Timer speed**, select **60× (Demo: 1s = 1 min)** if you want to test overtime and reminders in seconds.
4. Click the Sedar icon in your Chrome toolbar to open the **Summary Report** popup.
5. Switch between **Today** and **Last 7 days** to review planned vs. actual minutes, target outcomes, and domain breakdowns.

---

## Hard Privacy & Security Guarantees

| Data | Stored Locally | Never Touched |
| :--- | :---: | :---: |
| Domain name (`location.hostname` only) | **Yes** | — |
| User intent text & "Why" | **Yes** | — |
| Planned and actual minutes, hour, extensions | **Yes** | — |
| Target met rating (`met` / `missed`) | **Yes** | — |
| Page content, titles, full URLs, DOM, history | — | **NEVER READ** |
| External network requests / analytics | — | **0 REQUESTS (Offline)** |

- **Zero Network**: Verified in DevTools Network tab — zero API requests, zero CDNs, zero telemetry, zero remote fonts.
- **Host Page Protection**: All overlays sit inside a Shadow DOM host with `pointer-events: none` on overlays; Sedar never blocks scrolling, clicks, or layout.
- **Calm Tone**: Warm neutral slate and amber palette; no alarming red alerts. UI copy strictly avoids guilt-inducing words like *waste, addicted, bad, should*.

---

## Technical Stack & Architecture

- **Manifest**: Chrome Extension Manifest V3.
- **Runtime**: Plain HTML5, CSS3, and modern Vanilla JavaScript (no frameworks, no build step, no third-party libraries).
- **Storage**: `chrome.storage.local` with background idle detection via `chrome.idle` (60s).
- **UI Architecture**: Web Components Shadow DOM isolation (`attachShadow({ mode: "open" })`) ensuring host site styles (YouTube, Reddit, etc.) never interfere with extension UI.

---

## License

MIT License. Free and open source for digital wellbeing.
