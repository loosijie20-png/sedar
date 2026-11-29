// Sedar - Background Service Worker (Manifest V3 module)
// Adheres strictly to GEMINI.md:
// - No network requests.
// - Persists all state to chrome.storage.local.
// - Runs chrome.idle (60s) and notifies content scripts.

export const DEFAULT_SITES = {
  "youtube.com": true,
  "reddit.com": true,
  "x.com": true,
  "twitter.com": true,
  "instagram.com": true,
  "tiktok.com": true,
  "facebook.com": true
};

export const DEFAULT_SETTINGS = {
  sites: DEFAULT_SITES,
  whyText: "",
  largeText: false,
  demoSpeed: 1
};

// Initialize settings and sessions storage if not present
chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get(["settings", "sessions", "activeSession"]);
  const updates = {};

  if (!data.settings) {
    updates.settings = DEFAULT_SETTINGS;
  } else {
    const mergedSites = { ...DEFAULT_SITES, ...(data.settings.sites || {}) };
    updates.settings = {
      ...DEFAULT_SETTINGS,
      ...data.settings,
      sites: mergedSites
    };
  }

  if (!Array.isArray(data.sessions)) {
    updates.sessions = [];
  }

  if (Object.keys(updates).length > 0) {
    await chrome.storage.local.set(updates);
  }
});

// Configure idle detection (60 seconds threshold)
try {
  chrome.idle.setDetectionInterval(60);

  chrome.idle.onStateChanged.addListener((idleState) => {
    // Broadcast idle state to all content scripts
    chrome.tabs.query({}, (tabs) => {
      for (const tab of tabs) {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, {
            type: "SEDAR_IDLE_STATE",
            idleState: idleState // "active" | "idle" | "locked"
          }).catch(() => {
            // Ignore tabs without content script loaded
          });
        }
      }
    });
  });
} catch (err) {
  console.warn("Idle detection setup warning:", err);
}

// Runtime message listener
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "GET_SETTINGS") {
    chrome.storage.local.get("settings").then((res) => {
      sendResponse(res.settings || DEFAULT_SETTINGS);
    });
    return true;
  }

  if (message?.type === "QUERY_IDLE_STATE") {
    chrome.idle.queryState(60, (idleState) => {
      sendResponse({ idleState });
    });
    return true;
  }

  if (message?.type === "END_SESSION") {
    handleEndSession(message.session).then((result) => {
      sendResponse(result);
    });
    return true;
  }
});

// Helper to gracefully archive ended session
async function handleEndSession(sessionToEnd) {
  if (!sessionToEnd || !sessionToEnd.id) return { success: false };

  const data = await chrome.storage.local.get(["sessions", "activeSession"]);
  const sessions = Array.isArray(data.sessions) ? data.sessions : [];

  const completedSession = {
    ...sessionToEnd,
    endedAt: sessionToEnd.endedAt || Date.now()
  };

  // Append to session log
  sessions.push(completedSession);

  // Clear activeSession if it matches
  const updates = { sessions };
  if (data.activeSession && data.activeSession.id === sessionToEnd.id) {
    updates.activeSession = null;
  }

  await chrome.storage.local.set(updates);
  return { success: true, session: completedSession };
}
