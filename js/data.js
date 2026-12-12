/**
 * EmergencyCare – Static Verified Reference Data
 * Contains helpline numbers, basic first aid guidance, and safety tips.
 */
(function (global) {
  "use strict";

  const EMERGENCY_CONTACTS = [
    {
      id: "ambulance",
      name: "Ambulance",
      number: "108",
      category: "medical",
      urgent: true,
      badge: "Medical",
      description: "24/7 emergency medical transport and pre-hospital trauma care.",
      whenToCall: "Severe injury, chest pain, breathing trouble, unconsciousness, or sudden medical crisis.",
      shareInfo: "Provide exact location, patient consciousness/breathing status, and a callback number."
    },
    {
      id: "emergency-response",
      name: "Emergency Response",
      number: "112",
      category: "general",
      urgent: true,
      badge: "All-in-One",
      description: "Integrated national emergency helpline connecting Police, Fire, and Medical assistance.",
      whenToCall: "Any life-threatening emergency, crime in progress, accident, or multi-agency crisis.",
      shareInfo: "State the type of emergency, clear landmark or GPS coordinates, and number of people affected."
    },
    {
      id: "fire",
      name: "Fire",
      number: "101",
      category: "fire",
      urgent: true,
      badge: "Fire & Rescue",
      description: "Fire brigade, smoke rescue, gas leaks, and structural hazard response.",
      whenToCall: "Active fire, heavy smoke, electrical fire, trapped persons, or hazardous chemical/gas leak.",
      shareInfo: "Share building/floor details, whether anyone is trapped, and safe access routes."
    },
    {
      id: "women-helpline",
      name: "Women Helpline",
      number: "181",
      category: "helpline",
      urgent: false,
      badge: "24/7 Support",
      description: "24-hour toll-free helpline for women experiencing distress, harassment, or violence.",
      whenToCall: "Immediate threat to personal safety, domestic distress, or urgent protection/support referral.",
      shareInfo: "Share your current location, any immediate danger, and whether police dispatch is needed."
    }
  ];

  const FIRST_AID_GUIDES = [
    {
      id: "burns",
      title: "Burns",
      severity: "Moderate to Severe",
      severityTone: "amber",
      summary: "Cool minor thermal burns promptly with cool running water and protect the skin from infection.",
      callEmergencyIf: [
        "The burn is deep, charred, white/leathery, or larger than the person's palm.",
        "The burn affects the face, hands, feet, groin, joints, or airway (smoke inhalation).",
        "The burn was caused by chemicals, electricity, or explosion."
      ],
      steps: [
        "Move the person away from the heat source and ensure the area is safe.",
        "Cool the burn under cool (not ice-cold) running water for at least 15 to 20 minutes.",
        "Gently remove rings, watches, or tight clothing near the burn before swelling starts, unless stuck to skin.",
        "Cover the cooled burn loosely with sterile non-stick gauze or clean cling wrap."
      ],
      doNot: [
        "Do not apply ice, butter, toothpaste, oil, or home ointments.",
        "Do not pop blisters or peel away clothing stuck to the burn."
      ],
      keywords: "burn scald fire heat blister skin"
    },
    {
      id: "minor-cuts",
      title: "Minor Cuts",
      severity: "Mild",
      severityTone: "blue",
      summary: "Control bleeding with gentle pressure, clean the wound gently, and keep it covered.",
      callEmergencyIf: [
        "Bleeding does not stop after 10 minutes of firm, continuous pressure or spurts heavily.",
        "The cut is deep, gaping, on the face/neck, or caused by a dirty/rusty object.",
        "The person shows signs of shock (pale skin, dizziness, rapid breathing)."
      ],
      steps: [
        "Wash your hands or wear clean disposable gloves before touching the wound.",
        "Apply gentle, firm pressure with clean gauze or cloth until bleeding slows and stops.",
        "Rinse the cut under clean running water to remove dirt; wash around the wound with mild soap.",
        "Pat dry with a clean cloth and cover with a sterile adhesive bandage or gauze dressing."
      ],
      doNot: [
        "Do not scrub inside a deep cut or use harsh hydrogen peroxide/iodine directly on open tissue.",
        "Do not remove an embedded object—stabilize around it and seek emergency care."
      ],
      keywords: "cut scrape wound bleeding bandage"
    },
    {
      id: "nosebleeds",
      title: "Nosebleeds",
      severity: "Mild to Moderate",
      severityTone: "blue",
      summary: "Sit upright, lean slightly forward, and pinch the soft part of the nose steadily.",
      callEmergencyIf: [
        "Bleeding continues for more than 20 minutes despite continuous firm pinching.",
        "The nosebleed followed a head injury, facial trauma, or severe fall.",
        "The person has trouble breathing, feels faint, or is swallowing large amounts of blood."
      ],
      steps: [
        "Have the person sit upright and lean slightly forward so blood drains out rather than down the throat.",
        "Pinch the soft part of the nostrils just below the bony bridge using thumb and index finger.",
        "Hold steady pressure continuously for 10 to 15 minutes while breathing calmly through the mouth.",
        "Apply a cold pack or cool cloth over the bridge of the nose if available."
      ],
      doNot: [
        "Do not tilt the head backward or lie flat (this causes swallowing blood and coughing).",
        "Do not pack tissues or cotton deep inside the nostrils or blow the nose right after bleeding stops."
      ],
      keywords: "nosebleed blood nose epistaxis pinch"
    },
    {
      id: "choking",
      title: "Choking",
      severity: "Critical",
      severityTone: "red",
      summary: "Recognize severe airway blockage immediately and act quickly while calling for emergency help.",
      callEmergencyIf: [
        "The person cannot cough forcefully, speak, cry, or breathe.",
        "The person clutches their throat, turns bluish/pale, or collapses.",
        "Always call 112 or 108 immediately if airway obstruction is severe or the person becomes unresponsive."
      ],
      steps: [
        "Ask 'Are you choking?' If the person can cough strongly, encourage them to keep coughing—do not interfere.",
        "If they cannot speak, cough, or breathe, call 112 / 108 immediately (use speakerphone if alone).",
        "Stand slightly behind and to the side; deliver up to 5 firm back blows between the shoulder blades with the heel of your hand.",
        "If still choking, perform up to 5 abdominal thrusts (Heimlich maneuver: fist just above the navel, pull inward and upward); alternate 5 back blows and 5 thrusts until cleared or medical help arrives."
      ],
      doNot: [
        "Do not perform blind finger sweeps inside the mouth—you may push the object deeper.",
        "Do not perform abdominal thrusts on infants under 1 year (use trained infant back blows/chest thrusts instead) or pregnant individuals (use chest thrusts)."
      ],
      keywords: "choking airway heimlich breathing cough throat"
    },
    {
      id: "unconsciousness",
      title: "Unconsciousness",
      severity: "Critical",
      severityTone: "red",
      summary: "Check responsiveness and breathing immediately, call 112 or 108, and protect the airway.",
      callEmergencyIf: [
        "Anyone is unresponsive, difficult to wake, or breathing abnormally/not breathing—call 112 or 108 immediately.",
        "The person collapsed suddenly, has a head/neck injury, seizure, or suspected poisoning."
      ],
      steps: [
        "Check scene safety first, then tap the person's shoulders firmly and shout to check responsiveness.",
        "Call 112 or 108 immediately (put phone on speaker) and ask someone nearby to fetch an AED if available.",
        "Check for normal breathing for no more than 10 seconds by watching chest rise.",
        "If breathing normally and no spinal injury is suspected, gently place them in the recovery position on their side and monitor continuously. If not breathing normally, begin CPR if trained or follow emergency dispatcher instructions."
      ],
      doNot: [
        "Do not give food, water, or oral medication to an unconscious or drowsy person.",
        "Do not move the head/neck unnecessarily if a fall, vehicle crash, or spinal injury is suspected unless needed to keep the airway open."
      ],
      keywords: "unconscious fainted collapse unresponsive breathing cpr recovery position"
    }
  ];

  const EMERGENCY_TIPS = [
    {
      id: "tip-share-location",
      category: "Personal",
      title: "Share Exact Landmarks & Coordinates",
      summary: "When calling 112 or 108, clear location details cut response delays.",
      points: [
        "Give the nearest street intersection, building name, floor, or highway milestone first.",
        "Keep EmergencyCare's SOS Coordinates handy so you can read Latitude/Longitude aloud if needed.",
        "Keep a trusted contact informed when traveling alone late at night."
      ]
    },
    {
      id: "tip-medical-info",
      category: "Medical",
      title: "Set Up Medical ID & ICE Contacts",
      summary: "Responders need allergies, medications, and emergency contacts if you cannot speak.",
      points: [
        "Configure Emergency Info / Medical ID on your phone's lock screen.",
        "Carry a small card in your wallet listing blood group, allergies, chronic conditions, and ICE numbers.",
        "Know where the nearest 24-hour emergency hospital is before an emergency happens."
      ]
    },
    {
      id: "tip-fire-safety",
      category: "Fire",
      title: "Home Fire & Smoke Evacuation Basics",
      summary: "Smoke inhalation is often more dangerous than flames—stay low and exit fast.",
      points: [
        "Test smoke alarms monthly and keep a working ABC fire extinguisher accessible.",
        "If smoke fills a room, crawl low under the smoke where air is clearer.",
        "Never use elevators during a fire; feel closed doors with the back of your hand before opening."
      ]
    },
    {
      id: "tip-road-safety",
      category: "Road",
      title: "Road Accident Scene Safety",
      summary: "Protect yourself and other motorists before assisting anyone on a road.",
      points: [
        "Turn on hazard lights, move off active traffic lanes if safe, and set warning triangles.",
        "Call 112 / 108 immediately with the highway direction and nearest kilometer marker.",
        "Do not pull injured motorcyclists' helmets off or move crash victims unless there is immediate fire danger."
      ]
    },
    {
      id: "tip-kit",
      category: "Medical",
      title: "Maintain a Compact First Aid Kit",
      summary: "Keep essential supplies together at home and in your vehicle.",
      points: [
        "Stock sterile gauze pads, roller bandages, adhesive tape, antiseptic wipes, and scissors.",
        "Include disposable nitrile gloves, digital thermometer, ORS packets, and a small flashlight.",
        "Check expiration dates every 6 months and restock items right after use."
      ]
    },
    {
      id: "tip-power-backup",
      category: "Personal",
      title: "Keep Devices & Documents Ready",
      summary: "Power outages and disasters often disrupt networks and battery life.",
      points: [
        "Keep a charged power bank in your emergency bag.",
        "Save offline copies of key phone numbers and family contacts on paper.",
        "Know your local emergency numbers (112, 108, 101, 181) without needing internet access."
      ]
    }
  ];

  const READINESS_CHECKLIST = [
    { id: "chk-contacts", label: "Saved 112, 108, 101, and 181 on phone favorites" },
    { id: "chk-ice", label: "Added In-Case-of-Emergency (ICE) contact to phone lock screen" },
    { id: "chk-kit", label: "Checked home/car first aid kit and replaced expired supplies" },
    { id: "chk-flashlight", label: "Verified flashlight, spare batteries, and charged power bank" },
    { id: "chk-extinguisher", label: "Located nearest building fire exits and extinguisher" },
    { id: "chk-hospital", label: "Checked nearest emergency hospital route on OpenStreetMap" }
  ];

  global.EmergencyData = {
    EMERGENCY_CONTACTS,
    FIRST_AID_GUIDES,
    EMERGENCY_TIPS,
    READINESS_CHECKLIST
  };
})(window);
