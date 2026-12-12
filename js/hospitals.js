/**
 * EmergencyCare – Nearby Hospitals via OpenStreetMap, Leaflet, Overpass & Nominatim
 */
(function (global) {
  "use strict";

  // Public Overpass mirrors, in preference order. All of them serve the global planet
  // (regional extracts are deliberately excluded: an empty answer from a regional
  // mirror looks exactly like "no hospitals here").
  const OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.openstreetmap.ru/api/interpreter",
    "https://overpass.osm.jp/api/interpreter"
  ];

  // Endpoints that answered with a permanent ban. Skipped for the rest of the session.
  const deadEndpoints = new Set();

  const OVERPASS_ATTEMPT_TIMEOUT_MS = 15000;
  const OVERPASS_MAX_ATTEMPTS = 2;
  // Total time for all Overpass servers together. After that we switch source so the
  // user is not left waiting while several mirrors are slow.
  const OVERPASS_TOTAL_BUDGET_MS = 20000;
  const NOMINATIM_MIN_INTERVAL_MS = 1100;

  // OSM tags we search for: hospitals, clinics, doctors, health centres, health posts, dispensaries.
  const FACILITY_TAG_CLAUSES = [
    ["amenity", "hospital"],
    ["amenity", "clinic"],
    ["amenity", "doctors"],
    ["amenity", "health_centre"],
    ["amenity", "health_post"],
    ["amenity", "dispensary"],
    ["healthcare", "hospital"],
    ["healthcare", "clinic"],
    ["healthcare", "doctor"],
    ["healthcare", "doctors"],
    ["healthcare", "centre"],
    ["healthcare", "health_centre"],
    ["healthcare", "health_post"],
    ["healthcare", "dispensary"]
  ];

  const NOMINATIM_QUERIES = ["hospital", "clinic", "doctors", "health centre", "dispensary"];
  const NOMINATIM_TYPE_SET = new Set([
    "hospital",
    "clinic",
    "doctors",
    "doctor",
    "health_centre",
    "health_post",
    "dispensary",
    "centre"
  ]);

  const FACILITY_META = {
    hospital: {
      label: "Hospital",
      shortCode: "H",
      markerColor: "#dc2626",
      pillClass: "pill--red",
      defaultName: "Hospital"
    },
    clinic: {
      label: "Clinic",
      shortCode: "C",
      markerColor: "#2563eb",
      pillClass: "pill--blue",
      defaultName: "Medical Clinic"
    },
    doctors: {
      label: "Doctor",
      shortCode: "D",
      markerColor: "#0f4c81",
      pillClass: "pill--blue",
      defaultName: "Doctor's Office"
    },
    health_centre: {
      label: "Health Centre",
      shortCode: "HC",
      markerColor: "#047857",
      pillClass: "pill--green",
      defaultName: "Health Centre"
    },
    health_post: {
      label: "Health Post",
      shortCode: "HP",
      markerColor: "#b45309",
      pillClass: "pill--amber",
      defaultName: "Health Post"
    },
    dispensary: {
      label: "Dispensary",
      shortCode: "Rx",
      markerColor: "#475569",
      pillClass: "pill--neutral",
      defaultName: "Dispensary"
    }
  };

  const RAW_TAG_TO_TYPE = {
    hospital: "hospital",
    health_centre: "health_centre",
    centre: "health_centre",
    clinic: "clinic",
    doctors: "doctors",
    doctor: "doctors",
    health_post: "health_post",
    dispensary: "dispensary"
  };

  const state = {
    map: null,
    userLayer: null,
    facilitiesLayer: null,
    center: null, // { lat, lng, label, accuracy, isGps }
    facilities: [],
    selectedId: null,
    markersById: new Map(),
    isLoading: false,
    activeController: null,
    requestSeq: 0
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

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function supersededError() {
    const err = new Error("Search superseded by a newer request.");
    err.name = "SupersededError";
    return err;
  }

  function isPermanentRejection(text) {
    return /permanently banned|bandwidth to spare|not acceptable|white-listed|only available to/i.test(String(text || ""));
  }

  function buildOverpassQuery(lat, lng, radiusMeters) {
    const radius = Math.round(radiusMeters);
    const around = `(around:${radius},${lat.toFixed(6)},${lng.toFixed(6)})`;
    const clauses = FACILITY_TAG_CLAUSES.map(([key, value]) => `  nwr["${key}"="${value}"]${around};`);
    return `[out:json][timeout:25];\n(\n${clauses.join("\n")}\n);\nout center tags;`;
  }

  // One Overpass request, with its own timeout. Rejects with a tagged Error so the
  // caller can decide between retrying, skipping the endpoint, or moving on.
  async function requestOverpass(endpoint, query, parentSignal, timeoutMs) {
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onParentAbort = () => controller.abort();
    if (parentSignal) parentSignal.addEventListener("abort", onParentAbort, { once: true });

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: "application/json"
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
        cache: "no-store"
      });

      const rawText = await response.text();
      const trimmed = rawText.trim();
      const contentType = (response.headers.get("content-type") || "").toLowerCase();

      if (!response.ok) {
        const err = new Error(formatOverpassErrorMessage(rawText, response.status));
        err.retryable = [408, 429, 500, 502, 503, 504].includes(response.status);
        err.permanent = isPermanentRejection(`${rawText}`) || response.status === 403;
        throw err;
      }

      if (!trimmed || trimmed.startsWith("<")) {
        const err = new Error(formatOverpassErrorMessage(rawText, response.status));
        err.retryable = true;
        err.permanent = isPermanentRejection(rawText);
        throw err;
      }

      if (!contentType.includes("json") && !trimmed.startsWith("{")) {
        const err = new Error("OpenStreetMap returned an unexpected response format. Please try again.");
        err.retryable = true;
        throw err;
      }

      let json;
      try {
        json = JSON.parse(trimmed);
      } catch {
        const err = new Error("OpenStreetMap returned an invalid data format. Please try again.");
        err.retryable = true;
        throw err;
      }

      // Overpass reports failures as HTTP 200 with an {"error": ...} body. This must never
      // be read as "zero hospitals found".
      if (json && typeof json.error === "string" && json.error.trim()) {
        const message = json.error.trim();
        const err = new Error(
          isPermanentRejection(message)
            ? "This OpenStreetMap server is refusing automated queries right now."
            : `OpenStreetMap hospital service notice: ${message}`
        );
        err.permanent = isPermanentRejection(message);
        err.retryable = !err.permanent;
        throw err;
      }

      if (!Array.isArray(json.elements)) {
        const err = new Error("OpenStreetMap returned no usable facility list. Please try again.");
        err.retryable = true;
        throw err;
      }

      if (json.remark && json.elements.length === 0) {
        const err = new Error(`OpenStreetMap hospital service notice: ${json.remark}`);
        err.retryable = true;
        throw err;
      }

      return json.elements;
    } catch (err) {
      if (parentSignal && parentSignal.aborted) throw supersededError();
      if (timedOut) {
        const timeoutErr = new Error("OpenStreetMap server timed out. Please try again.");
        timeoutErr.retryable = true;
        throw timeoutErr;
      }
      if (err && err.name === "AbortError") {
        const abortErr = new Error("OpenStreetMap request was cancelled.");
        abortErr.retryable = true;
        throw abortErr;
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
      if (parentSignal) parentSignal.removeEventListener("abort", onParentAbort);
    }
  }

  async function fetchOverpassFacilities(lat, lng, radiusMeters, parentSignal, onProgress) {
    if (navigator.onLine === false) {
      throw new Error("You appear to be offline. Connect to the internet to query nearby medical facilities.");
    }

    const query = buildOverpassQuery(lat, lng, radiusMeters);
    const errors = [];
    const startedAt = Date.now();
    let serverIndex = 0;

    for (const endpoint of OVERPASS_ENDPOINTS) {
      if (deadEndpoints.has(endpoint)) continue;
      if (Date.now() - startedAt > OVERPASS_TOTAL_BUDGET_MS) break;

      serverIndex += 1;
      if (serverIndex > 1 && typeof onProgress === "function") {
        onProgress(serverIndex, OVERPASS_ENDPOINTS.length);
      }

      for (let attempt = 1; attempt <= OVERPASS_MAX_ATTEMPTS; attempt += 1) {
        if (parentSignal && parentSignal.aborted) throw supersededError();

        // Never let one slow server use more than the time that is still left.
        const remainingMs = OVERPASS_TOTAL_BUDGET_MS - (Date.now() - startedAt);
        if (remainingMs < 3000) break;

        try {
          const elements = await requestOverpass(
            endpoint,
            query,
            parentSignal,
            Math.min(OVERPASS_ATTEMPT_TIMEOUT_MS, remainingMs)
          );
          return { elements, source: "Overpass API" };
        } catch (err) {
          if (err && err.name === "SupersededError") throw err;
          if (err && err.permanent) {
            deadEndpoints.add(endpoint);
            errors.push(err.message);
            break;
          }
          errors.push(err && err.message ? err.message : "Unknown Overpass API error.");
          if (!err || !err.retryable || attempt === OVERPASS_MAX_ATTEMPTS) break;
          // A connection that failed outright will fail again at once: move on.
          if (/failed to fetch|load failed|networkerror|name not resolved/i.test(err.message || "")) break;
          await sleep(900);
        }
      }
    }

    const uniqueErrors = Array.from(new Set(errors.filter(Boolean)));
    const err = new Error(
      uniqueErrors.length
        ? uniqueErrors.slice(0, 2).join(" ")
        : "Unable to reach any OpenStreetMap hospital data server."
    );
    err.allEndpointsFailed = true;
    throw err;
  }

  function radiusToViewbox(lat, lng, radiusMeters) {
    const latDelta = radiusMeters / 111320;
    const lngDelta = radiusMeters / (111320 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
    return {
      left: lng - lngDelta,
      top: lat + latDelta,
      right: lng + lngDelta,
      bottom: lat - latDelta
    };
  }

  function nominatimResultToElement(item) {
    const category = String(item.category || "").toLowerCase();
    const type = String(item.type || "").toLowerCase();
    if (!NOMINATIM_TYPE_SET.has(type)) return null;

    const lat = Number.parseFloat(item.lat);
    const lng = Number.parseFloat(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    const address = item.address || {};
    const tags = {};
    const name = item.name || String(item.display_name || "").split(",")[0].trim();
    if (name) tags.name = name;
    if (category === "amenity") tags.amenity = type;
    if (category === "healthcare") tags.healthcare = type;
    if (address.house_number) tags["addr:housenumber"] = address.house_number;
    if (address.road) tags["addr:street"] = address.road;
    if (address.neighbourhood || address.suburb) tags["addr:suburb"] = address.neighbourhood || address.suburb;
    const city = address.city || address.town || address.village || address.county;
    if (city) tags["addr:city"] = city;
    if (address.state) tags["addr:state"] = address.state;
    if (address.postcode) tags["addr:postcode"] = address.postcode;

    const osmType = String(item.osm_type || "node").toLowerCase();
    return {
      type: osmType,
      id: item.osm_id,
      lat,
      lon: lng,
      tags
    };
  }

  // Last-resort source. Nominatim answers from the same OpenStreetMap data, so the
  // names, addresses and coordinates are real, but it returns only named places in a box.
  async function fetchNominatimFacilities(lat, lng, radiusMeters, parentSignal) {
    if (navigator.onLine === false) {
      throw new Error("You appear to be offline. Connect to the internet to query nearby medical facilities.");
    }

    const box = radiusToViewbox(lat, lng, radiusMeters);
    const elements = [];
    const errors = [];
    let answered = false;

    for (let i = 0; i < NOMINATIM_QUERIES.length; i += 1) {
      if (parentSignal && parentSignal.aborted) throw supersededError();
      const term = NOMINATIM_QUERIES[i];

      if (i > 0) await sleep(NOMINATIM_MIN_INTERVAL_MS);

      const url =
        "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=50&addressdetails=1&bounded=1" +
        `&viewbox=${box.left.toFixed(6)},${box.top.toFixed(6)},${box.right.toFixed(6)},${box.bottom.toFixed(6)}` +
        `&q=${encodeURIComponent(term)}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), OVERPASS_ATTEMPT_TIMEOUT_MS);
      const onParentAbort = () => controller.abort();
      if (parentSignal) parentSignal.addEventListener("abort", onParentAbort, { once: true });

      try {
        const response = await fetch(url, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
          cache: "no-store"
        });
        if (!response.ok) throw new Error(`Backup OpenStreetMap search failed (HTTP ${response.status}).`);
        const rawText = await response.text();
        let results;
        try {
          results = JSON.parse(rawText);
        } catch {
          throw new Error("Backup OpenStreetMap search returned unreadable data.");
        }
        if (!Array.isArray(results)) throw new Error("Backup OpenStreetMap search returned no usable list.");
        answered = true;
        results.forEach((item) => {
          const element = nominatimResultToElement(item);
          if (element) elements.push(element);
        });
      } catch (err) {
        if (parentSignal && parentSignal.aborted) throw supersededError();
        errors.push(err && err.message ? err.message : "Backup OpenStreetMap search failed.");
      } finally {
        clearTimeout(timeoutId);
        if (parentSignal) parentSignal.removeEventListener("abort", onParentAbort);
      }
    }

    if (!answered) {
      const err = new Error(
        errors.length ? errors[0] : "Backup OpenStreetMap search is not reachable right now."
      );
      err.allEndpointsFailed = true;
      throw err;
    }

    return { elements, source: "OpenStreetMap Nominatim backup" };
  }

  function classifyFacilityType(tags) {
    const candidates = [tags.amenity, tags.healthcare];
    for (const raw of candidates) {
      if (!raw) continue;
      const key = String(raw).trim().toLowerCase();
      if (RAW_TAG_TO_TYPE[key]) {
        return RAW_TAG_TO_TYPE[key];
      }
    }
    return "hospital";
  }

  function normalizeFacility(el, originLat, originLng) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    const tags = el.tags || {};
    const facilityType = classifyFacilityType(tags);
    const meta = FACILITY_META[facilityType] || FACILITY_META.hospital;
    // Only data from OpenStreetMap. When no name is mapped, say so instead of inventing one.
    const name = tags.name || tags["name:en"] || tags.operator || `Unnamed ${meta.label}`;

    const addressParts = [
      tags["addr:housenumber"],
      tags["addr:street"],
      tags["addr:suburb"] || tags["addr:neighbourhood"],
      tags["addr:city"] || tags["addr:town"] || tags["addr:village"] || tags["addr:district"],
      tags["addr:state"],
      tags["addr:postcode"]
    ].filter(Boolean);

    return {
      id: `${el.type}-${el.id}`,
      name,
      type: facilityType,
      typeLabel: meta.label,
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
        item.type.toLowerCase().includes(textFilter) ||
        item.typeLabel.toLowerCase().includes(textFilter)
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
        const meta = FACILITY_META[item.type] || FACILITY_META.hospital;
        const fontSize = meta.shortCode.length > 1 ? "10px" : "13px";
        const icon = global.L.divIcon({
          className: "ec-hospital-marker",
          html: `<div style="width:26px;height:26px;border-radius:50%;background:${meta.markerColor};color:#fff;font-weight:800;font-size:${fontSize};display:grid;place-items:center;border:2px solid #fff;box-shadow:0 2px 8px rgba(15,23,42,0.35);">${escapeHtml(meta.shortCode)}</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13]
        });

        const marker = global.L.marker([item.lat, item.lng], { icon }).addTo(state.facilitiesLayer);
        marker.bindPopup(
          `<div style="min-width:180px;">
            <strong>${escapeHtml(item.name)}</strong><br>
            <span style="color:#475569;font-size:12px;">${escapeHtml(meta.label)} &bull; ${formatDistance(item.distanceMeters)}</span>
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
      listEl.innerHTML = `<div class="empty-state"><p>Allow location access or search an area to explore nearby medical facilities from OpenStreetMap.</p></div>`;
      return;
    }

    if (state.isLoading) {
      listEl.innerHTML = `<div class="empty-state"><p>Querying OpenStreetMap for nearby hospitals, clinics, doctors, health centres, health posts, and dispensaries...</p></div>`;
      return;
    }

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state"><p>No matching medical facilities found within this radius. Try expanding the search radius or changing the facility filter.</p></div>`;
      return;
    }

    listEl.innerHTML = "";
    filtered.forEach((item) => {
      const article = document.createElement("article");
      article.className = `hospital-item${state.selectedId === item.id ? " is-selected" : ""}`;
      article.dataset.facilityId = item.id;

      const meta = FACILITY_META[item.type] || FACILITY_META.hospital;

      article.innerHTML = `
        <div class="hospital-item-top">
          <h4>${escapeHtml(item.name)}</h4>
          <span class="pill ${meta.pillClass}">${escapeHtml(meta.label)}</span>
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

  function getSelectedRadiusMeters() {
    const raw = Number(document.getElementById("hospitals-radius-select")?.value);
    if (!Number.isFinite(raw) || raw <= 0) return 5000;
    return Math.min(Math.max(Math.round(raw), 500), 50000);
  }

  function formatRadius(radiusMeters) {
    const km = radiusMeters / 1000;
    return `${Number.isInteger(km) ? km : km.toFixed(1)} km`;
  }

  async function searchAroundCenter(center) {
    if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) {
      setBanner("Your coordinates could not be read. Try again or search a city or area by name.", "error");
      return;
    }

    // Cancel a search that is still running: the user may have changed the radius.
    if (state.activeController) state.activeController.abort();
    const controller = new AbortController();
    state.activeController = controller;
    const requestId = ++state.requestSeq;

    state.center = center;
    state.selectedId = null;
    state.facilities = []; // never show results from the previous radius or place
    state.isLoading = true;
    renderUserMarker(center);
    renderFacilities();

    const radius = getSelectedRadiusMeters();
    setBanner(`Searching OpenStreetMap within ${formatRadius(radius)} of ${center.label}...`, "info");

    try {
      let result;
      try {
        result = await fetchOverpassFacilities(
          center.lat,
          center.lng,
          radius,
          controller.signal,
          (index, total) => {
            if (requestId !== state.requestSeq) return;
            setBanner(
              `OpenStreetMap servers are busy. Trying another OpenStreetMap server (${Math.min(
                index,
                total
              )} of ${total})...`,
              "warning"
            );
          }
        );
      } catch (err) {
        if (err && err.name === "SupersededError") throw err;
        if (navigator.onLine === false) throw err;
        if (requestId !== state.requestSeq) return;
        setBanner(
          "The main OpenStreetMap server is busy. Trying a backup OpenStreetMap source for real facilities...",
          "warning"
        );
        result = await fetchNominatimFacilities(center.lat, center.lng, radius, controller.signal);
      }

      if (requestId !== state.requestSeq) return;

      const deduped = new Map();

      result.elements.forEach((el) => {
        const normalized = normalizeFacility(el, center.lat, center.lng);
        if (!normalized) return;
        // Keep only facilities inside the radius the user selected.
        if (!Number.isFinite(normalized.distanceMeters) || normalized.distanceMeters > radius + 20) return;
        const dedupeKey = `${normalized.name.toLowerCase()}-${normalized.lat.toFixed(4)}-${normalized.lng.toFixed(4)}`;
        if (!deduped.has(dedupeKey)) {
          deduped.set(dedupeKey, normalized);
        }
      });

      state.facilities = Array.from(deduped.values()).sort((a, b) => a.distanceMeters - b.distanceMeters);
      state.isLoading = false;

      if (state.facilities.length === 0) {
        setBanner(
          `OpenStreetMap has no hospital, clinic, doctor, health centre or dispensary listed within ${formatRadius(
            radius
          )} of ${center.label}. Try a wider radius or search a nearby city.`,
          "warning"
        );
      } else {
        setBanner(
          `Loaded ${state.facilities.length} medical facilities within ${formatRadius(radius)} of ${center.label} (source: ${
            result.source
          }).`,
          "info"
        );
      }

      renderFacilities();
    } catch (err) {
      if (err && err.name === "SupersededError") return;
      state.isLoading = false;
      state.facilities = [];
      renderFacilities();
      setBanner(
        `Could not load nearby hospitals from OpenStreetMap (${err.message}). Check your internet connection or try again in a moment.`,
        "error"
      );
      global.EmergencyNotify.show("Failed to fetch nearby hospitals from OpenStreetMap.", "error");
    } finally {
      if (state.activeController === controller) {
        state.activeController = null;
      }
    }
  }

  async function locateUserAndSearch() {
    const locateBtn = document.getElementById("hospitals-locate-btn");
    if (locateBtn) {
      locateBtn.disabled = true;
      locateBtn.setAttribute("aria-busy", "true");
    }
    setBanner("Requesting location permission from your browser...", "info");
    try {
      const coords = await global.EmergencyLocation.requestCurrentPosition();
      global.dispatchEvent(new CustomEvent("ec:location-updated", { detail: coords }));
      ensureMap(coords.lat, coords.lng, 14);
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
    } finally {
      if (locateBtn) {
        locateBtn.disabled = false;
        locateBtn.removeAttribute("aria-busy");
      }
    }
  }

  async function searchAreaByName(query) {
    const trimmed = (query || "").trim();
    if (!trimmed) {
      global.EmergencyNotify.show("Enter a city, neighborhood, or landmark to search.", "warning");
      return;
    }

    setBanner(`Looking up "${trimmed}" on OpenStreetMap Nominatim...`, "info");

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=1&q=${encodeURIComponent(
        trimmed
      )}`;
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal
      });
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
      if (err && err.name === "AbortError") {
        setBanner(`Area lookup for "${trimmed}" timed out. Please try again.`, "error");
        global.EmergencyNotify.show("Area lookup timed out.", "error");
        return;
      }
      setBanner(`Unable to look up area "${trimmed}": ${err.message}`, "error");
      global.EmergencyNotify.show("Area search failed. Check your connection.", "error");
    } finally {
      clearTimeout(timeoutId);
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
