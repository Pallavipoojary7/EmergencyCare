# EmergencyCare – Smart Emergency Assistance

EmergencyCare is a modern, responsive healthcare emergency assistance dashboard built with pure **HTML, CSS, and JavaScript**. It provides fast access to national emergency helpline numbers, browser GPS coordinate capture and sharing, nearby hospital discovery via OpenStreetMap, basic first aid guidance, and preparedness tips.

> **Important Scope & Honesty Notice:**
> EmergencyCare runs entirely in your browser with **no backend dispatch server**. It **does not** automatically contact police, ambulance, or fire services. Always use the direct call buttons (`112`, `108`, `101`, `181`) or dial emergency services manually during an emergency.

## Features

1. **Home Dashboard**
   - Welcome overview with clear emergency notice and GPS readiness indicator.
   - Prominent SOS quick-access button and direct `112` / `108` call actions.
   - Quick-access emergency contact cards and feature navigation cards.

2. **SOS Emergency & Location Sharing**
   - Large SOS trigger button that requests browser geolocation permission (`navigator.geolocation`).
   - Displays exact Latitude, Longitude, accuracy (in meters), and capture timestamp.
   - Honest coordinate sharing options: Copy Coordinates, Copy Full Message, Native Device Share (`navigator.share` when supported), SMS (`sms:`), WhatsApp (`https://wa.me/`), Email (`mailto:`), and direct OpenStreetMap link.
   - Clear error messages if location permission is denied, unavailable, or times out.

3. **Emergency Contacts**
   - **Ambulance:** `108`
   - **Emergency Response:** `112`
   - **Fire:** `101`
   - **Women Helpline:** `181`
   - Includes search, category filtering (`All`, `Medical`, `General`, `Fire`, `Helpline`), `tel:` call links, and one-tap clipboard copy with toast notifications.

4. **Nearby Hospitals (OpenStreetMap)**
   - Integrates **OpenStreetMap** via **Leaflet.js** and queries real nearby hospitals and clinics using the **Overpass API**.
   - Displays the user's location and accuracy radius on the map.
   - Radius selector (`2 km`, `5 km`, `10 km`), facility type filter (`All`, `Hospitals Only`, `Clinics Only`), and name search filter.
   - Includes a manual city/area search powered by **OpenStreetMap Nominatim** so users can still explore hospitals even if GPS permission is denied or unavailable.

5. **First Aid Guide**
   - Step-by-step basic guidance, red-flag warning signs, and "What Not To Do" reminders for:
     - **Burns**
     - **Minor Cuts**
     - **Nosebleeds**
     - **Choking**
     - **Unconsciousness**
   - Prominent emergency call warning (`112` / `108`) for serious or life-threatening situations.

6. **Emergency Tips & Preparedness Checklist**
   - Categorized safety tips (`Medical`, `Fire`, `Road`, `Personal`) with search and filtering.
   - Interactive preparedness checklist saved locally in `localStorage`.

7. **Responsive UI & Error Handling**
   - Desktop sidebar navigation, mobile slide-out drawer, and mobile bottom navigation bar.
   - Global quick-search bar across contacts, first aid topics, and safety tips.
   - Toast notifications and automatic online/offline status detection.

## Project Structure

```text
Emergency care/
├── index.html          # Application shell, views, and modal markup
├── css/
│   └── styles.css      # Responsive blue/white/red healthcare UI styles
├── js/
│   ├── data.js         # Verified contacts, first aid guides, tips, and checklist
│   ├── notifications.js# Accessible toast notification manager
│   ├── location.js     # Geolocation wrapper, coordinate formatting, and share helpers
│   ├── hospitals.js    # Leaflet OpenStreetMap, Overpass API, and Nominatim integration
│   └── app.js          # Routing, search, UI rendering, and event wiring
└── README.md           # Project documentation and setup instructions
```

## Setup & Running Locally

Because browsers restrict `navigator.geolocation` on `file://` URLs in many environments, run the application over a local HTTP server (`http://localhost`):

### Option 1: Python (Recommended)
```bash
cd "c:\Users\Pallavi\OneDrive\Pictures\Desktop\Emergency care"
python -m http.server 8080
```
Then open `http://localhost:8080` in your browser.

### Option 2: Node.js (`npx serve`)
```bash
cd "c:\Users\Pallavi\OneDrive\Pictures\Desktop\Emergency care"
npx serve -l 8080
```
Then open `http://localhost:8080` in your browser.

## Browser Permissions & External Services

- **Geolocation:** Requested only when you click SOS / Location buttons. You can revoke or grant permission anytime in browser site settings.
- **OpenStreetMap / Overpass / Nominatim:** Requires an active internet connection. If offline or if APIs are unreachable, the app displays an error notice and keeps all contacts, first aid guides, and tips working locally.
