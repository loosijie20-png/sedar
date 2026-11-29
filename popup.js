// Sedar - Popup Summary Report Script
// Strictly adheres to GEMINI.md:
// - All computed locally from chrome.storage.local
// - Plain numbers and simple bars, calm wording
// - Two tabs: Today and Last 7 days
// - Zero network requests, no external dependencies

document.addEventListener("DOMContentLoaded", () => {
  let activeTab = "today"; // "today" | "7days"
  let cachedSessions = [];
  let cachedActiveSession = null;

  // DOM Elements
  const tabToday = document.getElementById("tab-today");
  const tab7Days = document.getElementById("tab-7days");
  const optionsBtn = document.getElementById("options-btn");
  const openOptionsLink = document.getElementById("open-options-link");

  const activeBanner = document.getElementById("active-banner");
  const activeDomain = document.getElementById("active-domain");
  const activeDetails = document.getElementById("active-details");

  const actualTimeVal = document.getElementById("actual-time-val");
  const plannedTimeVal = document.getElementById("planned-time-val");
  const onTargetVal = document.getElementById("on-target-val");
  const missedTargetVal = document.getElementById("missed-target-val");
  const overrunsVal = document.getElementById("overruns-val");
  const siteListContainer = document.getElementById("site-list");

  // Tab switching
  function setTab(tabKey) {
    if (tabKey === activeTab) return;
    activeTab = tabKey;

    if (activeTab === "today") {
      tabToday.classList.add("active");
      tabToday.setAttribute("aria-selected", "true");
      tabToday.setAttribute("tabindex", "0");

      tab7Days.classList.remove("active");
      tab7Days.setAttribute("aria-selected", "false");
      tab7Days.setAttribute("tabindex", "-1");
    } else {
      tab7Days.classList.add("active");
      tab7Days.setAttribute("aria-selected", "true");
      tab7Days.setAttribute("tabindex", "0");

      tabToday.classList.remove("active");
      tabToday.setAttribute("aria-selected", "false");
      tabToday.setAttribute("tabindex", "-1");
    }

    renderReport();
  }

  tabToday.addEventListener("click", () => setTab("today"));
  tab7Days.addEventListener("click", () => setTab("7days"));

  // Accessible keyboard navigation for tabs (WAI-ARIA)
  const tabs = [tabToday, tab7Days];
  tabs.forEach((tab, index) => {
    tab.addEventListener("keydown", (e) => {
      let targetTab = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        targetTab = tabs[(index + 1) % tabs.length];
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        targetTab = tabs[(index - 1 + tabs.length) % tabs.length];
      } else if (e.key === "Home") {
        e.preventDefault();
        targetTab = tabs[0];
      } else if (e.key === "End") {
        e.preventDefault();
        targetTab = tabs[tabs.length - 1];
      }

      if (targetTab) {
        targetTab.focus();
        setTab(targetTab === tabToday ? "today" : "7days");
      }
    });
  });

  // Open Options page
  function openOptions() {
    if (chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open(chrome.runtime.getURL("options.html"));
    }
  }

  optionsBtn?.addEventListener("click", openOptions);
  openOptionsLink?.addEventListener("click", openOptions);

  // Load data from chrome.storage.local
  async function loadData() {
    try {
      const data = await chrome.storage.local.get(["sessions", "activeSession"]);
      cachedSessions = Array.isArray(data.sessions) ? data.sessions : [];
      cachedActiveSession = data.activeSession || null;

      updateActiveBanner();
      renderReport();
    } catch (err) {
      cachedSessions = [];
      cachedActiveSession = null;
      renderReport();
    }
  }

  // Update Active Session banner if running
  function updateActiveBanner() {
    if (cachedActiveSession && !cachedActiveSession.endedAt) {
      const session = cachedActiveSession;
      const min = Math.floor((session.activeSec || 0) / 60);
      const sec = (session.activeSec || 0) % 60;
      const timeStr = `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;

      activeDomain.textContent = session.domain || "Active site";
      activeDetails.textContent = `${session.label || "Session"} · ${timeStr} of ${session.plannedMin || 0}m`;
      activeBanner.style.display = "flex";
    } else {
      activeBanner.style.display = "none";
    }
  }

  // Calculate and render report metrics
  function renderReport() {
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayStartMs = startOfToday.getTime();
    const sevenDaysAgoMs = todayStartMs - (6 * 24 * 60 * 60 * 1000);

    // Filter sessions by selected tab period
    const filtered = cachedSessions.filter((s) => {
      const started = Number(s.startedAt) || 0;
      if (activeTab === "today") {
        return started >= todayStartMs;
      } else {
        return started >= sevenDaysAgoMs;
      }
    });

    // Check empty state
    if (filtered.length === 0) {
      actualTimeVal.textContent = "0m";
      plannedTimeVal.textContent = "0m";
      onTargetVal.textContent = "0m";
      missedTargetVal.textContent = "0m";
      overrunsVal.textContent = "0";

      siteListContainer.innerHTML = `
        <div class="empty-state">
          No sessions recorded ${activeTab === "today" ? "today" : "in the last 7 days"}.
        </div>
      `;
      return;
    }

    // Planned vs Actual minutes
    const totalPlannedMin = filtered.reduce((acc, s) => acc + (Number(s.plannedMin) || 0), 0);
    const totalActiveSec = filtered.reduce((acc, s) => acc + (Number(s.activeSec) || 0), 0);
    const totalActualMin = Math.round(totalActiveSec / 60);

    // On-target vs Missed-target minutes
    const onTargetSec = filtered
      .filter((s) => s.rating === "met")
      .reduce((acc, s) => acc + (Number(s.activeSec) || 0), 0);
    const onTargetMin = Math.round(onTargetSec / 60);

    const missedTargetSec = filtered
      .filter((s) => s.rating === "missed")
      .reduce((acc, s) => acc + (Number(s.activeSec) || 0), 0);
    const missedTargetMin = Math.round(missedTargetSec / 60);

    // Number of overruns (activeSec > plannedMin * 60 or extensions > 0)
    const overrunsCount = filtered.filter((s) => {
      const plannedSec = (Number(s.plannedMin) || 0) * 60;
      return (Number(s.activeSec) || 0) > plannedSec || (Number(s.extensions) || 0) > 0;
    }).length;

    // Minutes per site
    const siteMap = {};
    filtered.forEach((s) => {
      const domain = s.domain || "other";
      siteMap[domain] = (siteMap[domain] || 0) + (Number(s.activeSec) || 0);
    });

    const siteItems = Object.entries(siteMap)
      .map(([domain, sec]) => {
        const min = Math.round(sec / 60);
        return { domain, min, sec };
      })
      .sort((a, b) => b.sec - a.sec);

    const maxSec = siteItems.length > 0 ? siteItems[0].sec : 1;

    // Update DOM
    actualTimeVal.textContent = `${totalActualMin}m`;
    plannedTimeVal.textContent = `${totalPlannedMin}m`;
    onTargetVal.textContent = `${onTargetMin}m`;
    missedTargetVal.textContent = `${missedTargetMin}m`;
    overrunsVal.textContent = String(overrunsCount);

    // Render site bars
    siteListContainer.innerHTML = "";
    siteItems.forEach((item) => {
      const percent = maxSec > 0 ? Math.max(3, Math.round((item.sec / maxSec) * 100)) : 0;

      const itemEl = document.createElement("div");
      itemEl.className = "site-item";

      const metaEl = document.createElement("div");
      metaEl.className = "site-meta";

      const domainEl = document.createElement("span");
      domainEl.className = "site-domain";
      domainEl.textContent = item.domain;

      const durationEl = document.createElement("span");
      durationEl.className = "site-duration";
      durationEl.textContent = `${item.min}m`;

      metaEl.appendChild(domainEl);
      metaEl.appendChild(durationEl);

      const trackEl = document.createElement("div");
      trackEl.className = "site-bar-track";
      trackEl.setAttribute("aria-hidden", "true");

      const fillEl = document.createElement("div");
      fillEl.className = "site-bar-fill";
      fillEl.style.width = `${percent}%`;

      trackEl.appendChild(fillEl);
      itemEl.appendChild(metaEl);
      itemEl.appendChild(trackEl);

      siteListContainer.appendChild(itemEl);
    });
  }

  // React to storage changes dynamically
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local") {
      if (changes.sessions) {
        cachedSessions = Array.isArray(changes.sessions.newValue) ? changes.sessions.newValue : [];
      }
      if (changes.activeSession) {
        cachedActiveSession = changes.activeSession.newValue || null;
      }
      updateActiveBanner();
      renderReport();
    }
  });

  // Initial load
  loadData();
});
