/**
 * EmergencyCare – Toast Notification Manager
 */
(function (global) {
  "use strict";

  const MAX_TOASTS = 4;
  let containerEl = null;

  function getContainer() {
    if (!containerEl) {
      containerEl = document.getElementById("toast-container");
    }
    return containerEl;
  }

  function show(message, type = "info", durationMs = 4200) {
    const container = getContainer();
    if (!container || !message) return;

    while (container.children.length >= MAX_TOASTS) {
      container.removeChild(container.firstElementChild);
    }

    const toast = document.createElement("div");
    toast.className = `toast toast--${type}`;
    toast.setAttribute("role", type === "error" ? "alert" : "status");

    const body = document.createElement("div");
    body.className = "toast-body";
    body.textContent = message;

    const closeBtn = document.createElement("button");
    closeBtn.className = "toast-close";
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Dismiss notification");
    closeBtn.innerHTML = "&times;";

    let timerId = null;

    function dismiss() {
      if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }

    closeBtn.addEventListener("click", dismiss);

    toast.appendChild(body);
    toast.appendChild(closeBtn);
    container.appendChild(toast);

    if (durationMs > 0) {
      timerId = setTimeout(dismiss, durationMs);
      toast.addEventListener("mouseenter", () => {
        if (timerId) {
          clearTimeout(timerId);
          timerId = null;
        }
      });
      toast.addEventListener("mouseleave", () => {
        if (!timerId) {
          timerId = setTimeout(dismiss, 2000);
        }
      });
    }

    return dismiss;
  }

  global.EmergencyNotify = { show };
})(window);
