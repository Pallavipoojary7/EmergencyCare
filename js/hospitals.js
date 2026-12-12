/**
 * EmergencyCare – Nearby Hospitals via OpenStreetMap, Leaflet, Overpass & Nominatim
 */
(function (global) {
  "use strict";

  const OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
  ];

  const state = {
    map: null,
    userLayer: null,
    facilitiesLayer: null,
    center: null, // { lat, lng, label, accuracy, isGps }
    facilities: [],
    selectedId: null,
    markersById: new Map(),
    isLoading: false
  };

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  }

  function formatDistance(meters) {
    if (!Number.isFinite(meters)) return "—";
    if (meters < 1000) return `${Math.round(meters)} m`;
    return `${(meters / 1000).toFixed(2)} km`;
  }

  function setBanner(message, tone = "info") {
    const banner = document.getElementById("hospitals-status-banner");
    if (!banner) return;
    if (!message) {
      banner.hidden = true;
      banner.textContent = "";
      banner.className = "inline-alert";
      return;
    }
    banner.hidden = false;
    banner.className = `inline-alert inline-alert--${tone}`;
    banner.textContent = message;
  }

  function ensureMap(lat = 20.5937, lng = 78.9629, zoom = 5) {
    if (typeof global.L === "undefined") {
      setBanner(
        "OpenStreetMap library (Leaflet) could not be loaded. Check your internet connection and reload the page.",
        "error"
      );
      return null;
    }

    const mapEl = document.getElementById("hospitals-map");
    if (!mapEl) return null;

    if (!state.map) {
      mapEl.innerHTML = "";
      state.map = global.L.map(mapEl, { zoomControl: true }).setView([lat, lng], zoom);

      global.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(state.map);

      state.userLayer = global.L.layerGroup().addTo(state.map);
      state.facilitiesLayer = global.L.layerGroup().addTo(state.map);
    }

    setTimeout(() => {
      if (state.map) state.map.invalidateSize();
    }, 60);

    return state.map;
  }

  function renderUserMarker(center) {
    const map = ensureMap(center.lat, center.lng, 14);
    if (!map || !state.userLayer) return;

    state.userLayer.clearLayers();

    const userIcon = global.L.divIcon({
      className: "ec-user-marker",
      html: `<div style="width:18px;height:18px;border-radius:50%;background:#1d4ed8;border:3px solid #ffffff;box-shadow:0 0 0 4px rgba(37,99,235,0.28);"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9]
    });

    const marker = global.L.marker([center.lat, center.lng], { icon: userIcon }).addTo(state.userLayer);
    marker.bindPopup(
      `<strong>${escapeHtml(center.label || "Your Location")}</strong><br>${center.lat.toFixed(5)}, ${center.lng.toFixed(5)}`
    );

    if (center.isGps && center.accuracy > 0) {
      global.L.circle([center.lat, center.lng], {
        radius: Math.min(center.accuracy, 2000),
        color: "#2563eb",
        fillColor: "#3b82f6",
        fillOpacity: 0.12,
        weight: 1.5
      }).addTo(state.userLayer);
    }

    map.setView([center.lat, center.lng], 14);

    const centerLabel = document.getElementById("map-center-label");
    if (centerLabel) {
      centerLabel.textContent = `${center.label} (${center.lat.toFixed(4)}, ${center.lng.toFixed(4)})`;
    }
    const extLink = document.getElementById("map-external-osm");
    if (extLink) {
      extLink.href = global.EmergencyLocation.getOpenStreetMapUrl(center.lat, center.lng);
    }
  }

  function extractOverpassXmlRemark(xmlText) {
    try {
      const doc = new DOMParser().parseFromString(xmlText, "text/xml");
      const remarkEl = doc.querySelector("remark");
      if (remarkEl && remarkEl.textContent) {
        return remarkEl.textContent.trim();
      }
    } catch {
      // Fallback to plain regex if XML parsing fails
    }
    const match = xmlText.match(/<remark>([\s\S]*?)<\/remark>/i);
    return match ? match[1].replace(/<[^>]+>/g, " ").trim() : "";
  }

  function formatOverpassErrorMessage(rawText, statusCode) {
    const trimmed = (rawText || "").trim();
    if (trimmed.startsWith("<")) {
      const remark = extractOverpassXmlRemark(trimmed);
      if (/timeout|timed out|too busy|rate|quota|slot/i.test(remark) || statusCode === 429 || statusCode === 504) {
        return "OpenStreetMap hospital query timed out or the server is temporarily busy. Please try again in a moment.";
      }
      if (remark) {
        return `OpenStreetMap hospital service notice: ${remark}`;
      }
      return "OpenStreetMap returned an XML error response instead of hospital data. Please try again shortly.";
    }
    if (statusCode === 429) {
      return "OpenStreetMap Overpass rate limit reached. Please wait a few seconds and retry.";
    }
    if (statusCode >= 500) {
      return `OpenStreetMap hospital service is temporarily unavailable (HTTP ${statusCode}). Please try again shortly.`;
    }
    return `OpenStreetMap hospital service returned an unexpected response (HTTP ${statusCode || "error"}).`;
  }

  async function fetchOverpassFacilities(lat, lng, radiusMeters) {
    if (navigator.onLine === false) {
      throw new Error("You appear to be offline. Connect to the internet to query nearby hospitals.");
    }

    const query = `
      [out:json][timeout:15];
      (
        node["amenity"~"hospital|clinic"](around:${radiusMeters},${lat},${lng});
        way["amenity"~"hospital|clinic"](around:${radiusMeters},${lat},${lng});
        node["healthcare"~"hospital|clinic"](around:${radiusMeters},${lat},${lng});
        way["healthcare"~"hospital|clinic"](around:${radiusMeters},${lat},${lng});
      );
      out center tags;
    `;

    let lastError = null;
    for (const endpoint of OVERPASS_ENDPOINTS) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 16000);
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            Accept: "application/json"
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        const rawText = await response.text();
        const trimmed = rawText.trim();
        const contentType = (response.headers.get("content-type") || "").toLowerCase();

        if (!response.ok) {
          throw new Error(formatOverpassErrorMessage(rawText, response.status));
        }

        if (!trimmed || trimmed.startsWith("<") || (!contentType.includes("json") && !trimmed.startsWith("{"))) {
          throw new Error(formatOverpassErrorMessage(rawText, response.status));
        }

        let json;
        try {
          json = JSON.parse(trimmed);
        } catch {
          throw new Error("OpenStreetMap returned an invalid data format. Please try again.");
        }

        if (json.remark && (!Array.isArray(json.elements) || json.elements.length === 0)) {
          throw new Error(`OpenStreetMap hospital service notice: ${json.remark}`);
        }

        return Array.isArray(json.elements) ? json.elements : [];
      } catch (err) {
        clearTimeout(timeoutId);
        if (err && err.name === "AbortError") {
          lastError = new Error("OpenStreetMap hospital request timed out. Please try again.");
        } else {
          lastError = err;
        }
      }
    }
    throw lastError || new Error("Unable to reach OpenStreetMap hospital data service.");
  }

  function normalizeFacility(el, originLat, originLng) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    const tags = el.tags || {};
    const rawType = tags.amenity || tags.healthcare || "hospital";
    const facilityType = rawType === "clinic" ? "clinic" : "hospital";
    const name = tags.name || tags["name:en"] || (facilityType === "clinic" ? "Medical Clinic" : "Hospital");

    const addressParts = [
      tags["addr:housenumber"],
      tags["addr:street"],
      tags["addr:suburb"],
      tags["addr:city"]
    ].filter(Boolean);

    return {
      id: `${el.type}-${el.id}`,
      name,
      type: facilityType,
      emergency: tags.emergency === "yes",
      phone: tags.phone || tags["contact:phone"] || "",
      address: addressParts.join(", "),
      lat,
      lng,
      distanceMeters: haversineMeters(originLat, originLng, lat, lng),
      osmUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
      directionsUrl: `https://www.openstreetmap.org/directions?from=${originLat.toFixed(6)}%2C${originLng.toFixed(6)}&to=${lat.toFixed(6)}%2C${lng.toFixed(6)}`
    };
  }

  function getFilteredFacilities() {
    const typeFilter = document.getElementById("hospitals-type-select")?.value || "all";
    const textFilter = (document.getElementById("hospitals-filter-input")?.value || "").trim().toLowerCase();

    return state.facilities.filter((item) => {
      if (typeFilter !== "all" && item.type !== typeFilter) return false;
      if (!textFilter) return true;
      return (
        item.name.toLowerCase().includes(textFilter) ||
        item.address.toLowerCase().includes(textFilter) ||
        item.type.toLowerCase().includes(textFilter)
      );
    });
  }

  function renderFacilities() {
    const listEl = document.getElementById("hospitals-list");
    const countBadge = document.getElementById("hospitals-count-badge");
    if (!listEl || !countBadge) return;

    const filtered = getFilteredFacilities();
    countBadge.textContent = String(filtered.length);

    if (state.facilitiesLayer) {
      state.facilitiesLayer.clearLayers();
    }
    state.markersById.clear();

    if (state.map && typeof global.L !== "undefined" && state.facilitiesLayer) {
      filtered.forEach((item) => {
        const badgeColor = item.type === "hospital" ? "#dc2626" : "#2563eb";
        const icon = global.L.divIcon({
          className: "ec-hospital-marker",
          html: `<div style="width:24px;height:24px;border-radius:50%;background:${badgeColor};color:#fff;font-weight:800;font-size:13px;display:grid;place-items:center;border:2px solid #fff;box-shadow:0 2px 8px rgba(15,23,42,0.35);">H</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12]
        });

        const marker = global.L.marker([item.lat, item.lng], { icon }).addTo(state.facilitiesLayer);
        marker.bindPopup(
          `<div style="min-width:180px;">
            <strong>${escapeHtml(item.name)}</strong><br>
            <span style="color:#475569;font-size:12px;">${escapeHtml(item.type.toUpperCase())} &bull; ${formatDistance(item.distanceMeters)}</span>
            ${item.address ? `<div style="margin-top:4px;font-size:12px;">${escapeHtml(item.address)}</div>` : ""}
            ${item.phone ? `<div style="margin-top:4px;font-size:12px;">Phone: ${escapeHtml(item.phone)}</div>` : ""}
            <div style="margin-top:6px;"><a href="${item.directionsUrl}" target="_blank" rel="noopener noreferrer">Directions on OSM</a></div>
          </div>`
        );

        marker.on("click", () => {
          state.selectedId = item.id;
          highlightSelectedCard();
        });

        state.markersById.set(item.id, marker);
      });
    }

    if (!state.center) {
      listEl.innerHTML = `<div class="empty-state"><p>Allow location access or search an area to explore nearby hospitals from OpenStreetMap.</p></div>`;
      return;
    }

    if (state.isLoading) {
      listEl.innerHTML = `<div class="empty-state"><p>Querying OpenStreetMap for nearby hospitals and clinics...</p></div>`;
      return;
    }

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state"><p>No matching hospitals or clinics found within this radius. Try expanding the search radius or clearing your name filter.</p></div>`;
      return;
    }

    listEl.innerHTML = "";
    filtered.forEach((item) => {
      const article = document.createElement("article");
      article.className = `hospital-item${state.selectedId === item.id ? " is-selected" : ""}`;
      article.dataset.facilityId = item.id;

      const typeLabel = item.type === "clinic" ? "Clinic" : "Hospital";
      const typePillClass = item.type === "hospital" ? "pill--red" : "pill--blue";

      article.innerHTML = `
        <div class="hospital-item-top">
          <h4>${escapeHtml(item.name)}</h4>
          <span class="pill ${typePillClass}">${escapeHtml(typeLabel)}</span>
        </div>
        <p class="hospital-item-meta">
          <strong>${formatDistance(item.distanceMeters)}</strong> away
          ${item.emergency ? " &bull; Emergency tag listed" : ""}
          ${item.address ? ` &bull; ${escapeHtml(item.address)}` : ""}
        </p>
        ${item.phone ? `<p class="hospital-item-meta">Phone: ${escapeHtml(item.phone)}</p>` : ""}
        <div class="hospital-item-actions">
          <button class="btn btn-outline-primary btn-sm" type="button" data-focus-facility="${escapeHtml(item.id)}">Show on Map</button>
          <a class="btn btn-ghost btn-sm" href="${item.directionsUrl}" target="_blank" rel="noopener noreferrer">Directions</a>
          <a class="btn btn-ghost btn-sm" href="${item.osmUrl}" target="_blank" rel="noopener noreferrer">OSM Info</a>
        </div>
      `;

      listEl.appendChild(article);
    });
  }

  function highlightSelectedCard() {
    document.querySelectorAll(".hospital-item").forEach((el) => {
      el.classList.toggle("is-selected", el.dataset.facilityId === state.selectedId);
    });
  }

  function focusFacility(id) {
    const item = state.facilities.find((f) => f.id === id);
    if (!item) return;
    state.selectedId = id;
    highlightSelectedCard();

    if (state.map) {
      state.map.setView([item.lat, item.lng], 16);
      const marker = state.markersById.get(id);
      if (marker) marker.openPopup();
    }
  }

  async function searchAroundCenter(center) {
    state.center = center;
    state.selectedId = null;
    state.isLoading = true;
    renderUserMarker(center);
    renderFacilities();

    const radius = Number(document.getElementById("hospitals-radius-select")?.value || 5000);
    setBanner(`Searching OpenStreetMap within ${(radius / 1000).toFixed(0)} km of ${center.label}...`, "info");

    try {
      const rawElements = await fetchOverpassFacilities(center.lat, center.lng, radius);
      const deduped = new Map();

      rawElements.forEach((el) => {
        const normalized = normalizeFacility(el, center.lat, center.lng);
        if (!normalized) return;
        const dedupeKey = `${normalized.name.toLowerCase()}-${normalized.lat.toFixed(4)}-${normalized.lng.toFixed(4)}`;
        if (!deduped.has(dedupeKey)) {
          deduped.set(dedupeKey, normalized);
        }
      });

      state.facilities = Array.from(deduped.values()).sort((a, b) => a.distanceMeters - b.distanceMeters);
      state.isLoading = false;

      if (state.facilities.length === 0) {
        setBanner(
          `No hospitals or clinics were found on OpenStreetMap within ${(radius / 1000).toFixed(0)} km. Try increasing the radius to 10 km.`,
          "warning"
        );
      } else {
        setBanner(
          `Loaded ${state.facilities.length} nearby medical facilities from OpenStreetMap.`,
          "info"
        );
      }

      renderFacilities();
    } catch (err) {
      state.isLoading = false;
      state.facilities = [];
      renderFacilities();
      setBanner(
        `Could not load nearby hospitals from OpenStreetMap (${err.message}). Check your internet connection or try again.`,
        "error"
      );
      global.EmergencyNotify.show("Failed to fetch nearby hospitals from OpenStreetMap.", "error");
    }
  }

  async function locateUserAndSearch() {
    setBanner("Requesting location permission from your browser...", "info");
    try {
      const coords = await global.EmergencyLocation.requestCurrentPosition();
      global.dispatchEvent(new CustomEvent("ec:location-updated", { detail: coords }));
      await searchAroundCenter({
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy,
        label: "Your GPS Location",
        isGps: true
      });
    } catch (err) {
      ensureMap();
      setBanner(
        `${err.message} You can still explore hospitals by searching a city or neighborhood in the box above.`,
        "error"
      );
      global.EmergencyNotify.show(err.message, "error");
    }
  }

  async function searchAreaByName(query) {
    const trimmed = (query || "").trim();
    if (!trimmed) {
      global.EmergencyNotify.show("Enter a city, neighborhood, or landmark to search.", "warning");
      return;
    }

    setBanner(`Looking up "${trimmed}" on OpenStreetMap Nominatim...`, "info");

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(trimmed)}`;
      const response = await fetch(url, { headers: { Accept: "application/json" } });
      if (!response.ok) {
        throw new Error(`Area lookup failed with HTTP ${response.status}`);
      }
      const rawText = await response.text();
      let results;
      try {
        results = JSON.parse(rawText);
      } catch {
        throw new Error("Area lookup service returned an unreadable response. Please try again.");
      }
      if (!Array.isArray(results) || results.length === 0) {
        setBanner(`No matching location found for "${trimmed}". Try a more specific city or area name.`, "warning");
        return;
      }

      const top = results[0];
      const lat = Number.parseFloat(top.lat);
      const lng = Number.parseFloat(top.lon);
      const shortLabel = (top.display_name || trimmed).split(",").slice(0, 2).join(", ");

      await searchAroundCenter({
        lat,
        lng,
        accuracy: 0,
        label: shortLabel,
        isGps: false
      });
    } catch (err) {
      setBanner(`Unable to look up area "${trimmed}": ${err.message}`, "error");
      global.EmergencyNotify.show("Area search failed. Check your connection.", "error");
    }
  }

  function onViewShown() {
    ensureMap();
    if (state.center) {
      if (state.map) {
        setTimeout(() => state.map.invalidateSize(), 80);
      }
      return;
    }
    if (global.EmergencyLocation.state.coords) {
      const c = global.EmergencyLocation.state.coords;
      searchAroundCenter({
        lat: c.lat,
        lng: c.lng,
        accuracy: c.accuracy,
        label: "Your GPS Location",
        isGps: true
      });
    }
  }

  global.EmergencyHospitals = {
    state,
    onViewShown,
    locateUserAndSearch,
    searchAroundCenter,
    searchAreaByName,
    renderFacilities,
    focusFacility
  };
})(window);
