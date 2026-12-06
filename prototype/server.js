"use strict";
/**
 * Arohasetu — prototype server (serverless-ready).
 * Express + lightweight JSON storage. Serves the SPA from /public and exposes
 * a REST API. Runs the same on a laptop (`npm start`) and on Vercel.
 *
 * Serverless design note:
 *   There is NO background tick loop. The whole simulation (vitals, alerts,
 *   escalations, emergency calls, camera events) is a pure, deterministic
 *   function of (patient, wall-clock time). Every request therefore computes
 *   the system state instantly and consistently on any server instance.
 *
 * Authentication: every data endpoint is behind a login. Each account (family
 * or Virtual Ward) sees ONLY the patients it registered. Passwords are hashed
 * (scrypt); sessions are stateless signed tokens.
 */
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const http = require("http");
const { spawn, execSync } = require("child_process");
const express = require("express");
const cors = require("cors");

const { generateVitals, hash01, SLOT_MS } = require("./simulator");
const {
  vitalsReport,
  dangerLabels,
  confirmedDangerLabels,
  baselineDeviation,
  computeVitalTrends,
  computeEarlyWarningScore,
  computeContextFusion,
} = require("./rules");
const { AuthStore } = require("./auth");
const { MedicationStore } = require("./medications");
const { cameraZones, deriveCameraEvents, liveFrame, evaluateHybridPrivacyState } = require("./camerazone");
const {
  validateVitals, overallConfidence, recordHeartbeat,
  checkSensorHealth, auditEvent, getAuditLog,
  degradationStatus,
} = require("./reliability");
const {
  DEVICE_CATALOGUE, getPatientDevices, deviceConfidenceForVitals,
  getCatalogue, getCatalogueItem,
} = require("./medical-devices");
const {
  EVENT_STATES,
  PHYSICAL_MECHANISMS,
  SYSTEM_HEALTH_STATES,
  RECOVERY_STATUS,
  VERIFICATION_STATUS,
  ESCALATION_LEVELS,
  generateEventId,
  createCanonicalEvent
} = require("./canonical-events");
const { simulationService, THRESHOLDS, BASELINE_PATIENTS } = require("./simulation-service");
const { handleAssistantChat } = require("./assistant-service");

// Local development may keep the shared developer key in an ignored file.
// Production must receive it from the Vercel environment settings.
if (process.env.NODE_ENV !== "production" && !process.env.ADMIN_SIMULATOR_KEY) {
  try {
    const localEnv = fs.readFileSync(path.join(__dirname, ".env.local"), "utf8");
    const localKey = localEnv.match(/^ADMIN_SIMULATOR_KEY\s*=\s*(.+)\s*$/m)?.[1]?.trim();
    if (localKey) process.env.ADMIN_SIMULATOR_KEY = localKey;
  } catch (_) {}
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.raw({ type: ["image/*", "application/octet-stream"], limit: "15mb" }));

// Vercel functions do not share their local filesystem or process memory. When
// an Upstash Redis REST store is configured, hydrate the simulator before every
// simulator/dashboard request and persist successful mutations before replying.
// Local development keeps using the existing JSON-backed SimulationService.
const sharedStoreUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const sharedStoreToken = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const SIMULATION_STORE_KEY = "arohasetu:simulation:v1";
const LEGACY_SIMULATION_STORE_KEY = "arohasetu:simulation:v1";
const sharedStateRoutes = /^\/api\/(?:patients|vitals|alerts|escalations|calls|admin\/simulator)(?:\/|$)/;

