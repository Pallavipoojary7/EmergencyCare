/**
 * EmergencyCare – Main Application Controller
 * Handles navigation, search, SOS workflow, contacts, first aid modal, tips & checklist.
 */
(function (global) {
  "use strict";

  const VIEW_META = {
    dashboard: {
      title: "Home Dashboard",
      subtitle: "Quick emergency tools, location sharing, and care guidance"
    },
    sos: {
      title: "SOS Emergency",
      subtitle: "Capture your GPS coordinates and share them honestly with contacts"
    },
    contacts: {
      title: "Emergency Contacts",
      subtitle: "Direct helpline numbers for Ambulance, Emergency, Fire, and Women Helpline"
    },
    hospitals: {
      title: "Nearby Hospitals",
      subtitle: "Explore medical facilities around you on OpenStreetMap"
    },
    "first-aid": {
      title: "First Aid Guide",
      subtitle: "Essential step-by-step guidance while contacting emergency services"
    },
    tips: {
      title: "Emergency Tips",
      subtitle: "Safety preparedness tips and personal readiness checklist"
    }
  };

  const CHECKLIST_STORAGE_KEY = "emergencycare_checklist_v1";

  const uiState = {
    activeView: "dashboard",
    contactFilter: "all",
    contactSearch: "",
    firstAidSearch: "",
    tipFilter: "all",
    tipSearch: "",
    checklistDone: loadChecklistState()
  };

  function loadChecklistState() {
    try {
      const raw = global.localStorage.getItem(CHECKLIST_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveChecklistState() {
    try {
      global.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(uiState.checklistDone));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* ========================================================================
     Navigation & Mobile Drawer
     ======================================================================== */

  function closeSidebar() {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    const openBtn = document.getElementById("open-sidebar-btn");
    if (sidebar) sidebar.classList.remove("is-open");
    if (backdrop) backdrop.hidden = true;
    if (openBtn) openBtn.setAttribute("aria-expanded", "false");
  }

  function openSidebar() {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    const openBtn = document.getElementById("open-sidebar-btn");
    if (sidebar) sidebar.classList.add("is-open");
    if (backdrop) backdrop.hidden = false;
    if (openBtn) openBtn.setAttribute("aria-expanded", "true");
  }

  function navigateTo(viewId, updateHash = true) {
    const targetId = VIEW_META[viewId] ? viewId : "dashboard";
    uiState.activeView = targetId;

    document.querySelectorAll(".view").forEach((section) => {
      const isMatch = section.id === `view-${targetId}`;
      section.hidden = !isMatch;
      section.classList.toggle("active", isMatch);
    });

    document.querySelectorAll("[data-nav]").forEach((btn) => {
      if (btn.classList.contains("nav-item") || btn.classList.contains("bottom-nav-item")) {
        const isCurrent = btn.dataset.nav === targetId;
        btn.classList.toggle("active", isCurrent);
        if (isCurrent) {
          btn.setAttribute("aria-current", "page");
        } else {
          btn.removeAttribute("aria-current");
        }
      }
    });

    const meta = VIEW_META[targetId];
    const titleEl = document.getElementById("topbar-title");
    const subEl = document.getElementById("topbar-subtitle");
    if (titleEl) titleEl.textContent = meta.title;
    if (subEl) subEl.textContent = meta.subtitle;

    if (updateHash && global.location.hash !== `#${targetId}`) {
      global.history.replaceState(null, "", `#${targetId}`);
    }

    closeSidebar();

    if (targetId === "hospitals") {
      global.EmergencyHospitals.onViewShown();
    }
  }

  /* ========================================================================
     Dashboard & Contacts Rendering
     ======================================================================== */

  function createContactCard(contact, compact = false) {
    const card = document.createElement("article");
    card.className = `contact-card${contact.urgent ? " contact-card--urgent" : ""}`;

    card.innerHTML = `
      <div class="contact-card-top">
        <div>
          <span class="pill ${contact.urgent ? "pill--red" : "pill--blue"}">${escapeHtml(contact.badge)}</span>
          <h4 style="margin-top:8px;">${escapeHtml(contact.name)}</h4>
        </div>
        <div class="contact-number">${escapeHtml(contact.number)}</div>
      </div>
      <p>${escapeHtml(contact.description)}</p>
      ${compact ? "" : `<div class="contact-meta"><strong>When to call:</strong> ${escapeHtml(contact.whenToCall)}</div>`}
      <div class="contact-actions">
        <a class="btn ${contact.urgent ? "btn-danger" : "btn-primary"} btn-sm" href="tel:${escapeHtml(contact.number)}" data-call-number="${escapeHtml(contact.number)}">
          Call ${escapeHtml(contact.number)}
        </a>
        <button class="btn btn-outline-primary btn-sm" type="button" data-copy-number="${escapeHtml(contact.number)}" data-copy-label="${escapeHtml(contact.name)}">
          Copy
        </button>
      </div>
    `;

    return card;
  }

  function renderDashboardContacts() {
    const container = document.getElementById("dashboard-contacts-grid");
    if (!container) return;
    container.innerHTML = "";
    global.EmergencyData.EMERGENCY_CONTACTS.forEach((contact) => {
      container.appendChild(createContactCard(contact, true));
    });
  }

  function renderContactsView() {
    const grid = document.getElementById("contacts-grid");
    const emptyEl = document.getElementById("contacts-empty");
    if (!grid || !emptyEl) return;

    const q = uiState.contactSearch.trim().toLowerCase();
    const filtered = global.EmergencyData.EMERGENCY_CONTACTS.filter((c) => {
      if (uiState.contactFilter !== "all" && c.category !== uiState.contactFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.number.includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.whenToCall.toLowerCase().includes(q)
      );
    });

    grid.innerHTML = "";
    emptyEl.hidden = filtered.length > 0;
    filtered.forEach((contact) => {
      grid.appendChild(createContactCard(contact, false));
    });
  }

  /* ========================================================================
     SOS & Geolocation State Sync
     ======================================================================== */

  function syncLocationUI() {
    const locState = global.EmergencyLocation.state;
    const coords = locState.coords;

    // Dashboard summary
    const dashBadge = document.getElementById("dashboard-gps-badge");
    const dashSummary = document.getElementById("dashboard-gps-summary");
    if (dashBadge && dashSummary) {
      if (locState.status === "granted" && coords) {
        dashBadge.className = "pill pill--green";
        dashBadge.textContent = "GPS Ready";
        dashSummary.textContent = `Coordinates captured: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)} (±${coords.accuracy}m).`;
      } else if (locState.status === "requesting") {
        dashBadge.className = "pill pill--blue";
        dashBadge.textContent = "Locating...";
        dashSummary.textContent = "Requesting GPS coordinates from your browser...";
      } else if (locState.status === "error") {
        dashBadge.className = "pill pill--red";
        dashBadge.textContent = "Permission / GPS Issue";
        dashSummary.textContent = locState.errorMessage;
      } else {
        dashBadge.className = "pill pill--neutral";
        dashBadge.textContent = "Not Requested";
        dashSummary.textContent = "Grant location permission when needed to view your exact coordinates and nearby hospitals.";
      }
    }

    // SOS View fields
    const sosBadge = document.getElementById("sos-location-badge");
    const errBox = document.getElementById("sos-error-box");
    const latEl = document.getElementById("sos-lat");
    const lngEl = document.getElementById("sos-lng");
    const accEl = document.getElementById("sos-accuracy");
    const timeEl = document.getElementById("sos-timestamp");
    const previewEl = document.getElementById("sos-share-preview");
    const mainBtn = document.getElementById("sos-main-btn");

    const copyCoordsBtn = document.getElementById("share-copy-coords-btn");
    const copyMsgBtn = document.getElementById("share-copy-msg-btn");
    const nativeShareBtn = document.getElementById("share-native-btn");
    const clearBtn = document.getElementById("sos-clear-btn");

    const smsLink = document.getElementById("share-sms-link");
    const waLink = document.getElementById("share-whatsapp-link");
    const emailLink = document.getElementById("share-email-link");
    const osmLink = document.getElementById("share-osm-link");

    if (mainBtn) {
      mainBtn.classList.toggle("is-loading", locState.status === "requesting");
    }

    if (errBox) {
      if (locState.status === "error" && locState.errorMessage) {
        errBox.hidden = false;
        errBox.textContent = locState.errorMessage;
      } else {
        errBox.hidden = true;
        errBox.textContent = "";
      }
    }

    if (sosBadge) {
      if (locState.status === "granted" && coords) {
        sosBadge.className = "pill pill--green";
        sosBadge.textContent = "Coordinates Ready";
      } else if (locState.status === "requesting") {
        sosBadge.className = "pill pill--blue";
        sosBadge.textContent = "Requesting GPS...";
      } else if (locState.status === "error") {
        sosBadge.className = "pill pill--red";
        sosBadge.textContent = "Location Error";
      } else {
        sosBadge.className = "pill pill--neutral";
        sosBadge.textContent = "Waiting";
      }
    }

    if (coords) {
      latEl.textContent = coords.lat.toFixed(6);
      lngEl.textContent = coords.lng.toFixed(6);
      accEl.textContent = `±${coords.accuracy} m`;
      timeEl.textContent = coords.timestamp.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });

      const shareMsg = global.EmergencyLocation.buildShareMessage(coords);
      const osmUrl = global.EmergencyLocation.getOpenStreetMapUrl(coords.lat, coords.lng);
      previewEl.value = shareMsg;

      copyCoordsBtn.disabled = false;
      copyMsgBtn.disabled = false;
      nativeShareBtn.disabled = false;
      clearBtn.disabled = false;

      smsLink.href = `sms:?body=${encodeURIComponent(shareMsg)}`;
      waLink.href = `https://wa.me/?text=${encodeURIComponent(shareMsg)}`;
      emailLink.href = `mailto:?subject=${encodeURIComponent("Emergency Location Share")}&body=${encodeURIComponent(shareMsg)}`;
      osmLink.href = osmUrl;

      [smsLink, waLink, emailLink, osmLink].forEach((a) => {
        a.classList.remove("is-disabled");
        a.setAttribute("aria-disabled", "false");
      });
    } else {
      latEl.textContent = "—";
      lngEl.textContent = "—";
      accEl.textContent = "—";
      timeEl.textContent = "—";
      previewEl.value = "";

      copyCoordsBtn.disabled = true;
      copyMsgBtn.disabled = true;
      nativeShareBtn.disabled = true;
      clearBtn.disabled = true;

      [smsLink, waLink, emailLink, osmLink].forEach((a) => {
        a.href = "#";
        a.classList.add("is-disabled");
        a.setAttribute("aria-disabled", "true");
      });
    }
  }

  async function triggerLocationCapture(sourceLabel = "GPS") {
    syncLocationUI();
    try {
      const coords = await global.EmergencyLocation.requestCurrentPosition();
      syncLocationUI();
      global.EmergencyNotify.show(
        `${sourceLabel} coordinates ready (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}). Note: no dispatch request was sent—use call or share buttons below.`,
        "success",
        5500
      );
    } catch (err) {
      syncLocationUI();
      global.EmergencyNotify.show(err.message, "error", 5500);
    }
  }

  /* ========================================================================
     First Aid Guide & Modal
     ======================================================================== */

  function renderFirstAidGrid() {
    const grid = document.getElementById("first-aid-grid");
    const emptyEl = document.getElementById("first-aid-empty");
    if (!grid || !emptyEl) return;

    const q = uiState.firstAidSearch.trim().toLowerCase();
    const filtered = global.EmergencyData.FIRST_AID_GUIDES.filter((item) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        item.steps.some((s) => s.toLowerCase().includes(q))
      );
    });

    grid.innerHTML = "";
    emptyEl.hidden = filtered.length > 0;

    filtered.forEach((guide) => {
      const card = document.createElement("article");
      card.className = "first-aid-card";
      card.innerHTML = `
        <div class="first-aid-card-header">
          <h3>${escapeHtml(guide.title)}</h3>
          <span class="pill pill--${escapeHtml(guide.severityTone)}">${escapeHtml(guide.severity)}</span>
        </div>
        <p>${escapeHtml(guide.summary)}</p>
        <ol class="first-aid-preview-steps">
          ${guide.steps.slice(0, 2).map((step) => `<li>${escapeHtml(step)}</li>`).join("")}
        </ol>
        <button class="btn btn-primary btn-sm" type="button" data-open-first-aid="${escapeHtml(guide.id)}">
          View Full Steps &amp; Warnings
        </button>
      `;
      grid.appendChild(card);
    });
  }

  function openFirstAidModal(guideId) {
    const guide = global.EmergencyData.FIRST_AID_GUIDES.find((g) => g.id === guideId);
    const modal = document.getElementById("first-aid-modal");
    if (!guide || !modal) return;

    document.getElementById("modal-title").textContent = `${guide.title} — First Aid`;
    const badge = document.getElementById("modal-severity-badge");
    badge.textContent = guide.severity;
    badge.className = `pill pill--${guide.severityTone}`;

    document.getElementById("modal-body").innerHTML = `
      <p style="margin:0;color:var(--slate-700);">${escapeHtml(guide.summary)}</p>

      <div class="modal-section modal-section--danger">
        <h4>Call 112 or 108 Immediately If:</h4>
        <ul>
          ${guide.callEmergencyIf.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
        </ul>
      </div>

      <div class="modal-section">
        <h4>Basic First Aid Steps</h4>
        <ol>
          ${guide.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}
        </ol>
      </div>

      <div class="modal-section modal-section--danger">
        <h4>What Not To Do</h4>
        <ul>
          ${guide.doNot.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
        </ul>
      </div>
    `;

    modal.hidden = false;
    document.getElementById("modal-close-btn").focus();
  }

  function closeFirstAidModal() {
    const modal = document.getElementById("first-aid-modal");
    if (modal) modal.hidden = true;
  }

  /* ========================================================================
     Emergency Tips & Preparedness Checklist
     ======================================================================== */

  function renderTips() {
    const grid = document.getElementById("tips-grid");
    const emptyEl = document.getElementById("tips-empty");
    if (!grid || !emptyEl) return;

    const q = uiState.tipSearch.trim().toLowerCase();
    const filtered = global.EmergencyData.EMERGENCY_TIPS.filter((tip) => {
      if (uiState.tipFilter !== "all" && tip.category !== uiState.tipFilter) return false;
      if (!q) return true;
      return (
        tip.title.toLowerCase().includes(q) ||
        tip.summary.toLowerCase().includes(q) ||
        tip.category.toLowerCase().includes(q) ||
        tip.points.some((p) => p.toLowerCase().includes(q))
      );
    });

    grid.innerHTML = "";
    emptyEl.hidden = filtered.length > 0;

    filtered.forEach((tip) => {
      const card = document.createElement("article");
      card.className = "tip-card";
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span class="pill pill--blue">${escapeHtml(tip.category)}</span>
        </div>
        <h4>${escapeHtml(tip.title)}</h4>
        <p>${escapeHtml(tip.summary)}</p>
        <ul>
          ${tip.points.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}
        </ul>
      `;
      grid.appendChild(card);
    });
  }

  function renderChecklist() {
    const listEl = document.getElementById("readiness-checklist");
    const progressPill = document.getElementById("checklist-progress-pill");
    const progressBar = document.getElementById("checklist-progress-bar");
    if (!listEl || !progressPill || !progressBar) return;

    const items = global.EmergencyData.READINESS_CHECKLIST;
    let doneCount = 0;

    listEl.innerHTML = "";
    items.forEach((item) => {
      const checked = Boolean(uiState.checklistDone[item.id]);
      if (checked) doneCount += 1;

      const li = document.createElement("li");
      li.className = "checklist-item";
      li.innerHTML = `
        <label>
          <input type="checkbox" data-checklist-id="${escapeHtml(item.id)}" ${checked ? "checked" : ""} />
          <span>${escapeHtml(item.label)}</span>
        </label>
      `;
      listEl.appendChild(li);
    });

    progressPill.textContent = `${doneCount} / ${items.length}`;
    const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;
    progressBar.style.width = `${pct}%`;
  }

  /* ========================================================================
     Global Quick Search
     ======================================================================== */

  function buildSearchIndex() {
    const entries = [];
    global.EmergencyData.EMERGENCY_CONTACTS.forEach((c) => {
      entries.push({
        type: "Contact",
        title: `${c.name} (${c.number})`,
        subtitle: c.description,
        keywords: `${c.name} ${c.number} ${c.description} ${c.whenToCall}`,
        action: () => navigateTo("contacts")
      });
    });
    global.EmergencyData.FIRST_AID_GUIDES.forEach((g) => {
      entries.push({
        type: "First Aid",
        title: g.title,
        subtitle: g.summary,
        keywords: `${g.title} ${g.summary} ${g.keywords}`,
        action: () => {
          navigateTo("first-aid");
          openFirstAidModal(g.id);
        }
      });
    });
    global.EmergencyData.EMERGENCY_TIPS.forEach((t) => {
      entries.push({
        type: "Tip",
        title: t.title,
        subtitle: t.summary,
        keywords: `${t.title} ${t.summary} ${t.category}`,
        action: () => navigateTo("tips")
      });
    });
    return entries;
  }

  function setupGlobalSearch() {
    const input = document.getElementById("global-search-input");
    const clearBtn = document.getElementById("global-search-clear");
    const dropdown = document.getElementById("global-search-results");
    if (!input || !clearBtn || !dropdown) return;

    const index = buildSearchIndex();

    function renderResults(query) {
      const q = query.trim().toLowerCase();
      clearBtn.hidden = !q;

      if (!q) {
        dropdown.hidden = true;
        dropdown.innerHTML = "";
        return;
      }

      const matches = index.filter((item) => item.keywords.toLowerCase().includes(q)).slice(0, 7);
      dropdown.innerHTML = "";

      if (matches.length === 0) {
        dropdown.innerHTML = `<div class="search-result-item"><span class="search-result-title">No matching results</span><span class="search-result-sub">Try searching "108", "burns", "choking", or "fire".</span></div>`;
        dropdown.hidden = false;
        return;
      }

      matches.forEach((match) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "search-result-item";
        btn.innerHTML = `
          <span class="search-result-meta">${escapeHtml(match.type)}</span>
          <span class="search-result-title">${escapeHtml(match.title)}</span>
          <span class="search-result-sub">${escapeHtml(match.subtitle)}</span>
        `;
        btn.addEventListener("click", () => {
          dropdown.hidden = true;
          input.value = "";
          clearBtn.hidden = true;
          match.action();
        });
        dropdown.appendChild(btn);
      });

      dropdown.hidden = false;
    }

    input.addEventListener("input", () => renderResults(input.value));
    clearBtn.addEventListener("click", () => {
      input.value = "";
      renderResults("");
      input.focus();
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".global-search")) {
        dropdown.hidden = true;
      }
    });
  }

  /* ========================================================================
     Network Status
     ======================================================================== */

  function syncNetworkStatus() {
    const online = navigator.onLine !== false;
    const pill = document.getElementById("network-status-pill");
    const text = document.getElementById("network-status-text");
    const banner = document.getElementById("offline-banner");

    if (pill && text) {
      pill.classList.toggle("status-pill--online", online);
      pill.classList.toggle("status-pill--offline", !online);
      text.textContent = online ? "Online" : "Offline";
    }
    if (banner) {
      banner.hidden = online;
    }
  }

  /* ========================================================================
     Event Wiring
     ======================================================================== */

  function bindEvents() {
    // Navigation buttons
    document.addEventListener("click", async (event) => {
      const navTrigger = event.target.closest("[data-nav]");
      if (navTrigger) {
        if (navTrigger.tagName === "A") event.preventDefault();
        navigateTo(navTrigger.dataset.nav);
        return;
      }

      const copyNumBtn = event.target.closest("[data-copy-number]");
      if (copyNumBtn) {
        const num = copyNumBtn.dataset.copyNumber;
        const label = copyNumBtn.dataset.copyLabel;
        try {
          await global.EmergencyLocation.copyText(num);
          global.EmergencyNotify.show(`Copied ${label} number (${num}) to clipboard.`, "success");
        } catch {
          global.EmergencyNotify.show(`Could not copy automatically. Dial ${num} manually.`, "warning");
        }
        return;
      }

      const callLink = event.target.closest("[data-call-number]");
      if (callLink) {
        const num = callLink.dataset.callNumber;
        global.EmergencyNotify.show(`Opening device dialer for ${num}...`, "info", 2800);
        return;
      }

      const firstAidBtn = event.target.closest("[data-open-first-aid]");
      if (firstAidBtn) {
        openFirstAidModal(firstAidBtn.dataset.openFirstAid);
        return;
      }

      const focusFacilityBtn = event.target.closest("[data-focus-facility]");
      if (focusFacilityBtn) {
        global.EmergencyHospitals.focusFacility(focusFacilityBtn.dataset.focusFacility);
      }
    });

    // Mobile drawer
    document.getElementById("open-sidebar-btn")?.addEventListener("click", openSidebar);
    document.getElementById("close-sidebar-btn")?.addEventListener("click", closeSidebar);
    document.getElementById("sidebar-backdrop")?.addEventListener("click", closeSidebar);

    // Dashboard GPS check
    document.getElementById("dashboard-locate-btn")?.addEventListener("click", () => {
      triggerLocationCapture("GPS");
    });

    // SOS buttons & share actions
    document.getElementById("sos-main-btn")?.addEventListener("click", () => {
      triggerLocationCapture("SOS");
    });
    document.getElementById("sos-refresh-btn")?.addEventListener("click", () => {
      triggerLocationCapture("GPS");
    });
    document.getElementById("sos-clear-btn")?.addEventListener("click", () => {
      global.EmergencyLocation.clear();
      syncLocationUI();
      global.EmergencyNotify.show("Cleared displayed GPS coordinates.", "info");
    });

    document.getElementById("share-copy-coords-btn")?.addEventListener("click", async () => {
      const c = global.EmergencyLocation.state.coords;
      if (!c) return;
      const text = `${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}`;
      try {
        await global.EmergencyLocation.copyText(text);
        global.EmergencyNotify.show(`Copied coordinates (${text}) to clipboard.`, "success");
      } catch {
        global.EmergencyNotify.show("Unable to copy coordinates. Select and copy them manually.", "error");
      }
    });

    document.getElementById("share-copy-msg-btn")?.addEventListener("click", async () => {
      const c = global.EmergencyLocation.state.coords;
      if (!c) return;
      try {
        await global.EmergencyLocation.copyText(global.EmergencyLocation.buildShareMessage(c));
        global.EmergencyNotify.show("Copied full emergency location message to clipboard.", "success");
      } catch {
        global.EmergencyNotify.show("Unable to copy message automatically.", "error");
      }
    });

    document.getElementById("share-native-btn")?.addEventListener("click", async () => {
      const c = global.EmergencyLocation.state.coords;
      if (!c) return;
      if (!navigator.share) {
        global.EmergencyNotify.show(
          "Your browser does not support native device sharing. Use Copy, SMS, WhatsApp, or Email instead.",
          "warning"
        );
        return;
      }
      try {
        await navigator.share({
          title: "My Emergency Location (EmergencyCare)",
          text: global.EmergencyLocation.buildShareMessage(c),
          url: global.EmergencyLocation.getOpenStreetMapUrl(c.lat, c.lng)
        });
        global.EmergencyNotify.show("Location shared via device share sheet.", "success");
      } catch (err) {
        if (err && err.name !== "AbortError") {
          global.EmergencyNotify.show("Device share failed. Try Copy or SMS instead.", "error");
        }
      }
    });

    // Contacts filters
    document.getElementById("contacts-search-input")?.addEventListener("input", (e) => {
      uiState.contactSearch = e.target.value;
      renderContactsView();
    });
    document.querySelectorAll("[data-contact-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        uiState.contactFilter = btn.dataset.contactFilter;
        document.querySelectorAll("[data-contact-filter]").forEach((b) => b.classList.toggle("active", b === btn));
        renderContactsView();
      });
    });
    document.getElementById("contacts-reset-filter-btn")?.addEventListener("click", () => {
      uiState.contactFilter = "all";
      uiState.contactSearch = "";
      document.getElementById("contacts-search-input").value = "";
      document.querySelectorAll("[data-contact-filter]").forEach((b) => b.classList.toggle("active", b.dataset.contactFilter === "all"));
      renderContactsView();
    });

    // Hospitals controls
    document.getElementById("hospitals-locate-btn")?.addEventListener("click", () => {
      global.EmergencyHospitals.locateUserAndSearch();
    });
    document.getElementById("hospitals-radius-select")?.addEventListener("change", () => {
      if (global.EmergencyHospitals.state.center) {
        global.EmergencyHospitals.searchAroundCenter(global.EmergencyHospitals.state.center);
      }
    });
    document.getElementById("hospitals-type-select")?.addEventListener("change", () => {
      global.EmergencyHospitals.renderFacilities();
    });
    document.getElementById("hospitals-filter-input")?.addEventListener("input", () => {
      global.EmergencyHospitals.renderFacilities();
    });
    document.getElementById("manual-area-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("manual-area-input");
      global.EmergencyHospitals.searchAreaByName(input?.value || "");
    });

    global.addEventListener("ec:location-updated", syncLocationUI);

    // First Aid search & modal
    document.getElementById("first-aid-search-input")?.addEventListener("input", (e) => {
      uiState.firstAidSearch = e.target.value;
      renderFirstAidGrid();
    });
    document.getElementById("first-aid-reset-btn")?.addEventListener("click", () => {
      uiState.firstAidSearch = "";
      document.getElementById("first-aid-search-input").value = "";
      renderFirstAidGrid();
    });

    document.getElementById("modal-close-btn")?.addEventListener("click", closeFirstAidModal);
    document.getElementById("modal-done-btn")?.addEventListener("click", closeFirstAidModal);
    document.getElementById("first-aid-modal")?.addEventListener("click", (e) => {
      if (e.target.id === "first-aid-modal") closeFirstAidModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeFirstAidModal();
        closeSidebar();
      }
    });

    // Tips search, filters & checklist
    document.getElementById("tips-search-input")?.addEventListener("input", (e) => {
      uiState.tipSearch = e.target.value;
      renderTips();
    });
    document.querySelectorAll("[data-tip-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        uiState.tipFilter = btn.dataset.tipFilter;
        document.querySelectorAll("[data-tip-filter]").forEach((b) => b.classList.toggle("active", b === btn));
        renderTips();
      });
    });
    document.getElementById("tips-reset-btn")?.addEventListener("click", () => {
      uiState.tipFilter = "all";
      uiState.tipSearch = "";
      document.getElementById("tips-search-input").value = "";
      document.querySelectorAll("[data-tip-filter]").forEach((b) => b.classList.toggle("active", b.dataset.tipFilter === "all"));
      renderTips();
    });

    document.getElementById("readiness-checklist")?.addEventListener("change", (e) => {
      const cb = e.target.closest("[data-checklist-id]");
      if (!cb) return;
      uiState.checklistDone[cb.dataset.checklistId] = cb.checked;
      saveChecklistState();
      renderChecklist();
    });
    document.getElementById("reset-checklist-btn")?.addEventListener("click", () => {
      uiState.checklistDone = {};
      saveChecklistState();
      renderChecklist();
      global.EmergencyNotify.show("Preparedness checklist reset.", "info");
    });

    // Network status & hash routing
    global.addEventListener("online", () => {
      syncNetworkStatus();
      global.EmergencyNotify.show("Connection restored.", "success");
    });
    global.addEventListener("offline", () => {
      syncNetworkStatus();
      global.EmergencyNotify.show("You are offline. Local emergency tools remain available.", "warning");
    });
    global.addEventListener("hashchange", () => {
      const hashView = global.location.hash.replace(/^#/, "");
      if (VIEW_META[hashView] && hashView !== uiState.activeView) {
        navigateTo(hashView, false);
      }
    });
  }

  function init() {
    renderDashboardContacts();
    renderContactsView();
    renderFirstAidGrid();
    renderTips();
    renderChecklist();
    setupGlobalSearch();
    syncLocationUI();
    syncNetworkStatus();
    bindEvents();

    const initialHash = global.location.hash.replace(/^#/, "");
    navigateTo(VIEW_META[initialHash] ? initialHash : "dashboard", false);
  }

  document.addEventListener("DOMContentLoaded", init);
})(window);
