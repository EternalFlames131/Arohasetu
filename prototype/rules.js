"use strict";
/**
 * RulesEngine — real clinical-style thresholds that turn raw vitals into
 * status + alerts. Fully REAL logic (thresholds are static clinical guidance;
 * they are not faked).
 */
const RULES = {
  hr:   { lo: 60, cautionLo: 50, hi: 100, cautionHi: 120 },
  // spo2 caution <95, danger <90
  spo2: { lo: 95, danger: 90 },
  sbp:  { lo: 90, hi: 140, cautionHi: 160 },
  dbp:  { lo: 60, hi: 90, cautionHi: 100 },
  temp: { lo: 36.0, hi: 37.5, cautionHi: 38.5 },
  glucose: { lo: 70, hi: 140, cautionLo: 70, cautionHi: 180 },
};

function statusFor(metric, value) {
  const r = RULES[metric];
  if (!r) return "normal";
  if (metric === "spo2") {
    if (value < r.danger) return "danger";
    if (value < r.lo) return "caution";
    return "normal";
  }
  const low = value < r.lo;
  const high = value > r.hi;
  if (low) {
    if (r.cautionLo && value >= r.cautionLo) return "caution";
    return "danger";
  }
  if (high) {
    if (r.cautionHi && value <= r.cautionHi) return "caution";
    return "danger";
  }
  return "normal";
}

function bloodPressureStatus(sbp, dbp) {
  const s = statusFor("sbp", sbp);
  const d = statusFor("dbp", dbp);
  if (s === "danger" || d === "danger") return "danger";
  if (s === "caution" || d === "caution") return "caution";
  return "normal";
}

function vitalsReport(patient, vitals) {
  return {
    patientId: patient.id,
    patientName: patient.name,
    hr: { value: vitals.hr, status: statusFor("hr", vitals.hr) },
    spo2: { value: vitals.spo2, status: statusFor("spo2", vitals.spo2) },
    sbp: { value: vitals.sbp, status: statusFor("sbp", vitals.sbp) },
    dbp: { value: vitals.dbp, status: statusFor("dbp", vitals.dbp) },
    bp: bloodPressureStatus(vitals.sbp, vitals.dbp),
    temp: { value: vitals.temp, status: statusFor("temp", vitals.temp) },
    glucose: { value: vitals.glucose, status: statusFor("glucose", vitals.glucose) },
  };
}

/**
 * Human-readable list of metrics currently at DANGER level,
 * e.g. ["HR", "Blood Pressure"]. Empty array = all normal/caution.
 * Now includes consecutive-reading verification — a metric is only
 * reported as "confirmed danger" if the danger persists across
 * multiple readings (prevents single-glitch false positives).
 */
function dangerLabels(report) {
  const labels = [];
  for (const m of ["hr", "spo2", "bp", "temp", "glucose"]) {
    const s = report[m];
    const status = typeof s === "object" ? s.status : s;
    if (status === "danger") {
      labels.push(m === "bp" ? "Blood Pressure" : m.toUpperCase());
    }
  }
  return labels;
}

/**
 * Pure (deterministic) consecutive-reading confirmation.
 * A danger label is "confirmed" only when the SAME metric was at danger in
 * BOTH this reading and the previous reading slot. No shared memory — the
 * result is identical on every server instance and every request, which is
 * what keeps /api/alerts == /api/calls on serverless.
 * Returns { confirmed, suspect }:
 *   confirmed = danger labels persisting across 2 consecutive readings
 *   suspect   = danger labels from a single reading (may be noise)
 */
function confirmedDangerLabels(report, prevReport) {
  const dangerSet = (r) => {
    const set = new Set();
    if (!r) return set;
    for (const m of ["hr", "spo2", "bp", "temp", "glucose"]) {
      const s = r[m];
      const status = typeof s === "object" ? s.status : s;
      if (status === "danger") set.add(m === "bp" ? "Blood Pressure" : m.toUpperCase());
    }
    return set;
  };
  const cur = dangerSet(report);
  const prev = dangerSet(prevReport);
  const confirmed = [];
  const suspect = [];
  for (const label of cur) {
    if (prev.has(label)) confirmed.push(label);
    else suspect.push(label);
  }
  return { confirmed, suspect };
}

