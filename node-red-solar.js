// Funktion zum Formatieren einer Zeile (16 Zeichen)
function formatLine(fixText, variable) {
    const maxLength = 16;
    const varStr = String(variable);
    const totalLength = fixText.length + varStr.length;

    if (totalLength <= maxLength) {
        const spaces = maxLength - totalLength;
        return fixText + " ".repeat(spaces) + varStr;
    } else {
        const availableForText = maxLength - varStr.length - 1;
        return fixText.substring(0, availableForText) + " " + varStr;
    }
}

// Funktion zum Formatieren von Watt-Werten
function formatWatt(value) {
    const numValue = Number(value);

    if (isNaN(numValue)) return "0";

    const absValue = Math.abs(numValue);

    if (absValue >= 1000) {
        const kw = (numValue / 1000).toFixed(1);
        return kw + "k";
    } else {
        return Math.round(numValue).toString();
    }
}

// Funktion zum Formatieren von Watt-Werten ohne Nachkommastellen
function formatWattInt(value) {
    const numValue = Number(value);

    if (isNaN(numValue)) return "0";

    const absValue = Math.abs(numValue);

    if (absValue >= 1000) {
        return Math.round(numValue / 1000) + "k";
    } else {
        return Math.round(numValue).toString();
    }
}

// Funktion zum Formatieren von Prozent-Werten
function formatPercent(value) {
    const numValue = Number(value);

    if (isNaN(numValue)) return "0%";

    const clampedValue = Math.max(0, Math.min(100, numValue));
    return Math.round(clampedValue) + "%";
}

// Funktion zum Formatieren von Euro zu Cent (ohne Nachkommastellen)
function formatCent(value) {
    const numValue = Number(value);

    if (isNaN(numValue)) return "0 cent";

    // Euro in Cent umrechnen (Euro * 100) und runden
    const centValue = Math.round(numValue * 100);

    return centValue + " cent";
}

// ============================================================================
// FLEXIBLE MODUS-STEUERUNG MIT PRIORITÄT
// ============================================================================
// Modi:
//   - 'm' oder 'manuell':  Keine Auto-Updates, DateTime AUS, manuelle MQTT/API
//   - 'n' oder 'normal':   Batterie 1 & 2, DateTime EIN
//   - 'a' oder 'alternativ': Auto & Batterie gesamt, DateTime EIN
//   - Zahl (Sekunden):     Zeitbasiertes Umschalten, DateTime EIN
//   - Standard:            60 Sekunden Wechsel, DateTime EIN
//
// global.get("displayMode") hat Vorrang vor msg.mode
// ============================================================================
const globalMode = global.get("displayMode");
const mode = (globalMode !== null && globalMode !== undefined) ? globalMode : msg.mode;

let showAlternative = false;
let manualMode = false;

if (mode === 'm' || mode === 'manuell') {
    // Manuell-Modus: Keine automatische Aktualisierung
    // Display wird über manuelle MQTT/API Nachrichten gesteuert
    manualMode = true;

    // DateTime-Modus deaktivieren im Manuell-Modus
    msg.payload = {};
    msg.datetime = false;

    return msg;

} else if (mode === 'n' || mode === 'normal') {
    // Normal-Modus: Batterie 1 & 2
    showAlternative = false;

} else if (mode === 'a' || mode === 'alternativ') {
    // Alternativ-Modus: Auto & Batterie gesamt
    showAlternative = true;

} else if (typeof mode === 'number' && mode > 0) {
    // Zeitbasiertes Umschalten (mode = Sekunden für einen Zyklus)
    const now = Date.now();
    const cycleTimeMs = mode * 1000; // Sekunden in Millisekunden
    const currentCycle = Math.floor(now / cycleTimeMs);
    showAlternative = (currentCycle % 2) === 1;

} else {
    // Kein oder ungültiger Wert: Standard-Umschaltung alle 60 Sekunden
    const now = Date.now();
    const cycleTimeMs = 60 * 1000; // 60 Sekunden
    const currentCycle = Math.floor(now / cycleTimeMs);
    showAlternative = (currentCycle % 2) === 1;
}

// Lese die globalen Variablen
// Robust gegen HA-Aussetzer: Liefert ein Sensor "unavailable"/"unknown" (etwa
// wenn die Kostal-Session kurz abreisst), wird der letzte gueltige Wert
// weiterverwendet statt 0 anzuzeigen. Nach STALE_MAX_MS ohne frischen Wert
// faellt die Anzeige auf 0 zurueck, damit ein echter Dauerausfall sichtbar wird.
const STALE_MAX_MS = 10 * 60 * 1000;

function readNum(key) {
    const raw = global.get(key);
    const num = Number(raw);
    const valid = raw !== null && raw !== undefined && raw !== "" && !isNaN(num);

    if (valid) {
        global.set(key + "_lastGood", { v: num, t: Date.now() });
        return num;
    }

    const cached = global.get(key + "_lastGood");
    if (cached && (Date.now() - cached.t) < STALE_MAX_MS) {
        return cached.v;
    }
    return 0;
}

const netz = readNum("splitNetz");
const solar = readNum("splitSolar");
const bat1 = readNum("splitBat1");
const bat2 = readNum("splitBat2");
const carSoc = readNum("splitCarSoc");
const bat1and2 = readNum("splitBat1and2");
const tarifGrid = readNum("splitTarifGrid");
const chargePower = readNum("splitChargePower");
const consumption = readNum("splitConsumtion");

const splitConnected = global.get("splitConnected") || false;
const splitCharging = global.get("splitCharging") || false;

