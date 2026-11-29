// Sedar - Options Page Logic
// Hard rules (GEMINI.md):
// - Plain HTML/CSS/JS, no network requests.
// - Persist settings in chrome.storage.local.
// - Demo seed: 3 days, ~15 sessions (YouTube late-night overtime missed, Instagram daytime met).

const DEFAULT_SITES = [
  "youtube.com",
  "reddit.com",
  "x.com",
  "twitter.com",
  "instagram.com",
  "tiktok.com",
  "facebook.com"
];

const DEFAULT_SETTINGS = {
  sites: {
    "youtube.com": true,
    "reddit.com": true,
    "x.com": true,
    "twitter.com": true,
    "instagram.com": true,
    "tiktok.com": true,
    "facebook.com": true
  },
  whyText: "",
  largeText: false,
  demoSpeed: 1
};

let currentSettings = { ...DEFAULT_SETTINGS };
let saveTimeout = null;

// DOM Elements
const sitesContainer = document.getElementById("sites-container");
const whyTextInput = document.getElementById("why-text");
const largeTextToggle = document.getElementById("large-text-toggle");
const demoSpeedSelect = document.getElementById("demo-speed");
const saveIndicator = document.getElementById("save-indicator");
const seedBtn = document.getElementById("seed-btn");
const clearBtn = document.getElementById("clear-btn");
const dataStatus = document.getElementById("data-status");

// Show transient save indicator
function showSavedIndicator() {
  saveIndicator.classList.add("visible");
  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    saveIndicator.classList.remove("visible");
  }, 1200);
}

// Apply large text mode to the options page itself
function applyLargeTextMode(isLarge) {
  if (isLarge) {
    document.body.classList.add("large-text");
  } else {
    document.body.classList.remove("large-text");
  }
}

// Save settings to chrome.storage.local
async function persistSettings() {
  try {
    await chrome.storage.local.set({ settings: currentSettings });
    showSavedIndicator();
  } catch (err) {
    console.error("Failed to save settings:", err);
  }
}

// Render site toggles dynamically
function renderSiteToggles(sitesMap) {
  sitesContainer.innerHTML = "";
  
  DEFAULT_SITES.forEach((domain) => {
    const isChecked = sitesMap && sitesMap[domain] !== false;
    
    const item = document.createElement("div");
    item.className = "site-item";

    const label = document.createElement("label");
    label.className = "site-label";
    label.htmlFor = `toggle-${domain}`;
    label.textContent = domain;

    const switchWrapper = document.createElement("div");
    switchWrapper.className = "switch-wrapper";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = `toggle-${domain}`;
    input.className = "switch-input";
    input.checked = isChecked;

    input.addEventListener("change", () => {
      currentSettings.sites = currentSettings.sites || {};
      currentSettings.sites[domain] = input.checked;
      persistSettings();
    });

    const slider = document.createElement("label");
    slider.className = "switch-slider";
    slider.htmlFor = `toggle-${domain}`;
    slider.setAttribute("aria-hidden", "true");

    switchWrapper.appendChild(input);
    switchWrapper.appendChild(slider);

    item.appendChild(label);
    item.appendChild(switchWrapper);
    sitesContainer.appendChild(item);
  });
}

// Load settings on page init
async function loadSettings() {
  const result = await chrome.storage.local.get(["settings", "sessions"]);
  const loadedSettings = result.settings || DEFAULT_SETTINGS;

  currentSettings = {
    ...DEFAULT_SETTINGS,
    ...loadedSettings,
    sites: {
      ...DEFAULT_SETTINGS.sites,
      ...(loadedSettings.sites || {})
    }
  };

  renderSiteToggles(currentSettings.sites);

  whyTextInput.value = currentSettings.whyText || "";
  largeTextToggle.checked = Boolean(currentSettings.largeText);
  demoSpeedSelect.value = String(currentSettings.demoSpeed || 1);

  applyLargeTextMode(currentSettings.largeText);

  const sessionCount = Array.isArray(result.sessions) ? result.sessions.length : 0;
  dataStatus.textContent = sessionCount > 0 
    ? `${sessionCount} stored session${sessionCount === 1 ? "" : "s"} found.`
    : "No sessions stored yet.";
}

// Set up event listeners
function setupEventListeners() {
  // Why text auto-save on input
  let whyDebounce = null;
  whyTextInput.addEventListener("input", () => {
    currentSettings.whyText = whyTextInput.value;
    clearTimeout(whyDebounce);
    whyDebounce = setTimeout(() => {
      persistSettings();
    }, 300);
  });

  // Large text toggle
  largeTextToggle.addEventListener("change", () => {
    currentSettings.largeText = largeTextToggle.checked;
    applyLargeTextMode(currentSettings.largeText);
    persistSettings();
  });

  // Demo speed dropdown
  demoSpeedSelect.addEventListener("change", () => {
    currentSettings.demoSpeed = parseInt(demoSpeedSelect.value, 10) || 1;
    persistSettings();
  });

  // Seed demo data button
  seedBtn.addEventListener("click", async () => {
    await seedDemoSessions();
  });

  // Clear data button
  clearBtn.addEventListener("click", async () => {
    await clearSessionData();
  });
}