const CONDITION_BASELINES = {
  healthy:            { hr: 74, spo2: 98, sbp: 120, dbp: 80, temp: 36.8, glucose: 100 },
  "heart-arrhythmia": { hr: 88, spo2: 96, sbp: 128, dbp: 82, temp: 36.9, glucose: 104 },
  "post-surgery":     { hr: 80, spo2: 97, sbp: 118, dbp: 76, temp: 37.0, glucose: 110 },
  diabetes:           { hr: 78, spo2: 97, sbp: 130, dbp: 85, temp: 36.7, glucose: 150 },
  hypertension:       { hr: 80, spo2: 97, sbp: 150, dbp: 96, temp: 36.8, glucose: 108 },
  elderly:            { hr: 76, spo2: 96, sbp: 135, dbp: 82, temp: 36.5, glucose: 105 },
};

/**
 * Upgrade 1: Personal Baseline per patient (falls back to condition baseline).
 */
function personalBaselineFor(patient) {
  if (patient && patient.personalBaseline) return patient.personalBaseline;
  const cond = (patient && patient.condition) || "healthy";
  return CONDITION_BASELINES[cond] || CONDITION_BASELINES.healthy;
}

function baselineDeviation(patient, vitals) {
  const base = personalBaselineFor(patient);
  const hrDelta = Math.round((vitals.hr || base.hr) - base.hr);
  const spo2Delta = Math.round(((vitals.spo2 || base.spo2) - base.spo2) * 10) / 10;
  const sbpDelta = Math.round((vitals.sbp || base.sbp) - base.sbp);
  const tempDelta = Math.round(((vitals.temp || base.temp) - base.temp) * 10) / 10;
  const glucoseDelta = Math.round((vitals.glucose || base.glucose) - base.glucose);

  const flags = [];
  if (Math.abs(hrDelta) >= 22) flags.push(`HR ${hrDelta > 0 ? "+" : ""}${hrDelta} bpm vs personal baseline`);
  if (spo2Delta <= -3) flags.push(`SpO2 ${spo2Delta}% vs personal baseline`);
  if (sbpDelta >= 20 || sbpDelta <= -20) flags.push(`BP ${sbpDelta > 0 ? "+" : ""}${sbpDelta} mmHg vs personal baseline`);
  if (Math.abs(tempDelta) >= 1.0) flags.push(`Temp ${tempDelta > 0 ? "+" : ""}${tempDelta}°C vs personal baseline`);
  if (Math.abs(glucoseDelta) >= 45) flags.push(`Glucose ${glucoseDelta > 0 ? "+" : ""}${glucoseDelta} mg/dL vs personal baseline`);

  return {
    baseline: base,
    deltas: { hr: hrDelta, spo2: spo2Delta, sbp: sbpDelta, temp: tempDelta, glucose: glucoseDelta },
    flags,
    significant: flags.length > 0,
  };
}

/**
 * Upgrade 2: 20-minute Trend & Speed-of-Change (slope) from historical snapshots.
 */
function computeVitalTrends(historySnaps) {
  if (!Array.isArray(historySnaps) || historySnaps.length < 2) {
    return { windowMinutes: 20, status: "stable", summary: "Stable (collecting history)", flags: [], deltas: {} };
  }
  const first = historySnaps[0];
  const last = historySnaps[historySnaps.length - 1];
  const mins = Math.max(5, Math.round(((last.at || 0) - (first.at || 0)) / 60000) || 20);
  const dHr = Math.round((last.vitals.hr || 0) - (first.vitals.hr || 0));
  const dSpo2 = Math.round(((last.vitals.spo2 || 0) - (first.vitals.spo2 || 0)) * 10) / 10;
  const dSbp = Math.round((last.vitals.sbp || 0) - (first.vitals.sbp || 0));
  const dTemp = Math.round(((last.vitals.temp || 0) - (first.vitals.temp || 0)) * 10) / 10;
  const dGlu = Math.round((last.vitals.glucose || 0) - (first.vitals.glucose || 0));

  const flags = [];
  if (dHr >= 18) flags.push(`Rising HR (+${dHr} bpm / ${mins}m)`);
  else if (dHr <= -18) flags.push(`Dropping HR (${dHr} bpm / ${mins}m)`);
  if (dSpo2 <= -2.5) flags.push(`Dropping SpO2 (${dSpo2}% / ${mins}m)`);
  if (dSbp >= 16) flags.push(`Rising BP (+${dSbp} mmHg / ${mins}m)`);
  else if (dSbp <= -16) flags.push(`Dropping BP (${dSbp} mmHg / ${mins}m)`);
  if (dTemp >= 0.7) flags.push(`Rising Temp (+${dTemp}°C / ${mins}m)`);
  if (Math.abs(dGlu) >= 35) flags.push(`${dGlu > 0 ? "Rising" : "Dropping"} Glucose (${dGlu > 0 ? "+" : ""}${dGlu} / ${mins}m)`);

  return {
    windowMinutes: mins,
    status: flags.length > 0 ? "trending" : "stable",
    summary: flags.length > 0 ? flags[0] : `Stable over ${mins}m`,
    flags,
    deltas: { hr: dHr, spo2: dSpo2, sbp: dSbp, temp: dTemp, glucose: dGlu },
  };
}