// Formatiere die Werte
const netzFormatted = formatWatt(netz);
const solarFormatted = formatWatt(solar);
const bat1Formatted = formatPercent(bat1);
const bat2Formatted = formatPercent(bat2);
const carSocFormatted = formatPercent(carSoc);
const bat1and2Formatted = formatPercent(bat1and2);
const tarifGridFormatted = formatCent(tarifGrid);
const chargePowerFormatted = formatWattInt(chargePower);
const consumptionFormatted = formatWatt(consumption);

// Wechsel für Ladeleistungsanzeige (alle 10 Sekunden)
const chargeCycle = Math.floor(Date.now() / (10 * 1000));
const showChargePower = splitCharging && (chargeCycle % 2) === 1;

// Grid-Zeile: Wenn |netz| < 1000, stattdessen Verbrauch anzeigen
const line3Content = Math.abs(netz) < 1000
    ? formatLine("Verbrauch", consumptionFormatted)
    : formatLine("Netz", netzFormatted);

// Bestimme den Status-Text für line2 (zentriert)
let statusText = "";
if (splitCharging) {
    const text = "Charging";
    const padding = Math.floor((16 - text.length) / 2);
    statusText = " ".repeat(padding) + text;
} else if (splitConnected) {
    const text = "Connected";
    const padding = Math.floor((16 - text.length) / 2);
    statusText = " ".repeat(padding) + text;
}

// StundenPlanStart am rechten Rand anzeigen:
  // Nur Mo-Fr, zwischen 19:30 und 10:00 (über Mitternacht)
const stundenPlanStart = global.get("splitStundenPlanStart");
if (stundenPlanStart !== null && stundenPlanStart !== undefined && stundenPlanStart !== "") {
    const now = new Date();
    const day = now.getDay(); // 0=So, 1-5=Mo-Fr, 6=Sa
    const minutes = now.getHours() * 60 + now.getMinutes();
    const isEvening = minutes >= (19 * 60 + 30);
    const isMorning = minutes < (10 * 60);

    // Welcher Tag ist der "Ziel-Schultag"?
    // Abends -> morgen, morgens -> heute
    const targetDay = isEvening ? (day + 1) % 7 : day;
    const targetIsSchoolDay = targetDay >= 1 && targetDay <= 5;

    if ((isEvening || isMorning) && targetIsSchoolDay) {
        const valueStr = String(stundenPlanStart);
        const padded = statusText.padEnd(16, " ");
        const cutLength = Math.max(0, 16 - valueStr.length);
        statusText = padded.substring(0, cutLength) + valueStr.substring(0, 16);
    }
}

// ============================================================================
// FARBEN (optional, ein-/abschaltbar)
// ============================================================================
// Einschalten:  global.set("splitColors", true)
// Ausschalten:  global.set("splitColors", false)   (Standard: aus → alles weiß)
//
// Grundsatz: normale Werte bleiben weiß, nur Auffälliges bekommt Farbe.
// Schwellwerte zentral hier anpassen.
// ============================================================================
const COLORS_ENABLED = global.get("splitColors") === true;

const COLOR_RULES = {
    // Netz: true = positiver splitNetz heißt Bezug, negativ Einspeisung
    // (am Log geprüft 06.12.2026: abends +3k bei Solar < 150 W)
    netzBezugPositiv: true,
    solarMin: 100,           // W – darunter (z. B. nachts) bleibt Solar weiß
    socRot: 20,              // %  – Batterie/Auto darunter rot
    socOrange: 40,           // %  – darunter orange
    preisGuenstig: 0.25,     // €/kWh – bis hier grün
    preisTeuer: 0.40         // €/kWh – ab hier rot, dazwischen gelb
};

function socColor(value) {
    const v = Number(value);
    if (isNaN(v)) return null;
    if (v < COLOR_RULES.socRot) return "rot";
    if (v < COLOR_RULES.socOrange) return "orange";
    return null; // normal: weiß
}

function preisColor(euro) {
    const v = Number(euro);
    if (isNaN(v) || v <= 0) return null;
    if (v <= COLOR_RULES.preisGuenstig) return "gruen";
    if (v >= COLOR_RULES.preisTeuer) return "rot";
    return "gelb";
}

function netzColor(watt) {
    const v = Number(watt);
    if (isNaN(v) || Math.abs(v) < 1000) return null; // Zeile zeigt dann Verbrauch
    const bezug = COLOR_RULES.netzBezugPositiv ? v > 0 : v < 0;
    return bezug ? "orange" : "gruen";
}

const statusColor = splitCharging ? "gruen" : (splitConnected ? "hellblau" : null);
const solarColor = Number(solar) >= COLOR_RULES.solarMin ? "gelb" : null;

// Erstelle die JSON-Struktur
if (showAlternative) {
    msg.payload = {
        line2: statusText,
        line3: line3Content,
        line4: formatLine("Solar", solarFormatted),
        line5: showChargePower
            ? formatLine("Laden", chargePowerFormatted)
            : formatLine("Auto", carSocFormatted),
        line6: formatLine("Preis", tarifGridFormatted)
    };
} else {
    msg.payload = {
        line2: statusText,
        line3: line3Content,
        line4: formatLine("Solar", solarFormatted),
        line5: formatLine("Batterie 1", bat1Formatted),
        line6: formatLine("Batterie NOT", bat2Formatted)
    };
}

if (COLORS_ENABLED) {
    msg.payload.color2 = statusColor;
    msg.payload.color3 = netzColor(netz);
    msg.payload.color4 = solarColor;
    if (showAlternative) {
        msg.payload.color5 = showChargePower ? "gruen" : socColor(carSoc);
        msg.payload.color6 = preisColor(tarifGrid);
    } else {
        msg.payload.color5 = socColor(bat1);
        msg.payload.color6 = socColor(bat2);
    }
}

// DateTime-Steuerung zum Payload hinzufügen
// In allen automatischen Modi ist DateTime aktiviert
msg.datetime = true;

return msg;