// Seed Demo Data per GEMINI.md specification:
// "writes 3 days, about 15 sessions: late-night youtube.com 'watch one video', planned 10–15, actual 40–70, 2–3 extensions, mostly missed; daytime instagram.com 'reply a message', planned 5, actual 4–8, mostly met."
async function seedDemoSessions() {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const demoSessions = [];

  // Helper to generate a session
  function makeSession({ id, domain, intent, label, plannedMin, activeSec, extensions, dayOffset, hour, rating }) {
    const started = now - (dayOffset * dayMs) + (hour * 3600 * 1000) - (20 * 3600 * 1000);
    const ended = started + (activeSec * 1000);
    return {
      id: `seed-${id}`,
      domain,
      intent,
      label,
      plannedMin,
      startedAt: started,
      endedAt: ended,
      activeSec,
      extensions,
      hour,
      rating // "met" | "missed" | null
    };
  }

  let idCounter = 1;

  // Day 0 (Today), Day 1 (Yesterday), Day 2 (Two days ago)
  for (let day = 0; day < 3; day++) {
    // 1. Daytime Instagram: quick message reply, mostly met
    demoSessions.push(makeSession({
      id: idCounter++,
      domain: "instagram.com",
      intent: "reply a message",
      label: "Reply a message",
      plannedMin: 5,
      activeSec: (4 + Math.floor(Math.random() * 3)) * 60, // 4-6 min
      extensions: 0,
      dayOffset: day,
      hour: 12,
      rating: "met"
    }));

    // 2. Afternoon Reddit: look something up
    demoSessions.push(makeSession({
      id: idCounter++,
      domain: "reddit.com",
      intent: "look something up",
      label: "Look something up",
      plannedMin: 10,
      activeSec: (8 + Math.floor(Math.random() * 5)) * 60, // 8-12 min
      extensions: day === 1 ? 1 : 0,
      dayOffset: day,
      hour: 16,
      rating: day === 1 ? "missed" : "met"
    }));

    // 3. Evening Twitter / X: take a 15-min break
    demoSessions.push(makeSession({
      id: idCounter++,
      domain: "x.com",
      intent: "take a 15-min break",
      label: "Take a break",
      plannedMin: 15,
      activeSec: (14 + Math.floor(Math.random() * 6)) * 60, // 14-19 min
      extensions: day === 0 ? 1 : 0,
      dayOffset: day,
      hour: 19,
      rating: day === 0 ? "missed" : "met"
    }));

    // 4. Late-night YouTube: "watch one video", planned 10-15, actual 40-70, 2-3 extensions, mostly missed
    const lateNightPlanned = day % 2 === 0 ? 15 : 10;
    const lateNightActualMin = 42 + Math.floor(Math.random() * 25); // 42-66 min
    demoSessions.push(makeSession({
      id: idCounter++,
      domain: "youtube.com",
      intent: "watch one video",
      label: "Watch one video",
      plannedMin: lateNightPlanned,
      activeSec: lateNightActualMin * 60,
      extensions: 2 + Math.floor(Math.random() * 2), // 2-3 extensions
      dayOffset: day,
      hour: 23,
      rating: "missed"
    }));

    // 5. Late-night extra YouTube or Reddit on Day 1 & Day 2
    if (day > 0) {
      demoSessions.push(makeSession({
        id: idCounter++,
        domain: "youtube.com",
        intent: "one podcast episode",
        label: "One podcast episode",
        plannedMin: 15,
        activeSec: (38 + Math.floor(Math.random() * 20)) * 60,
        extensions: 2,
        dayOffset: day,
        hour: 23,
        rating: "missed"
      }));
    }
  }

  await chrome.storage.local.set({ sessions: demoSessions });
  dataStatus.textContent = `Seeded ${demoSessions.length} realistic sessions across 3 days.`;
  dataStatus.classList.add("highlight");
  setTimeout(() => dataStatus.classList.remove("highlight"), 2500);
}

// Clear all session data
async function clearSessionData() {
  await chrome.storage.local.set({ sessions: [] });
  dataStatus.textContent = "Session data cleared. Ready for fresh sessions.";
  dataStatus.classList.add("highlight");
  setTimeout(() => dataStatus.classList.remove("highlight"), 2500);
}

// Initialize on DOM load
document.addEventListener("DOMContentLoaded", () => {
  loadSettings();
  setupEventListeners();
});