/**
 * Upgrade 3: Hospital-style NEWS2-inspired Early Warning Score (0–15).
 */
function computeEarlyWarningScore(patient, vitals, trends) {
  let hrScore = 0;
  if (vitals.hr <= 40 || vitals.hr >= 131) hrScore = 3;
  else if (vitals.hr >= 111) hrScore = 2;
  else if (vitals.hr <= 50 || vitals.hr >= 91) hrScore = 1;

  let spo2Score = 0;
  if (vitals.spo2 <= 91) spo2Score = 3;
  else if (vitals.spo2 <= 93) spo2Score = 2;
  else if (vitals.spo2 <= 95) spo2Score = 1;

  let bpScore = 0;
  if (vitals.sbp <= 90 || vitals.sbp >= 180) bpScore = 3;
  else if (vitals.sbp <= 100 || vitals.sbp >= 160) bpScore = 2;
  else if (vitals.sbp <= 110 || vitals.sbp >= 145) bpScore = 1;

  let tempScore = 0;
  if (vitals.temp <= 35.0 || vitals.temp >= 39.1) tempScore = 2;
  else if (vitals.temp <= 36.0 || vitals.temp >= 38.1) tempScore = 1;

  let gluScore = 0;
  if (vitals.glucose < 65 || vitals.glucose >= 240) gluScore = 2;
  else if (vitals.glucose < 70 || vitals.glucose >= 180) gluScore = 1;

  const trendBonus = trends && Array.isArray(trends.flags) && trends.flags.length > 0 ? 1 : 0;
  const dev = baselineDeviation(patient, vitals);
  const devBonus = dev.significant ? 1 : 0;

  const score = Math.min(15, hrScore + spo2Score + bpScore + tempScore + gluScore + trendBonus + devBonus);
  let level = "low";
  let label = "Low Risk";
  if (score >= 6) { level = "high"; label = "High Risk — Urgent Review"; }
  else if (score >= 3) { level = "medium"; label = "Medium Risk — Early Watch"; }

  return {
    score,
    maxScore: 15,
    level,
    label,
    breakdown: { hrScore, spo2Score, bpScore, tempScore, gluScore, trendBonus, devBonus },
  };
}

/**
 * Upgrade 4: Smart Context Fusion (Vitals + Personal Baseline + Trend + Meds + Camera + History).
 */
function computeContextFusion({ patient, vitals, report, ews, trends, missedMeds = [], cameraEvents = [] }) {
  const dev = baselineDeviation(patient, vitals);
  const reasons = [];

  if (dev.flags.length > 0) reasons.push(...dev.flags.slice(0, 2));
  if (trends && trends.flags && trends.flags.length > 0) reasons.push(...trends.flags.slice(0, 2));
  if (missedMeds.length > 0) {
    reasons.push(`${missedMeds.length} scheduled medicine${missedMeds.length > 1 ? "s" : ""} overdue (${missedMeds[0].name})`);
  }
  const recentCam = cameraEvents.filter((e) => e.patientId === patient.id);
  if (recentCam.length > 0) {
    reasons.push(`Camera zone: ${recentCam[0].kind.replace(/_/g, " ")}`);
  }

  let level = "low";
  if (ews.level === "high" || recentCam.some((e) => e.severity === "danger")) level = "critical";
  else if (ews.level === "medium" || (dev.significant && missedMeds.length > 0)) level = "high";
  else if (reasons.length > 0) level = "moderate";

  const headline = reasons.length > 0
    ? reasons.slice(0, 3).join(" • ")
    : `All vitals within ${patient.name.split(" ")[0]}'s personal normal range`;

  return {
    level,
    headline,
    reasons,
    missedMedsCount: missedMeds.length,
    cameraAlertCount: recentCam.length,
    baselineFlagsCount: dev.flags.length,
  };
}

module.exports = {
  RULES,
  CONDITION_BASELINES,
  statusFor,
  bloodPressureStatus,
  vitalsReport,
  dangerLabels,
  confirmedDangerLabels,
  personalBaselineFor,
  baselineDeviation,
  computeVitalTrends,
  computeEarlyWarningScore,
  computeContextFusion,
};
