/**
 * EmergencyCare – Geolocation & Coordinate Sharing Utilities
 */
(function (global) {
  "use strict";

  const state = {
    coords: null, // { lat, lng, accuracy, timestamp }
    status: "idle", // idle | requesting | granted | error
    errorMessage: ""
  };

  function getErrorMessage(error) {
    if (!global.isSecureContext && global.location.hostname !== "localhost" && global.location.hostname !== "127.0.0.1") {
      return "Geolocation requires HTTPS or localhost. Serve this app over localhost or HTTPS to allow GPS access.";
    }
    if (!error) {
      return "Unable to determine your current location.";
    }
    switch (error.code) {
      case 1: // PERMISSION_DENIED
        return "Location permission was denied. Enable location access in your browser site settings and try again.";
      case 2: // POSITION_UNAVAILABLE
        return "Location information is currently unavailable. Check device GPS/Wi-Fi settings and try again.";
      case 3: // TIMEOUT
        return "Location request timed out. Move to an open area or retry GPS lookup.";
      default:
        return error.message || "Unable to retrieve your location.";
    }
  }

  function requestCurrentPosition(options = {}) {
    return new Promise((resolve, reject) => {
      if (!("geolocation" in navigator)) {
        const msg = "Your browser does not support geolocation.";
        state.status = "error";
        state.errorMessage = msg;
        reject(new Error(msg));
        return;
      }

      state.status = "requesting";
      state.errorMessage = "";

      navigator.geolocation.getCurrentPosition(
        (position) => {
          const data = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy: Math.round(position.coords.accuracy || 0),
            timestamp: new Date(position.timestamp || Date.now())
          };
          state.coords = data;
          state.status = "granted";
          state.errorMessage = "";
          resolve(data);
        },
        (err) => {
          const msg = getErrorMessage(err);
          state.status = "error";
          state.errorMessage = msg;
          reject(new Error(msg));
        },
        {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 15000,
          ...options
        }
      );
    });
  }

  function clear() {
    state.coords = null;
    state.status = "idle";
    state.errorMessage = "";
  }

  function getOpenStreetMapUrl(lat, lng) {
    return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=17/${lat.toFixed(6)}/${lng.toFixed(6)}`;
  }

  function buildShareMessage(coords) {
    if (!coords) return "";
    const lat = coords.lat.toFixed(6);
    const lng = coords.lng.toFixed(6);
    const osmUrl = getOpenStreetMapUrl(coords.lat, coords.lng);
    return (
      `Emergency Location Share (via EmergencyCare): ` +
      `My current coordinates are ${lat}, ${lng} (accuracy ±${coords.accuracy}m). ` +
      `Map: ${osmUrl} — Please contact me or call emergency services (112 / 108) if I cannot respond.`
    );
  }

  async function copyText(text) {
    if (!text) return false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(helper);
    if (!ok) {
      throw new Error("Clipboard copy failed.");
    }
    return true;
  }

  global.EmergencyLocation = {
    state,
    requestCurrentPosition,
    clear,
    getOpenStreetMapUrl,
    buildShareMessage,
    copyText
  };
})(window);