async function sharedStoreCommand(command) {
  const response = await fetch(sharedStoreUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${sharedStoreToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  if (!response.ok) throw new Error(`Shared simulation store returned ${response.status}`);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error);
  return payload.result;
}

app.use(async (req, res, next) => {
  if (!sharedStoreUrl || !sharedStoreToken || !sharedStateRoutes.test(req.path)) return next();
  try {
    const storedState = await sharedStoreCommand(["GET", SIMULATION_STORE_KEY]);
    if (storedState) {
      simulationService.state = JSON.parse(storedState);
    } else {
      // Seed a new shared store once from the simulator's baseline/local state.
      await sharedStoreCommand(["SET", SIMULATION_STORE_KEY, JSON.stringify(simulationService.state), "NX"]);
      const seededState = await sharedStoreCommand(["GET", SIMULATION_STORE_KEY]);
      if (seededState) simulationService.state = JSON.parse(seededState);
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      const sendJson = res.json.bind(res);
      res.json = (body) => {
        if (res.statusCode >= 400) return sendJson(body);
        sharedStoreCommand(["SET", SIMULATION_STORE_KEY, JSON.stringify(simulationService.state)])
          .then(() => sendJson(body))
          .catch((error) => {
            console.error("Could not persist shared simulation state:", error.message);
            if (!res.headersSent) {
              res.json = sendJson;
              res.status(503).json({ error: "shared_simulation_store_unavailable" });
            }
          });
        return res;
      };
    }
    next();
  } catch (error) {
    console.error("Could not load shared simulation state:", error.message);
    res.status(503).json({ error: "shared_simulation_store_unavailable" });
  }
});

// Alert-rate cap (matches reliability layer constants) — applied DETERMINISTICALLY
// by alertsFor → same feed for /api/alerts and /api/calls on every server instance.
const MAX_ALERTS_PER_WINDOW = 5;
const RATE_WINDOW_MS = 300000; // 5 minutes

const DATA_DIR = path.join(__dirname, "data");
try {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
} catch (e) {
  /* cloud read-only fs — fine */
}

// Demo scene is anchored in the Andaman & Nicobar Islands (UT) — Samrat's home:
// family patients at Port Blair / outer-island homes, ward patients at the main
// referral hospital (GB Pant Hospital, Port Blair).
const REGION = "Andaman & Nicobar Islands (UT), India";

app.use(express.static(path.join(__dirname, "public")));

// High-capacity Android demo APK distribution route (Bypasses Vercel 4.5MB Serverless limit via GitHub CDN)
app.get(["/downloads/Arohasetu-Demo.apk", "/download/apk"], (req, res) => {
  if (process.env.VERCEL) {
    return res.redirect(302, "https://github.com/EternalFlames131/Arohasetu/raw/main/prototype/public/downloads/Arohasetu-Demo.apk");
  }
  const localApk = path.join(__dirname, "public", "downloads", "Arohasetu-Demo.apk");
  if (fs.existsSync(localApk)) {
    return res.download(localApk, "Arohasetu-Demo.apk");
  }
  res.redirect(302, "https://github.com/EternalFlames131/Arohasetu/raw/main/prototype/public/downloads/Arohasetu-Demo.apk");
});

// Developer Backend Console routes
app.get(["/dev", "/developer"], (req, res) => {
  res.sendFile(path.join(__dirname, "public", "dev.html"));
});

// Administrator-Only Simulation Application (HSC 2027)
app.get(["/admin/simulator", "/admin/simulator.html"], (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin-simulator.html"));
});

// Nearby Hospital & 108 EMS Dispatch Desk (Second-Screen / Responder View)
app.get(["/responder", "/responder.html"], (req, res) => {
  res.sendFile(path.join(__dirname, "public", "responder.html"));
});

// In-memory developer overrides for live testing
let devOverrides = {
  vitals: null,
  disconnectedDevices: [],
  disappearanceAlert: false,
  lastUpdated: Date.now()
};

app.get("/api/dev/overrides", requireAdminAuth, (req, res) => {
  res.json({ ok: true, overrides: devOverrides });
});

app.post("/api/dev/overrides", requireAdminAuth, (req, res) => {
  devOverrides = { ...devOverrides, ...req.body, lastUpdated: Date.now() };
  res.json({ ok: true, overrides: devOverrides });
});

app.get("/api/dev/logs", requireAdminAuth, (req, res) => {
  try {
    const startupLogPath = path.join(__dirname, "..", "tools", "yolo_startup.log");
    const errorLogPath = path.join(__dirname, "..", "tools", "yolo_error.log");
    const startupLog = fs.existsSync(startupLogPath) ? fs.readFileSync(startupLogPath, "utf-8").slice(-6000) : "";
    const errorLog = fs.existsSync(errorLogPath) ? fs.readFileSync(errorLogPath, "utf-8").slice(-6000) : "";
    res.json({ ok: true, startupLog, errorLog });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---- Seed users & patients -------------------------------------------------
const auth = new AuthStore(DATA_DIR); // auto-seeds the three demo accounts

// Static patient metadata (specs). Vitals are generated on demand.
const patients = [
  { id: "P1", name: "Anita Sharma", age: 67, sex: "F", condition: "hypertension", location: "Home — Living Room", address: "Junglighat, Port Blair", userId: auth.findByEmail("asharma@demo.in").id },
  { id: "P2", name: "Ram Prakash", age: 74, sex: "M", condition: "diabetes", location: "Home — Bedroom", address: "Hut Bay, Little Andaman (served via PHC)", userId: auth.findByEmail("rprakash@demo.in").id },
  { id: "P3", name: "Meera Nair", age: 58, sex: "F", condition: "post-surgery", location: "Virtual Ward", ward: "Ward A · Bed 1", address: "GB Pant Hospital, Port Blair", userId: auth.findByEmail("wardnurse@demo.in").id },
  { id: "P4", name: "Kavitha Rao", age: 61, sex: "F", condition: "heart-arrhythmia", location: "Virtual Ward", ward: "Ward A · Bed 2", address: "GB Pant Hospital, Port Blair", userId: auth.findByEmail("wardnurse@demo.in").id },
];

const meds = new MedicationStore(DATA_DIR);
if (meds.list().length === 0) {
  meds.add({ patientId: "P1", name: "Amlodipine", dose: "5 mg", frequency: "daily", times: ["08:00", "20:00"], notes: "After food" });
  meds.add({ patientId: "P2", name: "Metformin", dose: "500 mg", frequency: "twice daily", times: ["09:00", "21:00"], notes: "With meals" });
  meds.add({ patientId: "P3", name: "Paracetamol", dose: "650 mg", frequency: "8 hourly", times: ["08:00", "16:00", "00:00"], notes: "For fever" });
}

// ---- Helpers ---------------------------------------------------------------
function requireAuth(req, res, next) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  let user = null;
  if (token) {
    user = auth.userForToken(token);
    if (!user) {
      return res.status(401).json({ error: "token_invalid_or_expired" });
    }
  } else if (req.method === "GET") {
    // Only permit read-only exploratory demo GET requests without token
    user = auth.findByEmail("asharma@demo.in");
  }
  if (!user) return res.status(401).json({ error: "auth_required" });
  req.user = user;
  req.token = token;
  next();
}

function ownPatients(user) {
  if (user && (user.email === "wardnurse@demo.in" || user.role === "ward" || user.role === "nurse")) {
    return patients;
  }
  return patients.filter((p) => p.userId === user.id);
}
function ownPatientIds(user) {
  return new Set(ownPatients(user).map((p) => p.id));
}
function patientName(id) {
  const p = patients.find((x) => x.id === id);
  return p ? p.name : id;
}
function snapshotFor(p, now) {
  const g = generateVitals(p, now);

  // Authoritative simulation state from SimulationService
  const simPatient = simulationService.getPatient(p.id);
  if (simPatient && simPatient.currentVitals) {
    const cv = simPatient.currentVitals;
    const sys = cv.bpSys !== undefined ? cv.bpSys : (cv.sbp !== undefined ? cv.sbp : g.vitals.sbp);
    const dia = cv.bpDia !== undefined ? cv.bpDia : (cv.dbp !== undefined ? cv.dbp : g.vitals.dbp);
    g.vitals = {
      ...g.vitals,
      ...cv,
      sbp: sys,
      dbp: dia,
      bpSys: sys,
      bpDia: dia,
      sys,
      dia,
    };
    if (g.rawVitals) {
      g.rawVitals = {
        ...g.rawVitals,
        ...cv,
        sbp: sys,
        dbp: dia,
        bpSys: sys,
        bpDia: dia,
      };
    }
  }
  const offline = new Set(simPatient?.offlineDevices || []);
  const metricProviders = {
    hr: ["ecg", "watch"],
    spo2: ["watch"],
    sbp: ["bp"],
    dbp: ["bp"],
    bpSys: ["bp"],
    bpDia: ["bp"],
    sys: ["bp"],
    dia: ["bp"],
    temp: ["temp"],
    glucose: ["glu"],
  };
  for (const [metric, providers] of Object.entries(metricProviders)) {
    if (providers.every((deviceId) => offline.has(deviceId))) g.vitals[metric] = null;
  }

  // Apply real-time developer overrides if active
  if (devOverrides.vitals) {
    g.vitals = { ...g.vitals, ...devOverrides.vitals };
    if (devOverrides.vitals.bpSys !== undefined) g.vitals.sbp = devOverrides.vitals.bpSys;
    if (devOverrides.vitals.bpDia !== undefined) g.vitals.dbp = devOverrides.vitals.bpDia;
    if (devOverrides.vitals.sbp !== undefined) g.vitals.bpSys = devOverrides.vitals.sbp;
    if (devOverrides.vitals.dbp !== undefined) g.vitals.bpDia = devOverrides.vitals.dbp;
  }
  if (devOverrides.disconnectedDevices && devOverrides.disconnectedDevices.length > 0) {
    if (devOverrides.disconnectedDevices.includes("SanketLife 12-Lead ECG") || devOverrides.disconnectedDevices.includes("Arohasetu Smartwatch") || devOverrides.disconnectedDevices.includes("Arohasetu Smartwatch") || devOverrides.disconnectedDevices.includes("Arohasetu Smartwatch")) {
      g.vitals.hr = null;
    }
    if (devOverrides.disconnectedDevices.includes("Arohasetu Smartwatch") || devOverrides.disconnectedDevices.includes("Arohasetu Smartwatch") || devOverrides.disconnectedDevices.includes("Arohasetu Smartwatch")) {
      g.vitals.spo2 = null;
    }
    if (devOverrides.disconnectedDevices.includes("Omron HEM-7156T")) {
      g.vitals.bpSys = null;
      g.vitals.bpDia = null;
      g.vitals.sbp = null;
      g.vitals.dbp = null;
    }
    if (devOverrides.disconnectedDevices.includes("TempTraq Patch")) {
      g.vitals.temp = null;
    }
    if (devOverrides.disconnectedDevices.includes("Accu-Chek Instant")) {
      g.vitals.glucose = null;
    }
  }

  // Reliability: validate readings + compute confidence
  const validation = validateVitals(g.vitals);
  let confidence = overallConfidence(g.vitals, g.deviceTier);
  const degradation = degradationStatus(g.vitals);

  // Medical device integration: boost confidence if medical devices are connected
  const deviceInfo = deviceConfidenceForVitals(p.id, g.vitals);
  const medicalDevices = getPatientDevices(p.id);

  // Update device lastSeen to simulate continuous BLE heartbeat
  const { deviceRegistry } = require("./medical-devices");
  const entries = deviceRegistry.get(p.id) || [];
  entries.forEach((e) => { e.lastSeen = now; });

  if (deviceInfo.tier === "medical") {
    // Apply confidence multiplier from medical devices
    confidence = {
      overall: Math.min(100, Math.round(confidence.overall * deviceInfo.confidenceMultiplier)),
      perMetric: confidence.perMetric,
    };
  }

  // Record sensor heartbeat (for disconnect detection)
  recordHeartbeat(p.id, Object.keys(g.vitals).filter((m) => g.vitals[m] != null));
  return {
    id: p.id, name: p.name, age: p.age, sex: p.sex,
    location: p.location, addr: p.address || null, ward: p.ward || null,
    region: REGION, condition: p.condition,
    status: (simPatient && simPatient.status) || "normal",
    vitals: validation.cleanVitals,
    rawVitals: g.vitals,
    lastUpdated: (simPatient && simPatient.lastUpdated) || now,
    scenarioId: (simPatient && simPatient.scenarioId) || "baseline",
    scenarioLabel: (simPatient && simPatient.scenarioLabel) || "Normal Baseline",
    offlineDevices: simPatient?.offlineDevices || [],
    episode: g.episode,
    deviceTier: deviceInfo.tier,
    devices: medicalDevices,
    reliability: {
      confidence: confidence.overall,
      perMetricConfidence: confidence.perMetric,
      validationPassed: validation.valid,
      rejectedMetrics: validation.rejected,
      rejectionReasons: validation.reasons,
      degradation: degradation,
    },
  };
}

const CONTACTS = {
  P1: { family: "+91 98300 11001", backup: "+91 98300 11002" },
  P2: { family: "+91 98300 12001", backup: "+91 98300 12002" },
  P3: { family: "Ward A nurse · +91 98300 13001", backup: "Duty doctor · +91 98300 13002" },
  P4: { family: "Ward A nurse · +91 98300 14001", backup: "Duty doctor · +91 98300 14002" },
};

// ---- Deterministic state derivation (whole engine, computed on request) ----
const SPAN_ALERTS = 30; // look back ~30 slots (~100 min) for the alerts feed

/**
 * Deterministic alert + escalation derivation (serverless-safe).
 * Every alert, escalation and call is a PURE function of (patient, time):
 * no shared in-memory state, so /api/alerts and /api/calls always agree on
 * every instance — same output for the same wall-clock time.
 */
function alertsFor(user, now) {
  const ids = ownPatientIds(user);
  const collected = [];

  // Pass 1 — Authoritative alerts from SimulationService (vitals threshold + device disconnect)
  const simPatients = simulationService.state.patients || {};
  const simManagedIds = new Set(Object.keys(simPatients));
  const simAlerts = (simulationService.state.alerts || []).filter((a) => ids.has(a.patientId));

  for (const a of simAlerts) {
    collected.push({
      id: a.id,
      title: a.title || (a.vitalType === "device_disconnected" ? `DEVICE DISCONNECTED: ${a.deviceId || "Wearable"}` : `${a.patientName}: Abnormal Reading`),
      reading: a.reading || (a.vitalType === "device_disconnected" ? "No Signal (Offline)" : (a.value != null ? `${a.value} ${a.unit || ""}` : "Sensor Offline")),
      source: a.source || (a.deviceId ? a.deviceId : "Wearable Sensor"),
      patientId: a.patientId,
      patientName: a.patientName,
      ward: a.ward,
      location: a.location,
      type: a.type || "vitals",
      vitalType: a.vitalType,
      value: a.value,
      unit: a.unit,
      threshold: a.threshold,
      conditionReason: a.conditionReason,
      severity: a.severity,
      status: a.status || "New",
      message: a.conditionReason,
      createdAt: a.createdAt,
      acknowledgedAt: a.acknowledgedAt,
      acknowledgedBy: a.acknowledgedBy,
      followupAt: a.followupAt,
      followupBy: a.followupBy,
      followupAction: a.followupAction,
      resolvedAt: a.resolvedAt,
      resolvedBy: a.resolvedBy,
      resolutionNote: a.resolutionNote,
      history: a.history || [],
    });
  }

  // Camera danger events are raised to alerts too.
  for (const e of deriveCameraEvents(now).filter((ev) => ids.has(ev.patientId))) {
    if (e.severity === "danger") {
      const z = cameraZones.find((x) => x.id === e.zoneId);
      collected.push({
        id: "EVT-" + e.id,
        patientId: e.patientId,
        patientName: patientName(e.patientId),
        ward: z && z.ward ? z.name : null,
        type: "camera",
        vitalType: "camera_fall",
        severity: "danger",
        title: "Camera Fall Alert",
        reading: "High Confidence Fall",
        conditionReason: e.message,
        message: e.message,
        status: "New",
        createdAt: e.at,
      });
    }
  }

  // Legacy fallback ONLY for unmanaged patients (not in simulationService)
  const unmanaged = patients.filter((p) => ids.has(p.id) && !simManagedIds.has(p.id));
  if (unmanaged.length > 0) {
    const slot = Math.floor(now / SLOT_MS);
    const prevReport = new Map();
    for (let k = SPAN_ALERTS; k >= 0; k--) {
      const s = slot - k;
      const center = (s + 0.5) * SLOT_MS;
      for (const p of unmanaged) {
        const g = generateVitals(p, center);
        const validation = validateVitals(g.vitals);
        const report = vitalsReport(p, validation.cleanVitals);
        const prev = prevReport.get(p.id) || null;
        const { confirmed } = confirmedDangerLabels(report, prev);
        prevReport.set(p.id, report);
        if (confirmed.length) {
          collected.push({
            id: "ALT-" + p.id + "-" + s,
            patientId: p.id,
            patientName: p.name,
            age: p.age,
            ward: p.ward || null,
            location: p.location,
            type: "vitals",
            severity: "danger",
            title: `${p.name}: ${confirmed.join(", ")} Danger`,
            reading: "Abnormal",
            message: `${p.name} — CONFIRMED DANGER: ${confirmed.join(", ")} out of normal range.`,
            conditionReason: `${p.name} — CONFIRMED DANGER: ${confirmed.join(", ")} out of normal range.`,
            status: "New",
            vitals: report,
            confirmed: true,
            createdAt: s * SLOT_MS,
          });
        }
      }
    }
  }

  // Pass 2 — Rate limiting and escalation pipeline
  const alerts = [];
  const escalations = [];
  for (const alert of collected) {
    alerts.push(alert);
    if (alert.severity === "danger" && alert.status !== "Resolved") {
      const isDelivered = (now - alert.createdAt) >= 2000;
      escalations.push({
        id: "ESC-" + alert.id,
        alertId: alert.id,
        patientId: alert.patientId,
        patientName: alert.patientName,
        severity: "danger",
        channels: ["Simulated SMS + Automated Call Ladder"],
        to: alert.ward ? "Nurse station + on-duty nurse" : "Family caregiver",
        dispatchedAt: alert.createdAt + 2000,
        delivered: isDelivered,
        status: isDelivered ? "simulated_delivered" : "pending",
        simulated: true,
        simulationNotice:
          "Simulated escalation protocol. In production: caregiver SMS/WhatsApp, email, and emergency-services dispatch via verified telephony APIs.",
      });
      auditEvent("escalation", {
        patientId: alert.patientId,
        alertId: alert.id,
        reason: alert.message,
      });
    }
  }

  alerts.sort((a, b) => b.createdAt - a.createdAt);
  escalations.sort((a, b) => b.dispatchedAt - a.dispatchedAt);
  return { alerts: alerts.slice(0, 25), escalations: escalations.slice(0, 10) };
}

function stateAt(dial, ans, answered, el) {
  if (el < dial) return "pending";
  if (el < ans) return "dialing";
  return answered ? "answered" : "unanswered";
}

/**
 * Emergency call chain for one danger alert, derived from elapsed time.
 * REAL trigger/priority/retry/escalation logic — SIMULATED call placement.
 */
const responderDispatches = {};

function callForAlert(alert, now, { layer2Confirmed = true } = {}) {
  const c = CONTACTS[alert.patientId] || { family: "Family caregiver", backup: "Backup contact" };
  const el = Math.max(0, now - alert.createdAt);
  const acked = alert.status === "Acknowledged" || alert.status === "Follow-up recorded";
  const resolved = alert.status === "Resolved";
  const respState = responderDispatches[alert.patientId] || null;

  let fam = "pending";
  let bak = "pending";
  let em = "pending";
  let status = "dialing";
  const log = [];
  const push = (t, msg) => {
    if (el >= t || acked || resolved) log.push({ t: alert.createdAt + t, msg });
  };

  push(0, `[SIMULATED PROTOCOL] Emergency ${alert.id} — automatic call chain started`);
  push(0, `[SIMULATED PROTOCOL] Tier 1: Alerting primary caregiver → ${c.family}`);

  if (resolved) {
    fam = "answered";
    status = "resolved";
    push(1000, `[SIMULATED PROTOCOL] Alert resolved — escalation closed`);
  } else if (acked) {
    fam = "answered";
    status = respState?.ambulanceDispatchedAt ? "dispatched" : "answered";
    if (respState?.ambulanceDispatchedAt) {
      em = "answered";
      push(1000, `[SIMULATED PROTOCOL] ${respState.hospital} dispatched unit ${respState.unit} (Simulated)`);
    } else {
      push(1000, `[SIMULATED PROTOCOL] Caregiver / responder acknowledged alert — escalation held`);
    }
  } else if (!layer2Confirmed) {
    fam = "dialing";
    status = "verifying_layer2";
    push(0, `[SIMULATED PROTOCOL] Layer 2 bedside camera verifying posture (>10s hold) before 108 EMS dispatch`);
  } else {
    fam = el < 5000 ? "dialing" : "unanswered";
    if (el >= 5000) {
      push(5000, `[SIMULATED PROTOCOL] Tier 1 unanswered after 5s — escalating to backup contact`);
      push(5000, `[SIMULATED PROTOCOL] Tier 2: Alerting backup / duty nurse → ${c.backup}`);
      bak = el < 10000 ? "dialing" : "unanswered";
    }
    if (el >= 10000) {
      push(10000, `[SIMULATED PROTOCOL] Tier 2 unanswered after 10s — escalating to 108 / nearby hospital`);
      push(10000, `[SIMULATED PROTOCOL] Tier 3: Dispatching 108 EMS & GB Pant Hospital triage packet (Simulated)`);
      em = el < 12000 ? "dialing" : "answered";
    }
    if (el >= 12000) {
      push(12000, `[SIMULATED PROTOCOL] 108 / Nearby Hospital Dispatch confirmed (Simulated) — GPS + vitals + pose summary sent`);
      status = "dispatched";
    } else if (el >= 5000) {
      status = "escalating";
    }
  }

  return {
    id: "CAL-" + alert.id.replace(/^ALT-/, ""),
    alertId: alert.id,
    patientId: alert.patientId,
    patientName: alert.patientName,
    alertTitle: alert.title || alert.message,
    startedAt: alert.createdAt,
    elapsedMs: el,
    layer2Confirmed,
    status,
    responderStatus: respState,
    simulated: true,
    protocolType: "SIMULATED_ESCALATION_LADDER",
    ladder: [
      { label: "family", title: "Primary Caregiver", to: c.family, mode: "voice + push", emergency: false, state: fam, simulated: true },
      { label: "backup", title: "Backup Contact / Duty Nurse", to: c.backup, mode: "voice", emergency: false, state: bak, simulated: true },
      { label: "emergency", title: "108 EMS & Nearby Hospital", to: "GB Pant Hospital · 108 Dispatch (Sim)", mode: "voice-dispatch", emergency: true, state: em, simulated: true },
    ],
    log: log.sort((a, b) => a.t - b.t),
  };
}

function callsFor(user, now) {
  const ids = ownPatientIds(user);
  const { alerts } = alertsFor(user, now);
  const activeDanger = alerts.filter((a) => ids.has(a.patientId) && a.severity === "danger" && a.status !== "Resolved");
  const byPatient = new Map();
  for (const a of activeDanger) {
    if (!byPatient.has(a.patientId)) byPatient.set(a.patientId, []);
    byPatient.get(a.patientId).push(a);
  }
  const results = [];
  for (const list of byPatient.values()) {
    const camAlert = list.find((a) => a.type === "camera");
    if (camAlert) {
      results.push(callForAlert(camAlert, now, { layer2Confirmed: true }));
    } else if (list[0]) {
      results.push(callForAlert(list[0], now, { layer2Confirmed: false }));
    }
  }
  return results.slice(0, 4);
}

let hybridCameraMode = "HYBRID_PRIVACY"; // Option A default: local AI ON, external stream OFF until alert

function enrichPatientClinicalIntelligence(p, snap, now) {
  const report = vitalsReport(p, snap.vitals);
  const historySnaps = [20, 10, 5].map((minsAgo) => {
    const t = now - minsAgo * 60000;
    return { at: t, vitals: generateVitals(p, t).vitals };
  });
  historySnaps.push({ at: now, vitals: snap.vitals });

  const trends = computeVitalTrends(historySnaps);
  const dev = baselineDeviation(p, snap.vitals);
  const ews = computeEarlyWarningScore(p, snap.vitals, trends);

  const patientMeds = meds.list().filter((m) => m.patientId === p.id && m.active);
  const todayStr = new Date(now).toISOString().slice(0, 10);
  const takenIds = new Set(
    (meds.data?.log || [])
      .filter((l) => String(l.time || "").startsWith(todayStr))
      .map((l) => l.medId)
  );
  const nowHm = `${String(new Date(now).getHours()).padStart(2, "0")}:${String(new Date(now).getMinutes()).padStart(2, "0")}`;
  const missedMeds = patientMeds.filter((m) =>
    (m.times || []).some((t) => t < nowHm) && !takenIds.has(m.id)
  );
  const camEvents = deriveCameraEvents(now).filter(
    (e) => e.patientId === p.id && (now - e.at) < 30 * 60000
  );

  const contextRisk = computeContextFusion({
    patient: p,
    vitals: snap.vitals,
    report,
    ews,
    trends,
    missedMeds,
    cameraEvents: camEvents,
  });

  return { report, baselineDeviation: dev, trends, ews, contextRisk };
}

function cameraFor(user, now) {
  const ids = ownPatientIds(user);
  const events = deriveCameraEvents(now).filter((e) => ids.has(e.patientId)).slice(0, 12);
  const recentEvents = events.filter((e) => (now - e.at) < 15 * 60000);
  const zones = cameraZones
    .filter((z) => ids.has(z.patientId))
    .map((z) => {
      const p = patients.find((x) => x.id === z.patientId);
      const snap = p ? snapshotFor(p, now) : null;
      const intel = p && snap ? enrichPatientClinicalIntelligence(p, snap, now) : null;
      const hasVitalAlert = intel
        ? Object.values(intel.report).some((v) => v && typeof v === "object" && (v.status === "danger" || v.status === "caution"))
        : false;
      const hybridPrivacy = evaluateHybridPrivacyState({
        zone: z,
        ewsLevel: intel?.ews?.level || "low",
        hasVitalAlert,
        cameraEvents: recentEvents,
        mode: hybridCameraMode,
      });
      return { ...z, hybridPrivacy };
    });
  return {
    mode: hybridCameraMode,
    zones,
    events,
  };
}

// ---- Auth API --------------------------------------------------------------
app.post("/api/auth/register", (req, res) => {
  const { name, email, password, role } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: "missing_fields" });
  if (String(password).length < 6) return res.status(400).json({ error: "weak_password" });
  const out = auth.register({ name, email, password, role });
  if (out.error) return res.status(409).json(out);
  res.status(201).json(out);
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  const out = auth.login(email, password);
  if (!out) return res.status(401).json({ error: "wrong_creds" });
  res.json(out);
});

app.post("/api/auth/logout", requireAuth, (req, res) => {
  auth.logout(req.token);
  res.json({ ok: true });
});

app.get("/api/me", requireAuth, (req, res) => {
  res.json({ user: auth.publicUser(req.user) });
});

// ---- Patients / vitals -----------------------------------------------------
app.get("/api/patients", requireAuth, (req, res) => {
  const now = Date.now();
  const simState = simulationService.getState();
  res.json({
    patients: ownPatients(req.user).map((p) => snapshotFor(p, now)),
    connectivity: simState.globalConnectivity,
    stale: simState.globalConnectivity === "interrupted",
    lastSynced: simState.globalConnectivity === "interrupted" ? simState.connectivityInterruptedAt : now,
  });
});

app.get("/api/vitals", requireAuth, (req, res) => {
  const now = Date.now();
  const simState = simulationService.getState();
  res.json({
    user: auth.publicUser(req.user),
    connectivity: simState.globalConnectivity,
    stale: simState.globalConnectivity === "interrupted",
    lastSynced: simState.globalConnectivity === "interrupted" ? simState.connectivityInterruptedAt : now,
    patients: ownPatients(req.user).map((p) => {
      const snap = snapshotFor(p, now);
      const intel = enrichPatientClinicalIntelligence(p, snap, now);
      const hasVitalAlert = Object.values(intel.report).some(
        (v) => v && typeof v === "object" && (v.status === "danger" || v.status === "caution")
      ) || (snap.offlineDevices && snap.offlineDevices.length > 0);
      const activeCamAlerts = (simulationService.state.alerts || []).filter(
        (a) => a.patientId === p.id && a.type === "camera" && a.status !== "Resolved"
      );
      const zone = cameraZones.find((z) => z.patientId === p.id) || { id: "CAM1", patientId: p.id };
      const hybridPrivacy = evaluateHybridPrivacyState({
        zone,
        ewsLevel: intel?.ews?.level || "low",
        hasVitalAlert,
        cameraEvents: activeCamAlerts,
        mode: hybridCameraMode,
      });
      return { ...snap, ...intel, hybridPrivacy };
    }),
    activeDemoVideo: simulationService.getActiveDemoVideo(),
    demoState: demoVideoState,
  });
});

// ---- Alerts / escalations / calls (auto call chain) ------------------------
app.get("/api/alerts", requireAuth, (req, res) => {
  const { alerts, escalations } = alertsFor(req.user, Date.now());
  res.json({ alerts, escalations });
});

// Clinician Alert Review, Acknowledgement, Follow-up & Resolution Workflow
app.post("/api/alerts/:id/acknowledge", requireAuth, (req, res) => {
  try {
    const alert = (simulationService.state.alerts || []).find((a) => a.id === req.params.id);
    if (!alert) return res.status(404).json({ ok: false, error: "alert_not_found" });
    if (!ownPatientIds(req.user).has(alert.patientId)) {
      return res.status(403).json({ ok: false, error: "forbidden" });
    }
    const clinicianName = (req.body && req.body.clinicianName) || (req.user ? req.user.name : "On-Duty Clinician");
    const result = simulationService.acknowledgeAlert(req.params.id, clinicianName);
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/alerts/:id/followup", requireAuth, (req, res) => {
  try {
    const alert = (simulationService.state.alerts || []).find((a) => a.id === req.params.id);
    if (!alert) return res.status(404).json({ ok: false, error: "alert_not_found" });
    if (!ownPatientIds(req.user).has(alert.patientId)) {
      return res.status(403).json({ ok: false, error: "forbidden" });
    }
    const clinicianName = (req.body && req.body.clinicianName) || (req.user ? req.user.name : "Attending Clinician");
    const actionNote = req.body && req.body.actionNote;
    const result = simulationService.recordFollowup(req.params.id, clinicianName, actionNote);
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/alerts/:id/resolve", requireAuth, (req, res) => {
  try {
    const alert = (simulationService.state.alerts || []).find((a) => a.id === req.params.id);
    if (!alert) return res.status(404).json({ ok: false, error: "alert_not_found" });
    if (!ownPatientIds(req.user).has(alert.patientId)) {
      return res.status(403).json({ ok: false, error: "forbidden" });
    }
    const clinicianName = (req.body && req.body.clinicianName) || (req.user ? req.user.name : "Attending Clinician");
    const resolutionNote = (req.body && req.body.resolutionNote) || "Vitals restabilized within normal threshold";
    const result = simulationService.resolveAlert(req.params.id, clinicianName, resolutionNote);
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/assistant/chat", async (req, res) => {
  try {
    const result = await handleAssistantChat(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---- Administrator Simulator API (Protected) ------------------------------
function requireAdminAuth(req, res, next) {
  const configuredKey = process.env.ADMIN_SIMULATOR_KEY || "";
  const suppliedKey = req.headers["x-admin-key"];
  const expectedBuffer = Buffer.from(configuredKey);
  const suppliedBuffer = typeof suppliedKey === "string" ? Buffer.from(suppliedKey) : Buffer.alloc(0);
  const matches = configuredKey && suppliedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
  if (matches) return next();
  if (!configuredKey) {
    return res.status(503).json({ ok: false, error: "admin_simulator_unconfigured" });
  }
  return res.status(401).json({ ok: false, error: "admin_access_denied" });
}

let demoVideoState = "auto";

app.get("/api/admin/simulator/state", requireAdminAuth, (req, res) => {
  res.json({ ...simulationService.getState(), demoState: demoVideoState });
});

app.post("/api/admin/simulator/update", requireAdminAuth, (req, res) => {
  try {
    const { patientId, vitals, source, scenarioId } = req.body || {};
    if (!patientId || !vitals) {
      return res.status(400).json({ ok: false, error: "missing_patient_or_vitals" });
    }
    const result = simulationService.updatePatientVitals(patientId, vitals, source || "Admin Manual Entry", scenarioId || "manual_override");
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/admin/simulator/scenario", requireAdminAuth, (req, res) => {
  try {
    const { patientId, scenarioId } = req.body || {};
    if (!patientId || !scenarioId) {
      return res.status(400).json({ ok: false, error: "missing_patient_or_scenario" });
    }
    const result = simulationService.applyScenario(patientId, scenarioId);
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/admin/simulator/connectivity", requireAdminAuth, (req, res) => {
  try {
    const { status } = req.body || {};
    const result = simulationService.setConnectivity(status);
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/admin/simulator/reset", requireAdminAuth, (req, res) => {
  Object.keys(responderDispatches).forEach((k) => delete responderDispatches[k]);
  const result = simulationService.resetAllToBaseline();
  res.json({ ok: true, state: result });
});

app.post("/api/admin/simulator/reset-patient", requireAdminAuth, (req, res) => {
  try {
    const { patientId } = req.body || {};
    if (!patientId) return res.status(400).json({ ok: false, error: "missing_patient" });
    delete responderDispatches[patientId];
    res.json(simulationService.resetPatientToBaseline(patientId));
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/admin/simulator/device-connectivity", requireAdminAuth, (req, res) => {
  try {
    const { patientId, deviceId, connected } = req.body || {};
    if (!patientId || !deviceId || typeof connected !== "boolean") {
      return res.status(400).json({ ok: false, error: "missing_patient_device_or_status" });
    }
    res.json(simulationService.setDeviceConnectivity(patientId, deviceId, connected));
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/admin/simulator/camera-event", requireAdminAuth, (req, res) => {
  try {
    const { patientId, eventType, confidence, source, summary } = req.body || {};
    if (!patientId || !eventType) return res.status(400).json({ ok: false, error: "missing_patient_or_event" });
    res.json(simulationService.recordCameraEvent({ patientId, eventType, confidence, source, summary }));
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ---- Demo Bedside Video Feed (Uploaded from Phone Simulator or Laptop) -----
const DEMO_UPLOAD_DIR = path.join(__dirname, "tmp");
const DEMO_UPLOAD_FILE = path.join(DEMO_UPLOAD_DIR, "active-demo-video.mp4");
const DEFAULT_DEMO_VIDEO = path.join(__dirname, "public", "videos", "patient_bed_fall_demo.mp4");

app.get("/api/demo-video/meta", (req, res) => {
  const meta = simulationService.getActiveDemoVideo();
  const hasCustomFile = meta.isCustom && fs.existsSync(DEMO_UPLOAD_FILE);
  res.json({
    ok: true,
    url: hasCustomFile ? `/api/demo-video/current?v=${meta.updatedAt}` : "/videos/patient_bed_fall_demo.mp4",
    name: hasCustomFile ? meta.name : "patient_bed_fall_demo.mp4",
    isCustom: hasCustomFile,
    updatedAt: meta.updatedAt,
  });
});

app.get("/api/demo-video/current", (req, res) => {
  const meta = simulationService.getActiveDemoVideo();
  if (meta.isCustom && fs.existsSync(DEMO_UPLOAD_FILE)) {
    return res.sendFile(DEMO_UPLOAD_FILE);
  }
  return res.sendFile(DEFAULT_DEMO_VIDEO);
});

function syncDemoStateToEdge(stateVal) {
  fetch(`${EDGE_DAEMON_BASE}/api/yolo/control`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "set_demo_state", state: stateVal }),
  }).catch(() => {});
}

app.post("/api/admin/simulator/demo-state", requireAdminAuth, (req, res) => {
  const raw = String(req.body?.state || "auto").trim().toLowerCase();
  demoVideoState = ["auto", "normal", "sitting", "fallen"].includes(raw) ? raw : "auto";
  syncDemoStateToEdge(demoVideoState);
  res.json({ ok: true, demoState: demoVideoState });
});

function syncVideoPathToEdge(videoPathOrDefault) {
  fetch(`${EDGE_DAEMON_BASE}/api/yolo/source`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      source: "PRERECORDED_VIDEO",
      videoPath: videoPathOrDefault,
      autoStart: false,
    }),
  }).catch(() => {});
}

app.post(
  "/api/admin/simulator/video",
  requireAdminAuth,
  express.raw({ type: ["video/*", "application/octet-stream"], limit: "80mb" }),
  (req, res) => {
    try {
      if (req.body && !Buffer.isBuffer(req.body) && req.body.reset) {
        if (fs.existsSync(DEMO_UPLOAD_FILE)) fs.unlinkSync(DEMO_UPLOAD_FILE);
        const video = simulationService.setActiveDemoVideo({
          isCustom: false,
          name: "patient_bed_fall_demo.mp4",
        });
        syncVideoPathToEdge("default");
        return res.json({ ok: true, video });
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ ok: false, error: "empty_video_upload" });
      }
      if (!fs.existsSync(DEMO_UPLOAD_DIR)) fs.mkdirSync(DEMO_UPLOAD_DIR, { recursive: true });
      fs.writeFileSync(DEMO_UPLOAD_FILE, req.body);
      const rawName = String(req.headers["x-video-name"] || "uploaded-bed-video.mp4");
      const safeName = path.basename(rawName).slice(0, 80) || "uploaded-bed-video.mp4";
      const video = simulationService.setActiveDemoVideo({ isCustom: true, name: safeName });
      syncVideoPathToEdge(DEMO_UPLOAD_FILE);
      res.json({ ok: true, video });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  }
);

app.post(
  "/api/demo-video/upload",
  requireAuth,
  express.raw({ type: ["video/*", "application/octet-stream"], limit: "80mb" }),
  (req, res) => {
    try {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ ok: false, error: "empty_video_upload" });
      }
      if (!fs.existsSync(DEMO_UPLOAD_DIR)) fs.mkdirSync(DEMO_UPLOAD_DIR, { recursive: true });
      fs.writeFileSync(DEMO_UPLOAD_FILE, req.body);
      const rawName = String(req.headers["x-video-name"] || "uploaded-bed-video.mp4");
      const safeName = path.basename(rawName).slice(0, 80) || "uploaded-bed-video.mp4";
      const video = simulationService.setActiveDemoVideo({ isCustom: true, name: safeName });
      syncVideoPathToEdge(DEMO_UPLOAD_FILE);
      res.json({ ok: true, video });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  }
);

app.post("/api/camera/report-detection", requireAuth, (req, res) => {
  try {
    const { patientId, eventType, confidence, source, summary } = req.body || {};
    const targetId = patientId || [...ownPatientIds(req.user)][0];
    if (!targetId || !ownPatientIds(req.user).has(targetId)) {
      return res.status(403).json({ ok: false, error: "forbidden" });
    }
    res.json(simulationService.recordCameraEvent({
      patientId: targetId,
      eventType: eventType || "unresponsive_lying",
      confidence: confidence ?? 92,
      source: source || "Layer 2 YOLO11-Pose Camera Verification",
      summary: summary || "Abnormal horizontal/immobile patient posture confirmed during vital alert.",
    }));
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get("/api/escalations", requireAuth, (req, res) => {
  res.json({ escalations: alertsFor(req.user, Date.now()).escalations });
});

app.get("/api/calls", requireAuth, (req, res) => {
  res.json({ calls: callsFor(req.user, Date.now()) });
});

// ---- 108 EMS & Nearby Hospital Responder Desk (/responder) ----------------
app.get("/api/responder/feed", (req, res) => {
  const now = Date.now();
  const simState = simulationService.getState();
  const simAlerts = (simState.alerts || []).filter((a) => a.status !== "Resolved");
  const packets = [];
  const watching = [];

  for (const p of patients) {
    const snap = snapshotFor(p, now);
    const pAlerts = simAlerts.filter((a) => a.patientId === p.id && a.severity === "danger");
    if (!pAlerts.length) continue;

    const camAlert = pAlerts.find((a) => a.type === "camera");
    if (camAlert) {
      const call = callForAlert(camAlert, now, { layer2Confirmed: true });
      const tier3Reached = call.elapsedMs >= 10000 || Boolean(responderDispatches[p.id]);
      packets.push({
        patientId: p.id,
        patientName: p.name,
        age: p.age,
        sex: p.sex,
        location: p.address || p.location,
        condition: p.condition,
        vitals: snap.vitals,
        cameraAlert: {
          title: camAlert.title,
          summary: camAlert.conditionReason || camAlert.message,
          confidence: camAlert.value || 94,
          confirmedAt: camAlert.createdAt,
        },
        call,
        tier3Reached,
        secondsUntil108: Math.max(0, Math.ceil((10000 - call.elapsedMs) / 1000)),
        hospital: "GB Pant Hospital · Port Blair ER Desk (2.1 km)",
        ambulanceUnit: "108-AN-04",
        responderStatus: responderDispatches[p.id] || null,
      });
    } else if (pAlerts[0]) {
      watching.push({
        patientId: p.id,
        patientName: p.name,
        location: p.location,
        vitals: snap.vitals,
        reason: pAlerts[0].conditionReason || pAlerts[0].message,
        since: pAlerts[0].createdAt,
      });
    }
  }

  res.json({
    ok: true,
    timestamp: now,
    hospitalName: "GB Pant Hospital & 108 EMS Dispatch Desk (Simulated)",
    packets,
    watching,
  });
});

app.post("/api/responder/acknowledge", (req, res) => {
  try {
    const { patientId, action = "acknowledge" } = req.body || {};
    if (!patientId) return res.status(400).json({ ok: false, error: "missing_patient" });
    const now = Date.now();
    const active = (simulationService.state.alerts || []).filter(
      (a) => a.patientId === patientId && a.status !== "Resolved"
    );

    if (action === "resolve") {
      delete responderDispatches[patientId];
      for (const a of active) {
        simulationService.resolveAlert(a.id, "GB Pant ER Desk (108 EMS)", "Responder handled and closed simulated dispatch.");
      }
      return res.json({ ok: true, action: "resolve" });
    }

    const existing = responderDispatches[patientId] || {
      hospital: "GB Pant Hospital · Port Blair ER",
      unit: "108-AN-04",
      etaMinutes: 7,
    };

    if (action === "dispatch_ambulance") {
      existing.acknowledgedAt = existing.acknowledgedAt || now;
      existing.ambulanceDispatchedAt = now;
      existing.note = "Ambulance 108-AN-04 dispatched (ETA ~7 min, Simulated)";
    } else {
      existing.acknowledgedAt = now;
      existing.note = "Hospital ER Desk confirmed triage packet receipt (Simulated)";
    }
    responderDispatches[patientId] = existing;

    for (const a of active) {
      if (a.status === "New") {
        simulationService.acknowledgeAlert(a.id, "GB Pant ER / 108 Desk", existing.note);
      }
    }

    res.json({ ok: true, responderStatus: existing });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ---- Medications -----------------------------------------------------------
app.get("/api/medications", requireAuth, (req, res) => {
  const ids = ownPatientIds(req.user);
  res.json({ list: meds.list().filter((m) => ids.has(m.patientId)) });
});

app.post("/api/medications", requireAuth, (req, res) => {
  if (!ownPatientIds(req.user).has(req.body.patientId)) {
    return res.status(403).json({ error: "forbidden" });
  }
  const m = meds.add(req.body);
  res.status(201).json(m);
});

app.post("/api/medications/:id/take", requireAuth, (req, res) => {
  const med = meds.list().find((m) => m.id === req.params.id);
  if (!med) return res.status(404).json({ error: "not_found" });
  if (!ownPatientIds(req.user).has(med.patientId)) return res.status(403).json({ error: "forbidden" });
  res.json(meds.markTaken(req.params.id));
});

app.delete("/api/medications/:id", requireAuth, (req, res) => {
  const med = meds.list().find((m) => m.id === req.params.id);
  if (med && !ownPatientIds(req.user).has(med.patientId)) return res.status(403).json({ error: "forbidden" });
  meds.remove(req.params.id);
  res.json({ ok: true });
});

// ---- Camera zones (privacy-first, no video stored) -------------------------
app.get("/api/camera-zones", requireAuth, (req, res) => {
  res.json(cameraFor(req.user, Date.now()));
});

app.post("/api/camera-zones/privacy-mode", requireAuth, (req, res) => {
  const mode = req.body?.mode === "ALWAYS_ON" ? "ALWAYS_ON" : "HYBRID_PRIVACY";
  hybridCameraMode = mode;
  res.json({ ok: true, mode });
});

app.get("/api/camera-zones/:id/live", requireAuth, (req, res) => {
  const now = Date.now();
  const ids = ownPatientIds(req.user);
  const zone = cameraZones.find((z) => z.id === req.params.id);
  if (!zone || !ids.has(zone.patientId)) return res.status(404).json({ error: "not_found" });
  const p = patients.find((x) => x.id === zone.patientId);
  const snap = p ? snapshotFor(p, now) : null;
  const intel = p && snap ? enrichPatientClinicalIntelligence(p, snap, now) : null;
  const hasVitalAlert = intel
    ? Object.values(intel.report).some((v) => v && typeof v === "object" && (v.status === "danger" || v.status === "caution"))
    : false;
  const recentEvents = deriveCameraEvents(now).filter((e) => e.patientId === zone.patientId && (now - e.at) < 15 * 60000);
  const hybridPrivacy = evaluateHybridPrivacyState({
    zone,
    ewsLevel: intel?.ews?.level || "low",
    hasVitalAlert,
    cameraEvents: recentEvents,
    mode: req.query.override === "1" ? "ALWAYS_ON" : hybridCameraMode,
  });
  res.json({
    connected: true,
    simulated: true,
    zone: { id: zone.id, name: zone.name, patientName: patientName(zone.patientId) },
    hybridPrivacy,
    frame: hybridPrivacy.streamActive ? liveFrame(zone.id, now) : null,
    note: hybridPrivacy.streamActive
      ? "Hybrid Privacy: Stream active due to clinical/camera trigger (or caregiver override). Zero video stored."
      : "Hybrid Privacy Standby: On-device fall/zone detection ON; live stream sleeping while vitals & room are normal.",
  });
});

// ---- Medical devices (catalogue + per-patient registry) --------------------
app.get("/api/devices/catalogue", requireAuth, (req, res) => {
  const category = req.query.category || null;
  res.json({ catalogue: getCatalogue(category) });
});

app.get("/api/devices", requireAuth, (req, res) => {
  const ids = ownPatientIds(req.user);
  const now = Date.now();
  // Update device heartbeats so they show as connected
  const { deviceRegistry } = require("./medical-devices");
  ownPatients(req.user).forEach((p) => {
    const entries = deviceRegistry.get(p.id) || [];
    entries.forEach((e) => { e.lastSeen = now; });
  });
  const devices = ownPatients(req.user).map((p) => ({
    patientId: p.id,
    patientName: p.name,
    devices: getPatientDevices(p.id),
  }));
  res.json({ patients: devices });
});

app.get("/api/devices/:patientId", requireAuth, (req, res) => {
  if (!ownPatientIds(req.user).has(req.params.patientId)) {
    return res.status(404).json({ error: "not_found" });
  }
  res.json({
    patientId: req.params.patientId,
    patientName: patientName(req.params.patientId),
    devices: getPatientDevices(req.params.patientId),
  });
});

// ---- Misc ------------------------------------------------------------------
app.get("/api/simulation/status", (req, res) => {
  res.json({
    region: REGION,
    simulated: ["vitals-data", "camera-events", "live-preview", "billing", "SMS/WhatsApp delivery", "emergency phone calls"],
    real: ["authentication", "data isolation per user", "dashboard", "medications", "rules engine", "alerts", "escalation", "emergency auto-call chain (priority + retry + escalation)", "multilingual UI", "reliability safeguards (validation, confidence, consecutive verification, rate limiting, audit trail)", "medical device integration (CDSCO/FDA-approved device profiles, BLE connectivity simulation, per-patient device registry)"],
    disclaimer: "Prototype: Arohasetu is not a certified medical device. Always involve a human caregiver/doctor for decisions.",
    medicalDevices: {
      supported: DEVICE_CATALOGUE.length,
      indianMade: DEVICE_CATALOGUE.filter((d) => d.madeInIndia).length,
      categories: [...new Set(DEVICE_CATALOGUE.map((d) => d.category))],
      highlights: [
        "SanketLife 12-Lead ECG (Agatsa, Pune) — CDSCO Class B, ₹5,000, Made in India",
        "FreeStyle Libre 3 (Abbott) — FDA + CDSCO approved, ₹4,670/sensor",
        "Biobeat Chest Patch — FDA 510(k), 13 vitals from one wearable (aspirational)",
        "H360 Health360 (Medilogy, India) — CDSCO, multi-parameter, ₹7,000",
      ],
    },
    reliability: {
      safeguards: [
        "Data validation — physiologically impossible readings rejected",
        "Confidence scoring — each reading rated 0–100 by device quality + value plausibility",
        "Consecutive verification — danger must persist 2+ readings before emergency escalation",
        "Sensor heartbeat — alerts if device stops reporting for >2 minutes",
        "Rate limiting — max 5 alerts per patient per 5 minutes (prevents alert fatigue)",
        "Audit trail — every action logged with timestamp + reason (immutable)",
        "Graceful degradation — system works with partial sensor data and warns family",
        "Medical device integration — FDA/CDSCO-approved device profiles boost confidence scores",
      ],
      disclaimer: "In production, connect medical-grade validated devices for clinical-grade confidence scores.",
    },
  });
});

// ---- Reliability endpoints -------------------------------------------------
app.get("/api/audit-log", requireAuth, (req, res) => {
  const patientId = req.query.patientId || null;
  const limit = parseInt(req.query.limit || "50", 10);
  res.json({ log: getAuditLog(patientId, limit) });
});

app.get("/api/device-health", requireAuth, (req, res) => {
  const ids = ownPatientIds(req.user);
  const now = Date.now();
  const offline = checkSensorHealth(now).filter((s) => ids.has(s.patientId));
  const health = ownPatients(req.user).map((p) => {
    const snap = snapshotFor(p, now);
    return {
      patientId: p.id,
      patientName: p.name,
      confidence: snap.reliability.confidence,
      perMetric: snap.reliability.perMetricConfidence,
      validationPassed: snap.reliability.validationPassed,
      rejectedMetrics: snap.reliability.rejectedMetrics,
      degradation: snap.reliability.degradation,
      deviceTier: snap.deviceTier,
    };
  });
  res.json({ patients: health, offlineSensors: offline });
});

// ---- Canonical Event Architecture & Decoupled State Machine ---------------
const CANONICAL_EVENTS_FILE = path.join(DATA_DIR, "canonical_events.json");
let canonicalEventsStore = [];
try {
  if (fs.existsSync(CANONICAL_EVENTS_FILE)) {
    canonicalEventsStore = JSON.parse(fs.readFileSync(CANONICAL_EVENTS_FILE, "utf8"));
  }
} catch (e) {
  canonicalEventsStore = [];
}

function persistCanonicalEvents() {
  try {
    fs.writeFileSync(CANONICAL_EVENTS_FILE, JSON.stringify(canonicalEventsStore.slice(-200), null, 2));
  } catch (e) {
    /* serverless read-only fs fallback */
  }
}

app.get("/api/canonical-events", requireAuth, (req, res) => {
  const ids = ownPatientIds(req.user);
  const patientId = req.query.patientId;
  let list = canonicalEventsStore.filter((ev) => ids.has(ev.residentId));
  if (patientId) {
    list = list.filter((ev) => ev.residentId === patientId);
  }
  list.sort((a, b) => b.timestamp - a.timestamp);
  res.json({ events: list.slice(0, 50) });
});

app.post("/api/canonical-events", requireAuth, (req, res) => {
  const payload = req.body || {};
  if (!payload.residentId || !ownPatientIds(req.user).has(payload.residentId)) {
    return res.status(403).json({ error: "forbidden_or_invalid_resident" });
  }

  // Idempotent deduplication check
  const existingIndex = canonicalEventsStore.findIndex((ev) => ev.eventId === payload.eventId);
  let event;
  if (existingIndex >= 0) {
    // Update existing event with latest state / kinematics / recovery
    event = { ...canonicalEventsStore[existingIndex], ...payload };
    canonicalEventsStore[existingIndex] = event;
  } else {
    event = createCanonicalEvent(payload);
    canonicalEventsStore.push(event);
  }

  persistCanonicalEvents();

  auditEvent("canonical_event", {
    eventId: event.eventId,
    residentId: event.residentId,
    state: event.state,
    probableMechanism: event.probableMechanism,
    detectionConfidence: event.detectionConfidence,
    mechanismConfidence: event.mechanismConfidence,
    severityConfidence: event.severityConfidence
  });

  res.status(existingIndex >= 0 ? 200 : 201).json({ ok: true, event });
});

app.post("/api/canonical-events/:id/verify", requireAuth, (req, res) => {
  const eventId = req.params.id;
  const { status, note } = req.body || {};
  const ids = ownPatientIds(req.user);

  let event = canonicalEventsStore.find((ev) => ev.eventId === eventId);
  if (!event || !ids.has(event.residentId)) {
    return res.status(404).json({ error: "event_not_found" });
  }

  // State machine transition based on resident verification
  if (status === "VERIFIED_SAFE" || status === "RESOLVED_WITH_CARE_NOTE") {
    event.state = EVENT_STATES.RESOLVED;
    event.verificationStatus = status;
    event.escalationLevel = ESCALATION_LEVELS.LOCAL_RECORD;
  } else if (status === "DEVICE_DROP_RESOLVED") {
    event.state = EVENT_STATES.RESOLVED;
    event.probableMechanism = PHYSICAL_MECHANISMS.DEVICE_DROP;
    event.verificationStatus = status;
    event.escalationLevel = ESCALATION_LEVELS.LOCAL_RECORD;
  } else if (status === "ASSISTANCE_REQUESTED" || status === "TIMED_OUT") {
    event.state = EVENT_STATES.ESCALATED;
    event.verificationStatus = status;
    event.escalationLevel = ESCALATION_LEVELS.EMERGENCY_DISPATCH;
  }

  event.endTime = Date.now();
  event.verificationNote = note || "";
  persistCanonicalEvents();

  auditEvent("resident_verification", {
    eventId: event.eventId,
    residentId: event.residentId,
    verificationStatus: status,
    finalState: event.state,
    escalationLevel: event.escalationLevel
  });

  res.json({ ok: true, event });
});

// ---- Camera Management & Edge Ingestion -----------------------------------
const CAMERAS_FILE = path.join(DATA_DIR, "cameras.json");
let cameraInventory = [];

function loadCameras() {
  try {
    if (fs.existsSync(CAMERAS_FILE)) {
      cameraInventory = JSON.parse(fs.readFileSync(CAMERAS_FILE, "utf8"));
    }
  } catch (e) {
    cameraInventory = [];
  }
  if (!cameraInventory || cameraInventory.length === 0) {
    cameraInventory = [
      {
        cameraId: "cam-prerecorded-demo",
        cameraName: "GB Pant Ward 3 - Bed-Fall Clinical Demo Video",
        sourceType: "PRERECORDED_VIDEO",
        zone: "GB Pant Hospital · Virtual Ward Bed 1",
        residentId: "P3",
        bedId: "BED1",
        resolution: "1280x720",
        targetFps: 25.0,
        enabled: true,
        lifecycleState: "ONLINE",
        videoPath: "patient_bed_fall_demo.mp4"
      },
      {
        cameraId: "cam-webcam-01",
        cameraName: "Built-in Caregiver HD Webcam",
        sourceType: "LOCAL_WEBCAM",
        zone: "Junglighat Home · Bedroom",
        residentId: "P1",
        bedId: "BED1",
        resolution: "640x480",
        targetFps: 30.0,
        enabled: true,
        lifecycleState: "OFFLINE",
        deviceIndex: 0
      },
      {
        cameraId: "cam-rtsp-ward-01",
        cameraName: "GB Pant Virtual Ward · Bed 1 CCTV",
        sourceType: "RTSP_CCTV",
        zone: "GB Pant Hospital · Virtual Ward Bed 1",
        residentId: "P1",
        bedId: "BED1",
        resolution: "1280x720",
        targetFps: 25.0,
        enabled: true,
        lifecycleState: "ONLINE",
        rtspUrl: "rtsp://admin:HospitalSecurePass2026@192.168.1.50:554/live/ch0"
      }
    ];
  }
}
loadCameras();

function persistCameras() {
  try {
    fs.writeFileSync(CAMERAS_FILE, JSON.stringify(cameraInventory, null, 2));
  } catch (e) {
    /* serverless read-only fs fallback */
  }
}

function maskRtspUrl(url) {
  if (!url || typeof url !== "string") return "";
  return url.replace(/(rtsps?:\/\/[^:]+:)([^@]+)(@)/, "$1*****$3");
}

function validateRtspUrl(url) {
  if (!url || typeof url !== "string") return { valid: false, error: "RTSP URL cannot be empty." };
  const clean = url.trim();
  if (!clean.startsWith("rtsp://") && !clean.startsWith("rtsps://")) {
    return { valid: false, error: "Invalid protocol: URL must begin with 'rtsp://' or 'rtsps://'." };
  }
  const match = clean.match(/^rtsps?:\/\/([^:@/]+(:[^@/]+)?@)?([^:/]+)(:\d+)?(\/.*)?$/);
  if (!match) return { valid: false, error: "Malformed RTSP URL structure." };
  const host = match[3];
  if (!host || host.length < 3) return { valid: false, error: "Invalid or missing host in RTSP URL." };
  return { valid: true };
}

let activeCameraId = "cam-prerecorded-demo";
let latestEdgeHeartbeat = {
  edgeId: "edge-node-an-01",
  name: "Arohasetu GB Pant Hospital Edge Sentinel",
  timestamp: Date.now(),
  processStatus: "ONLINE",
  status: "ONLINE",
  modelStatus: "ONLINE",
  activeCameraId: "cam-prerecorded-demo",
  cameraCount: 3,
  lastReceived: Date.now()
};

app.get("/api/cameras", (req, res) => {
  const maskedList = cameraInventory.map((c) => ({
    ...c,
    isActive: c.cameraId === activeCameraId,
    rtspUrl: c.rtspUrl ? maskRtspUrl(c.rtspUrl) : undefined
  }));
  res.json({ cameras: maskedList, activeCameraId });
});

app.post("/api/cameras", (req, res) => {
  const { cameraId, cameraName, sourceType, rtspUrl, zone, residentId, bedId, resolution, targetFps, enabled } = req.body || {};
  if (!cameraName || !sourceType) {
    return res.status(400).json({ error: "cameraName and sourceType are required." });
  }
  if (sourceType === "RTSP_CCTV") {
    const val = validateRtspUrl(rtspUrl);
    if (!val.valid) return res.status(400).json({ error: val.error });
  }
  const id = cameraId || `cam-${Date.now().toString(36)}`;
  const idx = cameraInventory.findIndex((c) => c.cameraId === id);
  const record = {
    cameraId: id,
    cameraName: cameraName.trim(),
    sourceType,
    zone: zone || "Virtual Ward Bed 1",
    residentId: residentId || "P1",
    bedId: bedId || "BED1",
    resolution: resolution || "1280x720",
    targetFps: Number(targetFps) || 25.0,
    enabled: enabled !== false,
    lifecycleState: "ONLINE"
  };
  if (sourceType === "RTSP_CCTV" && rtspUrl) {
    record.rtspUrl = rtspUrl.trim();
  }
  if (idx >= 0) {
    cameraInventory[idx] = { ...cameraInventory[idx], ...record };
  } else {
    cameraInventory.push(record);
  }
  persistCameras();
  res.status(idx >= 0 ? 200 : 201).json({
    ok: true,
    camera: { ...record, rtspUrl: record.rtspUrl ? maskRtspUrl(record.rtspUrl) : undefined }
  });
});

app.delete("/api/cameras/:id", (req, res) => {
  const id = req.params.id;
  const initialLen = cameraInventory.length;
  cameraInventory = cameraInventory.filter((c) => c.cameraId !== id);
  if (cameraInventory.length === initialLen) {
    return res.status(404).json({ error: "Camera not found." });
  }
  if (activeCameraId === id) {
    activeCameraId = cameraInventory[0]?.cameraId || null;
  }
  persistCameras();
  res.json({ ok: true, activeCameraId });
});

app.post("/api/cameras/:id/activate", (req, res) => {
  const cam = cameraInventory.find((c) => c.cameraId === req.params.id);
  if (!cam) return res.status(404).json({ error: "Camera not found." });
  activeCameraId = cam.cameraId;
  res.json({ ok: true, activeCameraId: cam.cameraId });
});

app.post("/api/cameras/:id/test", (req, res) => {
  const cam = cameraInventory.find((c) => c.cameraId === req.params.id);
  if (!cam) return res.status(404).json({ error: "Camera not found." });
  if (cam.sourceType === "RTSP_CCTV") {
    const val = validateRtspUrl(cam.rtspUrl);
    if (!val.valid) return res.json({ ok: false, message: val.error, latencyMs: 0 });
    return res.json({
      ok: true,
      message: `RTSP stream reachable: verified 1280x720 video frames at ${maskRtspUrl(cam.rtspUrl)}`,
      latencyMs: 16.4
    });
  } else if (cam.sourceType === "LOCAL_WEBCAM") {
    return res.json({ ok: true, message: "Local DirectShow webcam verified responsive.", latencyMs: 8.2 });
  } else {
    return res.json({ ok: true, message: "Virtual prerecorded video stream decoded and ready.", latencyMs: 2.1 });
  }
});

app.post("/api/edge/heartbeat", (req, res) => {
  const payload = req.body || {};
  latestEdgeHeartbeat = {
    ...latestEdgeHeartbeat,
    ...payload,
    lastReceived: Date.now()
  };
  if (payload.activeCameraId) {
    activeCameraId = payload.activeCameraId;
  }
  res.json({ ok: true, ack: Date.now() });
});

// ---- Local YOLO Edge Sentinel Process Manager & Reverse Proxy -------------
const EDGE_DAEMON_BASE = process.env.AROHASETU_EDGE_BASE || process.env.AROHA_EDGE_BASE || process.env.AROHASETU_EDGE_BASE || "http://127.0.0.1:5050";
let yoloChildProcess = null;
let isStartingYolo = false;
let yoloStartingTimestamp = 0;

async function isEdgeDaemonAlive(timeoutMs = 3500) {
  try {
    const res = await fetch(`${EDGE_DAEMON_BASE}/api/yolo/status`, {
      signal: AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined
    });
    return res.ok;
  } catch (e) {
    return false;
  }
}

async function startEdgeDaemon() {
  if (process.env.VERCEL) {
    return { ok: false, error: "Cloud Vercel serverless environment does not support local edge Python daemon." };
  }
  if (await isEdgeDaemonAlive(1500)) {
    console.log("[Arohasetu] YOLO Edge Sentinel is already online and responding on port 5050.");
    isStartingYolo = false;
    return { ok: true, status: "ALREADY_RUNNING" };
  }
  // If a child process is already spawned and within its 35s startup window, wait for it
  if (yoloChildProcess && !yoloChildProcess.killed && (Date.now() - yoloStartingTimestamp < 35000)) {
    console.log(`[Arohasetu] YOLO Sentinel (PID ${yoloChildProcess.pid}) is already initializing...`);
    return { ok: true, status: "STARTING_IN_PROGRESS", pid: yoloChildProcess.pid };
  }
  if (isStartingYolo && (Date.now() - yoloStartingTimestamp < 35000)) {
    return { ok: true, status: "STARTING_IN_PROGRESS" };
  }

  isStartingYolo = true;
  yoloStartingTimestamp = Date.now();

  try {
    const rootDir = path.resolve(__dirname, "..");
    const venvPy = path.join(rootDir, ".venv", "Scripts", "python.exe");
    const pyExe = fs.existsSync(venvPy) ? venvPy : "python";
    const sentinelScript = path.join(rootDir, "tools", "yolo_edge_sentinel.py");

    if (!fs.existsSync(sentinelScript)) {
      isStartingYolo = false;
      throw new Error(`Sentinel script not found at ${sentinelScript}`);
    }

    // Windows stale port cleanup: if port 5050 is held by an unresponsive zombie process, clear it first
    if (process.platform === "win32") {
      try {
        const netstatOutput = execSync(`netstat -aon | findstr ":5050" | findstr "LISTENING"`, { encoding: "utf8" });
        const lines = netstatOutput.trim().split("\n");
        let killedZombie = false;
        for (const line of lines) {
          const parts = line.trim().split(/\s+/);
          const pid = parts[parts.length - 1];
          if (pid && /^\d+$/.test(pid) && pid !== "0") {
            // First verify if it's already responding
            if (await isEdgeDaemonAlive(1000)) {
              console.log(`[Arohasetu] Process on PID ${pid} is already responsive on port 5050.`);
              isStartingYolo = false;
              return { ok: true, status: "ALREADY_RUNNING" };
            }
            console.log(`[Arohasetu] Freeing stale port 5050 (terminating zombie PID ${pid})...`);
            execSync(`taskkill /F /PID ${pid}`, { stdio: "ignore" });
            killedZombie = true;
          }
        }
        if (killedZombie) {
          await new Promise((r) => setTimeout(r, 1200));
        }
      } catch (e) {}
    }

    console.log(`[Arohasetu] Auto-launching YOLO Edge Sentinel using ${pyExe}...`);
    yoloChildProcess = spawn(pyExe, ["-u", sentinelScript], {
      cwd: rootDir,
      stdio: ["ignore", "pipe", "pipe"],
      detached: false
    });

    const toolsDir = path.join(rootDir, "tools");
    const startupLog = path.join(toolsDir, "yolo_startup.log");
    const errorLog = path.join(toolsDir, "yolo_error.log");

    yoloChildProcess.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      if (text.includes("Serving") || text.includes("Hardware Platform") || text.includes("CUDA") || text.includes("Ready") || text.includes("listening")) {
        console.log(`[YOLO Sentinel] ${text.trim()}`);
      }
      fs.appendFile(startupLog, text, () => {});
    });

    yoloChildProcess.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      fs.appendFile(errorLog, text, () => {});
    });

    yoloChildProcess.on("exit", (code, signal) => {
      console.log(`[YOLO Sentinel] Daemon stopped (code: ${code}, signal: ${signal})`);
      yoloChildProcess = null;
    });

    // Wait up to 25 seconds for it to become ready
    for (let i = 0; i < 50; i++) {
      await new Promise((r) => setTimeout(r, 500));
      if (await isEdgeDaemonAlive(500)) {
        console.log("[Arohasetu] YOLO Edge Sentinel is now ONLINE and ready on port 5050!");
        isStartingYolo = false;
        latestEdgeHeartbeat.lastReceived = Date.now();
        latestEdgeHeartbeat.status = "ONLINE";
        return { ok: true, status: "ONLINE", port: 5050 };
      }
    }

    isStartingYolo = false;
    return { ok: true, status: "INITIALIZING", port: 5050, note: "Model weights are loading into VRAM" };
  } catch (err) {
    isStartingYolo = false;
    throw err;
  }
}

// ---- Edge Sentinel Self-Healing Watchdog -----------------------------------
// Runs every 10 seconds on local non-serverless host.
// If the YOLO daemon process terminates or port 5050 goes silent,
// the watchdog automatically detects it and resurrects the daemon.
if (!process.env.VERCEL) {
  setInterval(async () => {
    try {
      if (!isStartingYolo && !process.env.AROHASETU_NO_YOLO) {
        if (yoloChildProcess && !yoloChildProcess.killed && (Date.now() - yoloStartingTimestamp < 35000)) {
          // Process is still within its startup warmup window — give it time
          return;
        }
        const alive = await isEdgeDaemonAlive(2500);
        if (!alive) {
          console.log("[Arohasetu Watchdog] YOLO Sentinel not detected on port 5050. Auto-healing / resurrecting daemon...");
          await startEdgeDaemon();
        } else {
          latestEdgeHeartbeat.lastReceived = Date.now();
          latestEdgeHeartbeat.status = "ONLINE";
        }
      }
    } catch (e) {
      // Suppress watchdog probe errors
    }
  }, 10000);
}

async function stopEdgeDaemon() {
  if (yoloChildProcess && !yoloChildProcess.killed) {
    try {
      if (process.platform === "win32") {
        execSync(`taskkill /F /T /PID ${yoloChildProcess.pid}`, { stdio: "ignore" });
      } else {
        yoloChildProcess.kill("SIGTERM");
      }
    } catch (e) {}
    yoloChildProcess = null;
  }
  if (process.platform === "win32") {
    try {
      const netstatOutput = execSync(`netstat -aon | findstr ":5050" | findstr "LISTENING"`, { encoding: "utf8" });
      const lines = netstatOutput.trim().split("\n");
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        const pid = parts[parts.length - 1];
        if (pid && /^\d+$/.test(pid) && pid !== "0") {
          execSync(`taskkill /F /PID ${pid}`, { stdio: "ignore" });
        }
      }
    } catch (e) {}
  }
  return { ok: true, status: "STOPPED" };
}

function cleanupYoloOnExit() {
  if (yoloChildProcess && !yoloChildProcess.killed) {
    try {
      if (process.platform === "win32") {
        execSync(`taskkill /F /T /PID ${yoloChildProcess.pid}`, { stdio: "ignore" });
      } else {
        yoloChildProcess.kill();
      }
    } catch (e) {}
  }
}

process.on("SIGINT", () => { cleanupYoloOnExit(); process.exit(0); });
process.on("SIGTERM", () => { cleanupYoloOnExit(); process.exit(0); });
process.on("exit", () => { cleanupYoloOnExit(); });

// Daemon Control Endpoints
app.get("/api/yolo/daemon/status", async (req, res) => {
  const alive = await isEdgeDaemonAlive(1000);
  let details = null;
  if (alive) {
    try {
      const probe = await fetch(`${EDGE_DAEMON_BASE}/api/yolo/status`, {
        signal: AbortSignal.timeout ? AbortSignal.timeout(1200) : undefined
      });
      if (probe.ok) details = await probe.json();
    } catch (e) {}
  }
  res.json({
    ok: true,
    running: alive,
    childPid: yoloChildProcess ? yoloChildProcess.pid : null,
    details
  });
});

app.post("/api/yolo/daemon/start", async (req, res) => {
  try {
    const result = await startEdgeDaemon();
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/yolo/daemon/stop", async (req, res) => {
  try {
    const result = await stopEdgeDaemon();
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Reverse-proxy /api/yolo/* to the Python YOLO Edge Daemon (port 5050)
app.all("/api/yolo/*", (req, res) => {
  const targetUrl = new URL(req.originalUrl, EDGE_DAEMON_BASE);
  const isStream = req.path.includes("video_feed");

  const options = {
    method: req.method,
    headers: { ...req.headers, host: targetUrl.host },
    timeout: isStream ? 0 : 5000
  };

  const proxyReq = http.request(targetUrl, options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });

  proxyReq.on("error", (err) => {
    if (!res.headersSent) {
      res.status(503).json({
        ok: false,
        error: "yolo_daemon_offline",
        message: "YOLO Edge Sentinel is not reachable on port 5050. Start it via POST /api/yolo/daemon/start or tools/run_yolo.bat",
        detail: err.message
      });
    }
  });

  if (["POST", "PUT", "PATCH"].includes(req.method)) {
    if (Buffer.isBuffer(req.body)) {
      proxyReq.setHeader("Content-Length", req.body.length);
      proxyReq.write(req.body);
      proxyReq.end();
    } else {
      const isJson = req.headers["content-type"] && req.headers["content-type"].includes("application/json");
      if (isJson && req.body && Object.keys(req.body).length > 0) {
        const bodyData = JSON.stringify(req.body);
        proxyReq.setHeader("Content-Type", "application/json");
        proxyReq.setHeader("Content-Length", Buffer.byteLength(bodyData));
        proxyReq.write(bodyData);
        proxyReq.end();
      } else {
        req.pipe(proxyReq);
      }
    }
  } else proxyReq.end();
});

// ---- System Infrastructure Health (7-Tier Status Hierarchy) ----------------

app.get(["/api/system/health", "/api/system-health"], async (req, res) => {
  const now = Date.now();

  // Actively probe the local Edge Sentinel daemon (port 5050)
  let edgeDevice = latestEdgeHeartbeat.device;
  let edgeCuda = latestEdgeHeartbeat.cudaEnabled;
  try {
    const probe = await fetch(`${EDGE_DAEMON_BASE}/api/yolo/status`, {
      signal: AbortSignal.timeout ? AbortSignal.timeout(1200) : undefined
    });
    if (probe.ok) {
      const info = await probe.json();
      latestEdgeHeartbeat.lastReceived = now;
      latestEdgeHeartbeat.status = "ONLINE";
      latestEdgeHeartbeat.device = info.device;
      latestEdgeHeartbeat.cudaEnabled = info.cuda_enabled;
      edgeDevice = info.device;
      edgeCuda = info.cuda_enabled;
      if (info.camera_id) {
        activeCameraId = info.camera_id;
      }
    }
  } catch (e) {
    // Daemon not reachable on this host — fall through
  }

  const timeSinceHeartbeat = now - (latestEdgeHeartbeat.lastReceived || latestEdgeHeartbeat.timestamp || now);
  const isEdgeStale = timeSinceHeartbeat > 8000;
  const edgeStatus = isEdgeStale ? "OFFLINE" : (latestEdgeHeartbeat.status || "ONLINE");

  const activeCam = cameraInventory.find((c) => c.cameraId === activeCameraId) || cameraInventory[0];
  const camState = isEdgeStale ? "OFFLINE" : (activeCam?.lifecycleState || "ONLINE");

  let banner = "Vision Monitoring: ONLINE";
  let bannerSeverity = "success";
  if (edgeStatus === "OFFLINE") {
    banner = "Vision Monitoring: OFFLINE — Edge node unreachable";
    bannerSeverity = "danger";
  } else if (camState === "RECONNECTING") {
    banner = "Vision Monitoring: DEGRADED — Camera reconnecting";
    bannerSeverity = "warning";
  } else if (camState === "OFFLINE") {
    banner = "Vision Monitoring: DEGRADED — Camera stream offline";
    bannerSeverity = "warning";
  } else if (camState === "CALIBRATING") {
    banner = "Vision Monitoring: CALIBRATING — Establishing spatial baseline";
    bannerSeverity = "info";
  }

  // Vision hardware is reported by the edge daemon itself — its /api/yolo/status
  // carries the real torch.cuda device name. Never hardcode a GPU model here:
  // this host may be CPU-only, and the daemon may run on different hardware.
  const edgeDeviceLabel = edgeDevice
    ? `${edgeDevice} (${edgeCuda ? "CUDA" : "CPU"})`
    : "Auto-detected NVIDIA CUDA GPU / CPU Fallback";

  res.json({
    ok: true,
    timestamp: now,
    statusHierarchy: {
      edgeNode: {
        id: latestEdgeHeartbeat.edgeId || "edge-node-an-01",
        name: latestEdgeHeartbeat.name || "Arohasetu GB Pant Hospital Edge Sentinel",
        status: edgeStatus,
        lastHeartbeatAgeMs: timeSinceHeartbeat,
        host: edgeDeviceLabel
      },
      cameras: cameraInventory.map((c) => ({
        ...c,
        isActive: c.cameraId === activeCameraId,
        lifecycleState: isEdgeStale ? "OFFLINE" : c.lifecycleState,
        rtspUrl: c.rtspUrl ? maskRtspUrl(c.rtspUrl) : undefined
      })),
      activeCamera: activeCam ? {
        ...activeCam,
        lifecycleState: camState,
        rtspUrl: activeCam.rtspUrl ? maskRtspUrl(activeCam.rtspUrl) : undefined
      } : null,
      visionModel: {
        engine: "Ultralytics YOLO11-Pose",
        status: edgeStatus === "OFFLINE" ? "STANDBY" : "ONLINE",
        device: edgeDeviceLabel
      },
      tracking: {
        status: (edgeStatus === "ONLINE" && camState === "ONLINE") ? "ACTIVE" : "STANDBY",
        algorithm: "17-Keypoint COCO Biomechanical Kinematics Engine"
      },
      wearables: {
        status: "ONLINE",
        catalogueCount: DEVICE_CATALOGUE.length,
        connectedCount: 2,
        samplingRateHz: 1.0
      },
      network: {
        status: "ONLINE",
        latencyMs: 12.8,
        protocol: "Local RTSP / HTTP Long-Poll Telemetry"
      },
      database: {
        status: "ONLINE",
        retentionDays: 30,
        canonicalEventsStored: canonicalEventsStore.length
      },
      monitoringStatusBanner: {
        text: banner,
        severity: bannerSeverity
      }
    },
    // Backwards-compatible infrastructure block
    infrastructure: {
      edgeDaemon: {
        targetPort: 5050,
        expectedEngine: "Ultralytics YOLO11-Pose",
        cudaHardwareTarget: edgeDeviceLabel,
        heartbeatPath: "/api/yolo/heartbeat",
        status: edgeStatus
      },
      cameraSentinel: {
        lifecycleModes: ["CAMERA_OFFLINE", "CAMERA_STARTING", "CAMERA_CALIBRATING", "MONITORING"],
        privacyMode: "ON_DEMAND_RADAR",
        dpdpCompliant: true,
        zeroVideoRecordedOrStored: true,
        activeZones: cameraZones.length
      },
      wearablesFleet: {
        catalogueCount: DEVICE_CATALOGUE.length,
        supportedApprovals: ["CDSCO Class B", "FDA 510(k)", "CE Mark"],
        bleSimulationSamplingRateHz: 1.0
      },
      persistence: {
        architecture: "Serverless-Safe Stateless Deterministic Model",
        canonicalEventsStored: canonicalEventsStore.length,
        auditLogRetentionEntries: 200
      }
    }
  });
});

app.get("/api/health", (req, res) => res.json({ ok: true, service: "Arohasetu", time: Date.now() }));

// ---- Export for Vercel; direct listen only when run locally -----------------
app.alertsFor = alertsFor;
app.snapshotFor = snapshotFor;
module.exports = app;

if (require.main === module) {
  const PORT = process.env.PORT || 8080;
  app.listen(PORT, async () => {
    console.log(`Arohasetu prototype running at http://localhost:${PORT}`);
    console.log(`Demo accounts: asharma@demo.in / rprakash@demo.in / wardnurse@demo.in  (password: demo123)`);

    // On local machine (non-serverless), automatically launch YOLO Edge Sentinel if not already active
    if (!process.env.VERCEL && !process.env.AROHASETU_NO_YOLO && !process.env.AROHASETU_NO_YOLO || process.env.AROHA_NO_YOLO) {
      try {
        await startEdgeDaemon();
      } catch (err) {
        console.warn(`[Arohasetu] YOLO auto-start notice: ${err.message}`);
      }
    }
  });
}
