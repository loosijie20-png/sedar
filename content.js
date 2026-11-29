// Sedar - Content Script
// HARD RULES (GEMINI.md):
// 1. Privacy: May read ONLY location.hostname. Never read page content, titles, full URLs or history.
// 2. No network requests at all.
// 3. Plain HTML, CSS, JavaScript.
// 4. Never block: Overlays never stop clicks, scrolling or layout on the host page.
// 5. Calm tone: Neutral grey turning amber, never red.

(function () {
  "use strict";

  if (window.__sedar_initialized) return;
  window.__sedar_initialized = true;

  // RULE 1: Read ONLY location.hostname
  const currentHostname = (window.location.hostname || "").toLowerCase();

  // Chips specification (F1.1 & F1.2)
  const CHIP_PRESETS = [
    { label: "Reply a message", defaultMin: 5 },
    { label: "Watch one video", defaultMin: 15 },
    { label: "Look something up", defaultMin: 10 },
    { label: "Take a 15-min break", defaultMin: 15 }
  ];

  // State
  let settings = null;
  let matchedDomain = null;
  let currentSession = null;
  let isTabVisible = document.visibilityState === "visible";
  let isWindowFocused = document.hasFocus();
  let isUserIdle = false;
  let hiddenTimestamp = null;
  let timerInterval = null;
  let isCollapsed = false;
  let isDragging = false;
  let activeTimeBudget = 15;

  // Shadow DOM elements
  let shadowHost = null;
  let shadowRoot = null;
  let greyOverlayElement = null;
  let intentCardElement = null;
  let exitCheckElement = null;
  let unratedCheckElement = null;
  let pillElement = null;
  let pillTimeText = null;
  let pillLabelText = null;
  let pillStatusDot = null;
  let pillControls = null;
  let overtimeCheckElement = null;
  let textReminderElement = null;

  // Find if current hostname matches any enabled tracked site
  function getMatchedTrackedDomain(sites) {
    if (!sites) return null;
    for (const site of Object.keys(sites)) {
      if (currentHostname === site || currentHostname.endsWith("." + site)) {
        if (sites[site] === true) return site;
      }
    }
    return null;
  }

  // Format seconds into MM:SS or H:MM:SS
  function formatTime(totalSec) {
    const sec = Math.max(0, Math.floor(totalSec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n) => String(n).padStart(2, "0");

    if (h > 0) {
      return `${h}:${pad(m)}:${pad(s)}`;
    }
    return `${pad(m)}:${pad(s)}`;
  }

  // Active counting condition
  function isCountingActive() {
    return isTabVisible && isWindowFocused && !isUserIdle;
  }

  // Extract label: chip name or first 4 words of typed intent
  function deriveLabel(text) {
    const trimmed = (text || "").trim();
    if (!trimmed) return "Focus session";
    const words = trimmed.split(/\s+/).slice(0, 4);
    const label = words.join(" ");
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  // Initialize Sedar on tracked site
  async function init() {
    try {
      const data = await chrome.storage.local.get(["settings", "activeSession", "sessions"]);
      settings = data.settings || {};
      matchedDomain = getMatchedTrackedDomain(settings.sites);

      if (!matchedDomain) return;

      ensureShadowHost();

      const storedSession = data.activeSession;
      if (storedSession && storedSession.domain === matchedDomain && !storedSession.endedAt) {
        currentSession = storedSession;
        mountPillUI();
        startTimer();

        // F1.6: Check 2x planned time text reminder on recovered session
        const doublePlannedSec = (currentSession.plannedMin || 15) * 60 * 2;
        if (!currentSession.reminderShown && currentSession.activeSec >= doublePlannedSec) {
          currentSession.reminderShown = true;
          mountTextReminderUI();
        }
      } else {
        // Check for any unanswered session from earlier (tab closed or timed out)
        const unratedSession = findLastUnratedSession(data.sessions);
        if (unratedSession) {
          mountUnratedCheckUI(unratedSession);
        } else {
          mountIntentCardUI();
        }
      }

      chrome.runtime.sendMessage({ type: "QUERY_IDLE_STATE" }, (res) => {
        if (chrome.runtime.lastError) return;
        if (res && res.idleState) {
          isUserIdle = res.idleState !== "active";
          updatePillUI();
        }
      });

      setupEventListeners();
    } catch (err) {
      console.warn("Sedar init warning:", err);
    }
  }

  // Find last session that ended without an exit check rating
  function findLastUnratedSession(sessions) {
    if (!Array.isArray(sessions) || sessions.length === 0) return null;
    const last = sessions[sessions.length - 1];
    if (last && last.rating === null && last.endedAt > 0) {
      return last;
    }
    return null;
  }

  // Ensure root host element and grey overlay in document
  function ensureShadowHost() {
    if (shadowHost) return;

    shadowHost = document.createElement("sedar-root");
    shadowHost.id = "sedar-host";
    shadowRoot = shadowHost.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = getCombinedStyles();
    shadowRoot.appendChild(style);

    greyOverlayElement = document.createElement("div");
    greyOverlayElement.className = "sedar-grey-overlay";
    greyOverlayElement.setAttribute("aria-hidden", "true");
    shadowRoot.appendChild(greyOverlayElement);

    const appWrapper = document.createElement("div");
    appWrapper.className = "sedar-app-wrapper";
    shadowRoot.appendChild(appWrapper);

    document.documentElement.appendChild(shadowHost);
    applySettingsToUI();
  }

  function getAppWrapper() {
    ensureShadowHost();
    return shadowRoot.querySelector(".sedar-app-wrapper");
  }

  // F1.5: Update Grey Fade Desaturation
  function updateGreyFade() {
    if (!greyOverlayElement) return;

    if (!currentSession || currentSession.endedAt) {
      greyOverlayElement.style.backdropFilter = "none";
      greyOverlayElement.style.webkitBackdropFilter = "none";
      return;
    }

    const plannedSec = (currentSession.plannedMin || 15) * 60;
    if (currentSession.activeSec <= plannedSec) {
      greyOverlayElement.style.backdropFilter = "none";
      greyOverlayElement.style.webkitBackdropFilter = "none";
      return;
    }

    const overtimeSec = currentSession.activeSec - plannedSec;
    const baseDurationSec = Math.max(currentSession.plannedMin || 15, 5) * 60;
    const speedMultiplier = Math.pow(2, currentSession.extensions || 0);
    const effectiveDurationSec = baseDurationSec / speedMultiplier;

    let g = Math.min(1, overtimeSec / effectiveDurationSec);

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      g = Math.round(g * 4) / 4;
    } else {
      g = Math.round(g * 100) / 100;
    }

    const filterVal = `grayscale(${g})`;
    greyOverlayElement.style.backdropFilter = filterVal;
    greyOverlayElement.style.webkitBackdropFilter = filterVal;
  }

  // F1.1 & F1.2: Mount Intent Card UI
  function mountIntentCardUI() {
    const wrapper = getAppWrapper();
    if (intentCardElement) return;

    activeTimeBudget = 15;

    intentCardElement = document.createElement("div");
    intentCardElement.className = "sedar-intent-card";
    intentCardElement.setAttribute("role", "dialog");
    intentCardElement.setAttribute("aria-label", "What are you here for?");

    // Header
    const cardHeader = document.createElement("div");
    cardHeader.className = "sedar-card-header";

    const titleRow = document.createElement("div");
    titleRow.className = "sedar-card-title-row";

    const brandDot = document.createElement("span");
    brandDot.className = "sedar-brand-dot";
    brandDot.setAttribute("aria-hidden", "true");

    const cardTitle = document.createElement("h2");
    cardTitle.className = "sedar-card-title";
    cardTitle.textContent = "What are you here for?";

    titleRow.appendChild(brandDot);
    titleRow.appendChild(cardTitle);

    const cardSubtitle = document.createElement("p");
    cardSubtitle.className = "sedar-card-subtitle";
    cardSubtitle.textContent = "One tap to start with a time budget";

    cardHeader.appendChild(titleRow);
    cardHeader.appendChild(cardSubtitle);

    // Text Input for typed intent
    const inputWrapper = document.createElement("div");
    inputWrapper.className = "sedar-input-wrapper";

    const textInput = document.createElement("input");
    textInput.type = "text";
    textInput.className = "sedar-input";
    textInput.placeholder = "Type your intent or tap a chip below...";
    textInput.setAttribute("aria-label", "Type your intent");

    inputWrapper.appendChild(textInput);

    // Time budget adjuster
    const budgetRow = document.createElement("div");
    budgetRow.className = "sedar-budget-row";

    const budgetLabel = document.createElement("span");
    budgetLabel.className = "sedar-budget-label";
    budgetLabel.textContent = "Time budget";

    const stepper = document.createElement("div");
    stepper.className = "sedar-stepper";

    const minusBtn = document.createElement("button");
    minusBtn.type = "button";
    minusBtn.className = "sedar-stepper-btn";
    minusBtn.setAttribute("aria-label", "Decrease time budget by 5 minutes");
    minusBtn.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M2.5 6H9.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
    `;

    const budgetValue = document.createElement("span");
    budgetValue.className = "sedar-budget-value";
    budgetValue.textContent = `${activeTimeBudget} min`;

    const plusBtn = document.createElement("button");
    plusBtn.type = "button";
    plusBtn.className = "sedar-stepper-btn";
    plusBtn.setAttribute("aria-label", "Increase time budget by 5 minutes");
    plusBtn.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M6 2.5V9.5M2.5 6H9.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
    `;

    minusBtn.addEventListener("click", () => {
      if (activeTimeBudget > 5) {
        activeTimeBudget -= 5;
      } else if (activeTimeBudget > 1) {
        activeTimeBudget = 1;
      }
      budgetValue.textContent = `${activeTimeBudget} min`;
      updateStartBtnLabel();
    });

    plusBtn.addEventListener("click", () => {
      if (activeTimeBudget < 120) {
        activeTimeBudget += (activeTimeBudget === 1 ? 4 : 5);
      }
      budgetValue.textContent = `${activeTimeBudget} min`;
      updateStartBtnLabel();
    });

    stepper.appendChild(minusBtn);
    stepper.appendChild(budgetValue);
    stepper.appendChild(plusBtn);

    budgetRow.appendChild(budgetLabel);
    budgetRow.appendChild(stepper);

    // 4 Chips
    const chipsContainer = document.createElement("div");
    chipsContainer.className = "sedar-chips-grid";
    chipsContainer.setAttribute("role", "group");
    chipsContainer.setAttribute("aria-label", "Quick intent chips");

    CHIP_PRESETS.forEach((preset) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "sedar-chip";
      chip.setAttribute("aria-label", `Start session: ${preset.label}, ${preset.defaultMin} minutes`);

      const chipText = document.createElement("span");
      chipText.className = "sedar-chip-text";
      chipText.textContent = preset.label;

      const chipBadge = document.createElement("span");
      chipBadge.className = "sedar-chip-badge";
      chipBadge.textContent = `${preset.defaultMin}m`;

      chip.appendChild(chipText);
      chip.appendChild(chipBadge);

      chip.addEventListener("click", () => {
        startSessionWith({
          intent: preset.label.toLowerCase(),
          label: preset.label,
          plannedMin: preset.defaultMin
        });
      });

      chipsContainer.appendChild(chip);
    });

    // Custom start button
    const startRow = document.createElement("div");
    startRow.className = "sedar-start-row";

    const startBtn = document.createElement("button");
    startBtn.type = "button";
    startBtn.className = "sedar-start-btn";
    startBtn.textContent = `Start (${activeTimeBudget}m)`;

    function updateStartBtnLabel() {
      startBtn.textContent = `Start (${activeTimeBudget}m)`;
    }

    function submitTypedIntent() {
      const typed = textInput.value.trim();
      const label = typed ? deriveLabel(typed) : "Focus session";
      const intent = typed || "browse";
      startSessionWith({
        intent: intent,
        label: label,
        plannedMin: activeTimeBudget
      });
    }

    startBtn.addEventListener("click", submitTypedIntent);

    textInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submitTypedIntent();
      }
    });

    startRow.appendChild(startBtn);

    intentCardElement.appendChild(cardHeader);
    intentCardElement.appendChild(inputWrapper);
    intentCardElement.appendChild(budgetRow);
    intentCardElement.appendChild(chipsContainer);
    intentCardElement.appendChild(startRow);

    wrapper.appendChild(intentCardElement);

    setTimeout(() => {
      textInput.focus();
    }, 100);
  }

  // Start session with given parameters
  async function startSessionWith({ intent, label, plannedMin }) {
    const now = Date.now();
    currentSession = {
      id: `session_${now}_${Math.random().toString(36).slice(2, 8)}`,
      domain: matchedDomain,
      intent: intent,
      label: label,
      plannedMin: plannedMin || 15,
      startedAt: now,
      endedAt: 0,
      activeSec: 0,
      extensions: 0,
      hour: new Date(now).getHours(),
      rating: null,
      reminderShown: false
    };

    await chrome.storage.local.set({ activeSession: currentSession });

    if (intentCardElement && intentCardElement.parentNode) {
      intentCardElement.parentNode.removeChild(intentCardElement);
      intentCardElement = null;
    }

    updateGreyFade();
    mountPillUI();
    startTimer();
  }

  // F1.3: Mount Live Timer Pill UI
  function mountPillUI() {
    const wrapper = getAppWrapper();
    if (pillElement) return;

    const pillContainer = document.createElement("div");
    pillContainer.className = "sedar-pill-wrapper";

    pillElement = document.createElement("div");
    pillElement.className = "sedar-pill";
    pillElement.setAttribute("role", "status");
    pillElement.setAttribute("aria-live", "polite");
    pillElement.setAttribute("tabindex", "0");

    pillStatusDot = document.createElement("span");
    pillStatusDot.className = "sedar-dot";
    pillStatusDot.setAttribute("aria-hidden", "true");

    const textGroup = document.createElement("div");
    textGroup.className = "sedar-text-group";

    pillLabelText = document.createElement("span");
    pillLabelText.className = "sedar-label";

    const separator = document.createElement("span");
    separator.className = "sedar-sep";
    separator.textContent = "·";
    separator.setAttribute("aria-hidden", "true");

    pillTimeText = document.createElement("span");
    pillTimeText.className = "sedar-time";

    textGroup.appendChild(pillLabelText);
    textGroup.appendChild(separator);
    textGroup.appendChild(pillTimeText);

    pillControls = document.createElement("div");
    pillControls.className = "sedar-controls";

    const collapseBtn = document.createElement("button");
    collapseBtn.type = "button";
    collapseBtn.className = "sedar-btn sedar-btn-icon";
    collapseBtn.title = "Collapse pill";
    collapseBtn.setAttribute("aria-label", "Collapse timer pill");
    collapseBtn.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M2.5 6H9.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
    `;
    collapseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleCollapse();
    });

    const doneBtn = document.createElement("button");
    doneBtn.type = "button";
    doneBtn.className = "sedar-btn sedar-btn-done";
    doneBtn.textContent = "Done";
    doneBtn.title = "Finish session";
    doneBtn.setAttribute("aria-label", "Finish session");
    doneBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      triggerExitCheck();
    });

    pillControls.appendChild(collapseBtn);
    pillControls.appendChild(doneBtn);

    pillElement.appendChild(pillStatusDot);
    pillElement.appendChild(textGroup);
    pillElement.appendChild(pillControls);

    setupDraggable(pillElement);

    pillContainer.appendChild(pillElement);
    wrapper.appendChild(pillContainer);

    updatePillUI();
  }

  // F1.4: Mount or Update Overtime Check UI ("Still on it?")
  function mountOvertimeCheckUI() {
    const wrapper = getAppWrapper();
    if (overtimeCheckElement) return;

    overtimeCheckElement = document.createElement("div");
    overtimeCheckElement.className = "sedar-overtime-card";
    overtimeCheckElement.setAttribute("role", "alert");
    overtimeCheckElement.setAttribute("aria-live", "polite");

    const header = document.createElement("div");
    header.className = "sedar-overtime-header";

    const amberDot = document.createElement("span");
    amberDot.className = "sedar-overtime-dot";
    amberDot.setAttribute("aria-hidden", "true");

    const title = document.createElement("span");
    title.className = "sedar-overtime-title";
    title.textContent = "Still on it?";

    header.appendChild(amberDot);
    header.appendChild(title);

    const btnRow = document.createElement("div");
    btnRow.className = "sedar-overtime-btn-row";

    const doneActionBtn = document.createElement("button");
    doneActionBtn.type = "button";
    doneActionBtn.className = "sedar-btn-overtime sedar-btn-overtime-done";
    doneActionBtn.innerHTML = `<span>Done</span> <kbd class="sedar-kbd">1</kbd>`;
    doneActionBtn.setAttribute("aria-label", "Done with session, press 1");
    doneActionBtn.addEventListener("click", () => {
      dismissOvertimeCheck();
      triggerExitCheck();
    });

    const extendBtn = document.createElement("button");
    extendBtn.type = "button";
    extendBtn.className = "sedar-btn-overtime sedar-btn-overtime-extend";
    extendBtn.innerHTML = `<span>+5 min</span> <kbd class="sedar-kbd">2</kbd>`;
    extendBtn.setAttribute("aria-label", "Extend session by 5 minutes, press 2");
    extendBtn.addEventListener("click", () => {
      extendSessionBy5Min();
    });

    const newIntentBtn = document.createElement("button");
    newIntentBtn.type = "button";
    newIntentBtn.className = "sedar-btn-overtime sedar-btn-overtime-new";
    newIntentBtn.innerHTML = `<span>New intent</span> <kbd class="sedar-kbd">3</kbd>`;
    newIntentBtn.setAttribute("aria-label", "Set new intent, press 3");
    newIntentBtn.addEventListener("click", () => {
      resetToNewIntent();
    });

    btnRow.appendChild(doneActionBtn);
    btnRow.appendChild(extendBtn);
    btnRow.appendChild(newIntentBtn);

    overtimeCheckElement.appendChild(header);
    overtimeCheckElement.appendChild(btnRow);

    wrapper.insertBefore(overtimeCheckElement, wrapper.firstChild);
  }

  function dismissOvertimeCheck() {
    if (overtimeCheckElement && overtimeCheckElement.parentNode) {
      overtimeCheckElement.parentNode.removeChild(overtimeCheckElement);
      overtimeCheckElement = null;
    }
  }

  // F1.6: Mount Text Reminder Card UI at 2x planned time
  function mountTextReminderUI() {
    const wrapper = getAppWrapper();
    if (textReminderElement || !currentSession) return;

    textReminderElement = document.createElement("div");
    textReminderElement.className = "sedar-reminder-card";
    textReminderElement.setAttribute("role", "dialog");
    textReminderElement.setAttribute("aria-modal", "false");
    textReminderElement.setAttribute("aria-label", "Reflection reminder");
    textReminderElement.setAttribute("tabindex", "-1");

    const header = document.createElement("div");
    header.className = "sedar-reminder-header";

    const dot = document.createElement("span");
    dot.className = "sedar-reminder-dot";
    dot.setAttribute("aria-hidden", "true");

    const eyebrow = document.createElement("span");
    eyebrow.className = "sedar-reminder-eyebrow";
    eyebrow.textContent = "Time check · 2× planned time";

    header.appendChild(dot);
    header.appendChild(eyebrow);

    const content = document.createElement("div");
    content.className = "sedar-reminder-content";

    const intentLabel = document.createElement("span");
    intentLabel.className = "sedar-reminder-intent-label";
    intentLabel.textContent = "You set out to";

    const intentText = document.createElement("p");
    intentText.className = "sedar-reminder-intent-text";
    intentText.textContent = `"${currentSession.intent || currentSession.label || "browse"}"`;

    content.appendChild(intentLabel);
    content.appendChild(intentText);

    const why = (settings && settings.whyText) ? settings.whyText.trim() : "";
    if (why) {
      const whyBlock = document.createElement("div");
      whyBlock.className = "sedar-reminder-why-block";

      const whyLabel = document.createElement("span");
      whyLabel.className = "sedar-reminder-why-label";
      whyLabel.textContent = "Your why";

      const whyText = document.createElement("p");
      whyText.className = "sedar-reminder-why-text";
      whyText.textContent = `"${why}"`;

      whyBlock.appendChild(whyLabel);
      whyBlock.appendChild(whyText);
      content.appendChild(whyBlock);
    }

    const dismissBtn = document.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "sedar-btn-reminder-dismiss";
    dismissBtn.innerHTML = `<span>Dismiss</span> <kbd class="sedar-kbd">Esc</kbd>`;
    dismissBtn.setAttribute("aria-label", "Dismiss reminder, press Escape");
    dismissBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      dismissTextReminderUI();
    });

    textReminderElement.appendChild(header);
    textReminderElement.appendChild(content);
    textReminderElement.appendChild(dismissBtn);

    // One tap anywhere on the reminder card dismisses it
    textReminderElement.addEventListener("click", () => {
      dismissTextReminderUI();
    });

    wrapper.insertBefore(textReminderElement, wrapper.firstChild);
  }

  function dismissTextReminderUI() {
    if (textReminderElement && textReminderElement.parentNode) {
      textReminderElement.parentNode.removeChild(textReminderElement);
      textReminderElement = null;
    }
  }

  async function extendSessionBy5Min() {
    if (!currentSession) return;
    currentSession.plannedMin = (currentSession.plannedMin || 15) + 5;
    currentSession.extensions = (currentSession.extensions || 0) + 1;
    await persistActiveSession();

    dismissOvertimeCheck();
    updatePillUI();
    updateGreyFade();
  }

  async function resetToNewIntent() {
    if (!currentSession) return;
    dismissOvertimeCheck();
    dismissTextReminderUI();
    triggerExitCheck(true); // Ask exit check, then open new intent card
  }

  // F2.1: Exit Check ("Did this session meet your target? Yes / No, keys 1 / 2")
  function triggerExitCheck(isRestartingIntent = false) {
    clearInterval(timerInterval);
    dismissOvertimeCheck();
    dismissTextReminderUI();

    const wrapper = getAppWrapper();
    if (exitCheckElement) return;

    if (!currentSession) return;
    currentSession.endedAt = Date.now();

    exitCheckElement = document.createElement("div");
    exitCheckElement.className = "sedar-exit-card";
    exitCheckElement.setAttribute("role", "dialog");
    exitCheckElement.setAttribute("aria-label", "Did this session meet your target?");

    const header = document.createElement("div");
    header.className = "sedar-exit-header";

    const dot = document.createElement("span");
    dot.className = "sedar-exit-dot";
    dot.setAttribute("aria-hidden", "true");

    const title = document.createElement("span");
    title.className = "sedar-exit-title";
    title.textContent = "Did this session meet your target?";

    header.appendChild(dot);
    header.appendChild(title);

    const btnRow = document.createElement("div");
    btnRow.className = "sedar-exit-btn-row";

    const yesBtn = document.createElement("button");
    yesBtn.type = "button";
    yesBtn.className = "sedar-btn-exit sedar-btn-exit-yes";
    yesBtn.innerHTML = `<span>Yes</span> <kbd class="sedar-kbd">1</kbd>`;
    yesBtn.setAttribute("aria-label", "Yes, target was met. Press 1");
    yesBtn.addEventListener("click", () => {
      resolveExitCheck("met", isRestartingIntent);
    });

    const noBtn = document.createElement("button");
    noBtn.type = "button";
    noBtn.className = "sedar-btn-exit sedar-btn-exit-no";
    noBtn.innerHTML = `<span>No</span> <kbd class="sedar-kbd">2</kbd>`;
    noBtn.setAttribute("aria-label", "No, target was missed. Press 2");
    noBtn.addEventListener("click", () => {
      resolveExitCheck("missed", isRestartingIntent);
    });

    btnRow.appendChild(yesBtn);
    btnRow.appendChild(noBtn);

    exitCheckElement.appendChild(header);
    exitCheckElement.appendChild(btnRow);

    wrapper.insertBefore(exitCheckElement, wrapper.firstChild);
  }

  async function resolveExitCheck(rating, isRestartingIntent) {
    if (!currentSession) return;
    currentSession.rating = rating; // "met" | "missed"

    // Persist completed session
    try {
      await chrome.runtime.sendMessage({
        type: "END_SESSION",
        session: currentSession
      });
    } catch (err) {
      const res = await chrome.storage.local.get("sessions");
      const list = Array.isArray(res.sessions) ? res.sessions : [];
      list.push(currentSession);
      await chrome.storage.local.set({ sessions: list, activeSession: null });
    }

    // Dismiss exit card
    if (exitCheckElement && exitCheckElement.parentNode) {
      exitCheckElement.parentNode.removeChild(exitCheckElement);
      exitCheckElement = null;
    }

    dismissTextReminderUI();

    // Remove pill
    if (pillElement && pillElement.parentNode) {
      pillElement.parentNode.removeChild(pillElement);
      pillElement = null;
    }

    currentSession = null;
    updateGreyFade();

    // Mount fresh intent card
    mountIntentCardUI();
  }

  // F2.1: Unanswered session handler on next visit
  function mountUnratedCheckUI(unratedSession) {
    const wrapper = getAppWrapper();
    if (unratedCheckElement) return;

    unratedCheckElement = document.createElement("div");
    unratedCheckElement.className = "sedar-exit-card";
    unratedCheckElement.setAttribute("role", "dialog");
    unratedCheckElement.setAttribute("aria-label", "Did your last session meet your target?");

    const header = document.createElement("div");
    header.className = "sedar-exit-header";

    const dot = document.createElement("span");
    dot.className = "sedar-exit-dot";
    dot.setAttribute("aria-hidden", "true");

    const title = document.createElement("span");
    title.className = "sedar-exit-title";
    title.textContent = `Did your last session on ${unratedSession.domain} meet your target?`;

    header.appendChild(dot);
    header.appendChild(title);

    const btnRow = document.createElement("div");
    btnRow.className = "sedar-exit-btn-row";

    const yesBtn = document.createElement("button");
    yesBtn.type = "button";
    yesBtn.className = "sedar-btn-exit sedar-btn-exit-yes";
    yesBtn.innerHTML = `<span>Yes</span> <kbd class="sedar-kbd">1</kbd>`;
    yesBtn.setAttribute("aria-label", "Yes, target was met. Press 1");
    yesBtn.addEventListener("click", () => {
      resolveUnratedSession(unratedSession, "met");
    });

    const noBtn = document.createElement("button");
    noBtn.type = "button";
    noBtn.className = "sedar-btn-exit sedar-btn-exit-no";
    noBtn.innerHTML = `<span>No</span> <kbd class="sedar-kbd">2</kbd>`;
    noBtn.setAttribute("aria-label", "No, target was missed. Press 2");
    noBtn.addEventListener("click", () => {
      resolveUnratedSession(unratedSession, "missed");
    });

    btnRow.appendChild(yesBtn);
    btnRow.appendChild(noBtn);

    unratedCheckElement.appendChild(header);
    unratedCheckElement.appendChild(btnRow);

    wrapper.appendChild(unratedCheckElement);
  }

  async function resolveUnratedSession(unratedSession, rating) {
    const data = await chrome.storage.local.get("sessions");
    const sessions = Array.isArray(data.sessions) ? data.sessions : [];

    const found = sessions.find((s) => s.id === unratedSession.id);
    if (found) {
      found.rating = rating;
      await chrome.storage.local.set({ sessions });
    }

    if (unratedCheckElement && unratedCheckElement.parentNode) {
      unratedCheckElement.parentNode.removeChild(unratedCheckElement);
      unratedCheckElement = null;
    }

    mountIntentCardUI();
  }

  function getCombinedStyles() {
    return `
      :host {
        all: initial;
        position: fixed;
        bottom: 0;
        right: 0;
        width: 0;
        height: 0;
        pointer-events: none;
        z-index: 2147483647;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        font-size: 14px;
        color: #f4f4f5;
        line-height: 1.4;
      }

      /* F1.5: Grey Fade overlay */
      .sedar-grey-overlay {
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        pointer-events: none;
        z-index: 2147483640;
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
        transition: backdrop-filter 300ms ease;
      }

      :host(.large-text) .sedar-pill {
        font-size: 18px;
        padding: 10px 16px;
      }

      :host(.large-text) .sedar-intent-card,
      :host(.large-text) .sedar-overtime-card,
      :host(.large-text) .sedar-exit-card {
        font-size: 16px;
        width: 380px;
      }

      :host(.large-text) .sedar-card-title,
      :host(.large-text) .sedar-exit-title {
        font-size: 18px;
      }

      .sedar-app-wrapper {
        position: fixed;
        bottom: 24px;
        right: 24px;
        pointer-events: none;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 12px;
        z-index: 2147483647;
      }

      /* F2.1 Exit Check Card */
      .sedar-exit-card {
        width: 320px;
        background: rgba(24, 24, 27, 0.96);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-radius: 12px;
        padding: 14px 16px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
        pointer-events: auto;
        display: flex;
        flex-direction: column;
        gap: 12px;
        user-select: none;
        animation: sedarFadeIn 180ms ease;
      }

      .sedar-exit-header {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .sedar-exit-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background-color: #d97706;
        flex-shrink: 0;
      }

      .sedar-exit-title {
        font-weight: 600;
        font-size: 14px;
        color: #f4f4f5;
      }

      .sedar-exit-btn-row {
        display: flex;
        gap: 10px;
      }

      .sedar-btn-exit {
        flex: 1;
        padding: 8px;
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 6px;
        color: #f4f4f5;
        font-family: inherit;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        transition: all 120ms ease;
      }

      .sedar-btn-exit:hover {
        background: rgba(217, 119, 6, 0.2);
        border-color: #d97706;
        color: #ffffff;
      }

      .sedar-btn-exit:focus-visible {
        outline: 2px solid #d97706;
        outline-offset: 1px;
      }

      .sedar-btn-exit-yes {
        background: rgba(217, 119, 6, 0.18);
        border-color: rgba(217, 119, 6, 0.4);
        color: #fbbf24;
      }

      /* F1.4 Overtime Card ("Still on it?") */
      .sedar-overtime-card {
        width: 320px;
        background: rgba(24, 24, 27, 0.95);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        border: 1px solid rgba(217, 119, 6, 0.5);
        border-radius: 12px;
        padding: 12px 14px;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(217, 119, 6, 0.2);
        pointer-events: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
        user-select: none;
        animation: sedarFadeIn 180ms ease;
      }

      .sedar-overtime-header {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .sedar-overtime-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background-color: #f59e0b;
        flex-shrink: 0;
      }

      .sedar-overtime-title {
        font-weight: 600;
        font-size: 14px;
        color: #f59e0b;
        letter-spacing: -0.01em;
      }

      .sedar-overtime-btn-row {
        display: flex;
        gap: 8px;
      }

      .sedar-btn-overtime {
        flex: 1;
        padding: 7px 6px;
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 6px;
        color: #f4f4f5;
        font-family: inherit;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: all 120ms ease;
        white-space: nowrap;
      }

      .sedar-btn-overtime:hover {
        background: rgba(217, 119, 6, 0.2);
        border-color: #d97706;
        color: #ffffff;
      }

      .sedar-btn-overtime:active {
        transform: translateY(1px);
      }

      .sedar-btn-overtime:focus-visible {
        outline: 2px solid #d97706;
        outline-offset: 1px;
      }

      .sedar-btn-overtime-extend {
        background: rgba(217, 119, 6, 0.18);
        border-color: rgba(217, 119, 6, 0.4);
        color: #fbbf24;
      }

      .sedar-kbd {
        font-family: SFMono-Regular, Consolas, Menlo, monospace;
        font-size: 10px;
        background: rgba(0, 0, 0, 0.35);
        border: 1px solid rgba(255, 255, 255, 0.15);
        border-radius: 3px;
        padding: 1px 4px;
        color: #d4d4d8;
      }

      /* Intent Card (F1.1 & F1.2) */
      .sedar-intent-card {
        width: 340px;
        background: rgba(24, 24, 27, 0.95);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 16px;
        padding: 18px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
        pointer-events: auto;
        display: flex;
        flex-direction: column;
        gap: 14px;
        user-select: none;
        animation: sedarFadeIn 200ms ease;
      }

      @keyframes sedarFadeIn {
        from { opacity: 0; transform: translateY(8px); }
        to { opacity: 1; transform: translateY(0); }
      }

      .sedar-card-header {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .sedar-card-title-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .sedar-brand-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background-color: #d97706;
        flex-shrink: 0;
      }

      .sedar-card-title {
        font-size: 16px;
        font-weight: 600;
        color: #f4f4f5;
        letter-spacing: -0.01em;
        margin: 0;
      }

      .sedar-card-subtitle {
        font-size: 12px;
        color: #a1a1aa;
        margin: 0;
        padding-left: 16px;
      }

      /* Input */
      .sedar-input-wrapper {
        width: 100%;
      }

      .sedar-input {
        width: 100%;
        box-sizing: border-box;
        padding: 10px 12px;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.15);
        border-radius: 8px;
        color: #f4f4f5;
        font-family: inherit;
        font-size: inherit;
        outline: none;
        transition: border-color 150ms ease, box-shadow 150ms ease;
      }

      .sedar-input:focus {
        border-color: #d97706;
        box-shadow: 0 0 0 2px rgba(217, 119, 6, 0.25);
      }

      .sedar-input::placeholder {
        color: #71717a;
        font-size: 0.9em;
      }

      /* Time Budget Row */
      .sedar-budget-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 4px 2px;
      }

      .sedar-budget-label {
        font-size: 12px;
        color: #a1a1aa;
        font-weight: 500;
      }

      .sedar-stepper {
        display: flex;
        align-items: center;
        gap: 8px;
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 6px;
        padding: 2px 6px;
      }

      .sedar-stepper-btn {
        background: transparent;
        border: none;
        color: #a1a1aa;
        cursor: pointer;
        padding: 4px;
        border-radius: 4px;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: color 150ms ease, background-color 150ms ease;
      }

      .sedar-stepper-btn:hover {
        color: #ffffff;
        background: rgba(255, 255, 255, 0.1);
      }

      .sedar-stepper-btn:focus-visible {
        outline: 2px solid #d97706;
        outline-offset: 1px;
      }

      .sedar-budget-value {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
        font-size: 12px;
        color: #ffffff;
        min-width: 44px;
        text-align: center;
      }

      /* Chips Grid */
      .sedar-chips-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }

      .sedar-chip {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 8px 10px;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 8px;
        color: #e4e4e7;
        font-family: inherit;
        font-size: 0.88em;
        cursor: pointer;
        transition: all 150ms ease;
        text-align: left;
      }

      .sedar-chip:hover {
        background: rgba(217, 119, 6, 0.15);
        border-color: rgba(217, 119, 6, 0.5);
        color: #ffffff;
        transform: translateY(-1px);
      }

      .sedar-chip:active {
        transform: translateY(0);
      }

      .sedar-chip:focus-visible {
        outline: 2px solid #d97706;
        outline-offset: 2px;
      }

      .sedar-chip-text {
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .sedar-chip-badge {
        font-size: 0.82em;
        color: #d97706;
        background: rgba(217, 119, 6, 0.2);
        padding: 2px 5px;
        border-radius: 4px;
        font-weight: 600;
        flex-shrink: 0;
      }

      /* Start Row */
      .sedar-start-row {
        margin-top: 2px;
      }

      .sedar-start-btn {
        width: 100%;
        padding: 9px;
        background: #d97706;
        border: none;
        border-radius: 8px;
        color: #ffffff;
        font-family: inherit;
        font-size: 0.92em;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 150ms ease;
      }

      .sedar-start-btn:hover {
        background: #b45309;
      }

      .sedar-start-btn:focus-visible {
        outline: 2px solid #ffffff;
        outline-offset: 2px;
      }

      /* Timer Pill (F1.3) */
      .sedar-pill-wrapper {
        pointer-events: auto;
        user-select: none;
      }

      .sedar-pill {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        background: rgba(24, 24, 27, 0.92);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        color: #f4f4f5;
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 9999px;
        padding: 8px 14px;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
        cursor: grab;
        transition: border-color 200ms ease, background-color 200ms ease, box-shadow 200ms ease;
        white-space: nowrap;
        min-width: 0;
      }

      .sedar-pill:active {
        cursor: grabbing;
      }

      .sedar-pill:focus-visible {
        outline: 2px solid #d97706;
        outline-offset: 2px;
      }

      .sedar-pill.overtime {
        border-color: #d97706;
        background: rgba(30, 24, 18, 0.94);
        box-shadow: 0 4px 20px rgba(217, 119, 6, 0.25);
      }

      .sedar-pill.paused {
        opacity: 0.85;
      }

      .sedar-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background-color: #10b981;
        flex-shrink: 0;
        transition: background-color 200ms ease;
      }

      .sedar-pill.overtime .sedar-dot {
        background-color: #f59e0b;
      }

      .sedar-pill.paused .sedar-dot {
        background-color: #71717a;
      }

      .sedar-text-group {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .sedar-label {
        font-weight: 500;
        color: #e4e4e7;
        max-width: 140px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .sedar-sep {
        color: #71717a;
      }

      .sedar-time {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
        color: #ffffff;
      }

      .sedar-pill.overtime .sedar-time {
        color: #fbbf24;
      }

      .sedar-pause-badge {
        font-size: 0.85em;
        color: #a1a1aa;
        font-weight: normal;
        margin-left: 2px;
      }

      .sedar-controls {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-left: 4px;
      }

      .sedar-btn {
        font-family: inherit;
        font-size: inherit;
        background: transparent;
        color: #a1a1aa;
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 9999px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: all 150ms ease;
        padding: 0;
      }

      .sedar-btn:hover {
        color: #ffffff;
        background: rgba(255, 255, 255, 0.1);
        border-color: rgba(255, 255, 255, 0.2);
      }

      .sedar-btn:focus-visible {
        outline: 2px solid #d97706;
        outline-offset: 1px;
      }

      .sedar-btn-icon {
        width: 20px;
        height: 20px;
      }

      .sedar-btn-done {
        padding: 3px 8px;
        font-size: 0.82em;
        font-weight: 600;
        color: #d97706;
        border-color: rgba(217, 119, 6, 0.4);
        background: rgba(217, 119, 6, 0.12);
      }

      .sedar-btn-done:hover {
        color: #f59e0b;
        background: rgba(217, 119, 6, 0.22);
        border-color: rgba(217, 119, 6, 0.6);
      }

      .sedar-pill.collapsed {
        padding: 8px;
        border-radius: 50%;
        cursor: pointer;
      }

      .sedar-pill.collapsed .sedar-text-group,
      .sedar-pill.collapsed .sedar-controls {
        display: none;
      }

      .sedar-pill.collapsed .sedar-dot {
        width: 12px;
        height: 12px;
      }

      /* F1.6: Text Reminder Card at 2x planned time */
      .sedar-reminder-card {
        width: 360px;
        background: rgba(24, 24, 27, 0.98);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        border: 1px solid rgba(217, 119, 6, 0.45);
        border-radius: 12px;
        padding: 18px 20px;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(217, 119, 6, 0.15);
        pointer-events: auto;
        display: flex;
        flex-direction: column;
        gap: 14px;
        user-select: none;
        animation: sedarFadeIn 200ms ease;
      }

      :host(.large-text) .sedar-reminder-card {
        width: 420px;
        padding: 22px 24px;
      }

      .sedar-reminder-header {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .sedar-reminder-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #f59e0b;
        flex-shrink: 0;
        box-shadow: 0 0 8px rgba(245, 158, 11, 0.5);
      }

      .sedar-reminder-eyebrow {
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        font-weight: 600;
        color: #fbbf24;
      }

      .sedar-reminder-content {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .sedar-reminder-intent-label {
        font-size: 11px;
        color: #a1a1aa;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        font-weight: 500;
      }

      .sedar-reminder-intent-text {
        font-size: 20px;
        font-weight: 600;
        color: #f4f4f5;
        line-height: 1.35;
        margin: 0;
        word-break: break-word;
      }

      :host(.large-text) .sedar-reminder-intent-text {
        font-size: 24px;
      }

      .sedar-reminder-why-block {
        display: flex;
        flex-direction: column;
        gap: 4px;
        background: rgba(255, 255, 255, 0.04);
        border-left: 2px solid #f59e0b;
        padding: 8px 12px;
        border-radius: 0 6px 6px 0;
      }

      .sedar-reminder-why-label {
        font-size: 11px;
        color: #fbbf24;
        font-weight: 500;
      }

      .sedar-reminder-why-text {
        font-size: 15px;
        color: #e4e4e7;
        font-style: italic;
        line-height: 1.4;
        margin: 0;
        word-break: break-word;
      }

      :host(.large-text) .sedar-reminder-why-text {
        font-size: 18px;
      }

      .sedar-btn-reminder-dismiss {
        align-self: flex-end;
        background: rgba(217, 119, 6, 0.15);
        border: 1px solid rgba(217, 119, 6, 0.4);
        border-radius: 6px;
        color: #fbbf24;
        padding: 8px 14px;
        font-family: inherit;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        transition: all 120ms ease;
      }

      .sedar-btn-reminder-dismiss:hover {
        background: rgba(217, 119, 6, 0.25);
        border-color: rgba(217, 119, 6, 0.6);
        color: #fef3c7;
      }

      .sedar-btn-reminder-dismiss:focus-visible {
        outline: 2px solid #f59e0b;
        outline-offset: 2px;
      }

      @media (prefers-reduced-motion: reduce) {
        .sedar-intent-card, .sedar-pill, .sedar-dot, .sedar-btn, .sedar-chip, .sedar-grey-overlay, .sedar-overtime-card, .sedar-exit-card, .sedar-reminder-card {
          transition: none !important;
          animation: none !important;
        }
      }
    `;
  }

  function applySettingsToUI() {
    if (!shadowHost || !settings) return;
    if (settings.largeText) {
      shadowHost.classList.add("large-text");
    } else {
      shadowHost.classList.remove("large-text");
    }
  }

  function updatePillUI() {
    if (!pillElement || !currentSession) return;

    const elapsedStr = formatTime(currentSession.activeSec);
    const plannedStr = `${currentSession.plannedMin}m`;
    const isOvertime = currentSession.activeSec > (currentSession.plannedMin * 60);
    const counting = isCountingActive();

    pillLabelText.textContent = currentSession.label || "One video";

    if (counting) {
      pillTimeText.textContent = `${elapsedStr} / ${plannedStr}`;
      pillElement.classList.remove("paused");
    } else {
      pillTimeText.innerHTML = `${elapsedStr} / ${plannedStr} <span class="sedar-pause-badge">(paused)</span>`;
      pillElement.classList.add("paused");
    }

    if (isOvertime) {
      pillElement.classList.add("overtime");
      mountOvertimeCheckUI();
    } else {
      pillElement.classList.remove("overtime");
      dismissOvertimeCheck();
    }
  }

  // Active time ticker
  function startTimer() {
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      if (!currentSession) return;

      if (isCountingActive()) {
        const speed = (settings && settings.demoSpeed === 60) ? 60 : 1;
        currentSession.activeSec += speed;
        currentSession.lastActiveAt = Date.now();

        // F1.6: Check 2x planned time text reminder
        const doublePlannedSec = (currentSession.plannedMin || 15) * 60 * 2;
        if (!currentSession.reminderShown && currentSession.activeSec >= doublePlannedSec) {
          currentSession.reminderShown = true;
          mountTextReminderUI();
        }

        updatePillUI();
        updateGreyFade();
        persistActiveSession();
      }
    }, 1000);
  }

  async function persistActiveSession() {
    if (!currentSession) return;
    try {
      await chrome.storage.local.set({ activeSession: currentSession });
    } catch (err) {
      // Ignore transient storage errors
    }
  }

  function toggleCollapse() {
    isCollapsed = !isCollapsed;
    if (pillElement) {
      if (isCollapsed) {
        pillElement.classList.add("collapsed");
        pillElement.title = "Click to expand Sedar timer";
      } else {
        pillElement.classList.remove("collapsed");
        pillElement.title = "";
      }
    }
  }

  // Dragging support
  function setupDraggable(elem) {
    let startX = 0;
    let startY = 0;
    let elemStartRight = 24;
    let elemStartBottom = 24;

    function onMouseDown(e) {
      if (e.target.closest("button")) return;
      if (isCollapsed) {
        toggleCollapse();
        return;
      }
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;

      const container = shadowRoot.querySelector(".sedar-app-wrapper");
      const rect = container.getBoundingClientRect();
      elemStartRight = window.innerWidth - rect.right;
      elemStartBottom = window.innerHeight - rect.bottom;

      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
      e.preventDefault();
    }

    function onMouseMove(e) {
      if (!isDragging) return;
      const dx = startX - e.clientX;
      const dy = startY - e.clientY;

      const container = shadowRoot.querySelector(".sedar-app-wrapper");
      const newRight = Math.max(8, Math.min(window.innerWidth - 100, elemStartRight + dx));
      const newBottom = Math.max(8, Math.min(window.innerHeight - 50, elemStartBottom + dy));

      container.style.right = `${newRight}px`;
      container.style.bottom = `${newBottom}px`;
    }

    function onMouseUp() {
      isDragging = false;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    }

    elem.addEventListener("mousedown", onMouseDown);
  }

  // End session handler (timeout or tab hidden > 10m)
  async function endSessionDueToTimeout() {
    clearInterval(timerInterval);
    dismissOvertimeCheck();
    dismissTextReminderUI();

    if (!currentSession) return;

    currentSession.endedAt = Date.now();
    try {
      await chrome.runtime.sendMessage({
        type: "END_SESSION",
        session: currentSession
      });
    } catch (err) {
      const res = await chrome.storage.local.get("sessions");
      const list = Array.isArray(res.sessions) ? res.sessions : [];
      list.push(currentSession);
      await chrome.storage.local.set({ sessions: list, activeSession: null });
    }

    if (pillElement && pillElement.parentNode) {
      pillElement.parentNode.removeChild(pillElement);
      pillElement = null;
    }
    currentSession = null;

    updateGreyFade();
    mountIntentCardUI();
  }

  // Setup event listeners
  function setupEventListeners() {
    document.addEventListener("visibilitychange", () => {
      isTabVisible = document.visibilityState === "visible";
      if (!isTabVisible) {
        hiddenTimestamp = Date.now();
      } else {
        if (hiddenTimestamp && (Date.now() - hiddenTimestamp > 10 * 60 * 1000)) {
          endSessionDueToTimeout();
          return;
        }
        hiddenTimestamp = null;
      }
      updatePillUI();
    });

    window.addEventListener("blur", () => {
      isWindowFocused = false;
      updatePillUI();
    });

    window.addEventListener("focus", () => {
      isWindowFocused = true;
      updatePillUI();
    });

    // Keyboard shortcuts:
    // When Exit Check is showing: 1 = Yes (met), 2 = No (missed)
    // When Overtime Check is showing: 1 = Done, 2 = +5 min, 3 = New intent
    window.addEventListener("keydown", (e) => {
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.isContentEditable)) {
        return;
      }

      if (textReminderElement) {
        if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          dismissTextReminderUI();
          return;
        }
      }

      if (exitCheckElement) {
        if (e.key === "1") {
          e.preventDefault();
          resolveExitCheck("met", false);
        } else if (e.key === "2") {
          e.preventDefault();
          resolveExitCheck("missed", false);
        }
        return;
      }

      if (unratedCheckElement) {
        if (e.key === "1") {
          e.preventDefault();
          const data = chrome.storage.local.get("sessions").then((d) => {
            const unrated = findLastUnratedSession(d.sessions);
            if (unrated) resolveUnratedSession(unrated, "met");
          });
        } else if (e.key === "2") {
          e.preventDefault();
          const data = chrome.storage.local.get("sessions").then((d) => {
            const unrated = findLastUnratedSession(d.sessions);
            if (unrated) resolveUnratedSession(unrated, "missed");
          });
        }
        return;
      }

      if (overtimeCheckElement) {
        if (e.key === "1") {
          e.preventDefault();
          dismissOvertimeCheck();
          triggerExitCheck();
        } else if (e.key === "2") {
          e.preventDefault();
          extendSessionBy5Min();
        } else if (e.key === "3") {
          e.preventDefault();
          resetToNewIntent();
        }
      }
    });

    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === "SEDAR_IDLE_STATE") {
        isUserIdle = msg.idleState !== "active";
        updatePillUI();
      }
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.settings) {
        settings = changes.settings.newValue || {};
        applySettingsToUI();
        updatePillUI();
      }
    });
  }

  // Run init
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
