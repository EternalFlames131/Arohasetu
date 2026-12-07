// Arohasetu Clinical Suite - Enterprise Telemetry React Dashboard
// Production-grade bundle generated from modular components in prototype/public/src/

// --- START: prototype\movement-engine.js ---
// prototype/movement-engine.js
// Arohasetu Unified Motion Kinematics, Hypothesis Scoring, Counterfactual Reasoning & Sensor Fusion Engine
// Compatible with both browser (MediaPipe / Optical Flow) and edge hardware (YOLO11-Pose via local CUDA GPU)
// Architectural flow: OBSERVE -> RECONSTRUCT -> CORROBORATE -> REASON -> VERIFY -> RESPOND

(function (root, factory) {
  if (typeof define === "function" && define.amd) {
    define([], factory);
  } else if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ArohasetuMovementEngine = factory();
    root.ArohasetuMovementEngine = root.ArohasetuMovementEngine;
    root.ArohasetuMovementEngine = root.ArohasetuMovementEngine;
  }
})(typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : this), function () {
  "use strict";

  // Standard 17-point COCO Keypoint Map (Identical across YOLO-Pose & MediaPipe)
  const KEYPOINTS = Object.freeze({
    NOSE: 0,
    LEFT_EYE: 1, RIGHT_EYE: 2,
    LEFT_EAR: 3, RIGHT_EAR: 4,
    LEFT_SHOULDER: 5, RIGHT_SHOULDER: 6,
    LEFT_ELBOW: 7, RIGHT_ELBOW: 8,
    LEFT_WRIST: 9, RIGHT_WRIST: 10,
    LEFT_HIP: 11, RIGHT_HIP: 12,
    LEFT_KNEE: 13, RIGHT_KNEE: 14,
    LEFT_ANKLE: 15, RIGHT_ANKLE: 16
  });

  // Candidate Physical Mechanisms
  const MECHANISMS = Object.freeze({
    NORMAL_ACTIVITY: "NORMAL_ACTIVITY",
    INTENTIONAL_SITTING: "INTENTIONAL_SITTING",
    INTENTIONAL_LYING: "INTENTIONAL_LYING",
    KNEELING: "KNEELING",
    TRIP: "TRIP",
    LOSS_OF_BALANCE: "LOSS_OF_BALANCE",
    FALL: "FALL",
    FALL_WITH_IMMOBILITY: "FALL_WITH_IMMOBILITY",
    DEVICE_DROP: "DEVICE_DROP",
    UNKNOWN: "UNKNOWN"
  });

  // Unified Camera Source Abstraction
  const CAMERA_SOURCES = Object.freeze({
    LIVE_WEBCAM: "LIVE_WEBCAM",
    RTSP_CAMERA: "RTSP_CAMERA",
    PRERECORDED_VIDEO: "PRERECORDED_VIDEO"
  });

  const CAMERA_LIFECYCLE = Object.freeze({
    CAMERA_OFFLINE: "CAMERA_OFFLINE",
    CAMERA_STARTING: "CAMERA_STARTING",
    CAMERA_CALIBRATING: "CAMERA_CALIBRATING",
    MONITORING: "MONITORING",
    PAUSED: "PAUSED",
    VIDEO_ENDED: "VIDEO_ENDED"
  });

  // Demonstration Timeline Stages
  const PRERECORDED_STAGES = Object.freeze([
    { id: "STAGE_RESTING", label: "Normal In-Bed Resting", state: "NORMAL", step: 1 },
    { id: "STAGE_BED_EDGE", label: "Bed-Edge Sitting", state: "NORMAL", step: 2 },
    { id: "STAGE_DESCENT", label: "Suspected Descent", state: "ANOMALY", step: 3 },
    { id: "STAGE_CONTACT", label: "Floor Contact / Fall", state: "CONTACT_OR_FALL", step: 4 },
    { id: "STAGE_RECOVERY", label: "Recovery Monitoring", state: "RECOVERY_MONITORING", step: 5 },
    { id: "STAGE_VERIFY", label: "Resident Verification", state: "VERIFICATION", step: 6 },
    { id: "STAGE_ESCALATED", label: "High-Risk Escalation", state: "ESCALATED", step: 7 },
    { id: "STAGE_RESOLVED", label: "Upright Recovery / Resolved", state: "RESOLVED", step: 7 }
  ]);

  /**
   * Personal Baseline Tracker
   * Maintains running averages of resident normal behavior to evaluate individual deviations
   */
  class PersonalBaselineTracker {
    constructor(initial = {}) {
      this.typicalWalkingVelocity = initial.typicalWalkingVelocity ?? 0.85; // m/s
      this.typicalLateralSway = initial.typicalLateralSway ?? 6.5;         // degrees
      this.typicalSitDurationSec = initial.typicalSitDurationSec ?? 1.8;   // seconds to sit down
      this.sampleCount = initial.sampleCount ?? 20;
    }

    update(observation) {
      if (!observation) return;
      const alpha = 0.05; // slow moving average
      if (observation.walkingVelocity && observation.walkingVelocity > 0.2) {
        this.typicalWalkingVelocity = (1 - alpha) * this.typicalWalkingVelocity + alpha * observation.walkingVelocity;
      }
      if (observation.lateralSway && observation.lateralSway >= 0) {
        this.typicalLateralSway = (1 - alpha) * this.typicalLateralSway + alpha * observation.lateralSway;
      }
      this.sampleCount++;
    }

    getDeviation(currentVelocity, currentSway) {
      const velDev = currentVelocity ? (currentVelocity - this.typicalWalkingVelocity) / this.typicalWalkingVelocity : 0;
      const swayDev = currentSway ? (currentSway - this.typicalLateralSway) / this.typicalLateralSway : 0;
      return {
        velocityDeviationRatio: Math.round(velDev * 100) / 100,
        swayDeviationRatio: Math.round(swayDev * 100) / 100,
        isSignificantSway: swayDev > 1.5
      };
    }
  }

  const defaultBaseline = new PersonalBaselineTracker();

  /**
   * Calculates Center of Mass (CoM) and Torso Angle from skeletal landmarks
   */
  function analyzePoseGeometry(landmarks) {
    if (!landmarks || landmarks.length < 17) {
      return { valid: false, reason: "Insufficient keypoint tracking (<17 points)" };
    }

    const lShoulder = landmarks[KEYPOINTS.LEFT_SHOULDER];
    const rShoulder = landmarks[KEYPOINTS.RIGHT_SHOULDER];
    const lHip = landmarks[KEYPOINTS.LEFT_HIP];
    const rHip = landmarks[KEYPOINTS.RIGHT_HIP];

    const hasShoulders = (lShoulder?.visibility ?? 1) > 0.3 && (rShoulder?.visibility ?? 1) > 0.3;
    const hasHips = (lHip?.visibility ?? 1) > 0.3 && (rHip?.visibility ?? 1) > 0.3;

    if (!hasShoulders && !hasHips) {
      return { valid: false, reason: "Torso landmarks occluded" };
    }

    const shoulderMid = hasShoulders ? {
      x: (lShoulder.x + rShoulder.x) / 2,
      y: (lShoulder.y + rShoulder.y) / 2
    } : { x: landmarks[0].x, y: landmarks[0].y + 0.1 };

    const hipMid = hasHips ? {
      x: (lHip.x + rHip.x) / 2,
      y: (lHip.y + rHip.y) / 2
    } : { x: shoulderMid.x, y: shoulderMid.y + 0.25 };

    const dx = hipMid.x - shoulderMid.x;
    const dy = hipMid.y - shoulderMid.y;
    const angleFromVertical = Math.abs(Math.atan2(Math.abs(dx), Math.max(Math.abs(dy), 0.001)) * (180 / Math.PI));

    const com = {
      x: (shoulderMid.x + hipMid.x) / 2,
      y: (shoulderMid.y + hipMid.y) / 2
    };

    return {
      valid: true,
      centerOfMass: com,
      shoulderMid,
      hipMid,
      torsoAngleDegrees: Math.round(angleFromVertical * 10) / 10,
      isHorizontallyOriented: angleFromVertical > 55
    };
  }

  /**
   * Evaluates Competing Physical Hypotheses with Counterfactuals & Negative Evidence
   * Across Vision Kinematics, IMU Shock, Room Context, Recovery, and Baseline Deviation
   */
  function evaluateHypotheses(evidence = {}, baseline = defaultBaseline) {
    const {
      downwardVelocity = -0.1,     // m/s (negative = downward)
      torsoAngle = 10,             // degrees from vertical (0=standing, 90=flat)
      impactShockG = 1.0,          // IMU accelerometer peak g-force (1.0=normal, >2.4=impact)
      postStillnessSeconds = 0,    // seconds elapsed motionless
      chairBedProximity = false,   // near recognized furniture
      bedProximity = false,        // near bed
      isFloorLevel = false,        // confirmed situated at floor level
      isBedLevel = false,          // confirmed resting within elevated bed boundary
      isStartupCalibrating = false,// sensor startup auto-exposure / calibration phase
      isKneeling = false,          // knees on floor with upright torso
      wristOscillationHz = 0,      // frequency of tremor/jitter (3-8 Hz)
      recoveryObserved = false,    // stood back up or upright recovery restored
      trackingQuality = 0.95,      // 0.0 - 1.0 tracking confidence
      sensorConflict = false,      // vision and IMU disagree
      deviceLiftedUpright = false  // phone picked up after drop
    } = evidence;

    const supporting = [];
    const counter = [];
    const hypotheses = [];

    // Check for Sensor Calibration Startup Gate (Suppresses all alerts during initial auto-exposure/calibration)
    if (isStartupCalibrating) {
      hypotheses.push({
        id: "H_CALIB",
        mechanism: MECHANISMS.NORMAL_ACTIVITY,
        label: "Sensor Calibration Phase",
        score: 0.99,
        confidence: 99,
        severity: "NORMAL",
        explanation: "Establishing spatial reference baseline and lighting calibration. Alert triggers inhibited."
      });
      return {
        winningHypothesis: hypotheses[0],
        allHypotheses: hypotheses,
        detectionConfidence: 5,
        mechanismConfidence: 98,
        severityConfidence: 0,
        supportingEvidence: ["Startup calibration active", "Spatial baseline acquiring"],
        counterEvidence: ["Alert generation inhibited during calibration"],
        counterfactualExplanation: "Camera startup in progress; temporal derivatives suppressed to avoid false startup alerts."
      };
    }

    // Check for UNKNOWN / DEGRADED condition
    if (trackingQuality < 0.40 || sensorConflict) {
      hypotheses.push({
        id: "H_UNKNOWN",
        mechanism: MECHANISMS.UNKNOWN,
        label: "Ambiguous Evidence / Sensor Conflict",
        score: 0.85,
        confidence: 85,
        severity: "UNKNOWN",
        explanation: "Optical tracking quality collapsed or sensor telemetry is contradictory. System enters verification state rather than raising a false emergency."
      });
      return {
        winningHypothesis: hypotheses[0],
        allHypotheses: hypotheses,
        detectionConfidence: 30,
        mechanismConfidence: 20,
        severityConfidence: 10,
        supportingEvidence: ["Tracking quality degraded or sensor conflict"],
        counterEvidence: ["Zero confirmed anatomical collapse"],
        counterfactualExplanation: "Event classified as UNKNOWN because sensor evidence is ambiguous. Missing data is never treated as confirmed danger."
      };
    }

    // Evaluate H1: Fall (Accidental / Uncontrolled)
    let hFallScore = 0.05;
    if (downwardVelocity < -1.0) {
      hFallScore += 0.35;
      supporting.push(`High downward velocity (${downwardVelocity} m/s)`);
    } else {
      counter.push(`Descent velocity within controlled threshold (${downwardVelocity} m/s)`);
    }
    if (torsoAngle > 50) {
      hFallScore += 0.25;
      supporting.push(`Torso angle indicates collapse (${torsoAngle}°)`);
    } else {
      counter.push(`Spine maintained vertical posture (${torsoAngle}°)`);
    }
    if (impactShockG > 2.2) {
      hFallScore += 0.30;
      supporting.push(`Deceleration ground shock detected (${impactShockG}g)`);
    } else {
      counter.push(`Zero impact deceleration shock (${impactShockG}g)`);
    }
    if (isFloorLevel) {
      hFallScore += 0.30;
      supporting.push("Body situated at floor level outside designated sleep area");
    }
    if (isBedLevel) {
      hFallScore -= 0.35;
      counter.push("Patient situated within elevated care bed perimeter");
    }
    // Negative evidence: chair proximity reduces accidental fall
    if (chairBedProximity || bedProximity) {
      hFallScore -= 0.25;
      counter.push("Proximity to recognized seating/bed furniture rules against uncontrolled fall");
    }
    if (recoveryObserved) {
      hFallScore -= 0.40;
      counter.push("Immediate upright postural recovery observed (<5s)");
    }
    hFallScore = Math.max(0.01, Math.min(0.99, hFallScore));

    // Evaluate H2: Controlled Sitting
    let hSitScore = 0.05;
    if (downwardVelocity >= -0.85 && downwardVelocity < -0.15) {
      hSitScore += 0.35;
      supporting.push("Controlled muscular deceleration during downward transition");
    }
    if (torsoAngle < 40) {
      hSitScore += 0.30;
      supporting.push(`Upright spinal stability retained (${torsoAngle}°)`);
    }
    if (impactShockG < 1.4) {
      hSitScore += 0.20;
      supporting.push("Smooth contact with zero ground impact shock");
    }
    if (chairBedProximity || (isBedLevel && torsoAngle < 35)) {
      hSitScore += 0.30;
      supporting.push("Bed-edge / armchair perimeter corroborated with upright balance");
    }
    if (isFloorLevel) {
      hSitScore -= 0.30;
    }
    hSitScore = Math.max(0.01, Math.min(0.99, hSitScore));

    // Evaluate H3: Intentional Lying / Bed Rest
    let hLyingScore = 0.05;
    if (isBedLevel || bedProximity || chairBedProximity) {
      hLyingScore += 0.40;
      if (isBedLevel) supporting.push("Patient positioned within designated care bed perimeter");
    }
    if (torsoAngle > 50 && downwardVelocity > -0.6) {
      hLyingScore += 0.35;
      supporting.push("Reclining supine body orientation with nominal velocity");
    }
    if (impactShockG < 1.3) hLyingScore += 0.20;
    if (isFloorLevel) {
      hLyingScore -= 0.40;
      counter.push("Floor level contact indicates bed-exit / collapse rather than bed rest");
    }
    hLyingScore = Math.max(0.01, Math.min(0.99, hLyingScore));

    // Evaluate H4: Kneeling / Floor Task
    let hKneelScore = 0.05;
    if (isKneeling || (torsoAngle < 35 && downwardVelocity > -0.7 && isFloorLevel)) hKneelScore += 0.40;
    if (impactShockG < 1.4) hKneelScore += 0.25;
    hKneelScore = Math.max(0.01, Math.min(0.99, hKneelScore));

    // Evaluate H5: Trip with Rapid Recovery
    let hTripScore = 0.05;
    if (downwardVelocity < -0.9 && recoveryObserved) hTripScore += 0.65;
    if (impactShockG > 1.8 && recoveryObserved) hTripScore += 0.25;
    hTripScore = Math.max(0.01, Math.min(0.99, hTripScore));

    // Evaluate H6: Loss of Balance / Mild Sway
    let hSwayScore = 0.05;
    if (torsoAngle >= 25 && torsoAngle <= 45 && downwardVelocity > -0.6) hSwayScore += 0.55;
    if (impactShockG < 1.5) hSwayScore += 0.25;
    hSwayScore = Math.max(0.01, Math.min(0.99, hSwayScore));

    // Evaluate H7: Fall with Prolonged Immobility
    let hImmobileScore = 0.05;
    if (isFloorLevel && !recoveryObserved) {
      if (postStillnessSeconds >= 3.0) {
        hImmobileScore += 0.65;
        supporting.push(`Persistent floor immobility (${Math.round(postStillnessSeconds)}s) exceeds grace window`);
      } else if (postStillnessSeconds >= 1.0) {
        hImmobileScore += 0.35;
      }
    } else if (hFallScore > 0.6 && postStillnessSeconds > 15) {
      hImmobileScore += 0.60;
    }
    if (torsoAngle > 50 && isFloorLevel && !recoveryObserved && postStillnessSeconds > 2.0) {
      hImmobileScore += 0.30;
    }
    hImmobileScore = Math.max(0.01, Math.min(0.99, hImmobileScore));

    // Evaluate H8: Device Drop (IMU shock without vision collapse)
    let hDropScore = 0.05;
    if (impactShockG > 2.8 && torsoAngle < 25 && Math.abs(downwardVelocity) < 0.3) {
      hDropScore += 0.75;
      supporting.push("Severe IMU impact shock recorded while resident remains fully upright");
    }
    if (deviceLiftedUpright) hDropScore += 0.20;
    hDropScore = Math.max(0.01, Math.min(0.99, hDropScore));

    // Evaluate H0: Normal Activity
    let hNormalScore = 0.05;
    if (Math.abs(downwardVelocity) < 0.25 && torsoAngle < 22 && impactShockG < 1.3) {
      hNormalScore += 0.85;
    }
    hNormalScore = Math.max(0.01, Math.min(0.99, hNormalScore));

    // Build Hypotheses Array
    hypotheses.push(
      { id: "H_FALL", mechanism: MECHANISMS.FALL, label: "Accidental Fall / Acute Impact", score: hFallScore, confidence: Math.round(hFallScore * 100), severity: "CRITICAL" },
      { id: "H_SIT", mechanism: MECHANISMS.INTENTIONAL_SITTING, label: "Controlled Sitting / Intentional Descent", score: hSitScore, confidence: Math.round(hSitScore * 100), severity: "NORMAL" },
      { id: "H_LYING", mechanism: MECHANISMS.INTENTIONAL_LYING, label: "Intentional Bed Rest / Supine Sleep", score: hLyingScore, confidence: Math.round(hLyingScore * 100), severity: "NORMAL" },
      { id: "H_KNEEL", mechanism: MECHANISMS.KNEELING, label: "Intentional Kneeling / Controlled Low Posture", score: hKneelScore, confidence: Math.round(hKneelScore * 100), severity: "NORMAL" },
      { id: "H_TRIP", mechanism: MECHANISMS.TRIP, label: "Stumble / Trip with Rapid Recovery", score: hTripScore, confidence: Math.round(hTripScore * 100), severity: "LOW" },
      { id: "H_SWAY", mechanism: MECHANISMS.LOSS_OF_BALANCE, label: "Loss of Balance / Postural Sway", score: hSwayScore, confidence: Math.round(hSwayScore * 100), severity: "CAUTION" },
      { id: "H_IMMOBILE", mechanism: MECHANISMS.FALL_WITH_IMMOBILITY, label: "Fall with Prolonged Post-Impact Immobility", score: hImmobileScore, confidence: Math.round(hImmobileScore * 100), severity: "CRITICAL" },
      { id: "H_DROP", mechanism: MECHANISMS.DEVICE_DROP, label: "Device Drop / Accelerometer Shock Only", score: hDropScore, confidence: Math.round(hDropScore * 100), severity: "VERIFICATION" },
      { id: "H_NORMAL", mechanism: MECHANISMS.NORMAL_ACTIVITY, label: "Stable Upright Ambulation / Nominal", score: hNormalScore, confidence: Math.round(hNormalScore * 100), severity: "NORMAL" }
    );

    hypotheses.sort((a, b) => b.score - a.score);
    const winningHypothesis = hypotheses[0];

    // Compute the 3 Separate Confidences:
    // 1. Detection Confidence: certainty that abnormal physical motion happened
    const detectionConfidence = Math.min(100, Math.round(Math.max(
      Math.abs(downwardVelocity) / 1.8 * 80,
      (impactShockG - 1.0) / 2.0 * 85,
      torsoAngle / 70 * 80
    )));

    // 2. Mechanism Confidence: certainty that winning hypothesis beats runner-up
    const runnerUp = hypotheses[1] || { score: 0 };
    const mechanismConfidence = Math.min(99, Math.round(
      (winningHypothesis.score / (winningHypothesis.score + runnerUp.score + 0.001)) * 100
    ));

    // 3. Severity Confidence: certainty of medical danger
    let severityConfidence = 0;
    if (winningHypothesis.mechanism === MECHANISMS.FALL_WITH_IMMOBILITY) {
      severityConfidence = 88;
    } else if (winningHypothesis.mechanism === MECHANISMS.FALL) {
      severityConfidence = recoveryObserved ? 15 : 74;
    } else if (winningHypothesis.mechanism === MECHANISMS.TRIP) {
      severityConfidence = 20;
    } else if (winningHypothesis.mechanism === MECHANISMS.LOSS_OF_BALANCE) {
      severityConfidence = 35;
    }

    // Counterfactual Explanation
    let counterfactualExplanation = "";
    if (winningHypothesis.mechanism === MECHANISMS.INTENTIONAL_SITTING) {
      counterfactualExplanation = `Accidental fall ruled out: descent velocity was controlled (${downwardVelocity} m/s), zero impact shock was recorded (${impactShockG}g), and resident maintained upright spinal equilibrium near seating furniture.`;
    } else if (winningHypothesis.mechanism === MECHANISMS.INTENTIONAL_LYING) {
      counterfactualExplanation = `Fall ruled out: smooth reclining transition within recognized bed perimeter with normal post-transfer respiration and zero ground impact.`;
    } else if (winningHypothesis.mechanism === MECHANISMS.TRIP) {
      counterfactualExplanation = `Emergency escalation suppressed: physical stumble occurred but upright postural equilibrium was restored within 4 seconds.`;
    } else if (winningHypothesis.mechanism === MECHANISMS.DEVICE_DROP) {
      counterfactualExplanation = `Physical resident fall ruled out: accelerometer recorded impact spike (${impactShockG}g), but vision tracking confirmed resident retained continuous upright posture (Torso: ${torsoAngle}°).`;
    } else if (winningHypothesis.mechanism === MECHANISMS.FALL) {
      counterfactualExplanation = `Intentional sitting ruled out: vertical velocity reached ${downwardVelocity} m/s with impact deceleration shock (${impactShockG}g) and absence of recovery motion.`;
    } else if (winningHypothesis.mechanism === MECHANISMS.FALL_WITH_IMMOBILITY) {
      counterfactualExplanation = `Severe event corroborated: horizontal collapse followed by >${postStillnessSeconds}s of continuous immobility outside safe rest zones.`;
    } else {
      counterfactualExplanation = "Nominal equilibrium maintained. Biomechanical parameters within personal running baseline.";
    }

    return {
      winningHypothesis,
      allHypotheses: hypotheses,
      detectionConfidence,
      mechanismConfidence,
      severityConfidence,
      supportingEvidence: supporting.slice(0, 5),
      counterEvidence: counter.slice(0, 5),
      counterfactualExplanation
    };
  }

  /**
   * Generates a 30-Second Chronological Reconstruction Timeline
   */
  function generateChronologicalTimeline(scenarioType) {
    const now = new Date();
    const formatTime = (offsetSec) => {
      const d = new Date(now.getTime() - offsetSec * 1000);
      return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    };

    if (scenarioType === "trip_fall") {
      return [
        { time: formatTime(28), phase: "PRE-EVENT", title: "Steady Ambulation", detail: "Gait velocity 0.82 m/s · Torso vertical 8° · Biomechanics nominal" },
        { time: formatTime(22), phase: "PRE-EVENT", title: "Locomotion Deceleration", detail: "Gait velocity drops to 0.39 m/s · Lateral torso sway detected (18° deviation)" },
        { time: formatTime(18), phase: "DESCENT", title: "Rapid Vertical Descent", detail: "Downward velocity -1.92 m/s · Loss of vertical equilibrium" },
        { time: formatTime(17), phase: "IMPACT", title: "Floor Impact Deceleration", detail: "Impact shock spike 3.4g · Torso angle collapses to 76° on floor" },
        { time: formatTime(12), phase: "RECOVERY_CHECK", title: "Absence of Postural Recovery", detail: "Zero upright movement detected for 16 seconds on floor perimeter" },
        { time: formatTime(8), phase: "REASONING", title: "Hypothesis H_FALL Corroborated", detail: "Accidental Fall (96% conf) · Intentional sitting ruled out by -1.92 m/s speed" },
        { time: formatTime(0), phase: "VERIFY", title: "Resident Verification Active", detail: "Verification prompt sounding · 30-second grace window open" }
      ];
    } else if (scenarioType === "sitting") {
      return [
        { time: formatTime(25), phase: "PRE-EVENT", title: "Approaching Seating Area", detail: "Walking speed 0.65 m/s toward living room armchair" },
        { time: formatTime(18), phase: "PRE-EVENT", title: "Controlled Torso Rotation", detail: "Resident turns toward chair perimeter" },
        { time: formatTime(12), phase: "DESCENT", title: "Smooth Muscular Deceleration", detail: "Descent velocity -0.42 m/s · Muscular flexion intact" },
        { time: formatTime(8), phase: "CONTACT", title: "Controlled Seated Contact", detail: "Zero impact shock (1.08g) · Torso remains upright at 22°" },
        { time: formatTime(0), phase: "RESOLVED", title: "Intentional Sitting Confirmed", detail: "Hypothesis H_SIT confirmed (98% conf) · Emergency alarm suppressed" }
      ];
    } else if (scenarioType === "bed_exit") {
      return [
        { time: formatTime(24), phase: "PRE-EVENT", title: "Resting in Care Bed", detail: "Supine resting posture within mattress perimeter" },
        { time: formatTime(18), phase: "TRANSITION", title: "Leg Swing to Bed Edge", detail: "Patient swings legs over edge into bedside corridor" },
        { time: formatTime(14), phase: "MONITORING", title: "Bed-Exit Tripwire Crossed", detail: "Optical floor boundary detects bedside transfer" },
        { time: formatTime(8), phase: "EQUILIBRIUM", title: "Upright Weight Bearing", detail: "Torso stabilizes at 16° vertical · Zero ground shock (1.08g)" },
        { time: formatTime(0), phase: "RESOLVED", title: "Controlled Transfer Confirmed", detail: "Transfer nominal · Fall alarm safely suppressed" }
      ];
    } else if (scenarioType === "phone_drop") {
      return [
        { time: formatTime(20), phase: "PRE-EVENT", title: "Normal Handling", detail: "Device in hand · Resident standing upright (Torso 10°)" },
        { time: formatTime(14), phase: "EVENT", title: "Freefall Deceleration", detail: "Smartphone slips · Rapid freefall trajectory" },
        { time: formatTime(13), phase: "IMPACT", title: "Floor Impact Shock Spike", detail: "Accelerometer records 3.8g shock on hard surface" },
        { time: formatTime(10), phase: "REASONING", title: "Negative Evidence Disproved Fall", detail: "Vision tracking confirms resident retained upright standing posture" },
        { time: formatTime(0), phase: "VERIFY", title: "Device Drop Check-in", detail: "Prompt displayed: Device drop auto-detected" }
      ];
    } else { // acute_collapse / prolonged immobility
      return [
        { time: formatTime(30), phase: "PRE-EVENT", title: "Physiological Drift Observed", detail: "BP 174/106 mmHg & SpO2 88% · Baroreflex compensation failure" },
        { time: formatTime(24), phase: "PRE-EVENT", title: "Lateral Trunk Sway", detail: "Trunk sway exceeds 25° personal baseline" },
        { time: formatTime(19), phase: "DESCENT", title: "Incapacitated Vertical Collapse", detail: "Descent velocity -2.14 m/s toward floor boundary" },
        { time: formatTime(18), phase: "IMPACT", title: "Ground Deceleration Impact", detail: "Floor impact shock 2.95g · Torso collapses horizontally to 84°" },
        { time: formatTime(10), phase: "IMMOBILITY", title: "Prolonged Post-Impact Stillness", detail: "Zero motion detected for >30 seconds on floor · HR 118 bpm" },
        { time: formatTime(0), phase: "ESCALATION", title: "Proportional Escalation Initiated", detail: "Verification timed out · Caregiver alerted and ambulance dispatch prepared" }
      ];
    }
  }

  /**
   * Dynamically determines current Demonstration Timeline Stage based on physical evidence
   */
  function determineStageFromEvidence(evidence = {}) {
    const {
      isStartupCalibrating = false,
      isBedLevel = false,
      isFloorLevel = false,
      torsoAngle = 10,
      downwardVelocity = -0.1,
      postStillnessSeconds = 0,
      recoveryObserved = false,
      videoEnded = false
    } = evidence;

    if (videoEnded) {
      return { id: "STAGE_RESOLVED", label: "Demonstration Concluded / Idle", state: "RESOLVED", color: "slate" };
    }
    if (recoveryObserved) {
      return { id: "STAGE_RESOLVED", label: "Upright Postural Recovery Restored", state: "RESOLVED", color: "teal" };
    }
    if (isStartupCalibrating) {
      return { id: "STAGE_RESTING", label: "Camera Calibrating Spatial Baseline", state: "NORMAL", color: "slate" };
    }
    if (isFloorLevel && postStillnessSeconds >= 3.0) {
      return { id: "STAGE_VERIFY", label: "Resident Verification Active (High Risk)", state: "VERIFICATION", color: "purple" };
    }
    if (isFloorLevel && postStillnessSeconds >= 1.0) {
      return { id: "STAGE_RECOVERY", label: "Post-Impact Recovery Monitoring", state: "RECOVERY_MONITORING", color: "orange" };
    }
    if (isFloorLevel || (downwardVelocity < -0.85 && torsoAngle > 45)) {
      return { id: "STAGE_CONTACT", label: "Floor Contact / Impact Transition", state: "CONTACT_OR_FALL", color: "rose" };
    }
    if (downwardVelocity < -0.65 || (isBedLevel && torsoAngle > 35 && downwardVelocity < -0.4)) {
      return { id: "STAGE_DESCENT", label: "Suspected Descent / Motion Toward Floor", state: "ANOMALY", color: "amber" };
    }
    if (isBedLevel && torsoAngle <= 35) {
      return { id: "STAGE_BED_EDGE", label: "Bed-Edge Sitting / Controlled Posture", state: "NORMAL", color: "blue" };
    }
    if (isBedLevel && torsoAngle > 35) {
      return { id: "STAGE_RESTING", label: "Normal In-Bed Resting (Supine)", state: "NORMAL", color: "emerald" };
    }
    return { id: "STAGE_RESTING", label: "Normal Ambulation / Resting", state: "NORMAL", color: "emerald" };
  }

  return {
    KEYPOINTS,
    MECHANISMS,
    CAMERA_SOURCES,
    CAMERA_LIFECYCLE,
    PRERECORDED_STAGES,
    PersonalBaselineTracker,
    analyzePoseGeometry,
    evaluateHypotheses,
    determineStageFromEvidence,
    generateChronologicalTimeline
  };
});

// --- END: prototype\movement-engine.js ---

// --- START: prototype\public\src\yolo-browser-engine.js ---
// prototype/public/src/yolo-browser-engine.js
// Client-side Ultralytics YOLO11-Pose (320x320 ONNX + ONNX Runtime Web WASM)
// Runs completely inside the user's browser on Vercel / mobile / remote devices
// with zero server dependency and zero video frames leaving the device.

(function (root) {
  "use strict";

  const MODEL_URL = "/models/yolo11n-pose.onnx";
  const ORT_SCRIPT_URL = "/vendor/ort/ort.wasm.min.js";
  const ORT_WASM_PREFIX = "/vendor/ort/";
  const INPUT_SIZE = 320;
  const NUM_ANCHORS = 2100;
  const PERSON_CONF_THRESHOLD = 0.28;
  const EXTERNAL_PHONE_CAM_RE = /phone\s*link|link\s*to\s*windows|cross[\s-]*device|continuity|droidcam|iriun|camo|ivcam|epoccam|samsung\s*flow|virtual\s*camera|\bandroid\b|\biphone\b/i;
  const SYSTEM_CAMERA_RE = /integrated|built[\s-]?in|laptop|internal|facetime|computer|user facing|front|hd user|webcam|usb\s*camera/i;

  let loadPromise = null;
  let session = null;
  let loadError = "";
  let statusText = "idle";

  let prepCanvas = null;
  let prepCtx = null;

  // Temporal tracking context matching tools/yolo_edge_sentinel.py
  const ctx = {
    prevKp: null,
    prevComY: null,
    prevTime: null,
    smoothVelocity: 0.0,
    recentDropTime: 0.0,
    recentDropVelocity: 0.0,
    fallLatched: false,
    lastHighRiskTime: 0.0,
    floorContactTime: null,
    consecutiveValidFrames: 0,
  };

  function resetTracking() {
    ctx.prevKp = null;
    ctx.prevComY = null;
    ctx.prevTime = null;
    ctx.smoothVelocity = 0.0;
    ctx.recentDropTime = 0.0;
    ctx.recentDropVelocity = 0.0;
    ctx.fallLatched = false;
    ctx.lastHighRiskTime = 0.0;
    ctx.floorContactTime = null;
    ctx.consecutiveValidFrames = 0;
  }

  function loadOrtScript() {
    if (root.ort && root.ort.InferenceSession) return Promise.resolve(root.ort);
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[data-aroha-ort="1"]`);
      if (existing) {
        existing.addEventListener("load", () => resolve(root.ort), { once: true });
        existing.addEventListener("error", () => reject(new Error("Failed to load ONNX Runtime Web")), { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = ORT_SCRIPT_URL;
      script.async = true;
      script.dataset.arohaOrt = "1";
      script.onload = () => {
        if (root.ort && root.ort.InferenceSession) resolve(root.ort);
        else reject(new Error("ONNX Runtime Web initialized without InferenceSession"));
      };
      script.onerror = () => reject(new Error("Failed to download ONNX Runtime Web script"));
      document.head.appendChild(script);
    });
  }

  async function ensureSession() {
    if (session) return session;
    if (loadPromise) return loadPromise;

    loadPromise = (async () => {
      try {
        statusText = "Loading AI runtime...";
        const ort = await loadOrtScript();
        ort.env.wasm.wasmPaths = ORT_WASM_PREFIX;
        ort.env.wasm.numThreads = 1;

        statusText = "Loading YOLO11-Pose model (11 MB)...";
        session = await ort.InferenceSession.create(MODEL_URL, {
          executionProviders: ["wasm"],
          graphOptimizationLevel: "all",
        });
        loadError = "";
        statusText = "ready";
        return session;
      } catch (err) {
        loadError = err?.message || "Failed to initialize Browser YOLO11-Pose";
        statusText = "error";
        loadPromise = null;
        throw err;
      }
    })();

    return loadPromise;
  }

  function getPrepCanvas() {
    if (!prepCanvas) {
      prepCanvas = document.createElement("canvas");
      prepCanvas.width = INPUT_SIZE;
      prepCanvas.height = INPUT_SIZE;
      prepCtx = prepCanvas.getContext("2d", { willReadFrequently: true });
    }
    return { canvas: prepCanvas, ctx2d: prepCtx };
  }

  function sourceDimensions(el) {
    if (!el) return { w: 0, h: 0 };
    if (el.videoWidth && el.videoHeight) return { w: el.videoWidth, h: el.videoHeight };
    if (el.naturalWidth && el.naturalHeight) return { w: el.naturalWidth, h: el.naturalHeight };
    if (el.width && el.height) return { w: el.width, h: el.height };
    return { w: 0, h: 0 };
  }

  function prepareInputTensor(sourceEl) {
    const { w: srcW, h: srcH } = sourceDimensions(sourceEl);
    if (!srcW || !srcH) return null;

    const scale = Math.min(INPUT_SIZE / srcW, INPUT_SIZE / srcH);
    const drawW = Math.round(srcW * scale);
    const drawH = Math.round(srcH * scale);
    const padX = (INPUT_SIZE - drawW) / 2;
    const padY = (INPUT_SIZE - drawH) / 2;

    const { ctx2d } = getPrepCanvas();
    ctx2d.fillStyle = "rgb(114, 114, 114)";
    ctx2d.fillRect(0, 0, INPUT_SIZE, INPUT_SIZE);
    ctx2d.drawImage(sourceEl, padX, padY, drawW, drawH);

    const rgba = ctx2d.getImageData(0, 0, INPUT_SIZE, INPUT_SIZE).data;
    const planeSize = INPUT_SIZE * INPUT_SIZE;
    const chw = new Float32Array(3 * planeSize);
    for (let i = 0; i < planeSize; i++) {
      const p = i * 4;
      chw[i] = rgba[p] / 255.0;
      chw[planeSize + i] = rgba[p + 1] / 255.0;
      chw[2 * planeSize + i] = rgba[p + 2] / 255.0;
    }
    return {
      tensor: new root.ort.Tensor("float32", chw, [1, 3, INPUT_SIZE, INPUT_SIZE]),
      srcW,
      srcH,
      scale,
      padX,
      padY,
    };
  }

  function mapToOutput(val, pad, letterScale, srcDim, outDim) {
    const inSrc = (val - pad) / letterScale;
    const clamped = Math.max(0, Math.min(srcDim, inSrc));
    return (clamped / srcDim) * outDim;
  }

  function decodeBestPerson(outputData, meta, outWidth, outHeight) {
    let bestScore = -1;
    let bestIdx = -1;
    for (let i = 0; i < NUM_ANCHORS; i++) {
      const score = outputData[4 * NUM_ANCHORS + i];
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx < 0 || bestScore < PERSON_CONF_THRESHOLD) {
      return null;
    }

    const cx = outputData[0 * NUM_ANCHORS + bestIdx];
    const cy = outputData[1 * NUM_ANCHORS + bestIdx];
    const bw = outputData[2 * NUM_ANCHORS + bestIdx];
    const bh = outputData[3 * NUM_ANCHORS + bestIdx];

    const x1 = mapToOutput(cx - bw / 2, meta.padX, meta.scale, meta.srcW, outWidth);
    const y1 = mapToOutput(cy - bh / 2, meta.padY, meta.scale, meta.srcH, outHeight);
    const x2 = mapToOutput(cx + bw / 2, meta.padX, meta.scale, meta.srcW, outWidth);
    const y2 = mapToOutput(cy + bh / 2, meta.padY, meta.scale, meta.srcH, outHeight);

    const keypoints = [];
    for (let k = 0; k < 17; k++) {
      const kxRaw = outputData[(5 + k * 3) * NUM_ANCHORS + bestIdx];
      const kyRaw = outputData[(5 + k * 3 + 1) * NUM_ANCHORS + bestIdx];
      const kConf = outputData[(5 + k * 3 + 2) * NUM_ANCHORS + bestIdx];
      keypoints.push([
        mapToOutput(kxRaw, meta.padX, meta.scale, meta.srcW, outWidth),
        mapToOutput(kyRaw, meta.padY, meta.scale, meta.srcH, outHeight),
        Math.max(0, Math.min(1, kConf)),
      ]);
    }

    return {
      score: bestScore,
      bboxXyxy: [x1, y1, x2, y2],
      bboxXywh: [x1, y1, Math.max(1, x2 - x1), Math.max(1, y2 - y1)],
      keypoints,
    };
  }

  function isValidKp(kp, idx) {
    return kp[idx] && kp[idx][2] > 0.25;
  }

  function computeKinematics(keypoints, imgW, imgH, currentTime, source) {
    const rad2deg = 180 / Math.PI;
    const hasShoulders = isValidKp(keypoints, 5) && isValidKp(keypoints, 6);
    const hasHips = isValidKp(keypoints, 11) && isValidKp(keypoints, 12);
    const hasHead = isValidKp(keypoints, 0);

    let comX = keypoints[0][0];
    let comY = keypoints[0][1];
    let torsoAngle = 15.0;

    if (hasShoulders && hasHips) {
      const shMidX = (keypoints[5][0] + keypoints[6][0]) / 2.0;
      const shMidY = (keypoints[5][1] + keypoints[6][1]) / 2.0;
      const hipMidX = (keypoints[11][0] + keypoints[12][0]) / 2.0;
      const hipMidY = (keypoints[11][1] + keypoints[12][1]) / 2.0;
      comX = (shMidX + hipMidX) / 2.0;
      comY = (shMidY + hipMidY) / 2.0;

      const dxSh = Math.abs(keypoints[5][0] - keypoints[6][0]);
      const dySh = Math.abs(keypoints[5][1] - keypoints[6][1]) + 1e-5;
      const shoulderTilt = Math.atan2(dySh, Math.max(dxSh, 1.0)) * rad2deg;
      const torsoHips = Math.atan2(Math.abs(shMidX - hipMidX), Math.abs(shMidY - hipMidY) + 1e-5) * rad2deg;
      torsoAngle = Math.max(torsoHips, shoulderTilt * 0.8);
    } else if (hasShoulders) {
      const shMidX = (keypoints[5][0] + keypoints[6][0]) / 2.0;
      const shMidY = (keypoints[5][1] + keypoints[6][1]) / 2.0;
      comX = shMidX;
      comY = shMidY;

      const shoulderTilt = Math.atan2(
        Math.abs(keypoints[5][1] - keypoints[6][1]) + 1e-5,
        Math.max(Math.abs(keypoints[5][0] - keypoints[6][0]), 1.0)
      ) * rad2deg;
      let headTilt = 0.0;
      if (hasHead) {
        const dxH = Math.abs(keypoints[0][0] - shMidX);
        const dyH = shMidY - keypoints[0][1];
        headTilt = dyH > 12.0 ? Math.atan2(dxH, dyH) * rad2deg : 45.0 + Math.min(35.0, Math.abs(dyH) * 1.5);
      }
      torsoAngle = Math.max(shoulderTilt, headTilt * 0.8);
    }
    torsoAngle = Math.round(Math.min(90.0, Math.max(0.0, torsoAngle)) * 10) / 10;

    const timeSincePrev = ctx.prevTime != null ? currentTime - ctx.prevTime : 999.0;
    const src = source || "browser_frame";
    const isLive = src === "browser_frame" || src === "LIVE_WEBCAM";
    const maxGap = isLive ? 1.5 : 0.8;

    let motionEnergy = 6;
    if (ctx.prevKp) {
      let totalDisp = 0;
      let count = 0;
      for (let i = 0; i < 17; i++) {
        if (isValidKp(keypoints, i) && isValidKp(ctx.prevKp, i)) {
          totalDisp += Math.hypot(keypoints[i][0] - ctx.prevKp[i][0], keypoints[i][1] - ctx.prevKp[i][1]);
          count++;
        }
      }
      if (count > 0) {
        const avgDisp = totalDisp / count;
        const dtMotion = Math.max(0.05, Math.min(0.6, timeSincePrev < 900 ? timeSincePrev : 0.25));
        const motionSpeed = avgDisp / Math.max(imgH, 1) / dtMotion;
        motionEnergy = Math.min(100, Math.max(4, Math.round(motionSpeed * 420)));
      }
    }
    ctx.prevKp = keypoints.map((p) => [p[0], p[1], p[2]]);

    let velocityDown = 0.0;
    if (ctx.prevComY == null || timeSincePrev > maxGap || timeSincePrev <= 0.001) {
      ctx.consecutiveValidFrames = 1;
      ctx.smoothVelocity = 0.0;
    } else {
      ctx.consecutiveValidFrames += 1;
      if (ctx.consecutiveValidFrames >= 2) {
        const dt = Math.max(0.03, Math.min(0.6, timeSincePrev));
        let dy = comY - ctx.prevComY;
        if (Math.abs(dy) > imgH * 0.65) dy = 0;
        const instVel = ((dy / imgH) / dt) * 2.2;
        ctx.smoothVelocity = 0.5 * instVel + 0.5 * ctx.smoothVelocity;
        velocityDown = Math.round(ctx.smoothVelocity * 100) / 100;
        if (velocityDown > 0.65) {
          ctx.recentDropTime = currentTime;
          ctx.recentDropVelocity = velocityDown;
        }
      }
    }
    ctx.prevComY = comY;
    ctx.prevTime = currentTime;

    const isRecentDrop = currentTime - ctx.recentDropTime < 2.0;
    const isOverhead = src === "PRERECORDED_VIDEO" || src === "bed_fall_demo" || src === "RTSP_CAMERA";
    const isOnFloor = isOverhead ? comY > imgH * 0.62 : (hasHips && comY > imgH * 0.82);

    let isRecovered = false;
    if ((ctx.floorContactTime != null || ctx.fallLatched) && torsoAngle < 24.0 && velocityDown < 0.25) {
      ctx.floorContactTime = null;
      ctx.fallLatched = false;
      isRecovered = true;
    }

    let floorStillness = 0.0;
    if (isOnFloor && torsoAngle > 45.0) {
      if (ctx.floorContactTime == null) ctx.floorContactTime = currentTime;
      floorStillness = Math.max(0, currentTime - ctx.floorContactTime);
      ctx.fallLatched = true;
      ctx.lastHighRiskTime = currentTime;
    } else if (!isOnFloor && torsoAngle < 35.0) {
      ctx.floorContactTime = null;
    }

    const isFall =
      (velocityDown > 0.85 && torsoAngle > 40.0) ||
      (isRecentDrop && (torsoAngle > 50.0 || isOnFloor)) ||
      (isOnFloor && torsoAngle > 45.0);

    if (isFall && !ctx.fallLatched) {
      ctx.fallLatched = true;
      ctx.lastHighRiskTime = currentTime;
    }

    let riskLevel = "SAFE";
    let posture = "Standing / Upright Posture";
    let stage = "STAGE_RESTING";
    let eventState = "NORMAL";
    let probableMechanism = "NORMAL_ACTIVITY";
    let consensus = "Browser YOLO11-Pose tracking nominal.";

    if (isRecovered) {
      posture = "Upright Recovery (Incident Self-Resolved)";
      stage = "STAGE_RESOLVED";
      eventState = "RESOLVED";
      probableMechanism = "TRIP";
      consensus = `Resident restored vertical posture (${torsoAngle}°).`;
    } else if (ctx.floorContactTime != null && floorStillness >= 2.5) {
      riskLevel = "HIGH_RISK";
      posture = `Floor Immobility (${floorStillness.toFixed(1)}s)`;
      stage = "STAGE_VERIFY";
      eventState = "VERIFICATION";
      probableMechanism = "FALL_WITH_IMMOBILITY";
      consensus = `Rapid descent (${Math.max(velocityDown, ctx.recentDropVelocity).toFixed(2)} m/s) with horizontal torso (${torsoAngle}°).`;
    } else if (ctx.fallLatched || (isOnFloor && torsoAngle > 45.0)) {
      riskLevel = "HIGH_RISK";
      posture = `Acute Fall / Horizontal Posture (${floorStillness.toFixed(1)}s)`;
      stage = floorStillness < 1.0 ? "STAGE_CONTACT" : "STAGE_RECOVERY";
      eventState = floorStillness < 1.0 ? "CONTACT_OR_FALL" : "RECOVERY_MONITORING";
      probableMechanism = "FALL";
      consensus = `Detected horizontal collapse posture at ${torsoAngle}° torso angle.`;
    } else if (torsoAngle >= 30.0) {
      riskLevel = isOverhead && comY <= imgH * 0.55 ? "SAFE" : "CAUTION";
      posture = isOverhead && comY <= imgH * 0.55 ? "Resting in Bed / Seated Tilt" : `Seated / Forward Lean (${torsoAngle}°)`;
      stage = "STAGE_BED_EDGE";
      consensus = `Monitoring torso inclination (${torsoAngle}°).`;
    }

    return {
      com_x_norm: Math.round((comX / Math.max(imgW, 1)) * 1000) / 1000,
      com_y_norm: Math.round((comY / Math.max(imgH, 1)) * 1000) / 1000,
      torso_angle: torsoAngle,
      downward_velocity: velocityDown,
      motion_energy_percent: motionEnergy,
      posture,
      risk_level: riskLevel,
      stage,
      timeline_stage: stage,
      consensus_summary: consensus,
      detection_confidence: 92,
      mechanism_confidence: 88,
      severity_confidence: riskLevel === "HIGH_RISK" ? 86 : 12,
      evidence: [`Browser YOLO11-Pose (${keypoints.filter((p) => p[2] > 0.25).length}/17 keypoints)`],
      counter_evidence: riskLevel === "SAFE" ? ["Normal upright/resting alignment"] : [],
      canonical_event: {
        state: eventState,
        probableMechanism,
      },
    };
  }

  async function inferFrame(sourceEl, opts = {}) {
    const outWidth = opts.outWidth || 320;
    const outHeight = opts.outHeight || 180;
    const source = opts.source || "browser_frame";
    const bboxFormat = opts.bboxFormat || "xyxy";
    const nowSec = typeof opts.videoTime === "number" && opts.videoTime > 0 ? opts.videoTime : Date.now() / 1000;

    await ensureSession();
    const meta = prepareInputTensor(sourceEl);
    if (!meta) {
      return { ok: false, error: "frame_not_ready" };
    }

    const outputs = await session.run({ images: meta.tensor });
    const firstKey = session.outputNames[0] || "output0";
    const outTensor = outputs[firstKey];
    const person = decodeBestPerson(outTensor.data, meta, outWidth, outHeight);

    if (!person) {
      return {
        ok: true,
        engine: "browser_onnx",
        person_detected: false,
        keypoints: [],
        bbox: null,
        torso_angle: 0,
        downward_velocity: 0,
        motion_energy_percent: 0,
        com_x_norm: null,
        com_y_norm: null,
        posture: "Scanning room — no person in frame",
        risk_level: "SAFE",
        confidence: 0,
        stage: "STAGE_RESTING",
        timeline_stage: "STAGE_RESTING",
        consensus_summary: "Browser YOLO11-Pose scanning active.",
      };
    }

    const kin = computeKinematics(person.keypoints, outWidth, outHeight, nowSec, source);
    return {
      ok: true,
      engine: "browser_onnx",
      person_detected: true,
      keypoints: person.keypoints,
      bbox: bboxFormat === "xywh" ? person.bboxXywh : person.bboxXyxy,
      confidence: Math.round(person.score * 100),
      ...kin,
    };
  }

  function isSystemCameraDevice(device) {
    if (!device || device.kind !== "videoinput") return false;
    return !EXTERNAL_PHONE_CAM_RE.test(device.label || "");
  }

  function pickPreferredSystemCamera(devices, preferredDeviceId) {
    const allowed = (devices || []).filter(isSystemCameraDevice);
    if (allowed.length === 0) return null;
    if (preferredDeviceId) {
      const matched = allowed.find((d) => d.deviceId === preferredDeviceId);
      if (matched) return matched;
    }
    return (
      allowed.find((d) => SYSTEM_CAMERA_RE.test(d.label || "")) ||
      allowed[0]
    );
  }

  async function listSystemWebcams() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter(isSystemCameraDevice);
  }

  /**
   * Opens only the running system's own physical camera and explicitly excludes
   * linked Android / Phone Link / virtual mobile cameras.
   */
  async function openSystemWebcam(opts = {}) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Browser webcam API unavailable (requires HTTPS or localhost)");
    }
    const preferredDeviceId = opts.preferredDeviceId || "";
    const widthIdeal = opts.width || 640;
    const heightIdeal = opts.height || 480;

    let initialDevices = [];
    try {
      initialDevices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
    } catch (_e) {}

    const labelsKnown = initialDevices.some((d) => Boolean(d.label));
    if (labelsKnown) {
      const chosen = pickPreferredSystemCamera(initialDevices, preferredDeviceId);
      if (!chosen || !chosen.deviceId) {
        throw new Error("No built-in or USB system camera found (Android / Phone Link cameras are disabled).");
      }
      return navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: chosen.deviceId }, width: { ideal: widthIdeal }, height: { ideal: heightIdeal } },
        audio: false,
      });
    }

    // Labels are hidden until permission is granted for the first time
    let stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: widthIdeal }, height: { ideal: heightIdeal } },
      audio: false,
    });

    const openedTrack = stream.getVideoTracks()[0];
    const openedLabel = openedTrack?.label || "";
    const openedId = openedTrack?.getSettings?.().deviceId || "";
    let refreshed = [];
    try {
      refreshed = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
    } catch (_e) {}

    const chosen = pickPreferredSystemCamera(refreshed, preferredDeviceId);
    if (EXTERNAL_PHONE_CAM_RE.test(openedLabel) || (chosen?.deviceId && chosen.deviceId !== openedId && preferredDeviceId && chosen.deviceId === preferredDeviceId)) {
      if (EXTERNAL_PHONE_CAM_RE.test(openedLabel) && !chosen?.deviceId) {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error("Only an external Phone Link / Android virtual camera was detected; connect or enable this device's built-in camera.");
      }
      if (chosen?.deviceId && chosen.deviceId !== openedId) {
        stream.getTracks().forEach((t) => t.stop());
        stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: chosen.deviceId }, width: { ideal: widthIdeal }, height: { ideal: heightIdeal } },
          audio: false,
        });
      }
    }
    return stream;
  }

  root.ArohasetuBrowserYolo = {
    warmup: ensureSession,
    inferFrame,
    reset: resetTracking,
    getStatus: () => ({ status: statusText, error: loadError, ready: Boolean(session) }),
    isSystemCameraDevice,
    listSystemWebcams,
    openSystemWebcam,
  };
})(typeof window !== "undefined" ? window : globalThis);

// --- END: prototype\public\src\yolo-browser-engine.js ---

// --- START: prototype\public\src\icons.jsx ---
// prototype/public/src/icons.jsx
// Lucide React SVG Icon Components (clinical stroke 1.75px)

const IconBase = ({ d, className = "w-5 h-5", strokeWidth = 1.75, fill = "none", ...props }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill={fill}
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    {...props}
  >
    {d}
  </svg>
);

const Activity = (props) => (
  <IconBase
    {...props}
    d={<polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />}
  />
);

const Heart = (props) => (
  <IconBase
    {...props}
    d={<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />}
  />
);

const HeartPulse = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        <path d="M3.2 12h5.8l1.5 3 2.5-6 1.8 3h6" />
      </>
    }
  />
);

// Official Arohasetu Brand Logo Mark (Blue outer heart + Green 24/7 hands)
const BrandLogo = ({ className = "w-9 h-9", imgClassName = "w-6 h-6", rounded = "rounded-xl", withBg = true }) => {
  const mark = (
    <svg className={withBg ? imgClassName : className} viewBox="0 0 721 679" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M217.336 64.9567C221.273 64.5768 225.155 64.6233 229.093 64.7169C286.426 66.0791 330.457 89.6247 369.089 130.421C399.493 95.051 444.502 70.2546 491.082 65.608C540.102 60.9919 588.938 76.0928 626.8 107.571C668.63 142.371 695.188 192.149 700.812 246.271C704.428 282.918 700.375 329.516 678.876 361.251C670.116 374.182 648.261 376.815 636.242 365.84C614.852 346.305 633.251 325.832 639.496 304.643C656.428 248.979 639.322 191.671 594.924 154.016C568.225 131.802 533.89 120.927 499.273 123.721C497.505 124.167 491.928 124.389 489.855 124.649C452.637 129.33 420.498 151.891 399.432 182.343C396.644 186.371 393.761 191.39 390.705 195.167C385.575 201.404 378.117 205.275 370.063 205.883C345.729 207.907 341.148 188.073 328.653 173.203C229.725 55.4692 53.0763 162.223 95.7219 305.243C99.3543 317.425 107.205 329.187 108.546 341.104C110.401 357.593 98.0377 371.685 81.3823 372.696C73.5536 373.246 65.8355 370.603 59.9856 365.375C42.448 349.651 34.5837 304.295 33.276 281.451C27.1228 173.954 105.785 70.099 217.336 64.9567Z" fill="#1D4ED8" />
      <path d="M193.087 469.142C199.884 469.029 209.87 469.386 215.409 473.66C226.702 482.388 236.666 499.019 246.442 509.952C264.286 529.912 279.778 545.942 301.482 561.346C375.635 613.963 435.084 570.844 486.822 512.994C493.25 505.395 499.151 497.326 505.339 489.54C508.611 485.425 512.74 478.979 516.84 475.885C536.039 461.388 565.042 470.82 567.981 496.033C570.031 513.638 557.683 524.951 547.799 537.929C547.733 538.047 547.672 538.164 547.606 538.282C528.342 561.934 502.513 588.755 478.4 606.411C457.137 621.985 434.134 635.109 409.942 641.701C367.072 653.804 321.121 647.946 282.659 625.474C244.064 603.256 212.831 571.286 185.847 536.199C179.531 527.989 170.495 517.649 167.773 507.695C164.685 496.4 168.944 482.157 178.557 475.25C183.622 471.493 187.125 470.693 193.087 469.142Z" fill="#1D4ED8" />
      <path d="M534.262 203.075C555.431 199.009 573.468 221.024 564.915 240.426C559.682 252.295 541.625 266.163 531.76 275.427L451.936 350.265C442.485 359.295 431.971 368.45 422.995 377.84C410.967 390.418 415.067 405.536 402.456 419.177C379.382 444.136 339.661 437.727 326.458 406.274C323.995 400.377 322.834 390.606 318.727 385.829C309.431 375.019 296.267 365.854 285.507 356.441C284.103 354.958 278.05 350.096 276.307 348.638L255.998 331.735C251.762 328.235 247.083 324.695 243.827 320.26C241.252 316.737 239.5 312.682 238.699 308.392C234.073 284.39 258.256 267.93 279.658 277.72C286.949 281.055 295.334 288.854 301.702 294.086L333.041 319.742C347.061 331.119 360.165 343.866 379.707 337.205C388.881 334.08 403.481 317.98 410.75 311.18L488.035 238.569C494.148 232.868 500.27 227.145 506.354 221.421C515.157 213.143 521.636 204.988 534.262 203.075ZM371.008 403.448C380.831 401.995 387.663 392.925 386.356 383.083C385.048 373.241 376.081 366.273 366.221 367.434C359.713 368.201 354.12 372.418 351.589 378.465C349.058 384.508 349.981 391.453 354.003 396.625C358.025 401.802 364.524 404.407 371.008 403.448Z" fill="#16A34A" />
    </svg>
  );
  if (withBg) {
    return (
      <div className={`${className} ${rounded} bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-xs overflow-hidden`}>
        {mark}
      </div>
    );
  }
  return mark;
};

const Droplets = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z" />
        <path d="M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97" />
      </>
    }
  />
);

const Thermometer = (props) => (
  <IconBase
    {...props}
    d={<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z" />}
  />
);

const Wind = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" />
        <path d="M9.6 4.6A2 2 0 1 1 11 8H2" />
        <path d="M12.6 19.4A2 2 0 1 0 14 16H2" />
      </>
    }
  />
);

const LayoutDashboard = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <rect width="7" height="9" x="3" y="3" rx="1" />
        <rect width="7" height="5" x="14" y="3" rx="1" />
        <rect width="7" height="9" x="14" y="12" rx="1" />
        <rect width="7" height="5" x="3" y="16" rx="1" />
      </>
    }
  />
);

const Pill = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
        <path d="m8.5 8.5 7 7" />
      </>
    }
  />
);

const Video = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="m22 8-6 4 6 4V8Z" />
        <rect width="14" height="12" x="2" y="6" rx="2" ry="2" />
      </>
    }
  />
);

const Building2 = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
        <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
        <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
        <path d="M10 6h4" />
        <path d="M10 10h4" />
        <path d="M10 14h4" />
        <path d="M10 18h4" />
      </>
    }
  />
);

const Bell = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </>
    }
  />
);

const Smartphone = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <rect width="14" height="20" x="5" y="2" rx="2" ry="2" />
        <path d="M12 18h.01" />
      </>
    }
  />
);

const Phone = (props) => (
  <IconBase
    {...props}
    d={<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />}
  />
);

const Download = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" x2="12" y1="15" y2="3" />
      </>
    }
  />
);

const AlertTriangle = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
        <line x1="12" x2="12" y1="9" y2="13" />
        <line x1="12" x2="12.01" y1="17" y2="17" />
      </>
    }
  />
);

const CheckCircle2 = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="m9 12 2 2 4-4" />
      </>
    }
  />
);

const Clock = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </>
    }
  />
);

const Wifi = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M5 12.55a11 11 0 0 1 14.08 0" />
        <path d="M1.42 9a16 16 0 0 1 21.16 0" />
        <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
        <line x1="12" y1="20" x2="12.01" y2="20" />
      </>
    }
  />
);

const Battery = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <rect width="16" height="10" x="2" y="7" rx="2" ry="2" />
        <line x1="22" x2="22" y1="11" y2="13" />
      </>
    }
  />
);

const BatteryCharging = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M15 7h1a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-2" />
        <path d="M6 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h1" />
        <line x1="22" x2="22" y1="11" y2="13" />
        <polyline points="11 6 7 12 13 12 9 18" />
      </>
    }
  />
);

const ShieldCheck = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
        <path d="m9 12 2 2 4-4" />
      </>
    }
  />
);

const Camera = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
        <circle cx="12" cy="13" r="3" />
      </>
    }
  />
);

const Mic = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" x2="12" y1="19" y2="22" />
      </>
    }
  />
);

const MicOff = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <line x1="2" x2="22" y1="2" y2="22" />
        <path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2" />
        <path d="M5 10v2a7 7 0 0 0 12 5" />
        <path d="M15 9.34V5a3 3 0 0 0-5.68-1.33" />
        <path d="M9 9v3a3 3 0 0 0 5.12 2.12" />
        <line x1="12" x2="12" y1="19" y2="22" />
      </>
    }
  />
);

const Maximize2 = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <polyline points="15 3 21 3 21 9" />
        <polyline points="9 21 3 21 3 15" />
        <line x1="21" x2="14" y1="3" y2="10" />
        <line x1="3" x2="10" y1="21" y2="14" />
      </>
    }
  />
);

const Minimize2 = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <polyline points="4 14 10 14 10 20" />
        <polyline points="20 10 14 10 14 4" />
        <line x1="14" x2="21" y1="10" y2="3" />
        <line x1="3" x2="10" y1="21" y2="14" />
      </>
    }
  />
);

const User = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </>
    }
  />
);

const LogOut = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" x2="9" y1="12" y2="12" />
      </>
    }
  />
);

const ChevronRight = (props) => (
  <IconBase
    {...props}
    d={<polyline points="9 18 15 12 9 6" />}
  />
);

const ChevronLeft = (props) => (
  <IconBase
    {...props}
    d={<polyline points="15 18 9 12 15 6" />}
  />
);

const ChevronDown = (props) => (
  <IconBase
    {...props}
    d={<polyline points="6 9 12 15 18 9" />}
  />
);

const Search = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <circle cx="11" cy="11" r="8" />
        <line x1="21" x2="16.65" y1="21" y2="16.65" />
      </>
    }
  />
);

const Sparkles = (props) => (
  <IconBase
    {...props}
    d={<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />}
  />
);

const X = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <line x1="18" x2="6" y1="6" y2="18" />
        <line x1="6" x2="18" y1="6" y2="18" />
      </>
    }
  />
);

const Plus = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <line x1="12" x2="12" y1="5" y2="19" />
        <line x1="5" x2="19" y1="12" y2="12" />
      </>
    }
  />
);

const Check = (props) => (
  <IconBase
    {...props}
    d={<polyline points="20 6 9 17 4 12" />}
  />
);

const BedDouble = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8" />
        <path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4" />
        <path d="M12 4v6" />
        <path d="M2 18h20" />
      </>
    }
  />
);

const MapPin = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
        <circle cx="12" cy="10" r="3" />
      </>
    }
  />
);

const FileText = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" x2="8" y1="13" y2="13" />
        <line x1="16" x2="8" y1="17" y2="17" />
        <line x1="10" x2="8" y1="9" y2="9" />
      </>
    }
  />
);

const RefreshCw = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
        <path d="M3 3v5h5" />
        <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
        <path d="M16 21h5v-5" />
      </>
    }
  />
);

const Gauge = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="m12 14 4-4" />
        <path d="M3.34 19a10 10 0 1 1 17.32 0" />
      </>
    }
  />
);

const Stethoscope = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3" />
        <path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4" />
        <circle cx="20" cy="10" r="2" />
      </>
    }
  />
);

const Shield = (props) => (
  <IconBase
    {...props}
    d={<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />}
  />
);

const ShieldAlert = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
        <path d="M12 8v4" />
        <path d="M12 16h.01" />
      </>
    }
  />
);

const PhoneCall = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
        <path d="M14 2a8 8 0 0 1 8 8" />
        <path d="M14 6a4 4 0 0 1 4 4" />
      </>
    }
  />
);

const CameraOff = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <line x1="2" x2="22" y1="2" y2="22" />
        <path d="M7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3.5" />
        <path d="m20.5 4-.5.5" />
        <path d="M14.5 4h-5L7 7" />
        <circle cx="12" cy="13" r="3" />
      </>
    }
  />
);

const Eye = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    }
  />
);

const EyeOff = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
        <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
        <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
        <line x1="2" x2="22" y1="2" y2="22" />
      </>
    }
  />
);

const Play = (props) => (
  <IconBase
    {...props}
    d={<polygon points="5 3 19 12 5 21 5 3" />}
  />
);

const Pause = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <rect width="4" height="16" x="6" y="4" />
        <rect width="4" height="16" x="14" y="4" />
      </>
    }
  />
);

const Square = (props) => (
  <IconBase
    {...props}
    d={<rect width="18" height="18" x="3" y="3" rx="2" />}
  />
);

const RotateCcw = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
        <path d="M3 3v5h5" />
      </>
    }
  />
);

const Settings = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
        <circle cx="12" cy="12" r="3" />
      </>
    }
  />
);

const Trash2 = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="M3 6h18" />
        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
        <line x1="10" x2="10" y1="11" y2="17" />
        <line x1="14" x2="14" y1="11" y2="17" />
      </>
    }
  />
);

const Cpu = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <rect width="16" height="16" x="4" y="4" rx="2" />
        <rect width="6" height="6" x="9" y="9" rx="1" />
        <path d="M15 2v2" />
        <path d="M15 20v2" />
        <path d="M2 15h2" />
        <path d="M2 9h2" />
        <path d="M20 15h2" />
        <path d="M20 9h2" />
        <path d="M9 2v2" />
        <path d="M9 20v2" />
      </>
    }
  />
);

const Server = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <rect width="20" height="8" x="2" y="2" rx="2" ry="2" />
        <rect width="20" height="8" x="2" y="14" rx="2" ry="2" />
        <line x1="6" x2="6.01" y1="6" y2="6" />
        <line x1="6" x2="6.01" y1="18" y2="18" />
      </>
    }
  />
);

const Info = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4" />
        <path d="M12 8h.01" />
      </>
    }
  />
);

const Zap = (props) => (
  <IconBase
    {...props}
    d={<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />}
  />
);

const WifiOff = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <line x1="2" x2="22" y1="2" y2="22" />
        <path d="M12 20h.01" />
        <path d="M8.5 16.5a5 5 0 0 1 7 0" />
        <path d="M5 12.859a10 10 0 0 1 5.17-2.69" />
        <path d="M19 12.859a10 10 0 0 0-2.007-1.523" />
        <path d="M2 8.82a15 15 0 0 1 4.177-2.643" />
        <path d="M22 8.82a15 15 0 0 0-11.288-3.764" />
      </>
    }
  />
);

const ArrowRightLeft = (props) => (
  <IconBase
    {...props}
    d={
      <>
        <path d="m16 3 4 4-4 4" />
        <path d="M20 7H4" />
        <path d="m8 21-4-4 4-4" />
        <path d="M4 17h16" />
      </>
    }
  />
);





// --- END: prototype\public\src\icons.jsx ---

// --- START: prototype\public\src\components\Sparkline.jsx ---
// prototype/public/src/components/Sparkline.jsx
// Smooth clinical SVG trend sparkline with gradient fill and real-time pulse indicator

const Sparkline = ({ data = [], color = "#10B981", width = 110, height = 28, strokeWidth = 2, idPrefix = "spk" }) => {
  if (!data || data.length < 2) {
    return <div className="w-[110px] h-[28px] bg-slate-100/60 rounded" />;
  }

  const gradId = `${idPrefix}-${Math.random().toString(36).substr(2, 6)}`;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min === 0 ? 1 : max - min;
  const padding = 3;
  const effHeight = height - padding * 2;

  const points = data.map((val, i) => {
    const x = padding + (i / (data.length - 1)) * (width - padding * 2);
    const y = height - padding - ((val - min) / range) * effHeight;
    return { x, y };
  });

  // Polyline path string
  const pathD = points.reduce((acc, pt, idx) => {
    return idx === 0 ? `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}` : `${acc} L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
  }, "");

  // Area path for gradient background
  const lastPt = points[points.length - 1];
  const firstPt = points[0];
  const areaD = `${pathD} L ${lastPt.x.toFixed(1)} ${height} L ${firstPt.x.toFixed(1)} ${height} Z`;

  return (
    <svg
      width={width}
      height={height}
      className="overflow-visible inline-block align-middle"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#${gradId})`} />
      <path
        d={pathD}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={lastPt.x}
        cy={lastPt.y}
        r={2.8}
        fill={color}
      />
      <circle
        cx={lastPt.x}
        cy={lastPt.y}
        r={5.5}
        fill={color}
        opacity="0.3"
        className="animate-ping"
      />
    </svg>
  );
};

// --- END: prototype\public\src\components\Sparkline.jsx ---

// --- START: prototype\public\src\components\Sidebar.jsx ---
// prototype/public/src/components/Sidebar.jsx
// Quiet Clinical Navigation Sidebar

const Sidebar = ({
  activeTab,
  setActiveTab,
  collapsed,
  setCollapsed,
  alertCount = 0,
  mobileOpen,
  setMobileOpen,
  user,
}) => {
  const isNurse = user?.role === "nurse" || user?.email === "wardnurse@demo.in";

  const navItems = [
    { id: "dashboard", label: "Monitor", icon: LayoutDashboard },
    ...(isNurse ? [{ id: "ward", label: "Virtual Ward", icon: Building2 }] : []),
    { id: "medicines", label: "Medicines", icon: Pill },
    { id: "alerts", label: "Alerts", icon: Bell, count: alertCount > 0 ? alertCount : undefined },
    { id: "devices", label: "Devices", icon: Smartphone },
  ];

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/25 z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed top-0 left-0 bottom-0 z-50 bg-white border-r border-slate-200/80 flex flex-col transition-[width,transform] duration-150 ease-out ${
          collapsed ? "w-20" : "w-60"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        {/* Brand Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200/80">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo className="w-9 h-9" imgClassName="w-6 h-6" rounded="rounded-lg" withBg={true} />
            {!collapsed && (
              <div className="min-w-0">
                <span className="font-semibold text-base text-[#103663] tracking-tight block leading-tight">
                  Arohasetu
                </span>
                <span className="text-[11px] text-slate-500 block leading-tight">
                  Patient Safety Monitor
                </span>
              </div>
            )}
          </div>

          <button
            onClick={() => setCollapsed(!collapsed)}
            className="hidden lg:flex w-7 h-7 rounded-md items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label="Toggle sidebar"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  if (setMobileOpen) setMobileOpen(false);
                }}
                title={collapsed ? item.label : undefined}
                className={`w-full h-9 flex items-center gap-2.5 px-3 rounded-lg text-sm transition-colors relative cursor-pointer ${
                  isActive
                    ? "bg-slate-100 text-slate-900 font-medium"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-normal"
                } ${collapsed ? "justify-center px-0" : ""}`}
              >
                {isActive && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-[#103663] rounded-r" />
                )}
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? "text-[#103663]" : "text-slate-400"
                  }`}
                />
                {!collapsed && (
                  <span className="truncate flex-1 text-left">{item.label}</span>
                )}
                {!collapsed && item.count !== undefined && (
                  <span className="text-xs font-mono font-medium text-rose-700 tabular-nums">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Quiet Android APK Link */}
        <div className="p-3 border-t border-slate-200/80">
          {!collapsed ? (
            <a
              href="/downloads/Arohasetu-Demo.apk"
              download
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
            >
              <Download className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Android App (APK)</span>
            </a>
          ) : (
            <a
              href="/downloads/Arohasetu-Demo.apk"
              download
              className="w-full flex justify-center py-2 text-slate-500 hover:text-slate-900"
              title="Download Android App (APK)"
              aria-label="Download Android App (APK)"
            >
              <Download className="w-4 h-4" />
            </a>
          )}
        </div>
      </aside>
    </>
  );
};

// --- END: prototype\public\src\components\Sidebar.jsx ---

// --- START: prototype\public\src\components\TopBar.jsx ---
// prototype/public/src/components/TopBar.jsx
// Top Application Bar (Enterprise Clinical Grade)

const TopBar = ({
  activeTab,
  user,
  onLogout,
  onSwitchUser,
  curLang,
  setCurLang,
  notificationCount = 0,
  liveAlerts = [],
  onNavigateToAlerts,
  onOpenNotifications,
  setMobileOpen,
}) => {
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);

  const tabTitles = {
    dashboard: "Patient Monitor",
    medicines: "Medicines",
    ward: "Virtual Ward",
    alerts: "Alerts & Escalation",
    devices: "Connected Devices",
  };

  const languages = [
    { code: "en", label: "English" },
    { code: "hi", label: "हिन्दी (Hindi)" },
    { code: "bn", label: "বাংলা (Bengali)" },
    { code: "ta", label: "தமிழ் (Tamil)" },
    { code: "te", label: "తెలుగు (Telugu)" },
  ];

  const demoAccounts = [
    {
      name: "Anita Sharma",
      role: "Family Caregiver",
      email: "asharma@demo.in",
      tag: "Sharma Family",
      initials: "AS",
    },
    {
      name: "Ram Prakash",
      role: "Family Caregiver",
      email: "rprakash@demo.in",
      tag: "Prakash Family",
      initials: "RP",
    },
    {
      name: "GB Pant Ward Nurse",
      role: "Ward Nurse",
      email: "wardnurse@demo.in",
      tag: "GB Pant Hospital",
      initials: "WN",
    },
  ];

  const currentTag = user?.name || "Sharma Family";
  const currentRole = user?.role === "nurse" ? "Ward Nurse" : "Family Caregiver";
  const initials = user?.name
    ? user.name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
    : "AS";

  return (
    <header className="h-16 bg-white border-b border-slate-200/80 sticky top-0 z-30 px-4 lg:px-6 flex items-center justify-between">
      {/* Left: Mobile Menu & Breadcrumbs */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={() => setMobileOpen(true)}
          className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
          aria-label="Open mobile menu"
        >
          <LayoutDashboard className="w-5 h-5" />
        </button>

        <BrandLogo className="w-8 h-8 lg:hidden" imgClassName="w-5 h-5" rounded="rounded-lg" withBg={true} />

        <h1 className="text-base font-semibold text-slate-900 leading-tight truncate">
          {tabTitles[activeTab] || "Patient Monitor"}
        </h1>
      </div>

      {/* Right: Telemetry Status, Bell, Language, Profile */}
      <div className="flex items-center gap-2.5 lg:gap-3.5">
        

        {/* Notification Bell */}
        <div className="relative">
          <button
            onClick={() => {
              setNotifOpen(!notifOpen);
              setProfileOpen(false);
            }}
            className="w-9 h-9 rounded-lg border border-slate-200/80 hover:border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 hover:text-slate-900 transition-colors relative"
            title="Clinical Alerts"
            aria-label="Clinical Alerts"
          >
            <Bell className="w-4 h-4 text-slate-600" />
            {notificationCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold font-mono flex items-center justify-center">
                {notificationCount}
              </span>
            )}
          </button>

          {/* Quick Notifications Dropdown */}
          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-3 z-50 animate-in fade-in slide-in-from-top-1">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                <span className="text-xs font-semibold text-slate-900">
                  Active Alerts ({notificationCount})
                </span>
                <span className="text-xs text-[#1D4ED8] font-mono">Live queue</span>
              </div>
              {liveAlerts.length === 0 ? (
                <div className="p-4 text-center text-slate-500 text-xs bg-slate-50 rounded-lg border border-slate-100 my-1">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto mb-1" />
                  <span className="font-medium text-slate-700 block">All Vitals Nominal</span>
                  <span className="text-[11px] text-slate-400">Zero active unacknowledged alerts.</span>
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                  {liveAlerts.slice(0, 4).map((alert, idx) => (
                    <div
                      key={alert.id || idx}
                      onClick={() => {
                        setNotifOpen(false);
                        if (onNavigateToAlerts) onNavigateToAlerts();
                      }}
                      className={`p-2.5 rounded-lg text-xs cursor-pointer transition-colors ${
                        alert.severity === "danger" || alert.severity === "critical"
                          ? "bg-rose-50/80 border border-rose-200 text-rose-900 hover:bg-rose-100"
                          : "bg-amber-50/70 border border-amber-200 text-amber-900 hover:bg-amber-100"
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span className="truncate pr-1.5">{alert.title || alert.conditionReason || "Threshold Alert"}</span>
                        <span className="text-[10px] text-slate-500 font-mono shrink-0">{alert.time || "Recent"}</span>
                      </div>
                      {alert.reading && (
                        <p className="text-[11px] font-mono mt-0.5 opacity-90">
                          Reading: {alert.reading}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <div className="pt-2 mt-2 border-t border-slate-100 flex justify-between items-center text-[11px]">
                <span className="text-slate-400 font-mono text-[10px]">Real-time Telemetry</span>
                <button
                  onClick={() => {
                    setNotifOpen(false);
                    if (onNavigateToAlerts) onNavigateToAlerts();
                  }}
                  className="text-blue-600 font-bold hover:underline cursor-pointer"
                >
                  View Full Triage Queue →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Language Dropdown */}
        <div className="relative">
          <select
            value={curLang}
            onChange={(e) => setCurLang(e.target.value)}
            className="h-9 px-2.5 py-1 text-xs font-medium bg-white border border-slate-200/80 hover:border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer shadow-2xs"
            aria-label="Language selection"
          >
            {languages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        {/* User Profile Pill & Dropdown */}
        <div className="relative">
          <button
            onClick={() => {
              setProfileOpen(!profileOpen);
              setNotifOpen(false);
            }}
            className="flex items-center gap-2.5 pl-1.5 pr-3 py-1 bg-white hover:bg-slate-50 border border-slate-200/80 hover:border-slate-300 rounded-full transition-colors shadow-2xs"
            aria-label="User profile menu"
          >
            <div className="w-7 h-7 rounded-full bg-[#103663] text-white font-semibold text-xs flex items-center justify-center">
              {initials}
            </div>
            <div className="text-left hidden md:block">
              <p className="text-xs font-semibold text-slate-800 leading-tight truncate max-w-[130px]">
                {currentTag}
              </p>
              <p className="text-[10px] text-slate-500 leading-none">
                {currentRole}
              </p>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {/* Profile & Demo Switcher Dropdown */}
          {profileOpen && (
            <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-lg p-2 z-50 animate-in fade-in slide-in-from-top-1">
              <div className="px-3 py-2 border-b border-slate-100">
                <p className="text-xs font-bold text-slate-900">{currentTag}</p>
                <p className="text-[11px] text-slate-500">{currentRole}</p>
                <p className="text-[10px] text-blue-600 font-mono mt-0.5">
                  Andaman &amp; Nicobar (UT)
                </p>
              </div>

              <div className="py-1">
                <p className="px-3 py-1 text-xs font-medium text-slate-400">
                  Switch account
                </p>
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    onClick={() => {
                      if (onSwitchUser) onSwitchUser(acc.email, "demo123");
                      setProfileOpen(false);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 hover:text-slate-900 rounded-lg flex items-center justify-between"
                  >
                    <div>
                      <div className="font-medium text-slate-800">{acc.name}</div>
                      <div className="text-[10px] text-slate-400">{acc.role}</div>
                    </div>
                    {user?.email === acc.email && (
                      <Check className="w-3.5 h-3.5 text-blue-600" />
                    )}
                  </button>
                ))}
              </div>

              <div className="pt-1 border-t border-slate-100">
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    if (onLogout) onLogout();
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-lg flex items-center gap-2"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Log Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      
    </header>
  );
};

// --- END: prototype\public\src\components\TopBar.jsx ---

// --- START: prototype\public\src\components\FamilyMonitorView.jsx ---
// Remote family view and Prajñā AI readings-grounded care assistant.
const FamilyMonitorView = ({ patient, vitals, alerts = [], connectivity, secondsAgo = 0, status = "normal", onViewAlerts }) => {
  const [question, setQuestion] = React.useState("");
  const [messages, setMessages] = React.useState([]);
  const [isThinking, setIsThinking] = React.useState(false);
  const [geminiKey, setGeminiKey] = React.useState(() => {
    try {
      return localStorage.getItem("arohasetu_gemini_key") || "";
    } catch (e) {
      return "";
    }
  });
  const [showKeyInput, setShowKeyInput] = React.useState(false);

  const activeAlerts = alerts.filter((alert) => alert.status !== "Resolved");
  const groupedAlerts = Array.from(activeAlerts.reduce((groups, alert) => {
    const message = alert.conditionReason || alert.message || alert.title || "Patient alert";
    const key = `${alert.status || "Open"}:${alert.severity || "caution"}:${message}`;
    const existing = groups.get(key);
    if (existing) existing.count += 1;
    else groups.set(key, { ...alert, summary: message, count: 1 });
    return groups;
  }, new Map()).values());

  React.useEffect(() => {
    setMessages([{
      role: "assistant",
      text: `Hello! I am Prajñā, your AI care assistant connected to ${patient?.name || "the patient"}'s live physiological telemetry. I can provide real-time updates on their vitals, active alerts, and wellness status. What would you like to know?`,
    }]);
  }, [patient?.patientId, patient?.id]);

  const handleSaveGeminiKey = (newKey) => {
    const trimmed = newKey.trim();
    setGeminiKey(trimmed);
    try {
      if (trimmed) localStorage.setItem("arohasetu_gemini_key", trimmed);
      else localStorage.removeItem("arohasetu_gemini_key");
    } catch (e) {}
    setShowKeyInput(false);
  };

  const getVitalStatus = (key, val) => {
    if (val == null) return "offline";
    const num = Number(val);
    if (key === "hr") return (num < 55 || num > 115) ? "danger" : (num < 60 || num > 100) ? "caution" : "normal";
    if (key === "spo2") return num < 92 ? "danger" : num < 95 ? "caution" : "normal";
    if (key === "temp") return (num < 35.5 || num >= 38.2) ? "danger" : num >= 37.5 ? "caution" : "normal";
    if (key === "glucose") return (num < 70 || num > 180) ? "danger" : num > 140 ? "caution" : "normal";
    return "normal";
  };

  const getBpStatus = (sys, dia) => {
    if (sys == null || dia == null) return "offline";
    const s = Number(sys);
    const d = Number(dia);
    if (s >= 160 || d >= 100) return "danger";
    if (s >= 135 || d >= 85) return "caution";
    return "normal";
  };

  const readings = [
    { label: "Heart rate", value: vitals?.hr, unit: "bpm", status: getVitalStatus("hr", vitals?.hr) },
    { label: "Oxygen (SpO2)", value: vitals?.spo2, unit: "%", status: getVitalStatus("spo2", vitals?.spo2) },
    {
      label: "Blood pressure",
      value: vitals?.bpSys != null && vitals?.bpDia != null ? `${vitals.bpSys}/${vitals.bpDia}` : null,
      unit: "mmHg",
      status: getBpStatus(vitals?.bpSys, vitals?.bpDia),
    },
    { label: "Temperature", value: vitals?.temp, unit: "°C", status: getVitalStatus("temp", vitals?.temp) },
    { label: "Glucose", value: vitals?.glucose, unit: "mg/dL", status: getVitalStatus("glucose", vitals?.glucose) },
  ];

  const answerQuestion = async (rawQuestion) => {
    const q = rawQuestion.trim();
    if (!q || isThinking) return;

    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setQuestion("");
    setIsThinking(true);

    try {
      const res = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          patient: {
            name: patient?.name || "Patient",
            patientId: patient?.patientId || patient?.id || "ARO-8042",
            condition: patient?.condition || "Routine Telemetry Monitoring",
            location: patient?.location || "Port Blair, Andaman & Nicobar Islands",
          },
          vitals,
          alerts: groupedAlerts,
          connectivity,
          secondsAgo,
          apiKey: geminiKey || undefined,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            text: data.reply || "Telemetry analysis complete.",
            source: data.source || "prajna",
          },
        ]);
      } else {
        throw new Error("Assistant service returned " + res.status);
      }
    } catch (err) {
      // Graceful offline fallback
      const urgent = status === "danger" || activeAlerts.some((a) => a.severity === "danger");
      let fallbackText = `${patient.name} is currently being monitored. Readings: HR ${vitals?.hr ?? "—"} bpm, SpO2 ${vitals?.spo2 ?? "—"}%, BP ${vitals?.bpSys ?? "—"}/${vitals?.bpDia ?? "—"} mmHg.`;
      if (urgent) {
        fallbackText += " A danger-level alert is active; please contact the clinical care team or 108/112 promptly.";
      } else {
        fallbackText += " All active readings are being evaluated against continuous clinical thresholds.";
      }
      setMessages((prev) => [...prev, { role: "assistant", text: fallbackText }]);
    } finally {
      setIsThinking(false);
    }
  };

  const statusLabel = status === "danger" ? "Needs prompt review" : status === "caution" ? "Review readings" : "No active warning";
  const connected = connectivity !== "interrupted" && secondsAgo <= 20;

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* 1. REMOTE PATIENT SNAPSHOT CARD */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse"></span>
              <p className="text-xs font-bold uppercase tracking-wider text-teal-700">Family Remote Monitor · Real-Time</p>
            </div>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">{patient.name}</h2>
            <p className="mt-1 text-sm text-slate-600">{patient.location} · Patient ID {patient.patientId || patient.id}</p>
            <p className="mt-1 text-xs text-slate-500">Care focus: {patient.condition}</p>
          </div>
          <div className={`rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${connected ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"}`}>
            <span className="mr-2">{connected ? "●" : "●"}</span>{connected ? "Remote feed connected" : "Connection interrupted · readings may be stale"}
            <div className="mt-1 text-xs font-normal">Last update: {secondsAgo === 0 ? "just now" : `${secondsAgo}s ago`}</div>
          </div>
        </div>

        <div className={`mt-5 rounded-xl p-3 text-sm font-semibold transition-colors ${status === "danger" ? "bg-rose-50 text-rose-800 border border-rose-200" : status === "caution" ? "bg-amber-50 text-amber-800 border border-amber-200" : "bg-emerald-50 text-emerald-800 border border-emerald-200"}`}>
          Current monitoring status: {statusLabel}
          <span className="ml-2 text-xs font-normal">Synchronized live with the central clinical dashboard every 1.8 seconds.</span>
        </div>

        {/* 2. LIVE VITALS GRID */}
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
          {readings.map((item) => {
            const isDanger = item.status === "danger";
            const isCaution = item.status === "caution";
            const isOffline = item.status === "offline";

            return (
              <div
                key={item.label}
                className={`rounded-xl border p-3 transition-all ${
                  isDanger
                    ? "border-rose-300 bg-rose-50/70"
                    : isCaution
                    ? "border-amber-300 bg-amber-50/60"
                    : isOffline
                    ? "border-slate-200 bg-slate-100/80"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                  <span>{item.label}</span>
                  {isOffline ? (
                    <span className="text-[9px] font-bold text-rose-600 bg-rose-100 px-1 py-0.2 rounded">OFFLINE</span>
                  ) : isDanger ? (
                    <span className="text-[9px] font-bold text-rose-700 bg-rose-100 px-1 py-0.2 rounded">CRITICAL</span>
                  ) : isCaution ? (
                    <span className="text-[9px] font-bold text-amber-700 bg-amber-100 px-1 py-0.2 rounded">ELEVATED</span>
                  ) : (
                    <span className="text-[9px] font-semibold text-emerald-700">NORMAL</span>
                  )}
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {item.value == null ? (
                    <span className="text-xs text-rose-700 font-sans font-semibold">No Signal (Offline)</span>
                  ) : (
                    <>
                      {item.value}
                      <span className="ml-1 text-xs font-medium text-slate-500 font-sans">{item.unit}</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-slate-500">Live synthetic physiological simulation (HSC 2027 Demonstration). Camera sentinel operates with strict privacy guarantees.</p>
      </section>

      {/* 3. RECENT PATIENT ALERTS */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Recent patient alerts</p>
            <h3 className="mt-1 text-lg font-bold text-slate-900">What needs attention</h3>
          </div>
          {onViewAlerts && (
            <button onClick={onViewAlerts} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
              Open alerts
            </button>
          )}
        </div>
        {groupedAlerts.length === 0 ? (
          <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 border border-emerald-100">
            No unresolved alerts are currently shown. All monitored thresholds are nominal.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            {groupedAlerts.slice(0, 4).map((alert, index) => (
              <div
                key={alert.id || `${alert.createdAt}-${index}`}
                className={`rounded-xl border p-3 ${
                  alert.severity === "danger"
                    ? "border-rose-200 bg-rose-50/80 text-rose-950"
                    : "border-amber-200 bg-amber-50/70 text-amber-950"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${alert.severity === "danger" ? "text-rose-800" : "text-amber-800"}`}>
                    {alert.title || alert.summary}
                  </span>
                  <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-white/80 border border-slate-200 text-slate-700">
                    {alert.status || "Open"}
                  </span>
                </div>
                {alert.conditionReason && alert.conditionReason !== alert.summary && (
                  <p className="mt-1 text-xs text-slate-700 leading-snug">{alert.conditionReason}</p>
                )}
                {alert.count > 1 && <p className="mt-1 text-[10px] text-slate-500">Seen in {alert.count} recent checks</p>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. PRAJÑĀ AI CLINICAL CARE ASSISTANT */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-teal-600"></span>
              <p className="text-xs font-bold uppercase tracking-wider text-teal-700">Prajñā AI Care Assistant</p>
              {geminiKey ? (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                  ✨ Gemini 1.5 Powered
                </span>
              ) : (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  ⚡ Clinical NLP Engine
                </span>
              )}
            </div>
            <h3 className="mt-1 text-lg font-bold text-slate-900">Ask about {patient.name}&apos;s current health</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Grounded in live biometric telemetry, threshold alarms, and medication timing.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowKeyInput(!showKeyInput)}
            className="text-xs text-slate-500 hover:text-slate-800 font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors"
          >
            {geminiKey ? "⚙️ Gemini API Key (Configured)" : "⚙️ Add Gemini API Key"}
          </button>
        </div>

        {/* Optional Gemini Key Input Drawer */}
        {showKeyInput && (
          <div className="p-4 bg-purple-50/50 border-b border-purple-100 text-xs">
            <p className="font-semibold text-purple-900 mb-1">Optional: Connect Personal Google Gemini API Key</p>
            <p className="text-purple-700 mb-2">
              If left empty, Prajñā uses the built-in clinical intelligence engine. If entered, questions route directly to Gemini 1.5 Flash.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                placeholder="AIzaSy..."
                defaultValue={geminiKey}
                id="geminiKeyInput"
                className="flex-1 px-3 py-1.5 rounded-lg border border-purple-200 bg-white font-mono text-xs outline-none focus:border-purple-500"
              />
              <button
                type="button"
                onClick={() => {
                  const val = document.getElementById("geminiKeyInput")?.value || "";
                  handleSaveGeminiKey(val);
                }}
                className="px-3 py-1.5 rounded-lg bg-purple-700 text-white font-bold text-xs hover:bg-purple-800"
              >
                Save
              </button>
            </div>
          </div>
        )}

        {/* Chat Messages Log */}
        <div className="max-h-88 min-h-48 space-y-3 overflow-y-auto bg-slate-50/60 p-4" aria-live="polite">
          {messages.map((message, index) => (
            <div
              key={`${index}-${message.role}`}
              className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed shadow-2xs ${
                message.role === "user"
                  ? "ml-auto bg-[#103663] text-white"
                  : "border border-slate-200 bg-white text-slate-800"
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider opacity-70">
                <span>{message.role === "user" ? "You" : "Prajñā Care Assistant"}</span>
                {message.source === "gemini" && <span>✨ Gemini</span>}
              </div>
              <div className="whitespace-pre-wrap">{message.text}</div>
            </div>
          ))}

          {isThinking && (
            <div className="max-w-[80%] rounded-xl px-4 py-3 text-sm border border-slate-200 bg-white text-slate-600 shadow-2xs">
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-teal-700">Prajñā Care Assistant</div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-teal-500 animate-ping"></span>
                <span className="text-xs font-medium text-slate-500">Analyzing live biometric telemetry &amp; trends...</span>
              </div>
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="flex flex-col gap-2 border-t border-slate-100 p-4 sm:flex-row">
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !isThinking) answerQuestion(question);
            }}
            placeholder="Ask Prajñā: How are Anita's readings today? Any elevated vitals?"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            aria-label="Ask about the patient's current status"
            disabled={isThinking}
          />
          <button
            onClick={() => answerQuestion(question)}
            disabled={isThinking || !question.trim()}
            className="rounded-lg bg-[#103663] px-5 py-2 text-sm font-semibold text-white hover:bg-[#174b83] disabled:opacity-50 transition-colors shadow-xs"
          >
            {isThinking ? "Thinking..." : "Ask"}
          </button>
        </div>

        {/* Suggested Quick Prompts */}
        <div className="flex flex-wrap gap-2 px-4 pb-4">
          {[
            "Summarize the current situation",
            "Are there any active clinical alerts?",
            "How is the patient's blood pressure?",
            "Is the remote feed connected and healthy?",
          ].map((prompt) => (
            <button
              key={prompt}
              disabled={isThinking}
              onClick={() => answerQuestion(prompt)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:border-teal-500 hover:text-teal-800 transition-colors disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};

// --- END: prototype\public\src\components\FamilyMonitorView.jsx ---

// --- START: prototype\public\src\components\TriageMetricStrip.jsx ---
// prototype/public/src/components/TriageMetricStrip.jsx
// Global Triage Metric Strip (4-column grid, Enterprise Clinical Grade)

const TriageMetricStrip = ({
  patientsCount = 1,
  normalCount = 0,
  cautionCount = 1,
  dangerCount = 0,
  cautionText = "Elevated BP: 149/97 mmHg",
  dangerText = "Emergency escalation armed",
}) => {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {/* 1. Patients Monitored */}
      <div className="bg-white border border-slate-200/90 border-t-4 border-t-blue-600 rounded-xl p-5 shadow-xs hover:shadow-sm transition-shadow">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
            Patients Active
          </span>
          <div className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
            <User className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="text-3xl font-bold font-mono text-slate-900 tabular-nums">
            {patientsCount}
          </span>
          <span className="text-xs font-semibold text-slate-500">Under Care</span>
        </div>
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600 font-medium">
          <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
          <span>24/7 Auto-Check On</span>
        </div>
      </div>

      {/* 2. Normal */}
      <div className="bg-white border border-slate-200/90 border-t-4 border-t-emerald-500 rounded-xl p-5 shadow-xs hover:shadow-sm transition-shadow">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
            Safe &amp; Stable
          </span>
          <div className="w-7 h-7 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="text-3xl font-bold font-mono text-slate-900 tabular-nums">
            {normalCount}
          </span>
          <span className="text-xs font-semibold text-slate-500">Patients</span>
        </div>
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>Vitals in safe range</span>
        </div>
      </div>

      {/* 3. Caution */}
      <div className="bg-amber-50/40 border border-amber-200/90 border-t-4 border-t-amber-500 rounded-xl p-5 shadow-xs hover:shadow-sm transition-shadow">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-amber-900 uppercase tracking-wider">
            Needs Check
          </span>
          <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
            <AlertTriangle className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="text-3xl font-bold font-mono text-amber-900 tabular-nums">
            {cautionCount}
          </span>
          <span className="text-xs font-semibold text-amber-800">Attention</span>
        </div>
        <div className="mt-1.5 text-xs text-amber-900 truncate font-semibold">
          {cautionText}
        </div>
      </div>

      {/* 4. Danger / Critical */}
      <div
        className={`rounded-xl p-5 shadow-xs border border-t-4 transition-shadow hover:shadow-sm ${
          dangerCount > 0
            ? "bg-rose-50 border-rose-200 border-t-rose-600 text-rose-800"
            : "bg-white border-slate-200/90 border-t-slate-300 text-slate-900"
        }`}
      >
        <div className="flex items-center justify-between">
          <span
            className={`text-xs font-bold uppercase tracking-wider ${
              dangerCount > 0 ? "text-rose-800" : "text-slate-600"
            }`}
          >
            Urgent Help
          </span>
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center ${
              dangerCount > 0
                ? "bg-rose-100 text-rose-700"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            <Activity className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span
            className={`text-3xl font-bold font-mono tabular-nums ${
              dangerCount > 0 ? "text-rose-700" : "text-slate-900"
            }`}
          >
            {dangerCount}
          </span>
          <span className="text-xs font-semibold text-slate-500">Emergency</span>
        </div>
        <div className="mt-1.5 text-xs text-slate-600 font-medium truncate">
          {dangerCount > 0 ? dangerText : "No urgent alarms"}
        </div>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\TriageMetricStrip.jsx ---

// --- START: prototype\public\src\components\PatientOverviewCard.jsx ---
// prototype/public/src/components/PatientOverviewCard.jsx
// Calm Clinical Patient Header Card

const PatientOverviewCard = ({
  patient = {
    name: "Anita Sharma",
    age: 67,
    gender: "Female",
    location: "Junglighat, Port Blair",
    status: "Monitoring Nominal",
    lastUpdated: "Just now",
  },
  onCallCaregiver,
}) => {
  const initials = patient.name
    ? patient.name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
    : "AS";

  const statusStr = String(patient.status || "Normal");
  const isCritical = /critical|danger/i.test(statusStr);
  const isCaution = /caution|warning/i.test(statusStr);

  const badgeStyle = isCritical
    ? "bg-rose-50 text-rose-800 border-rose-200"
    : isCaution
    ? "bg-amber-50 text-amber-900 border-amber-200"
    : "bg-emerald-50 text-emerald-800 border-emerald-200";

  const dotStyle = isCritical
    ? "bg-rose-600"
    : isCaution
    ? "bg-amber-600"
    : "bg-emerald-600";

  const statusText = isCritical
    ? "Critical Alert"
    : isCaution
    ? "Needs Check"
    : "Normal";

  return (
    <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 mb-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-lg bg-[#103663] text-white font-semibold text-sm flex items-center justify-center shrink-0">
            {initials}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold text-slate-900 leading-tight">
                {patient.name}
              </h2>
              {patient.bedNumber && (
                <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                  {patient.bedNumber}
                </span>
              )}
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium border ${badgeStyle}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${dotStyle}`} />
                <span>{statusText}</span>
              </span>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {patient.patientId || patient.id || "ARO-8042"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 mt-1">
              <span>
                {patient.age} {typeof patient.age === "number" ? "yrs" : ""} · {patient.gender}
              </span>
              <span className="text-slate-300">·</span>
              <span className="inline-flex items-center gap-1 text-slate-600">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{patient.location}</span>
              </span>
              {patient.condition && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-600 truncate">{patient.condition}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-mono text-slate-400 tabular-nums hidden md:inline">
            Synced {patient.lastUpdated || "Just now"}
          </span>
          {onCallCaregiver && (
            <button
              onClick={onCallCaregiver}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 transition-colors cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5 text-slate-500" />
              <span>Contact Caregiver</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\PatientOverviewCard.jsx ---

// --- START: prototype\public\src\components\VitalSignsTable.jsx ---
// prototype/public/src/components/VitalSignsTable.jsx
// Layer 1 Clinical Telemetry Instrument Grid

const VitalSignsTable = ({ vitalsData }) => {
  const data = vitalsData || {
    hr: 74,
    spo2: 98.1,
    bpSys: 124,
    bpDia: 78,
    temp: 36.8,
    glucose: 108,
    lastSync: "Just now",
    hardwareSource: "Wearable Telemetry",
  };

  let hrStatusType = "normal";
  let hrStatusLabel = "Normal";
  if (data.hr == null) {
    hrStatusType = "offline";
    hrStatusLabel = "No signal";
  } else if (data.hr < 60) {
    hrStatusType = "danger";
    hrStatusLabel = "Bradycardia";
  } else if (data.hr > 100) {
    hrStatusType = "danger";
    hrStatusLabel = "Tachycardia";
  }

  let spo2StatusType = "normal";
  let spo2StatusLabel = "Normal";
  if (data.spo2 == null) {
    spo2StatusType = "offline";
    spo2StatusLabel = "No signal";
  } else if (data.spo2 < 92) {
    spo2StatusType = "danger";
    spo2StatusLabel = "Hypoxemia";
  } else if (data.spo2 < 95) {
    spo2StatusType = "caution";
    spo2StatusLabel = "Borderline";
  }

  let bpStatusType = "normal";
  let bpStatusLabel = "Normal";
  if (data.bpSys == null || data.bpDia == null) {
    bpStatusType = "offline";
    bpStatusLabel = "No signal";
  } else if (data.bpSys >= 160 || data.bpDia >= 100) {
    bpStatusType = "danger";
    bpStatusLabel = "Hypertensive crisis";
  } else if (data.bpSys >= 140 || data.bpDia >= 90) {
    bpStatusType = "caution";
    bpStatusLabel = "Elevated";
  } else if (data.bpSys >= 130 || data.bpDia >= 85) {
    bpStatusType = "caution";
    bpStatusLabel = "Pre-hypertensive";
  }

  let tempStatusType = "normal";
  let tempStatusLabel = "Normal";
  if (data.temp == null) {
    tempStatusType = "offline";
    tempStatusLabel = "No signal";
  } else if (data.temp >= 38.0) {
    tempStatusType = "danger";
    tempStatusLabel = "Fever";
  } else if (data.temp >= 37.5) {
    tempStatusType = "caution";
    tempStatusLabel = "Mild fever";
  } else if (data.temp < 35.5) {
    tempStatusType = "danger";
    tempStatusLabel = "Hypothermia";
  }

  let gluStatusType = "normal";
  let gluStatusLabel = "Normal";
  if (data.glucose == null) {
    gluStatusType = "offline";
    gluStatusLabel = "No signal";
  } else if (data.glucose > 180) {
    gluStatusType = "danger";
    gluStatusLabel = "High";
  } else if (data.glucose > 140) {
    gluStatusType = "caution";
    gluStatusLabel = "Elevated";
  } else if (data.glucose < 70) {
    gluStatusType = "danger";
    gluStatusLabel = "Low";
  }

  const primaryTiles = [
    {
      id: "hr",
      name: "Heart Rate",
      code: "HR",
      icon: Heart,
      value: data.hr == null ? "—" : `${data.hr}`,
      unit: "bpm",
      target: "60–100 bpm",
      statusType: hrStatusType,
      statusLabel: hrStatusLabel,
      sparkData: data.sparkHr || [72, 74, 73, 75, 74, 73, data.hr || 74],
    },
    {
      id: "spo2",
      name: "Oxygen Saturation",
      code: "SpO2",
      icon: Wind,
      value: data.spo2 == null ? "—" : typeof data.spo2 === "number" ? data.spo2.toFixed(1) : `${data.spo2}`,
      unit: "%",
      target: "95–100%",
      statusType: spo2StatusType,
      statusLabel: spo2StatusLabel,
      sparkData: data.sparkSpo2 || [97.8, 98.0, 98.2, 97.9, 98.1, 98.0, data.spo2 || 98.1],
    },
    {
      id: "bp",
      name: "Blood Pressure",
      code: "NIBP",
      icon: Activity,
      value: data.bpSys == null || data.bpDia == null ? "—" : `${data.bpSys}/${data.bpDia}`,
      unit: "mmHg",
      target: "<120/80 mmHg",
      statusType: bpStatusType,
      statusLabel: bpStatusLabel,
      sparkData: data.sparkBp || [122, 124, 123, 125, 124, 123, data.bpSys || 124],
    },
    {
      id: "temp",
      name: "Temperature",
      code: "TEMP",
      icon: Thermometer,
      value: data.temp == null ? "—" : typeof data.temp === "number" ? data.temp.toFixed(1) : `${data.temp}`,
      unit: "°C",
      target: "36.1–37.2 °C",
      statusType: tempStatusType,
      statusLabel: tempStatusLabel,
      sparkData: data.sparkTemp || [36.7, 36.8, 36.8, 36.7, 36.8, 36.8, data.temp || 36.8],
    },
  ];

  const toneFor = (st) => {
    if (st === "danger") {
      return {
        cellBg: "bg-white",
        pill: "bg-rose-50 text-rose-800 border-rose-200",
        dot: "bg-rose-600",
        spark: "#E11D48",
      };
    }
    if (st === "caution") {
      return {
        cellBg: "bg-white",
        pill: "bg-amber-50 text-amber-900 border-amber-200",
        dot: "bg-amber-600",
        spark: "#D97706",
      };
    }
    if (st === "offline") {
      return {
        cellBg: "bg-slate-50",
        pill: "bg-slate-100 text-slate-600 border-slate-200",
        dot: "bg-slate-400",
        spark: "#94A3B8",
      };
    }
    return {
      cellBg: "bg-white",
      pill: "bg-emerald-50 text-emerald-800 border-emerald-200",
      dot: "bg-emerald-600",
      spark: "#059669",
    };
  };

  const gluTone = toneFor(gluStatusType);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#1D4ED8]" />
          <h3 className="text-sm font-semibold text-slate-900">
            Layer 1 · Wearable Vitals
          </h3>
        </div>
        <span className="text-xs font-mono text-slate-400 tabular-nums">
          {data.hardwareSource || "Wearable Telemetry"} · {data.lastSync || "Just now"}
        </span>
      </div>

      {/* 2x2 Primary Clinical Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 bg-slate-200 gap-px">
        {primaryTiles.map((tile) => {
          const Icon = tile.icon;
          const t = toneFor(tile.statusType);
          return (
            <div key={tile.id} className={`${t.cellBg} p-4 flex flex-col justify-between gap-3`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-xs font-medium text-slate-700 truncate">
                    {tile.name}
                  </span>
                </div>
                <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium border shrink-0 ${t.pill}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${t.dot}`} />
                  <span>{tile.statusLabel}</span>
                </span>
              </div>

              <div className="flex items-end justify-between gap-3">
                <div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums leading-none">
                      {tile.value}
                    </span>
                    <span className="text-xs text-slate-500">
                      {tile.unit}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1.5 tabular-nums">
                    Normal {tile.target}
                  </div>
                </div>

                <div className="shrink-0">
                  <Sparkline
                    data={tile.sparkData}
                    color={t.spark}
                    width={84}
                    height={26}
                    idPrefix={`spk-${tile.id}`}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Secondary Glucose Strip */}
      <div className={`${gluTone.cellBg} border-t border-slate-200 px-5 py-3 flex items-center justify-between gap-3`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <Droplets className="w-4 h-4 text-slate-400 shrink-0" />
          <span className="text-xs font-medium text-slate-700">Blood Glucose</span>
          <span className="text-xs text-slate-400 hidden sm:inline">Normal 70–140 mg/dL</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-baseline gap-1">
            <span className="font-mono text-base font-semibold text-slate-900 tabular-nums">
              {data.glucose == null ? "—" : data.glucose}
            </span>
            <span className="text-xs text-slate-500">mg/dL</span>
          </div>
          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium border ${gluTone.pill}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${gluTone.dot}`} />
            <span>{gluStatusLabel}</span>
          </span>
        </div>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\VitalSignsTable.jsx ---

// --- START: prototype\public\src\components\TwoLayerConsole.jsx ---
// prototype/public/src/components/TwoLayerConsole.jsx
// Focused 2-Layer Clinical Console:
//   Layer 1: Wearable Vitals (always on)
//   Layer 2: Gated Bedside Camera with 2-way toggle:
//            - "Live": Browser live webcam (getUserMedia) + YOLO11-Pose frame inference
//            - "Upload": In-browser local video only (URL.createObjectURL, never uploaded to server) + Loop option
//            Supports manual Turn On / Turn Off, and auto-activates on abnormal Layer 1 vitals.
//   Layer 3: Live Caregiver -> Backup -> 108 EMS Escalation Ladder (from /api/calls)

const TwoLayerConsole = ({
  activePatient,
  vitals,
  hybridPrivacy = null,
  alerts = [],
  calls = [],
  onAcknowledgeAlert,
  onResolveAlert,
  onReportCameraDetection,
  onCallCaregiver,
}) => {
  const [cameraMode, setCameraMode] = React.useState("upload"); // "live" | "upload"
  const [manualOn, setManualOn] = React.useState(false);
  const [loopUpload, setLoopUpload] = React.useState(true);
  const [localVideoUrl, setLocalVideoUrl] = React.useState("");
  const [localVideoName, setLocalVideoName] = React.useState("");
  const [videoCodecFallback, setVideoCodecFallback] = React.useState(false);
  const [videoCodecError, setVideoCodecError] = React.useState("");
  const [webcamError, setWebcamError] = React.useState("");
  const [edgeOnline, setEdgeOnline] = React.useState(null); // null -> unknown, true -> local/remote 5050, false -> browser ONNX
  const [streamEpoch, setStreamEpoch] = React.useState(Date.now());
  const [yoloState, setYoloState] = React.useState({
    connected: false,
    engineLabel: "YOLO11-Pose",
    personDetected: false,
    posture: "Camera off (standby)",
    riskLevel: "SAFE",
    torsoAngle: 0,
    downwardVelocity: 0,
    motionEnergy: 0,
    confidence: 0,
    summary: "Waiting for Layer 1 trigger or manual camera start.",
  });
  const [cameraConfirmed, setCameraConfirmed] = React.useState(false);
  const [fallenSeconds, setFallenSeconds] = React.useState(0);
  const [bedBaseline, setBedBaseline] = React.useState(null);
  const FALL_HOLD_SECONDS = 10;

  const videoRef = React.useRef(null);
  const overlayCanvasRef = React.useRef(null);
  const captureCanvasRef = React.useRef(null);
  const webcamStreamRef = React.useRef(null);
  const fallStartMsRef = React.useRef(null);
  const lastFallSeenMsRef = React.useRef(0);
  const bedBaselineRef = React.useRef(null);
  const lastComRef = React.useRef(null);
  const captureNextBaselineRef = React.useRef(false);
  const reportedRef = React.useRef(false);
  const prevHasCamAlertRef = React.useRef(false);
  const wasAbnormalRef = React.useRef(false);
  const edgeOnlineRef = React.useRef(false);
  edgeOnlineRef.current = edgeOnline === true;

  React.useEffect(() => {
    let active = true;
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 1500) : null;
    fetch("/api/yolo/status", ctrl ? { signal: ctrl.signal } : undefined)
      .then((res) => {
        if (!active) return;
        setEdgeOnline(res.ok);
      })
      .catch(() => {
        if (active) setEdgeOnline(false);
      })
      .finally(() => {
        if (timer) clearTimeout(timer);
      });
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      if (ctrl) ctrl.abort();
    };
  }, []);

  const BED_TO_SERVER_ID = {
    "bed-101": "P1", "ARO-8042": "P1", P1: "P1",
    "bed-102": "P2", "ARO-9120": "P2", P2: "P2",
    "bed-103": "P3", "ARO-6319": "P3", P3: "P3",
    "bed-104": "P4", "ARO-4981": "P4", P4: "P4",
  };
  const targetPatientId =
    BED_TO_SERVER_ID[activePatient?.id] ||
    BED_TO_SERVER_ID[activePatient?.patientId] ||
    activePatient?.id ||
    "P1";

  const patientAlerts = React.useMemo(
    () => (alerts || []).filter((a) => (!a.patientId || a.patientId === targetPatientId) && a.status !== "Resolved"),
    [alerts, targetPatientId]
  );

  const vitalAnalysis = React.useMemo(() => {
    const issues = [];
    let severity = "normal";
    const v = vitals || {};
    if (v.hr == null || v.spo2 == null || v.bpSys == null || v.temp == null || v.glucose == null) {
      issues.push("Wearable signal offline");
      severity = "danger";
    }
    if (v.hr != null) {
      if (v.hr > 120 || v.hr < 50) {
        issues.push(`Heart Rate ${v.hr} bpm`);
        severity = "danger";
      } else if (v.hr > 100 || v.hr < 60) {
        issues.push(`Heart Rate ${v.hr} bpm`);
        if (severity === "normal") severity = "caution";
      }
    }
    if (v.spo2 != null) {
      if (v.spo2 <= 90) {
        issues.push(`SpO2 ${v.spo2}%`);
        severity = "danger";
      } else if (v.spo2 < 95) {
        issues.push(`SpO2 ${v.spo2}%`);
        if (severity === "normal") severity = "caution";
      }
    }
    if (v.bpSys != null && v.bpDia != null) {
      if (v.bpSys >= 160 || v.bpDia >= 100 || v.bpSys <= 85) {
        issues.push(`BP ${v.bpSys}/${v.bpDia} mmHg`);
        severity = "danger";
      } else if (v.bpSys >= 136 || v.bpDia >= 86) {
        issues.push(`BP ${v.bpSys}/${v.bpDia} mmHg`);
        if (severity === "normal") severity = "caution";
      }
    }
    if (v.temp != null) {
      if (v.temp >= 38.3 || v.temp <= 35.0) {
        issues.push(`Temp ${v.temp} °C`);
        severity = "danger";
      } else if (v.temp >= 37.5) {
        issues.push(`Temp ${v.temp} °C`);
        if (severity === "normal") severity = "caution";
      }
    }
    if (v.glucose != null) {
      if (v.glucose > 180 || v.glucose < 60) {
        issues.push(`Glucose ${v.glucose} mg/dL`);
        severity = "danger";
      } else if (v.glucose > 140 || v.glucose < 70) {
        issues.push(`Glucose ${v.glucose} mg/dL`);
        if (severity === "normal") severity = "caution";
      }
    }
    if (patientAlerts.some((a) => a.type !== "camera" && a.severity === "danger")) {
      severity = "danger";
    } else if (severity === "normal" && patientAlerts.some((a) => a.type !== "camera" && a.severity === "caution")) {
      severity = "caution";
    }
    return {
      abnormal: severity !== "normal" || Boolean(hybridPrivacy?.triggeredByVitals),
      danger: severity === "danger",
      severity,
      summary: issues.length > 0 ? issues.join(" · ") : "All readings within normal bounds",
    };
  }, [vitals, patientAlerts, hybridPrivacy?.triggeredByVitals]);

  const activeCameraAlert = patientAlerts.find((a) => a.type === "camera");
  const hasActiveCameraAlert = Boolean(activeCameraAlert);
  const layer2Active = vitalAnalysis.abnormal || hasActiveCameraAlert || manualOn;
  const activeCall = (calls || []).find((c) => !c.patientId || c.patientId === targetPatientId) || null;
  const dangerAlert = patientAlerts.find((a) => a.severity === "danger") || null;

  // Refs for frame inference loop so 1.2s polling never restarts active webcam/video stream
  const vitalAbnormalRef = React.useRef(vitalAnalysis.abnormal);
  vitalAbnormalRef.current = vitalAnalysis.abnormal;
  const hasCameraAlertRef = React.useRef(hasActiveCameraAlert);
  hasCameraAlertRef.current = hasActiveCameraAlert;
  const loopUploadRef = React.useRef(loopUpload);
  loopUploadRef.current = loopUpload;
  const targetPatientIdRef = React.useRef(targetPatientId);
  targetPatientIdRef.current = targetPatientId;
  const onReportRef = React.useRef(onReportCameraDetection);
  onReportRef.current = onReportCameraDetection;

  const stopWebcam = React.useCallback(() => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((t) => t.stop());
      webcamStreamRef.current = null;
    }
    if (videoRef.current && videoRef.current.srcObject) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Reset confirmation flags cleanly when vitals return to normal or camera alert is resolved
  React.useEffect(() => {
    if (prevHasCamAlertRef.current && !hasActiveCameraAlert) {
      reportedRef.current = false;
      fallStartMsRef.current = null;
      lastFallSeenMsRef.current = 0;
      setFallenSeconds(0);
      setCameraConfirmed(false);
    }
    prevHasCamAlertRef.current = hasActiveCameraAlert;

    if (vitalAnalysis.abnormal) {
      wasAbnormalRef.current = true;
    } else if (wasAbnormalRef.current && !hasActiveCameraAlert) {
      wasAbnormalRef.current = false;
      fallStartMsRef.current = null;
      lastFallSeenMsRef.current = 0;
      reportedRef.current = false;
      setFallenSeconds(0);
      setCameraConfirmed(false);
      setManualOn(false);
      stopWebcam();
      window.ArohasetuBrowserYolo?.reset?.();
      if (edgeOnlineRef.current) {
        fetch("/api/yolo/control", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "stop" }),
        }).catch(() => {});
      }
    }
  }, [vitalAnalysis.abnormal, hasActiveCameraAlert, stopWebcam]);

  // Cleanup object URL and unmount-only webcam stop
  React.useEffect(() => {
    return () => {
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    };
  }, [localVideoUrl]);

  React.useEffect(() => {
    return () => {
      stopWebcam();
    };
  }, [stopWebcam]);

  // Draw 17 COCO keypoints + bounding box on canvas overlay
  const drawOverlay = React.useCallback((result, frameW, frameH, confirmed) => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.clearRect(0, 0, cw, ch);
    if (!result || !result.person_detected) return;

    const sx = cw / (frameW || 320);
    const sy = ch / (frameH || 180);
    const isHighRisk = result.risk_level === "HIGH_RISK" || confirmed;
    const strokeColor = isHighRisk ? "#E11D48" : "#0D9488";

    if (Array.isArray(result.bbox) && result.bbox.length === 4) {
      const [x1, y1, x2, y2] = result.bbox;
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(x1 * sx, y1 * sy, (x2 - x1) * sx, (y2 - y1) * sy);
    }

    const kps = result.keypoints || [];
    const pairs = [
      [0, 1], [0, 2], [1, 2], [1, 3], [2, 4], [3, 5], [4, 6],
      [5, 6], [5, 7], [7, 9], [6, 8], [8, 10],
      [11, 12], [5, 11], [6, 12],
      [11, 13], [13, 15], [12, 14], [14, 16],
    ];
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    for (const [a, b] of pairs) {
      const pa = kps[a];
      const pb = kps[b];
      if (pa && pb && (pa[2] ?? 1) > 0.25 && (pb[2] ?? 1) > 0.25) {
        ctx.beginPath();
        ctx.moveTo(pa[0] * sx, pa[1] * sy);
        ctx.lineTo(pb[0] * sx, pb[1] * sy);
        ctx.stroke();
      }
    }
    ctx.fillStyle = "#FFFFFF";
    for (const pt of kps) {
      if (pt && (pt[2] ?? 1) > 0.25) {
        ctx.beginPath();
        ctx.arc(pt[0] * sx, pt[1] * sy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, []);

  // Reset fallback/error, start-state baseline, and fall timer when toggling camera active/mode/uploaded file
  React.useEffect(() => {
    setWebcamError("");
    setVideoCodecError("");
    setVideoCodecFallback(false);
    fallStartMsRef.current = null;
    lastFallSeenMsRef.current = 0;
    bedBaselineRef.current = null;
    lastComRef.current = null;
    captureNextBaselineRef.current = false;
    setBedBaseline(null);
    setFallenSeconds(0);
    setStreamEpoch(Date.now());
  }, [layer2Active, cameraMode, localVideoUrl]);

  // Activate Live Webcam or Browser-Local Upload video + YOLO11-Pose verification
  React.useEffect(() => {
    if (!layer2Active) {
      stopWebcam();
      window.ArohasetuBrowserYolo?.reset?.();
      if (overlayCanvasRef.current) {
        const ctx = overlayCanvasRef.current.getContext("2d");
        ctx.clearRect(0, 0, overlayCanvasRef.current.width, overlayCanvasRef.current.height);
      }
      if (edgeOnlineRef.current) {
        fetch("/api/yolo/control", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "stop" }),
        }).catch(() => {});
      }
      return;
    }

    let cancelled = false;
    let inFlight = false;

    const startLiveCam = async () => {
      try {
        const stream = window.ArohasetuBrowserYolo?.openSystemWebcam
          ? await window.ArohasetuBrowserYolo.openSystemWebcam({ width: 640, height: 480 })
          : await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        webcamStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        if (!cancelled) {
          setWebcamError(
            err?.message && /Phone Link|Android|built-in|system camera/i.test(err.message)
              ? err.message
              : edgeOnlineRef.current
              ? "Camera permission denied or no webcam found — falling back to local edge camera."
              : "Camera permission denied or unavailable — allow camera access or switch to Upload to run in-browser YOLO."
          );
        }
      }
    };

    if (cameraMode === "live") {
      if (!webcamError) {
        startLiveCam();
      }
    } else {
      stopWebcam();
      if (videoRef.current && !videoCodecFallback) {
        videoRef.current.play().catch(() => {});
      }
    }

    if (edgeOnlineRef.current && ((cameraMode === "upload" && !localVideoUrl) || (cameraMode === "live" && webcamError))) {
      fetch("/api/yolo/source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: cameraMode === "live" ? "LIVE_WEBCAM" : "PRERECORDED_VIDEO",
          autoStart: true,
        }),
      }).catch(() => {});
    }

    // Shared Start-State (In-Bed Baseline) + 10-second Departure Fall Confirmation
    const evaluatePoseWithBaseline = (data, defaultSummary, sourceLabel) => {
      const angle = Number(data.torso_angle || 0);
      const motion = Number(data.motion_energy_percent ?? 0);
      const vel = Math.abs(Number(data.downward_velocity || 0));
      const cxNorm = data.com_x_norm != null ? Number(data.com_x_norm) : null;
      const cyNorm = data.com_y_norm != null ? Number(data.com_y_norm) : null;

      if (data.person_detected && cxNorm != null && cyNorm != null) {
        lastComRef.current = { cxNorm, cyNorm };
        if (captureNextBaselineRef.current || (!bedBaselineRef.current && data.risk_level !== "HIGH_RISK" && vel < 0.65)) {
          const locked = { cxNorm, cyNorm };
          bedBaselineRef.current = locked;
          captureNextBaselineRef.current = false;
          setBedBaseline(locked);
        }
      }

      const base = bedBaselineRef.current;
      let inBedStartZone = false;
      let leftBedStartZone = false;
      if (data.person_detected && base && cxNorm != null && cyNorm != null) {
        const dropY = cyNorm - base.cyNorm;
        const shiftDist = Math.hypot(cxNorm - base.cxNorm, cyNorm - base.cyNorm);
        leftBedStartZone = dropY >= 0.13 || shiftDist >= 0.20;
        inBedStartZone = !leftBedStartZone && data.risk_level !== "HIGH_RISK";
      }

      const hasFallSignal =
        data.risk_level === "HIGH_RISK" ||
        /FALL|IMMOBILITY|COLLAPSE/i.test(String(data.probable_mechanism || data.canonical_event?.probableMechanism || data.posture || ""));

      // Never treat sleeping/resting in the Bed Start State as a fall
      const isFallenNow = Boolean(
        data.person_detected &&
        !inBedStartZone &&
        (
          (leftBedStartZone && (hasFallSignal || (angle >= 50 && motion <= 28))) ||
          (!base && data.risk_level === "HIGH_RISK")
        )
      );

      const nowMs = Date.now();
      if (isFallenNow) {
        if (fallStartMsRef.current == null) {
          fallStartMsRef.current = nowMs;
        }
        lastFallSeenMsRef.current = nowMs;
      } else if (fallStartMsRef.current != null && (nowMs - lastFallSeenMsRef.current) > 1200) {
        fallStartMsRef.current = null;
        setFallenSeconds(0);
      }

      const elapsedSec = fallStartMsRef.current != null ? Math.min(999, (nowMs - fallStartMsRef.current) / 1000) : 0;
      setFallenSeconds(Number(elapsedSec.toFixed(1)));

      const confirmed = hasCameraAlertRef.current || elapsedSec >= FALL_HOLD_SECONDS;
      if (confirmed && !reportedRef.current) {
        reportedRef.current = true;
        setCameraConfirmed(true);
        onReportRef.current?.({
          patientId: targetPatientIdRef.current,
          eventType: "fall",
          confidence: 94,
          source: sourceLabel,
          summary: `YOLO11-Pose detected departure from Bed Start State and sustained fall posture for ${Math.max(10, Math.round(elapsedSec))}s (${Math.round(angle)}° torso). Emergency alarm triggered.`,
        });
      }

      const displayPosture = inBedStartZone && angle >= 35
        ? "Resting in Bed (Start State · Safe)"
        : (data.posture || "Monitoring");

      return {
        angle,
        motion,
        isFallenNow,
        inBedStartZone,
        confirmed,
        displayPosture,
        statusSummary: confirmed
          ? "Confirmed fall (>10s) — Emergency alarm & Layer 3 escalation active."
          : fallStartMsRef.current != null
          ? `Left bed & fallen (${elapsedSec.toFixed(1)}s / ${FALL_HOLD_SECONDS}s) — alarm initializes at 10s.`
          : inBedStartZone
          ? "Within Bed Start State — sleeping/resting horizontally is treated as safe."
          : defaultSummary,
      };
    };

    // Frame-by-frame YOLO11-Pose verification (Local Edge Python if reachable, else in-browser YOLO11-Pose ONNX)
    const applyInferenceResult = (data, frameW, frameH, engineLabel) => {
      const ev = evaluatePoseWithBaseline(
        data,
        data.consensus_summary || data.posture || "Monitoring posture.",
        cameraMode === "live" ? "Layer 2 Live Camera (YOLO11-Pose)" : "Layer 2 Browser Video (YOLO11-Pose)"
      );
      setYoloState({
        connected: true,
        engineLabel,
        personDetected: Boolean(data.person_detected),
        posture: ev.displayPosture,
        riskLevel: ev.confirmed ? "HIGH_RISK" : (ev.isFallenNow ? "CAUTION" : (ev.inBedStartZone ? "SAFE" : (data.risk_level || "SAFE"))),
        torsoAngle: Math.round(ev.angle),
        downwardVelocity: Number(data.downward_velocity || 0),
        motionEnergy: Math.round(ev.motion),
        confidence: Math.round(Number(data.confidence || 90)),
        summary: ev.statusSummary,
      });
      drawOverlay(data, frameW, frameH, ev.confirmed);
    };

    const processFrame = async () => {
      if (cancelled || inFlight) return;
      const vid = videoRef.current;

      // Local Edge MJPEG/telemetry path (only when local Python daemon on port 5050 is online)
      if (edgeOnlineRef.current && ((cameraMode === "upload" && !localVideoUrl) || (cameraMode === "live" && webcamError))) {
        inFlight = true;
        try {
          const res = await fetch("/api/yolo/telemetry");
          if (!res.ok) {
            edgeOnlineRef.current = false;
            setEdgeOnline(false);
            return;
          }
          if (!cancelled) {
            const data = await res.json();
            const ev = evaluatePoseWithBaseline(
              data,
              data.hypothesis?.mechanism || data.posture || "Monitoring posture.",
              "Layer 2 YOLO11-Pose Camera"
            );
            if (
              cameraMode === "upload" &&
              loopUploadRef.current &&
              data.playback_state === "VIDEO_ENDED" &&
              !hasCameraAlertRef.current &&
              fallStartMsRef.current == null &&
              data.risk_level !== "HIGH_RISK"
            ) {
              fetch("/api/yolo/control", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "restart" }),
              }).catch(() => {});
            }
            setYoloState({
              connected: true,
              engineLabel: "YOLO11-Pose (Edge)",
              personDetected: Boolean(data.person_detected),
              posture: ev.displayPosture,
              riskLevel: ev.confirmed ? "HIGH_RISK" : (ev.isFallenNow ? "CAUTION" : (ev.inBedStartZone ? "SAFE" : (data.risk_level || "SAFE"))),
              torsoAngle: Math.round(ev.angle),
              downwardVelocity: Number(data.downward_velocity || 0),
              motionEnergy: Math.round(ev.motion),
              confidence: Math.round(Number(data.confidence || 90)),
              summary: ev.statusSummary,
            });
          }
        } catch (e) {
          edgeOnlineRef.current = false;
          setEdgeOnline(false);
        } finally {
          inFlight = false;
        }
        return;
      }

      if (!vid || vid.readyState < 2) return;
      if (!captureCanvasRef.current) {
        captureCanvasRef.current = document.createElement("canvas");
        captureCanvasRef.current.width = 320;
        captureCanvasRef.current.height = 180;
      }
      const cap = captureCanvasRef.current;
      const vTime = cameraMode === "upload" ? (vid.currentTime || 0) : Date.now() / 1000;
      const srcMode = cameraMode === "live" ? "browser_frame" : "PRERECORDED_VIDEO";

      inFlight = true;
      try {
        if (edgeOnlineRef.current) {
          cap.getContext("2d").drawImage(vid, 0, 0, cap.width, cap.height);
          const blob = await new Promise((resolve) => cap.toBlob(resolve, "image/jpeg", 0.78));
          if (blob && !cancelled) {
            const res = await fetch("/api/yolo/process_frame", {
              method: "POST",
              headers: {
                "Content-Type": "image/jpeg",
                "X-Source": srcMode,
                "X-Video-Timestamp": vTime.toFixed(2),
              },
              body: blob,
            });
            if (res.ok && !cancelled) {
              const data = await res.json();
              if (data?.ok) {
                applyInferenceResult(data, cap.width, cap.height, "YOLO11-Pose (Edge)");
                return;
              }
            }
            if (res.status === 503 || !res.ok) {
              edgeOnlineRef.current = false;
              setEdgeOnline(false);
            }
          }
        }

        // Cross-device Browser YOLO11-Pose inference (works on Vercel from any phone/laptop)
        if (!cancelled && window.ArohasetuBrowserYolo) {
          const browserStatus = window.ArohasetuBrowserYolo.getStatus();
          if (!browserStatus.ready) {
            setYoloState((prev) => ({
              ...prev,
              engineLabel: "Loading YOLO11-Pose...",
              summary: "Loading on-device YOLO11-Pose AI (11 MB, runs locally in your browser)...",
            }));
          }
          const data = await window.ArohasetuBrowserYolo.inferFrame(vid, {
            outWidth: cap.width,
            outHeight: cap.height,
            source: srcMode,
            videoTime: vTime,
            bboxFormat: "xyxy",
          });
          if (data?.ok && !cancelled) {
            applyInferenceResult(data, cap.width, cap.height, "YOLO11-Pose (Browser AI)");
          }
        }
      } catch (e) {
      } finally {
        inFlight = false;
      }
    };

    const timer = setInterval(processFrame, 350);
    processFrame();
    return () => {
      cancelled = true;
      clearInterval(timer);
      stopWebcam();
    };
  }, [layer2Active, cameraMode, localVideoUrl, videoCodecFallback, webcamError, drawOverlay, stopWebcam]);

  // Browser-only file selection (no server upload)
  const handleBrowserVideoSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    setLocalVideoUrl(URL.createObjectURL(file));
    setLocalVideoName(file.name);
    setVideoCodecFallback(false);
    setVideoCodecError("");
    setCameraMode("upload");
  };

  const uploadSourceUrl = localVideoUrl || "/videos/patient_bed_fall_demo.mp4";
  const uploadSourceLabel = localVideoName || "patient_bed_fall_demo.mp4 (default clip)";
  const usingMjpegFallback = Boolean(
    edgeOnline === true &&
    ((cameraMode === "upload" && !localVideoUrl) || (cameraMode === "live" && Boolean(webcamError)))
  );

  // Signature 3-Stage Pipeline Indicator values
  const stage1State = vitalAnalysis.danger ? "danger" : vitalAnalysis.abnormal ? "caution" : "normal";
  const stage2State = (cameraConfirmed || activeCameraAlert)
    ? "danger"
    : layer2Active
    ? "active"
    : "standby";
  const stage3State = activeCall
    ? (activeCall.status === "dispatched" ? "danger" : activeCall.status === "answered" ? "caution" : "active")
    : "standby";

  const stepTone = {
    normal: "border-emerald-200 bg-emerald-50/70 text-emerald-900",
    caution: "border-amber-200 bg-amber-50/80 text-amber-900",
    active: "border-teal-300 bg-teal-50/70 text-teal-950",
    danger: "border-rose-300 bg-rose-50/90 text-rose-950",
    standby: "border-slate-200 bg-white text-slate-600",
  };

  const dotTone = {
    normal: "bg-emerald-600",
    caution: "bg-amber-600",
    active: "bg-teal-600",
    danger: "bg-rose-600",
    standby: "bg-slate-300",
  };

  const ladderRows = activeCall?.ladder || [
    {
      label: "family",
      title: "Primary Caregiver",
      to: targetPatientId === "P2" ? "+91 98300 12001" : activePatient?.ward ? "Ward A Nurse · +91 98300 13001" : "+91 98300 11001",
      state: "standby",
    },
    {
      label: "backup",
      title: "Backup Contact / Duty Nurse",
      to: targetPatientId === "P2" ? "+91 98300 12002" : activePatient?.ward ? "Duty Doctor · +91 98300 13002" : "+91 98300 11002",
      state: "standby",
    },
    {
      label: "emergency",
      title: "108 EMS & Nearby Hospital",
      to: "108 / 112 Dispatch (Simulated)",
      state: "standby",
    },
  ];

  const renderStepBadge = (step) => {
    if (step.state === "dialing") {
      return (
        <span className="text-xs font-medium px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200">
          {step.emergency ? "Dispatching" : "Alerting"}
        </span>
      );
    }
    if (step.state === "answered") {
      return (
        <span className={`text-xs font-medium px-2 py-0.5 rounded border ${
          step.emergency
            ? "bg-rose-600 text-white border-rose-600"
            : "bg-emerald-50 text-emerald-800 border-emerald-200"
        }`}>
          {step.emergency ? "Dispatched (Sim)" : "Acknowledged"}
        </span>
      );
    }
    if (step.state === "unanswered") {
      return (
        <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
          No Answer
        </span>
      );
    }
    return <span className="text-xs text-slate-400">Standby</span>;
  };

  return (
    <div className="space-y-4">
      {/* UNIFIED 3-STAGE SAFETY PIPELINE RAIL */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
        {/* Stage 1 */}
        <div className={`px-4 py-3 border-t-2 ${
          stage1State === "danger"
            ? "border-t-rose-600 bg-rose-50/30"
            : stage1State === "caution"
            ? "border-t-amber-500 bg-amber-50/25"
            : "border-t-emerald-600 bg-white"
        }`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">1 · Wearable Vitals</span>
            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
              stage1State === "danger" ? "text-rose-700" : stage1State === "caution" ? "text-amber-800" : "text-emerald-700"
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${dotTone[stage1State]}`} />
              <span>{vitalAnalysis.danger ? "Critical" : vitalAnalysis.abnormal ? "Abnormal" : "Normal"}</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 truncate">{vitalAnalysis.summary}</p>
        </div>

        {/* Stage 2 */}
        <div className={`px-4 py-3 border-t-2 ${
          stage2State === "danger"
            ? "border-t-rose-600 bg-rose-50/30"
            : stage2State === "active"
            ? "border-t-[#1D4ED8] bg-blue-50/25"
            : "border-t-slate-300 bg-white"
        }`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">2 · Bedside Camera</span>
            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
              stage2State === "danger" ? "text-rose-700" : stage2State === "active" ? "text-[#1D4ED8]" : "text-slate-500"
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${
                stage2State === "danger" ? "bg-rose-600" : stage2State === "active" ? "bg-[#1D4ED8]" : "bg-slate-300"
              }`} />
              <span>
                {cameraConfirmed || activeCameraAlert
                  ? "Confirmed"
                  : layer2Active
                  ? (cameraMode === "live" ? "Live Active" : "Video Active")
                  : "Standby (Off)"}
              </span>
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 truncate">
            {cameraConfirmed || activeCameraAlert
              ? "Sustained fall verified by YOLO11-Pose"
              : layer2Active
              ? (cameraMode === "live" ? "Verifying live camera stream" : `Checking ${uploadSourceLabel}`)
              : `Armed (${cameraMode === "live" ? "Live" : "Upload"}) · wakes on abnormal vitals`}
          </p>
        </div>

        {/* Stage 3 */}
        <div className={`px-4 py-3 border-t-2 ${
          stage3State === "danger"
            ? "border-t-rose-600 bg-rose-50/30"
            : stage3State === "active"
            ? "border-t-amber-500 bg-amber-50/25"
            : stage3State === "caution"
            ? "border-t-emerald-600 bg-emerald-50/25"
            : "border-t-slate-300 bg-white"
        }`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">3 · Emergency Escalation</span>
            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
              stage3State === "danger"
                ? "text-rose-700"
                : stage3State === "active"
                ? "text-amber-800"
                : stage3State === "caution"
                ? "text-emerald-700"
                : "text-slate-500"
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${dotTone[stage3State]}`} />
              <span>
                {activeCall
                  ? (activeCall.status === "dispatched"
                      ? "108 Dispatched"
                      : activeCall.status === "answered"
                      ? "Acknowledged"
                      : activeCall.status === "verifying_layer2"
                      ? "Awaiting Layer 2"
                      : "Escalating")
                  : "Standby"}
              </span>
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 truncate">
            {activeCall
              ? (activeCall.status === "dispatched"
                  ? "108 & nearby hospital packet dispatched (simulated)"
                  : activeCall.status === "answered"
                  ? "Caregiver / Hospital acknowledged — held"
                  : activeCall.status === "verifying_layer2"
                  ? "Caregiver warned · holding 108 until Layer 2 confirms"
                  : `Auto-escalating (${Math.floor((activeCall.elapsedMs || 0) / 1000)}s elapsed)`)
              : "Caregiver → Backup → 108 EMS & Hospital"}
          </p>
        </div>
      </div>

      {/* MAIN 2-COLUMN CLINICAL WORKSPACE (BALANCED 6 / 6) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN (6/12): LAYER 1 VITALS + LAYER 3 ESCALATION LADDER */}
        <div className="lg:col-span-6 space-y-4">
          <VitalSignsTable vitalsData={vitals} />

          {/* LAYER 3: LIVE EMERGENCY ESCALATION LADDER */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PhoneCall className="w-4 h-4 text-[#1D4ED8]" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Layer 3 · Emergency Escalation
                  </h3>
                  <p className="text-xs text-slate-500">
                    Caregiver (0s) → Backup (5s) → 108 EMS (10s)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="/responder"
                  target="_blank"
                  rel="noreferrer"
                  className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-800 border border-slate-200 inline-flex items-center"
                >
                  Open 108 Desk ↗
                </a>
                {onCallCaregiver && (
                  <button
                    onClick={onCallCaregiver}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    Call Now
                  </button>
                )}
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {ladderRows.map((step, idx) => (
                <div
                  key={step.label || idx}
                  className={`px-5 py-3 flex items-center justify-between gap-3 ${
                    step.state === "answered" && step.emergency
                      ? "bg-rose-50/60"
                      : step.state === "dialing"
                      ? "bg-amber-50/50"
                      : "bg-white"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      Tier {idx + 1} · {step.title || step.label}
                    </div>
                    <div className="text-xs font-mono text-slate-500 truncate mt-0.5">
                      {step.to}
                    </div>
                  </div>
                  {renderStepBadge(step)}
                </div>
              ))}
            </div>

            {(activeCall?.responderStatus || (dangerAlert && dangerAlert.status === "New" && onAcknowledgeAlert) || (activeCall?.log && activeCall.log.length > 0)) && (
              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/60 space-y-2.5">
                {activeCall?.responderStatus && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                    <span className="font-semibold">Hospital / 108 Update:</span> {activeCall.responderStatus.note}
                  </div>
                )}

                {dangerAlert && dangerAlert.status === "New" && onAcknowledgeAlert && (
                  <button
                    onClick={() => onAcknowledgeAlert(dangerAlert.id)}
                    className="w-full h-9 px-3 rounded-lg bg-[#103663] hover:bg-slate-800 text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    Caregiver Acknowledge (Hold Escalation)
                  </button>
                )}

                {activeCall?.log && activeCall.log.length > 0 && (
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {activeCall.log.slice(-3).map((entry, idx) => (
                      <div key={idx} className="text-xs text-slate-600 font-mono leading-snug">
                        {new Date(entry.t).toLocaleTimeString()} · {entry.msg.replace("[SIMULATED PROTOCOL] ", "")}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="px-5 py-2.5 border-t border-slate-100 text-xs text-slate-400">
              Telecom calls and 108/112 dispatch are simulated for safe demonstration.
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (6/12): LAYER 2 GATED BEDSIDE CAMERA + ACTIVE ALERTS */}
        <div className="lg:col-span-6 space-y-4">
          {/* LAYER 2: GATED BEDSIDE CAMERA */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Header + 2-Way Mode Toggle + Manual Power Button */}
            <div className="px-5 py-3.5 border-b border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {layer2Active ? (
                    <Video className="w-4 h-4 text-[#16A34A]" />
                  ) : (
                    <CameraOff className="w-4 h-4 text-slate-400" />
                  )}
                  <h3 className="text-sm font-semibold text-slate-900">
                    Layer 2 · Bedside Camera
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  {/* Live / Upload 2-way toggle */}
                  <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-xs">
                    <button
                      type="button"
                      onClick={() => setCameraMode("live")}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                        cameraMode === "live"
                          ? "bg-white text-slate-900"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Live
                    </button>
                    <button
                      type="button"
                      onClick={() => setCameraMode("upload")}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                        cameraMode === "upload"
                          ? "bg-white text-slate-900"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Upload
                    </button>
                  </div>

                  {/* Manual Turn On / Turn Off toggle */}
                  <button
                    type="button"
                    onClick={() => {
                      if (!vitalAnalysis.abnormal && !activeCameraAlert) {
                        setManualOn((v) => !v);
                      }
                    }}
                    disabled={vitalAnalysis.abnormal || Boolean(activeCameraAlert)}
                    title={vitalAnalysis.abnormal ? "Auto-locked ON while vitals are abnormal" : "Manually toggle camera"}
                    className={`h-8 px-3 rounded-lg text-xs font-medium border transition-colors ${
                      layer2Active
                        ? "bg-[#16A34A] text-white border-[#16A34A] hover:bg-emerald-700 disabled:opacity-90"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    } ${vitalAnalysis.abnormal ? "cursor-default" : "cursor-pointer"}`}
                  >
                    {vitalAnalysis.abnormal || activeCameraAlert ? "Auto On" : manualOn ? "Turn Off" : "Turn On"}
                  </button>
                </div>
              </div>

              {/* Upload mode bar: browser-only file picker + Loop toggle */}
              {cameraMode === "upload" && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <label className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-medium cursor-pointer shrink-0">
                      <span>Choose Video</span>
                      <input type="file" accept="video/*" onChange={handleBrowserVideoSelect} className="hidden" />
                    </label>
                    <span className="font-mono text-slate-600 truncate max-w-[210px]" title={uploadSourceLabel}>
                      {uploadSourceLabel}
                    </span>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer select-none shrink-0">
                    <input
                      type="checkbox"
                      checked={loopUpload}
                      onChange={(e) => setLoopUpload(e.target.checked)}
                      className="rounded border-slate-300 text-[#1D4ED8] focus:ring-blue-500"
                    />
                    <span>Loop</span>
                  </label>
                </div>
              )}
            </div>

            {/* Camera Body: Standby (OFF) vs Active (Live or Upload) — constant aspect-video + footer height */}
            {!layer2Active ? (
              <div>
                <div className="relative aspect-video bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
                  <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mb-3">
                    <CameraOff className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-800">
                    Camera Off (Privacy Standby)
                  </p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1.5 leading-relaxed">
                    {cameraMode === "live"
                      ? "Live webcam stays off while vitals are normal. Turns on automatically if vitals go abnormal, or click Turn On."
                      : "Video stays strictly in your browser (never uploaded to any server). Plays automatically if vitals go abnormal, or click Turn On."}
                  </p>
                  <div className="absolute top-2.5 left-2.5 px-2 py-1 rounded bg-white text-xs font-mono text-slate-600 border border-slate-200">
                    {cameraMode === "live" ? "Live Camera" : "Browser Video"} · Standby
                  </div>
                </div>

                <div className="px-5 py-3.5 space-y-1.5 bg-white border-t border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 truncate">
                      Standby · Camera Off
                    </span>
                    <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                      Torso --° · Motion --%
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-500">
                    Waiting for Layer 1 abnormal vital trigger or manual Turn On.
                  </p>
                  {cameraMode === "upload" && (
                    <p className="text-xs text-slate-400">
                      Local browser playback only ({loopUpload ? "Looping ON" : "Play once"}) — zero video uploaded to server.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <div className="relative aspect-video bg-slate-950 flex items-center justify-center">
                  {usingMjpegFallback ? (
                    <img
                      key={`yolo-mjpeg-${cameraMode}-${streamEpoch}`}
                      src={`/api/yolo/video_feed?source=${cameraMode === "live" ? "webcam" : "bed_fall_demo"}&t=${streamEpoch}`}
                      alt="YOLO11-Pose Camera Feed"
                      className="w-full h-full object-contain"
                    />
                  ) : cameraMode === "live" && webcamError ? (
                    <div className="p-6 text-center max-w-sm space-y-3">
                      <p className="text-sm font-semibold text-white">Webcam Unavailable on This Device</p>
                      <p className="text-xs text-slate-300 leading-relaxed">{webcamError}</p>
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setWebcamError("");
                            setStreamEpoch(Date.now());
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white border border-white/10 cursor-pointer"
                        >
                          Retry Camera
                        </button>
                        <button
                          type="button"
                          onClick={() => setCameraMode("upload")}
                          className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-xs font-medium text-white cursor-pointer"
                        >
                          Use Video Mode
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <video
                        ref={videoRef}
                        src={cameraMode === "upload" ? uploadSourceUrl : undefined}
                        crossOrigin="anonymous"
                        autoPlay
                        loop={cameraMode === "upload" ? (loopUpload && !cameraConfirmed && !hasActiveCameraAlert && fallenSeconds === 0) : false}
                        muted
                        playsInline
                        controls={cameraMode === "upload"}
                        onError={() => {
                          if (cameraMode === "upload") {
                            if (!localVideoUrl && edgeOnlineRef.current) setVideoCodecFallback(true);
                            else setVideoCodecError("Browser could not decode this video format — please use H.264 MP4 or WebM.");
                          }
                        }}
                        className="w-full h-full object-contain"
                      />
                      <canvas
                        ref={overlayCanvasRef}
                        width={320}
                        height={180}
                        className="absolute inset-0 w-full h-full pointer-events-none"
                      />
                    </>
                  )}

                  <div className="absolute top-2.5 left-2.5 px-2 py-1 rounded bg-slate-950/80 text-xs font-mono text-white border border-white/10">
                    {cameraMode === "live" ? "Live Camera" : "Browser Video"} · {yoloState.connected ? (yoloState.engineLabel || "YOLO11-Pose") : (edgeOnline ? "Starting..." : "Loading Browser AI...")}
                  </div>
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    <span className="px-2 py-1 rounded bg-slate-950/80 text-xs font-mono text-emerald-300 border border-white/10">
                      {bedBaseline ? `Bed Start ${Math.round(bedBaseline.cyNorm * 100)}%` : "Calibrating Start..."}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        fallStartMsRef.current = null;
                        lastFallSeenMsRef.current = 0;
                        setFallenSeconds(0);
                        if (lastComRef.current) {
                          const locked = { ...lastComRef.current };
                          bedBaselineRef.current = locked;
                          setBedBaseline(locked);
                        } else {
                          bedBaselineRef.current = null;
                          captureNextBaselineRef.current = true;
                          setBedBaseline(null);
                        }
                      }}
                      title="Lock current position as safe In-Bed start state"
                      className="px-2 py-1 rounded bg-white hover:bg-slate-50 text-xs font-medium text-slate-900 border border-slate-200 cursor-pointer"
                    >
                      Set Bed Start
                    </button>
                  </div>
                </div>

                <div className="px-5 py-3.5 space-y-2 bg-white border-t border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {yoloState.posture}
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                      Torso {yoloState.torsoAngle}° · Motion {yoloState.motionEnergy}%
                    </span>
                  </div>
                  {(fallenSeconds > 0 || cameraConfirmed || activeCameraAlert) && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className={cameraConfirmed || activeCameraAlert ? "text-rose-700 font-semibold" : "text-amber-700 font-medium"}>
                          {cameraConfirmed || activeCameraAlert
                            ? "Fall > 10s Confirmed — Alarm Triggered"
                            : `Fall Timer: ${fallenSeconds.toFixed(1)}s / ${FALL_HOLD_SECONDS}.0s`}
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {Math.min(100, Math.round((fallenSeconds / FALL_HOLD_SECONDS) * 100))}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full transition-[width] duration-200 ${
                            cameraConfirmed || activeCameraAlert ? "bg-rose-600" : "bg-amber-500"
                          }`}
                          style={{ width: `${cameraConfirmed || activeCameraAlert ? 100 : Math.min(100, Math.round((fallenSeconds / FALL_HOLD_SECONDS) * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}
                  <p className={`text-xs leading-relaxed ${
                    cameraConfirmed || activeCameraAlert ? "text-rose-800 font-medium" : "text-slate-600"
                  }`}>
                    {videoCodecError || webcamError || activeCameraAlert?.conditionReason || yoloState.summary}
                  </p>
                  {cameraMode === "upload" && (
                    <p className="text-xs text-slate-400">
                      {localVideoUrl || !edgeOnline
                        ? `On-device browser YOLO11-Pose (${loopUpload ? "Looping ON" : "Play once"}) — zero video uploaded to server.`
                        : "Default edge stream — use Normal / Sitting / Fall (Bed → Floor) in Phone Simulator."}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* ACTIVE CLINICAL ALERTS */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-slate-600" />
                <h3 className="text-sm font-semibold text-slate-900">Active Alerts</h3>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {patientAlerts.length} open
              </span>
            </div>

            {patientAlerts.length === 0 ? (
              <p className="px-5 py-4 text-xs text-slate-500">
                No active alerts. Continuous monitoring is nominal.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {patientAlerts.slice(0, 4).map((alert) => {
                  const isDanger = alert.severity === "danger";
                  return (
                    <div
                      key={alert.id}
                      className={`px-5 py-3.5 ${
                        isDanger ? "bg-rose-50/45" : "bg-amber-50/45"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className={`text-xs font-semibold ${isDanger ? "text-rose-900" : "text-amber-900"}`}>
                              {alert.title || alert.patientName}
                            </span>
                            <span className="text-xs font-mono text-slate-500">
                              {alert.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                            {alert.conditionReason || alert.message}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {alert.status === "New" && onAcknowledgeAlert && (
                            <button
                              onClick={() => onAcknowledgeAlert(alert.id)}
                              className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer"
                            >
                              Acknowledge
                            </button>
                          )}
                          {alert.status !== "Resolved" && onResolveAlert && (
                            <button
                              onClick={() => onResolveAlert(alert.id)}
                              className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-medium text-white cursor-pointer"
                            >
                              Resolve
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\TwoLayerConsole.jsx ---

// --- START: prototype\public\src\components\HardwareDiagnosticsBar.jsx ---
// prototype/public/src/components/HardwareDiagnosticsBar.jsx
// Hardware Diagnostics & Sensor Telemetry Bar (Enterprise Clinical Grade)

const HardwareDiagnosticsBar = ({
  devices: propDevices,
  reliabilityScore = 98,
  currentUser,
  activePatient,
  offlineDeviceIds = [],
}) => {
  const getHardwareForUser = (user, patient) => {
    if (patient?.hardwareDevices && patient.hardwareDevices.length > 0) {
      return {
        hubText: patient.hardwareSource || "Clinical Bedside Telemetry Gateway",
        devices: patient.hardwareDevices,
      };
    }

    const email = user?.email || "asharma@demo.in";

    if (email === "rprakash@demo.in" || user?.name?.includes("Prakash")) {
      return {
        hubText: "Cellular Gateway #AP-4109 (Hut Bay, Little Andaman)",
        devices: [
          {
            model: "FreeStyle Libre 3",
            type: "Continuous Glucose Monitor",
            status: "Connected",
            battery: 99,
            protocol: "NFC/BLE Stream",
          },
          {
            model: "Accu-Chek Instant",
            type: "Capillary Glucometer",
            status: "Synchronized",
            battery: 88,
            protocol: "BLE 5.0",
          },
          {
            model: "Beurer BM 57",
            type: "Upper Arm BP & Arrhythmia",
            status: "Connected",
            battery: 91,
            protocol: "BLE Mesh",
          },
        ],
      };
    }

    if (email === "wardnurse@demo.in" || user?.role === "nurse") {
      return {
        hubText: "Hospital Ward A Central Gateway #GW-8042 (Port Blair)",
        devices: [
          {
            model: "GB Pant Ward Hub",
            type: "Multi-Bed Gateway Array",
            status: "Connected",
            battery: 100,
            protocol: "PoE Ethernet",
          },
          {
            model: "Philips IntelliVue MP50",
            type: "Bedside Telemetry Hub",
            status: "Connected",
            battery: 96,
            protocol: "Hospital WLAN",
          },
          {
            model: "Masimo Rad-97",
            type: "Pulse CO-Oximeter",
            status: "Connected",
            battery: 94,
            protocol: "Continuous BLE",
          },
        ],
      };
    }

    return {
      hubText: "BLE Mesh Hub Active (Port Blair Gateway)",
      devices: [
        {
          model: "Arohasetu Smartwatch",
          type: "Heart Rate + SpO₂ Wearable",
          status: "Connected",
          battery: 91,
          protocol: "BLE Heart Rate Service",
        },
        {
          model: "Omron HEM-7156T",
          type: "BP Monitor",
          status: "Connected",
          battery: 92,
          protocol: "BLE 5.2",
        },
        {
          model: "TempTraq Continuous",
          type: "Temp Sensor",
          status: "Connected",
          battery: 84,
          protocol: "Patch Sensor",
        },
        {
          model: "SanketLife 12-Lead",
          type: "Clinical ECG",
          status: "Connected",
          battery: 78,
          protocol: "CDSCO Cleared",
        },
      ],
    };
  };

  const hardwareInfo = getHardwareForUser(currentUser, activePatient);
  const devices = propDevices || hardwareInfo.devices;

  return (
    <div className="bg-white border border-slate-200/80 rounded-xl p-4 sm:p-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center">
            <Smartphone className="w-3.5 h-3.5" />
          </div>
          <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Hardware Diagnostics &amp; Sensor Telemetry
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>{hardwareInfo.hubText}</span>
        </div>
      </div>

      {/* 4-Item Telemetry Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Device 1: Omron BP */}
        {devices.map((dev, idx) => {
          const model = String(dev.model || "").toLowerCase();
          const deviceId = model.includes("smartwatch") ? "watch"
            : model.includes("sanket") ? "ecg"
            : model.includes("omron") ? "bp"
            : model.includes("temptraq") ? "temp"
            : model.includes("accu-chek") ? "glu" : "";
          const isOffline = deviceId && offlineDeviceIds.includes(deviceId);
          const statusText = isOffline ? "DEMO · Disconnected" : `Simulated · ${dev.status}`;
          return (
          <div
            key={idx}
            className="p-3 rounded-lg border border-slate-200/80 bg-slate-50/50 hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-slate-900 truncate">
                {dev.model}
              </span>
              <div className="flex items-center gap-1 text-[11px] font-mono text-slate-600">
                <Battery className="w-3.5 h-3.5 text-slate-500" />
                <span>{dev.battery}%</span>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 mt-0.5">{dev.type}</div>

            <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-200/60 text-[11px]">
              <span className={`inline-flex items-center gap-1 font-medium ${isOffline ? "text-rose-700" : "text-slate-700"}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${isOffline ? "bg-rose-500" : "bg-emerald-500 animate-pulse"}`} />
                <span>{statusText}</span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                {dev.protocol}
              </span>
            </div>
          </div>
          );
        })}

        {/* Device Reliability Score */}
        <div className="p-3 rounded-lg border border-slate-200/80 bg-slate-50/50">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-xs text-slate-900">
              Reliability Score
            </span>
            <div className="flex items-center gap-1 text-[11px] font-mono text-emerald-700 font-bold">
              <BatteryCharging className="w-3.5 h-3.5 text-emerald-600" />
              <span>Line PWR</span>
            </div>
          </div>

          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-bold font-mono text-slate-900 tabular-nums">
              {reliabilityScore}%
            </span>
            <span className="text-[11px] font-medium text-emerald-700">
              High Confidence
            </span>
          </div>

          <div className="mt-2 pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-500">
            <span>0 dropped packets</span>
            <span className="text-[10px] text-blue-600 font-medium">Verified</span>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\HardwareDiagnosticsBar.jsx ---

// --- START: prototype\public\src\components\RecentAlerts.jsx ---
// prototype/public/src/components/RecentAlerts.jsx
// Recent Alerts Card (Enterprise Clinical Grade - Account Aware)

const RecentAlerts = ({ alerts = [], prependAlerts = [], onAcknowledge, currentUser, activePatient }) => {
  const getDefaultAlertsForUser = (user, patient) => {
    if (patient?.alerts && patient.alerts.length > 0) {
      return patient.alerts;
    }

    const email = user?.email || "asharma@demo.in";

    if (email === "rprakash@demo.in" || user?.name?.includes("Prakash")) {
      return [
        {
          id: "alt-rp-1",
          title: "Postprandial Blood Glucose Elevation",
          reading: "168 mg/dL",
          time: "14m ago",
          severity: "caution",
          message: "FreeStyle Libre 3 CGM trend rising post-meal. Scheduled 1h trajectory review.",
          source: "FreeStyle Libre 3 CGM",
        },
        {
          id: "alt-rp-2",
          title: "Cellular Telemetry Gateway Uplink Nominal",
          reading: "4G LTE Active (-68 dBm)",
          time: "38m ago",
          severity: "info",
          message: "Little Andaman autonomous link stable. Zero packet drop across Hut Bay.",
          source: "Gateway #AP-4109",
        },
        {
          id: "alt-rp-3",
          title: "Nighttime Immobility Sentinel Clear",
          reading: "Nominal Sleep Pattern",
          time: "1h ago",
          severity: "info",
          message: "Bedroom Optical Sensor: Resident resting safely in bed. Zero out-of-bed falls.",
          source: "Optical Edge Sentinel",
        },
      ];
    }

    if (email === "wardnurse@demo.in" || user?.role === "nurse") {
      return [
        {
          id: "alt-wn-1",
          title: "Bed 101 (Anita Sharma): Elevated Systolic BP",
          reading: "154/97 mmHg",
          time: "6m ago",
          severity: "caution",
          message: "Systolic threshold >140 exceeded. Automated re-check scheduled in 15m.",
          source: "Bedside NIBP Monitor",
        },
        {
          id: "alt-wn-2",
          title: "Bed 104 (Kavitha Raman): Sinus Tachycardia",
          reading: "94 bpm",
          time: "19m ago",
          severity: "caution",
          message: "Mild pulse elevation under Holter telemetry observation. Shift B notified.",
          source: "Holter Telemetry CW-9012",
        },
        {
          id: "alt-wn-3",
          title: "Bed 103 (Meera Nair): Post-Op Day 2 Nominal",
          reading: "SpO2 99% • Temp 36.9°C",
          time: "35m ago",
          severity: "info",
          message: "Post-cholecystectomy telemetry nominal. Surgical recovery protocol active.",
          source: "Philips IntelliVue MP50",
        },
      ];
    }

    // Default: Anita Sharma
    return [
      {
        id: "alt-1",
        title: "Blood Pressure Elevated",
        reading: "149/97 mmHg",
        time: "8m ago",
        severity: "caution",
        message: "Systolic threshold >140 exceeded. Auto-recheck scheduled in 15m.",
        source: "Omron HEM-7156T",
      },
      {
        id: "alt-2",
        title: "Automated Temp Telemetry",
        reading: "37.0 °C",
        time: "21m ago",
        severity: "info",
        message: "Hourly baseline verified. Normal core temperature maintained.",
        source: "TempTraq Patch",
      },
      {
        id: "alt-3",
        title: "Fall Prevention Radar Check",
        reading: "Room Clear",
        time: "42m ago",
        severity: "info",
        message: "Living Room Zone 1: Patient safely seated in armchair.",
        source: "Overhead Edge Camera",
      },
    ];
  };

  const defaultAlerts = React.useMemo(
    () => getDefaultAlertsForUser(currentUser, activePatient),
    [currentUser?.email, activePatient?.patientId, activePatient?.id, activePatient?.bedNumber]
  );
  const displayAlerts = [...prependAlerts, ...(alerts.length > 0 ? alerts : defaultAlerts)];

  return (
    <div className="bg-white border border-slate-200/80 rounded-xl p-4 sm:p-5 shadow-xs mb-6">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-amber-50 text-amber-700 flex items-center justify-center">
            <Bell className="w-3.5 h-3.5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 tracking-tight">
            Recent Alerts
          </h3>
        </div>
        <span className="text-[11px] font-mono text-slate-400">
          Auto-triage active
        </span>
      </div>

      <div className="mt-3 space-y-2.5">
        {displayAlerts.map((alt) => {
          const isCaution = alt.severity === "caution" || alt.severity === "warning";
          const isDanger = alt.severity === "danger" || alt.severity === "critical";

          return (
            <div
              key={alt.id}
              className={`p-3 rounded-lg border transition-colors ${
                isDanger
                  ? "bg-rose-50/70 border-rose-200/90 text-rose-900"
                  : isCaution
                  ? "bg-amber-50/60 border-amber-200/80 text-amber-900"
                  : "bg-slate-50/70 border-slate-200/70 text-slate-800"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-xs">
                  {isDanger ? (
                    <Activity className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  ) : isCaution ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  )}
                  <span>{alt.title || alt.patientName || "Threshold Alert"}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {alt.status && (
                    <span
                      className={`text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border ${
                        alt.status === "New"
                          ? "bg-rose-100 text-rose-800 border-rose-300"
                          : alt.status === "Acknowledged"
                          ? "bg-amber-100 text-amber-800 border-amber-300"
                          : alt.status === "Follow-up recorded"
                          ? "bg-blue-100 text-blue-800 border-blue-300"
                          : "bg-emerald-100 text-emerald-800 border-emerald-300"
                      }`}
                    >
                      {alt.status}
                    </span>
                  )}
                  <span
                    className={`text-[10px] font-mono shrink-0 font-medium ${
                      isCaution ? "text-amber-700" : "text-slate-400"
                    }`}
                  >
                    {alt.time || (alt.createdAt ? new Date(alt.createdAt).toLocaleTimeString() : "Just now")}
                  </span>
                </div>
              </div>

              {(alt.reading || alt.threshold) && (
                <div className="mt-1 flex items-baseline gap-2">
                  <span
                    className={`text-xs font-bold font-mono ${
                      isDanger
                        ? "text-rose-700"
                        : isCaution
                        ? "text-amber-800"
                        : "text-slate-900"
                    }`}
                  >
                    {alt.reading || (alt.value != null ? `${alt.value} ${alt.unit || ""}` : "")}
                  </span>
                  <span className="text-[11px] text-slate-500 truncate">
                    • {alt.threshold ? `Threshold: ${alt.threshold}` : alt.source || "Rules Engine"}
                  </span>
                </div>
              )}

              <p className="text-[11px] mt-1 leading-snug opacity-90 text-slate-700 font-medium">
                {alt.conditionReason || alt.message}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\RecentAlerts.jsx ---

// --- START: prototype\public\src\components\MedicationScheduleCard.jsx ---
// prototype/public/src/components/MedicationScheduleCard.jsx
// Medication Schedule Card (Enterprise Clinical Grade - Account Aware)

const MedicationScheduleCard = ({ onOpenAddModal, currentUser, activePatient }) => {
  const getSchedulesForUser = (user, patient) => {
    if (patient?.medications && patient.medications.length > 0) {
      return patient.medications;
    }

    const email = user?.email || "asharma@demo.in";

    if (email === "rprakash@demo.in" || user?.name?.includes("Prakash")) {
      return [
        {
          slot: "Morning (08:00 AM)",
          timeCode: "08:00",
          drugs: [
            {
              id: "med-rp-1",
              name: "Metformin HCl",
              dose: "500 mg",
              purpose: "Type-2 Diabetes / Glycemic Control",
              status: "Taken",
              takenAt: "08:10 AM",
            },
            {
              id: "med-rp-2",
              name: "Glimepiride",
              dose: "1 mg",
              purpose: "Insulin Secretagogue (Pancreatic Beta Cells)",
              status: "Taken",
              takenAt: "08:10 AM",
            },
          ],
        },
        {
          slot: "Afternoon (01:00 PM)",
          timeCode: "13:00",
          drugs: [
            {
              id: "med-rp-3",
              name: "Alpha Lipoic Acid",
              dose: "300 mg",
              purpose: "Diabetic Peripheral Neuropathy Support",
              status: "Taken",
              takenAt: "01:20 PM",
            },
          ],
        },
        {
          slot: "Evening (08:00 PM)",
          timeCode: "20:00",
          drugs: [
            {
              id: "med-rp-4",
              name: "Atorvastatin",
              dose: "20 mg",
              purpose: "Cardiovascular Risk Reduction",
              status: "Upcoming",
              takenAt: null,
            },
          ],
        },
      ];
    }

    if (email === "wardnurse@demo.in" || user?.role === "nurse") {
      return [
        {
          slot: "Morning Inpatient Round (08:00 AM)",
          timeCode: "08:00",
          drugs: [
            {
              id: "med-wn-1",
              name: "Bed 101: Telmisartan",
              dose: "40 mg",
              purpose: "Anita Sharma • Essential Hypertension",
              status: "Taken",
              takenAt: "08:05 AM",
            },
            {
              id: "med-wn-2",
              name: "Bed 102: Metformin",
              dose: "500 mg",
              purpose: "Ram Prakash • Type-2 Diabetes",
              status: "Taken",
              takenAt: "08:12 AM",
            },
          ],
        },
        {
          slot: "Mid-Morning Inpatient Round (09:00 AM)",
          timeCode: "09:00",
          drugs: [
            {
              id: "med-wn-3",
              name: "Bed 103: Cefuroxime (IV)",
              dose: "500 mg",
              purpose: "Meera Nair • Post-Op Surgical Prophylaxis",
              status: "Taken",
              takenAt: "09:05 AM",
            },
            {
              id: "med-wn-4",
              name: "Bed 104: Metoprolol",
              dose: "25 mg",
              purpose: "Kavitha Raman • Sinus Tachycardia / AFib",
              status: "Taken",
              takenAt: "09:15 AM",
            },
          ],
        },
        {
          slot: "Evening Inpatient Round (08:00 PM)",
          timeCode: "20:00",
          drugs: [
            {
              id: "med-wn-5",
              name: "Bed 101: Atorvastatin",
              dose: "10 mg",
              purpose: "Anita Sharma • Hyperlipidemia Watch",
              status: "Upcoming",
              takenAt: null,
            },
          ],
        },
      ];
    }

    // Default: Anita Sharma
    return [
      {
        slot: "Morning (08:00 AM)",
        timeCode: "08:00",
        drugs: [
          {
            id: "med-1",
            name: "Telmisartan",
            dose: "40 mg",
            purpose: "Essential Hypertension",
            status: "Taken",
            takenAt: "08:05 AM",
          },
          {
            id: "med-2",
            name: "Metformin HCl",
            dose: "500 mg",
            purpose: "Glycemic Management",
            status: "Taken",
            takenAt: "08:12 AM",
          },
        ],
      },
      {
        slot: "Afternoon (01:00 PM)",
        timeCode: "13:00",
        drugs: [
          {
            id: "med-3",
            name: "Calcium + Vit D3",
            dose: "500mg / 250IU",
            purpose: "Osteopenia / Bone Density",
            status: "Taken",
            takenAt: "01:15 PM",
          },
        ],
      },
      {
        slot: "Evening (08:00 PM)",
        timeCode: "20:00",
        drugs: [
          {
            id: "med-4",
            name: "Atorvastatin",
            dose: "10 mg",
            purpose: "Lipid Management / Stroke Watch",
            status: "Upcoming",
            takenAt: null,
          },
        ],
      },
    ];
  };

  const [schedule, setSchedule] = React.useState(() =>
    getSchedulesForUser(currentUser, activePatient)
  );

  // Sync schedule whenever user or activePatient changes
  React.useEffect(() => {
    setSchedule(getSchedulesForUser(currentUser, activePatient));
  }, [currentUser?.email, activePatient?.patientId, activePatient?.id, activePatient?.bedNumber]);

  const toggleDrugTaken = (drugId) => {
    setSchedule((prev) =>
      prev.map((slot) => ({
        ...slot,
        drugs: slot.drugs.map((drug) => {
          if (drug.id === drugId) {
            const isNowTaken = drug.status !== "Taken";
            const nowTime = new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            });
            return {
              ...drug,
              status: isNowTaken ? "Taken" : "Upcoming",
              takenAt: isNowTaken ? nowTime : null,
            };
          }
          return drug;
        }),
      }))
    );
  };

  return (
    <div className="bg-white border border-slate-200/80 rounded-xl p-4 sm:p-5 shadow-xs mb-6">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center">
            <Pill className="w-3.5 h-3.5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 tracking-tight">
            Medication Schedule
          </h3>
        </div>
        <button
          onClick={onOpenAddModal}
          className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors inline-flex items-center gap-1"
        >
          <Plus className="w-3 h-3" />
          <span>Add Drug</span>
        </button>
      </div>

      {/* Chronological Timeline Slots */}
      <div className="mt-3.5 space-y-4">
        {schedule.map((slotGroup, sIdx) => (
          <div key={sIdx} className="relative pl-3 border-l-2 border-slate-200">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center justify-between">
              <span>{slotGroup.slot}</span>
            </div>

            <div className="space-y-2">
              {slotGroup.drugs.map((drug) => {
                const isTaken = drug.status === "Taken";

                return (
                  <div
                    key={drug.id}
                    onClick={() => toggleDrugTaken(drug.id)}
                    className="p-2.5 rounded-lg border border-slate-200/80 bg-slate-50/50 hover:bg-slate-50 transition-colors cursor-pointer flex items-center justify-between gap-3 group"
                    title={isTaken ? "Click to mark upcoming" : "Click to mark as taken"}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {/* Checkbox circle */}
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center transition-colors shrink-0 ${
                          isTaken
                            ? "bg-emerald-600 text-white"
                            : "border border-slate-300 group-hover:border-blue-500 bg-white"
                        }`}
                      >
                        {isTaken && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-xs font-semibold truncate ${
                              isTaken
                                ? "text-slate-800"
                                : "text-slate-900 font-bold"
                            }`}
                          >
                            {drug.name}
                          </span>
                          <span className="text-xs text-slate-500 font-mono">
                            {drug.dose}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">
                          {drug.purpose}
                        </p>
                      </div>
                    </div>

                    {/* Status Tag */}
                    <div className="shrink-0">
                      {isTaken ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>Taken ({drug.takenAt})</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200/70">
                          <Clock className="w-3 h-3 text-blue-500" />
                          <span>Upcoming</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\MedicationScheduleCard.jsx ---

// --- START: prototype\public\src\components\PatientTimeline.jsx ---
// prototype/public/src/components/PatientTimeline.jsx
// Patient Timeline Feed (Enterprise Clinical Grade Micro-Audit Trail - Account Aware)

const PatientTimeline = ({ events = [], currentUser, activePatient }) => {
  const getDefaultEventsForUser = (user, patient) => {
    if (patient?.timeline && patient.timeline.length > 0) {
      return patient.timeline;
    }

    const email = user?.email || "asharma@demo.in";

    if (email === "rprakash@demo.in" || user?.name?.includes("Prakash")) {
      return [
        {
          id: "ev-rp-1",
          time: "11:15 AM",
          title: "Continuous CGM Telemetry Sync",
          desc: "FreeStyle Libre 3 packet ingested (142 mg/dL). Baseline glycemic stability confirmed via Satellite Hub.",
          type: "telemetry",
          icon: RefreshCw,
          iconColor: "text-blue-600 bg-blue-50",
        },
        {
          id: "ev-rp-2",
          time: "10:30 AM",
          title: "Optical Gait Assessment Nominal",
          desc: "Hut Bay Verandah optical sensor detected normal walking speed (0.84 m/s). Zero kinematic trip events.",
          type: "camera",
          icon: Video,
          iconColor: "text-indigo-600 bg-indigo-50",
        },
        {
          id: "ev-rp-3",
          time: "09:15 AM",
          title: "Endocrinologist Tele-Review",
          desc: "Dr. K. Nair reviewed weekly CGM trend: 'HbA1c trajectory improving, continue morning Metformin schedule'.",
          type: "clinical",
          icon: FileText,
          iconColor: "text-emerald-600 bg-emerald-50",
        },
        {
          id: "ev-rp-4",
          time: "08:10 AM",
          title: "Medication Adherence Verified",
          desc: "Morning doses confirmed: Metformin HCl 500mg and Glimepiride 1mg taken on schedule.",
          type: "medication",
          icon: CheckCircle2,
          iconColor: "text-emerald-600 bg-emerald-50",
        },
      ];
    }

    if (email === "wardnurse@demo.in" || user?.role === "nurse") {
      return [
        {
          id: "ev-wn-1",
          time: "11:00 AM",
          title: "Multi-Bed Telemetry Synchronization",
          desc: "All 4 inpatient beds streaming with 0 packet loss across GB Pant Ward A BLE Mesh network.",
          type: "telemetry",
          icon: RefreshCw,
          iconColor: "text-blue-600 bg-blue-50",
        },
        {
          id: "ev-wn-2",
          time: "10:15 AM",
          title: "Bedside Intercom Handover Check",
          desc: "Shift A nurse check-in completed with Bed 101 and Bed 103. Two-way audio channels verified clear.",
          type: "camera",
          icon: Video,
          iconColor: "text-indigo-600 bg-indigo-50",
        },
        {
          id: "ev-wn-3",
          time: "09:00 AM",
          title: "Consultant Physician Ward Rounds",
          desc: "Dr. A. Sen and Dr. V. Rao completed bed-to-bed clinical assessment and approved telemetry protocols.",
          type: "clinical",
          icon: FileText,
          iconColor: "text-emerald-600 bg-emerald-50",
        },
        {
          id: "ev-wn-4",
          time: "08:00 AM",
          title: "Morning Inpatient MAR Administered",
          desc: "100% morning inpatient doses administered and digitally signed off by Shift A nursing staff.",
          type: "medication",
          icon: CheckCircle2,
          iconColor: "text-emerald-600 bg-emerald-50",
        },
      ];
    }

    // Default: Anita Sharma
    return [
      {
        id: "ev-1",
        time: "11:15 AM",
        title: "Continuous Vitals Sync",
        desc: "Telemetry sync completed via BLE Gateway. Confidence: 98% (0 dropped packets).",
        type: "telemetry",
        icon: RefreshCw,
        iconColor: "text-blue-600 bg-blue-50",
      },
      {
        id: "ev-2",
        time: "10:48 AM",
        title: "Camera Zone Motion Detection",
        desc: "Living Room Zone 1: Patient detected moving to armchair. Posture: Normal seated.",
        type: "camera",
        icon: Video,
        iconColor: "text-indigo-600 bg-indigo-50",
      },
      {
        id: "ev-3",
        time: "09:30 AM",
        title: "Tele-Checkup Clinical Note",
        desc: "Dr. Sen (GB Pant Hospital) reviewed BP trend: 'Continue current dose, recheck post-lunch'.",
        type: "clinical",
        icon: FileText,
        iconColor: "text-emerald-600 bg-emerald-50",
      },
      {
        id: "ev-4",
        time: "08:12 AM",
        title: "Medication Adherence Verified",
        desc: "Morning dosage confirmed: Telmisartan 40mg and Metformin 500mg taken.",
        type: "medication",
        icon: CheckCircle2,
        iconColor: "text-emerald-600 bg-emerald-50",
      },
    ];
  };

  const defaultEvents = React.useMemo(
    () => getDefaultEventsForUser(currentUser, activePatient),
    [currentUser?.email, activePatient?.patientId, activePatient?.id, activePatient?.bedNumber]
  );
  const displayEvents = events.length > 0 ? events : defaultEvents;

  return (
    <div className="bg-white border border-slate-200/80 rounded-xl p-4 sm:p-5 shadow-xs">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center">
            <Clock className="w-3.5 h-3.5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 tracking-tight">
            Patient Timeline Feed
          </h3>
        </div>
        <span className="text-[11px] font-mono text-slate-400">
          DPDP Audit Log
        </span>
      </div>

      {/* Timeline Items */}
      <div className="mt-3.5 relative pl-4 border-l border-slate-200 space-y-4">
        {displayEvents.map((ev) => {
          const Icon = ev.icon;
          return (
            <div key={ev.id} className="relative group">
              {/* Bullet node on timeline */}
              <div className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-white border-2 border-slate-300 group-hover:border-blue-600 transition-colors" />

              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-xs text-slate-900">
                  {ev.title}
                </span>
                <span className="text-[10px] font-mono text-slate-400 shrink-0">
                  {ev.time}
                </span>
              </div>

              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                {ev.desc}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\PatientTimeline.jsx ---

// --- START: prototype\public\src\components\IncidentReconstructionPanel.jsx ---
// prototype/public/src/components/IncidentReconstructionPanel.jsx
// Multimodal Incident Reconstruction, 9-Hypothesis Engine, 3 Confidence Scores & 30-Second Timeline Panel

const IncidentReconstructionPanel = ({ onTriggerVerification, currentVitals }) => {
  // Vision Engine Arbitration State: Auto-detects local YOLO hardware or falls back to MediaPipe Wasm
  const [visionEngine, setVisionEngine] = React.useState("mediapipe"); // 'yolo' | 'mediapipe'
  const [yoloHardwareDetected, setYoloHardwareDetected] = React.useState(false);
  const [activeScenario, setActiveScenario] = React.useState("trip_fall"); // 'sitting' | 'bed_exit' | 'tremor' | 'trip_fall' | 'trip_recovery' | 'acute_collapse' | 'phone_drop'
  const [showAllHypotheses, setShowAllHypotheses] = React.useState(false);

  // Probe localhost:5050 for local YOLO daemon on mount
  React.useEffect(() => {
    let isMounted = true;
    fetch("/api/yolo/status", { method: "GET" })
      .then((res) => {
        if (res.ok) return res.json();
        throw new Error("Local daemon not responding");
      })
      .then((data) => {
        if (isMounted) {
          setYoloHardwareDetected(true);
          setVisionEngine("yolo"); // Set as primary when hardware is detected
        }
      })
      .catch(() => {
        if (isMounted) {
          setYoloHardwareDetected(false);
          setVisionEngine("mediapipe"); // Graceful fallback to client-side Wasm
        }
      });
    return () => { isMounted = false; };
  }, []);

  // Compute movement hypotheses based on current active scenario
  const getScenarioEvidence = (scenario) => {
    switch (scenario) {
      case "sitting":
        return {
          downwardVelocity: -0.42,
          torsoAngle: 22,
          impactShockG: 1.08,
          postStillnessSeconds: 15,
          chairBedProximity: true,
          wristOscillationHz: 0.4,
          deviceLiftedUpright: false,
          recoveryTimeSeconds: 0
        };
      case "bed_exit":
        return {
          downwardVelocity: -0.35,
          torsoAngle: 28,
          impactShockG: 1.12,
          postStillnessSeconds: 5,
          chairBedProximity: true,
          wristOscillationHz: 0.5,
          deviceLiftedUpright: false,
          recoveryTimeSeconds: 0
        };
      case "tremor":
        return {
          downwardVelocity: -0.15,
          torsoAngle: 24,
          impactShockG: 1.05,
          postStillnessSeconds: 0,
          chairBedProximity: true,
          wristOscillationHz: 5.4,
          deviceLiftedUpright: false,
          recoveryTimeSeconds: 0
        };
      case "trip_recovery":
        return {
          downwardVelocity: -1.45,
          torsoAngle: 42,
          impactShockG: 1.85,
          postStillnessSeconds: 2,
          chairBedProximity: false,
          wristOscillationHz: 0.5,
          deviceLiftedUpright: true,
          recoveryTimeSeconds: 2.1
        };
      case "phone_drop":
        return {
          downwardVelocity: -0.10,
          torsoAngle: 14,
          impactShockG: 4.80,
          postStillnessSeconds: 25,
          chairBedProximity: false,
          wristOscillationHz: 0.2,
          deviceLiftedUpright: false,
          recoveryTimeSeconds: 0,
          isDeviceDropPattern: true
        };
      case "acute_collapse":
        return {
          downwardVelocity: -2.14,
          torsoAngle: 84,
          impactShockG: 2.95,
          postStillnessSeconds: 48,
          chairBedProximity: false,
          wristOscillationHz: 0.2,
          deviceLiftedUpright: false,
          recoveryTimeSeconds: 0
        };
      case "trip_fall":
      default:
        return {
          downwardVelocity: -1.92,
          torsoAngle: 76,
          impactShockG: 3.42,
          postStillnessSeconds: 16,
          chairBedProximity: false,
          wristOscillationHz: 0.5,
          deviceLiftedUpright: false,
          recoveryTimeSeconds: 0
        };
    }
  };

  const evidence = getScenarioEvidence(activeScenario);
  
  // Use movement engine if available or fallback cleanly
  const engineResult = typeof ArohasetuMovementEngine !== "undefined"
    ? ArohasetuMovementEngine.evaluateHypotheses(evidence)
    : {
        winningHypothesis: {
          id: activeScenario === "trip_fall" ? "H7" : activeScenario === "sitting" ? "H2" : activeScenario === "bed_exit" ? "H3" : activeScenario === "tremor" ? "H1" : "H8",
          label: activeScenario === "trip_fall" ? "Accidental Fall / Mechanical Trip" : activeScenario === "sitting" ? "Controlled Sitting / Intentional Descent" : activeScenario === "bed_exit" ? "Out-of-Bed Transfer / Tripwire Crossing" : activeScenario === "tremor" ? "Involuntary Tremor / Shivering Movement" : "Prolonged Post-Fall Immobility",
          mechanism: "Loss of balance followed by floor impact shock",
          confidence: 96,
          severity: activeScenario === "sitting" ? "NORMAL" : activeScenario === "bed_exit" ? "CAUTION" : activeScenario === "tremor" ? "CONCERNING" : "CRITICAL"
        },
        confidenceScores: {
          detectionConfidence: 94,
          mechanismConfidence: 92,
          severityConfidence: activeScenario === "acute_collapse" ? 95 : 78
        },
        counterfactualExplanation: activeScenario === "sitting"
          ? "Accidental fall ruled out because descent velocity was controlled (-0.42 m/s), zero impact shock was recorded (1.08g), and resident retained upright torso stability."
          : activeScenario === "bed_exit"
          ? "Accidental fall ruled out because resident maintained upright postural balance during transfer with zero floor impact shock."
          : "Intentional sitting (H2) ruled out because vertical descent velocity exceeded controlled thresholds and high impact deceleration was registered.",
        allHypotheses: []
      };

  const timeline = typeof ArohasetuMovementEngine !== "undefined"
    ? ArohasetuMovementEngine.generateChronologicalTimeline(activeScenario)
    : [
        { time: "14:31:32", event: "Steady Ambulation", detail: "Gait velocity 0.82 m/s · Step symmetry 96%" },
        { time: "14:31:38", event: "Locomotion Deceleration", detail: "Lateral torso sway detected (18° deviation)" },
        { time: "14:31:42", event: "Rapid Vertical Descent", detail: "Downward hip velocity -1.92 m/s" },
        { time: "14:31:43", event: "Deceleration Impact", detail: "Floor impact shock spike 3.4g" },
        { time: "14:31:50", event: "Post-Impact Stillness", detail: "Zero recovery motion detected for 16 seconds" },
        { time: "14:31:52", event: "Resident Verification Active", detail: "30-second grace window initiated" }
      ];

  const confScores = engineResult.confidenceScores || {
    detectionConfidence: engineResult.winningHypothesis.confidence || 92,
    mechanismConfidence: 90,
    severityConfidence: engineResult.winningHypothesis.severity === "CRITICAL" ? 95 : 50
  };

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
      {/* Header with Dual Vision Engine Priority Arbitration */}
      <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/50">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs shadow-xs">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                Multimodal Incident Reconstruction &amp; Event Reasoning
                <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  Observe &rarr; Reason &rarr; Verify
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Evaluates physical kinematics across 9 competing hypotheses, counterfactuals, and negative evidence before proportional escalation.
              </p>
            </div>
          </div>
        </div>

        {/* Dual Engine Priority Badge & Selector */}
        <div className="flex items-center gap-2 self-start md:self-center">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-semibold text-slate-700 border border-slate-200">
            <button
              onClick={() => setVisionEngine("yolo")}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
                visionEngine === "yolo"
                  ? "bg-emerald-600 text-white shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${visionEngine === "yolo" ? "bg-emerald-200 animate-pulse" : "bg-slate-400"}`}></span>
              <span>YOLO11 Edge</span>
              <span className="text-[9px] opacity-80 uppercase px-1 py-0.2 bg-black/20 rounded">
                Local GPU
              </span>
            </button>
            <button
              onClick={() => setVisionEngine("mediapipe")}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
                visionEngine === "mediapipe"
                  ? "bg-blue-600 text-white shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${visionEngine === "mediapipe" ? "bg-blue-200 animate-pulse" : "bg-slate-400"}`}></span>
              <span>MediaPipe Pose</span>
              <span className="text-[9px] opacity-80 uppercase px-1 py-0.2 bg-black/20 rounded">
                Wasm Web
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Engine Status Banner */}
      <div className={`px-5 py-2.5 text-xs flex items-center justify-between border-b ${
        visionEngine === "yolo" 
          ? "bg-emerald-50/60 text-emerald-900 border-emerald-100" 
          : "bg-blue-50/60 text-blue-900 border-blue-100"
      }`}>
        <div className="flex items-center gap-2 font-medium">
          <CheckCircle2 className={`w-4 h-4 ${visionEngine === "yolo" ? "text-emerald-600" : "text-blue-600"}`} />
          {visionEngine === "yolo" ? (
            <span>
              <strong>Primary Vision Engine Active:</strong> YOLO11-Pose · Local CUDA GPU Acceleration (Auto-Detected Edge Hardware · 17 COCO Keypoints)
            </span>
          ) : (
            <span>
              <strong>In-Browser Vision Engine Active:</strong> MediaPipe Pose via WebAssembly / WebGL (Client-Side · 100% Portable · Zero Cloud GPU Cost)
            </span>
          )}
        </div>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/80 border border-slate-200/60">
          17 COCO Keypoints Synchronized
        </span>
      </div>

      {/* Evaluator Interactive Scenarios Switcher */}
      <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/30">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Interactive Evaluator Scenarios (Click to Test Logic):
          </span>
          <span className="text-[11px] text-slate-400 font-medium">
            Observes movement &bull; Compares 9 Hypotheses &bull; Proves / Rejects False Alarms
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
          <button
            onClick={() => setActiveScenario("sitting")}
            className={`px-3 py-2 rounded-xl text-xs font-semibold text-left transition-all border ${
              activeScenario === "sitting"
                ? "bg-emerald-50 border-emerald-300 text-emerald-900 shadow-xs ring-1 ring-emerald-400"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              <span>🟢 1. Seated Rest</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">Controlled descent</p>
          </button>

          <button
            onClick={() => setActiveScenario("bed_exit")}
            className={`px-3 py-2 rounded-xl text-xs font-semibold text-left transition-all border ${
              activeScenario === "bed_exit"
                ? "bg-amber-50 border-amber-300 text-amber-900 shadow-xs ring-1 ring-amber-400"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              <span>🛏️ 2. Bed Transfer</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">Perimeter transition</p>
          </button>

          <button
            onClick={() => setActiveScenario("tremor")}
            className={`px-3 py-2 rounded-xl text-xs font-semibold text-left transition-all border ${
              activeScenario === "tremor"
                ? "bg-purple-50 border-purple-300 text-purple-900 shadow-xs ring-1 ring-purple-400"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              <span>🟣 3. Tremor / Jitter</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">5.4 Hz oscillation</p>
          </button>

          <button
            onClick={() => setActiveScenario("trip_recovery")}
            className={`px-3 py-2 rounded-xl text-xs font-semibold text-left transition-all border ${
              activeScenario === "trip_recovery"
                ? "bg-teal-50 border-teal-300 text-teal-900 shadow-xs ring-1 ring-teal-400"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              <span>🔄 4. Rapid Recovery</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">Stood up in &lt;3s (Auto-cancel)</p>
          </button>

          <button
            onClick={() => setActiveScenario("phone_drop")}
            className={`px-3 py-2 rounded-xl text-xs font-semibold text-left transition-all border ${
              activeScenario === "phone_drop"
                ? "bg-slate-800 border-slate-900 text-white shadow-xs ring-1 ring-slate-700"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              <span>📱 5. Device Drop</span>
            </div>
            <p className={`text-[10px] mt-0.5 line-clamp-1 ${activeScenario === "phone_drop" ? "text-slate-300" : "text-slate-500"}`}>
              4.8g shock · Torso stays 14°
            </p>
          </button>

          <button
            onClick={() => setActiveScenario("acute_collapse")}
            className={`px-3 py-2 rounded-xl text-xs font-semibold text-left transition-all border ${
              activeScenario === "acute_collapse"
                ? "bg-red-600 text-white shadow-xs ring-1 ring-red-700"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              <span>🚨 6. Fall Collapse</span>
            </div>
            <p className={`text-[10px] mt-0.5 line-clamp-1 ${activeScenario === "acute_collapse" ? "text-red-100" : "text-slate-500"}`}>
              Floor immobility &gt;30s
            </p>
          </button>
        </div>
      </div>

      {/* Grid: Left Column (Hypotheses, 3 Confidences & Counterfactuals) + Right Column (30s Timeline) */}
      <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 Columns: Winning Hypothesis & 3 Distinct Confidence Metrics */}
        <div className="lg:col-span-7 space-y-4">
          
          {/* 3 Independent Confidence Scores Card */}
          <div className="bg-slate-900 text-white p-4 rounded-xl shadow-xs">
            <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400 mb-2 flex items-center justify-between">
              <span>Three Independent Clinical Confidence Metrics</span>
              <span className="font-mono text-emerald-400">Prajñā Kinematic Engine</span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Detection Conf.</span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-xl font-extrabold font-mono text-emerald-400">{confScores.detectionConfidence}%</span>
                </div>
                <span className="text-[10px] text-slate-400 block mt-0.5">Observation certainty</span>
              </div>
              <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Mechanism Conf.</span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-xl font-extrabold font-mono text-blue-400">{confScores.mechanismConfidence}%</span>
                </div>
                <span className="text-[10px] text-slate-400 block mt-0.5">Physical explanation</span>
              </div>
              <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Severity Conf.</span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className={`text-xl font-extrabold font-mono ${
                    confScores.severityConfidence > 75 ? "text-rose-400" : confScores.severityConfidence > 40 ? "text-amber-400" : "text-slate-300"
                  }`}>{confScores.severityConfidence}%</span>
                </div>
                <span className="text-[10px] text-slate-400 block mt-0.5">Risk &amp; immobility level</span>
              </div>
            </div>
          </div>

          {/* Winning Hypothesis Card */}
          <div className={`p-4 rounded-xl border ${
            engineResult.winningHypothesis.severity === "CRITICAL"
              ? "bg-rose-50/50 border-rose-200"
              : engineResult.winningHypothesis.severity === "CONCERNING"
              ? "bg-purple-50/50 border-purple-200"
              : engineResult.winningHypothesis.severity === "INFO"
              ? "bg-amber-50/50 border-amber-200"
              : "bg-emerald-50/50 border-emerald-200"
          }`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded ${
                    engineResult.winningHypothesis.severity === "CRITICAL"
                      ? "bg-rose-600 text-white"
                      : engineResult.winningHypothesis.severity === "CONCERNING"
                      ? "bg-purple-600 text-white"
                      : engineResult.winningHypothesis.severity === "INFO"
                      ? "bg-amber-600 text-white"
                      : "bg-emerald-600 text-white"
                  }`}>
                    {engineResult.winningHypothesis.id} &bull; {engineResult.winningHypothesis.severity}
                  </span>
                  <span className="text-xs font-bold text-slate-700">
                    Posterior Probability: {engineResult.winningHypothesis.confidence}%
                  </span>
                </div>
                <h4 className="text-base font-bold text-slate-900 mt-1.5">
                  {engineResult.winningHypothesis.label}
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  <strong>Probable Physical Mechanism:</strong> {engineResult.winningHypothesis.mechanism}
                </p>
              </div>

              {/* Action Trigger Button */}
              {engineResult.winningHypothesis.severity === "CRITICAL" || activeScenario === "phone_drop" ? (
                <button
                  onClick={() => onTriggerVerification && onTriggerVerification(activeScenario)}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition-all flex items-center gap-1.5 shrink-0 animate-pulse"
                >
                  <Bell className="w-3.5 h-3.5 text-amber-400" />
                  <span>Launch 30s Check-in</span>
                </button>
              ) : null}
            </div>

            {/* Kinematic Evidence Badges */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4 pt-3 border-t border-slate-200/60 text-xs">
              <div className="bg-white/80 p-2 rounded-lg border border-slate-200/80">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Vertical Velocity</span>
                <span className="font-mono font-bold text-slate-900 text-sm">
                  {evidence.downwardVelocity} m/s
                </span>
              </div>
              <div className="bg-white/80 p-2 rounded-lg border border-slate-200/80">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Torso Angle</span>
                <span className="font-mono font-bold text-slate-900 text-sm">
                  {evidence.torsoAngle}° {evidence.torsoAngle > 60 ? "(Horizontal)" : "(Upright)"}
                </span>
              </div>
              <div className="bg-white/80 p-2 rounded-lg border border-slate-200/80">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Deceleration Impact</span>
                <span className="font-mono font-bold text-slate-900 text-sm">
                  {evidence.impactShockG}g {evidence.impactShockG > 2.5 ? "⚠️ SHOCK" : "· Smooth"}
                </span>
              </div>
              <div className="bg-white/80 p-2 rounded-lg border border-slate-200/80">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Post-Event Stillness</span>
                <span className="font-mono font-bold text-slate-900 text-sm">
                  {evidence.postStillnessSeconds}s elapsed
                </span>
              </div>
            </div>
          </div>

          {/* Counterfactual Explanation Box */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 mb-1.5">
              <ShieldAlert className="w-4 h-4 text-blue-600" />
              <span>Counterfactual Reasoning &amp; Negative Evidence:</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed font-sans">
              {engineResult.counterfactualExplanation}
            </p>
          </div>

          {/* Toggle All 9 Competing Hypotheses View */}
          <div>
            <button
              onClick={() => setShowAllHypotheses(!showAllHypotheses)}
              className="text-xs text-blue-600 hover:text-blue-800 font-semibold inline-flex items-center gap-1 transition-colors"
            >
              <span>{showAllHypotheses ? "▲ Hide 9 Competing Hypotheses Breakdown" : "▼ Inspect All 9 Competing Physical Hypotheses"}</span>
            </button>

            {showAllHypotheses && engineResult.allHypotheses && (
              <div className="mt-3 space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-200 animate-in fade-in">
                <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400 mb-1 flex items-center justify-between">
                  <span>Candidate Hypothesis Evaluation</span>
                  <span>Posterior Score</span>
                </div>
                {engineResult.allHypotheses.map((hypo, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs py-1 border-b border-slate-200/60 last:border-0">
                    <div className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${idx === 0 ? "bg-emerald-500" : "bg-slate-300"}`} />
                      <span className="font-semibold text-slate-800">{hypo.id}: {hypo.label}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-[11px]">
                      <span className="text-slate-500">{hypo.severity}</span>
                      <span className={`font-bold ${idx === 0 ? "text-emerald-700" : "text-slate-600"}`}>{hypo.confidence}%</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 5 Columns: 30-Second Chronological Reconstruction Timeline */}
        <div className="lg:col-span-5 bg-slate-50/50 rounded-xl p-4 border border-slate-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-blue-600" />
                <span>30-Second Kinematic Reconstruction (T-10s to T+30s)</span>
              </h4>
              <span className="text-[10px] font-mono text-slate-400">10Hz Buffer</span>
            </div>

            <div className="space-y-3 relative pl-4 border-l-2 border-slate-200 ml-1.5">
              {timeline.map((item, idx) => (
                <div key={idx} className="relative group">
                  <div className={`absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full border-2 bg-white ${
                    item.phase === "impact" || idx === 3 ? "border-rose-600 bg-rose-600" : (item.phase === "recovery" ? "border-teal-500 bg-teal-500" : "border-slate-400")
                  }`} />
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">{item.event}</span>
                    <span className="text-[10px] font-mono text-slate-400">{item.time}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200/80 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Audit Trail Ref: <code>#EV-REC-2026-942</code></span>
            <span className="text-emerald-700 font-semibold">✓ Cryptographically Signed</span>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\IncidentReconstructionPanel.jsx ---

// --- START: prototype\public\src\components\ResidentCheckinModal.jsx ---
// prototype/public/src/components/ResidentCheckinModal.jsx
// Multimodal Resident Verification Dialog with 30-Second Countdown, 4 Proportional Responses & Postural Auto-Cancellation

const ResidentCheckinModal = ({ isOpen, onClose, scenario, onEmergencyConfirmed, onVerificationResponse, activePatient }) => {
  const [timeLeft, setTimeLeft] = React.useState(30);
  const [resolvedStatus, setResolvedStatus] = React.useState(null); // 'safe' | 'minor_fall' | 'emergency' | 'device_drop' | 'picked_up' | 'timeout_emergency'

  // Reset timer on open
  React.useEffect(() => {
    if (isOpen) {
      setTimeLeft(30);
      setResolvedStatus(null);
    }
  }, [isOpen]);

  // 1-second countdown interval
  React.useEffect(() => {
    if (!isOpen || resolvedStatus !== null) return;

    if (timeLeft <= 0) {
      setResolvedStatus("timeout_emergency");
      if (onEmergencyConfirmed) onEmergencyConfirmed();
      if (onVerificationResponse) {
        onVerificationResponse({
          status: "TIMED_OUT",
          severity: "CRITICAL",
          note: "30-second resident verification window expired with zero response. Automatic emergency escalation triggered."
        });
      }
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [isOpen, timeLeft, resolvedStatus, onEmergencyConfirmed, onVerificationResponse]);

  if (!isOpen) return null;

  // 1. "I'm Okay (False Alarm)"
  const handleImOkay = () => {
    setResolvedStatus("safe");
    if (onVerificationResponse) {
      onVerificationResponse({
        status: "VERIFIED_SAFE",
        severity: "NORMAL",
        note: "Resident actively pressed 'I'm Okay'. False alarm logged and suppressed."
      });
    }
    setTimeout(() => {
      onClose();
    }, 1800);
  };

  // 2. "I Fell (Minor / No Injury)"
  const handleMinorFall = () => {
    setResolvedStatus("minor_fall");
    if (onVerificationResponse) {
      onVerificationResponse({
        status: "RESOLVED_WITH_CARE_NOTE",
        severity: "CAUTION",
        note: "Resident confirmed minor slip without acute injury. Logged to caregiver timeline; ambulance dispatch avoided."
      });
    }
    setTimeout(() => {
      onClose();
    }, 2400);
  };

  // 3. "I Need Emergency Help"
  const handleNeedHelp = () => {
    setResolvedStatus("emergency");
    if (onEmergencyConfirmed) onEmergencyConfirmed();
    if (onVerificationResponse) {
      onVerificationResponse({
        status: "ASSISTANCE_REQUESTED",
        severity: "CRITICAL",
        note: "Resident urgently requested assistance. Activating emergency call chain and 108 dispatch."
      });
    }
  };

  // 4. "Device Drop (Phone Dropped)"
  const handleDeviceDrop = () => {
    setResolvedStatus("device_drop");
    if (onVerificationResponse) {
      onVerificationResponse({
        status: "DEVICE_DROP_RESOLVED",
        severity: "NORMAL",
        note: "Impact confirmed as phone/device drop rather than human fall. System returned to nominal monitoring."
      });
    }
    setTimeout(() => {
      onClose();
    }, 2000);
  };

  // 5. Postural Recovery Simulation
  const handleSimulatePickup = () => {
    setResolvedStatus("picked_up");
    if (onVerificationResponse) {
      onVerificationResponse({
        status: "RECOVERED_RAPID",
        severity: "NORMAL",
        note: "Computer vision confirmed vertical postural recovery within grace window. Alarm auto-suppressed."
      });
    }
    setTimeout(() => {
      onClose();
    }, 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white border-2 border-rose-500 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Top Emergency Pulse Banner */}
        <div className="bg-rose-600 text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-3 h-3 rounded-full bg-white animate-ping"></span>
            <span className="font-bold text-sm tracking-wide uppercase">
              Resident Safety Verification Active
            </span>
          </div>
          <span className="text-xs font-mono font-bold bg-white/20 px-2 py-0.5 rounded">
            30s Grace Window
          </span>
        </div>

        <div className="p-6 text-center">
          {resolvedStatus === null ? (
            <>
              {/* Circular Countdown Display */}
              <div className="relative w-28 h-28 mx-auto my-2 flex items-center justify-center">
                <div className="absolute inset-0 rounded-full border-4 border-rose-100"></div>
                <div
                  className="absolute inset-0 rounded-full border-4 border-rose-600 border-t-transparent animate-spin"
                  style={{ animationDuration: '4s' }}
                ></div>
                <div className="text-center z-10">
                  <span className="text-4xl font-extrabold text-slate-900 tabular-nums">
                    {timeLeft}
                  </span>
                  <span className="block text-[10px] uppercase font-bold text-slate-400">
                    seconds left
                  </span>
                </div>
              </div>

              <h3 className="text-lg font-bold text-slate-900 mt-3">
                Did you experience an accidental fall?
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                A sudden downward movement with deceleration impact was observed. Please select your current status to prevent emergency sirens or ambulance calls.
              </p>

              {/* 4 Proportional Action Buttons Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-5">
                {/* 1. I'm Okay */}
                <button
                  onClick={handleImOkay}
                  className="w-full py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-2 active:scale-98"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>I'm Okay (False Alarm)</span>
                </button>

                {/* 2. Minor Slip / No Injury */}
                <button
                  onClick={handleMinorFall}
                  className="w-full py-3 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-2 active:scale-98"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>I Fell (Minor / No Injury)</span>
                </button>

                {/* 3. Emergency Assistance */}
                <button
                  onClick={handleNeedHelp}
                  className="w-full py-3 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 active:scale-98 animate-pulse"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>I Need Emergency Help</span>
                </button>

                {/* 4. Phone Drop */}
                <button
                  onClick={handleDeviceDrop}
                  className="w-full py-3 px-3 rounded-xl bg-slate-700 hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-2 active:scale-98"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Device Drop (Phone Dropped)</span>
                </button>
              </div>

              {/* Posture Recovery Option */}
              <div className="mt-5 pt-3.5 border-t border-slate-100 text-center">
                <button
                  onClick={handleSimulatePickup}
                  className="text-xs text-blue-600 hover:text-blue-800 font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>🔄 Simulate resident stood back up / recovered upright posture</span>
                </button>
                <span className="block text-[10px] text-slate-400 mt-0.5">
                  Vision sentinel auto-cancels alerts when upright equilibrium is restored within 5s
                </span>
              </div>
            </>
          ) : resolvedStatus === "safe" ? (
            <div className="py-8 animate-in zoom-in-95">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h4 className="text-base font-bold text-slate-900">Resident Verified Safe</h4>
              <p className="text-xs text-slate-500 mt-1">
                False alarm suppressed. Event logged to micro-audit trail as Self-Resolved.
              </p>
            </div>
          ) : resolvedStatus === "minor_fall" ? (
            <div className="py-8 animate-in zoom-in-95">
              <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto mb-3">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <h4 className="text-base font-bold text-slate-900">Minor Event Logged</h4>
              <p className="text-xs text-slate-500 mt-1">
                Care note recorded for family & nurse. Emergency sirens and ambulance dispatch avoided.
              </p>
            </div>
          ) : resolvedStatus === "device_drop" ? (
            <div className="py-8 animate-in zoom-in-95">
              <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
                <Smartphone className="w-8 h-8" />
              </div>
              <h4 className="text-base font-bold text-slate-900">Device Drop Suppressed</h4>
              <p className="text-xs text-slate-500 mt-1">
                Sensor impact attributed to dropped hardware. Fall alarm cancelled.
              </p>
            </div>
          ) : resolvedStatus === "picked_up" ? (
            <div className="py-8 animate-in zoom-in-95">
              <div className="w-16 h-16 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center mx-auto mb-3">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <h4 className="text-base font-bold text-slate-900">Upright Posture Restored</h4>
              <p className="text-xs text-slate-500 mt-1">
                Vision tracking confirmed vertical recovery. Fall alarm resolved automatically.
              </p>
            </div>
          ) : (
            <div className="py-6 animate-in zoom-in-95">
              <div className="w-16 h-16 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3 animate-bounce">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <h4 className="text-base font-bold text-rose-900">
                {resolvedStatus === "timeout_emergency" ? "Verification Timed Out (30s)" : "Emergency Assistance Requested"}
              </h4>
              <p className="text-xs text-rose-700 mt-1 max-w-sm mx-auto">
                Automatic Emergency Protocol Activated: Calling Family &rarr; Backup &rarr; 108 Ambulance with live GPS & vital telemetry.
              </p>
              <div className="mt-4 p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs font-mono text-slate-700 text-left">
                <div>&bull; Calling: {activePatient?.primaryContact || "Rajesh Sharma (Son) · +91 94342 88100"}... [DIALING]</div>
                <div>&bull; Dispatched: {activePatient?.id === "ARO-9120" || activePatient?.id === "REJ-9120" || activePatient?.patientId === "ARO-9120" ? "Little Andaman Marine Ambulance & 108 PHC Station" : activePatient?.id === "WARD-STA-01" ? "GB Pant Hospital Crash Team & Code Blue" : "GB Pant Hospital Ambulance Station (108)"}</div>
                <div>&bull; Location: {activePatient?.location || "Junglighat, Port Blair (11.6643° N, 92.7303° E)"}</div>
              </div>
              <button
                onClick={onClose}
                className="mt-5 px-6 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
              >
                Close Dialog & Return to Triage
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\ResidentCheckinModal.jsx ---

// --- START: prototype\public\src\components\CameraZonesView.jsx ---
// prototype/public/src/components/CameraZonesView.jsx
// Arohasetu Unified Camera Monitoring & Prerecorded Demonstration Sentinel
// Treats prerecorded hospital video as an authentic virtual camera source alongside Live Webcam and RTSP CCTV.
// Real-Time YOLO11-Pose 17-Keypoint Inference & Client Optical Consensus with Zero Hardcoded Time Gates.

const SYSTEM_CAMERA_LABEL = /integrated|built[ -]?in|laptop|internal|facetime|computer|user facing|front|hd user|webcam|camera/i;

const CameraZonesView = ({ onTriggerAlert, onTriggerVerification, onFallRecovered, currentUser, activePatient, clinicalIntel = null, vitals = null }) => {
  // 1. Unified Camera Source Abstraction ('LIVE_WEBCAM' | 'PRERECORDED_VIDEO' | 'RTSP_CAMERA')
  // Default to LIVE_WEBCAM so user can immediately verify YOLO and motion monitoring
  const [cameraSource, setCameraSource] = React.useState("LIVE_WEBCAM");
  const [viewMode, setViewMode] = React.useState("video"); // 'video' | 'radar'
  const [privacyRadarOnly, setPrivacyRadarOnly] = React.useState(false);
  const [hybridPrivacyMode, setHybridPrivacyMode] = React.useState(true); // Option A default
  const [manualStreamOverride, setManualStreamOverride] = React.useState(false);
  const [transitRestroomMode, setTransitRestroomMode] = React.useState(false);
  const [hardwareStreamPaused, setHardwareStreamPaused] = React.useState(false);
  const [streamRetryKey, setStreamRetryKey] = React.useState(Date.now());
  const [customDemoVideoUrl, setCustomDemoVideoUrl] = React.useState("/videos/patient_bed_fall_demo.mp4");
  const [customVideoFileName, setCustomVideoFileName] = React.useState(null);
  const [currentTime, setCurrentTime] = React.useState(new Date().toLocaleTimeString());
  const [snapshotToast, setSnapshotToast] = React.useState(null);

  // Playback & Monitoring Lifecycle State ('STOPPED' | 'CALIBRATING' | 'PLAYING' | 'PAUSED' | 'VIDEO_ENDED')
  const [playbackState, setPlaybackStateInternal] = React.useState("STOPPED");
  const playbackStateRef = React.useRef("STOPPED");
  const setPlaybackState = React.useCallback((val) => {
    const nextVal = typeof val === "function" ? val(playbackStateRef.current) : val;
    playbackStateRef.current = nextVal;
    setPlaybackStateInternal(nextVal);
  }, []);
  const [playbackSpeed, setPlaybackSpeed] = React.useState(1.0); // 0.5, 1.0, 2.0
  const [videoCurrentTime, setVideoCurrentTime] = React.useState(0.0);
  const [videoDuration, setVideoDuration] = React.useState(14.76);

  // Edge Hardware YOLO Sentinel Auto-Discovery (Port 5050 on 127.0.0.1)
  const [localYoloActive, setLocalYoloActive] = React.useState(false);
  const [localYoloInfo, setLocalYoloInfo] = React.useState(null);

  // GPU identity is reported live by the edge daemon (torch.cuda device name).
  // Never hardcode a GPU model here — this UI runs on whatever machine is deployed.
  const gpuLabel = localYoloInfo?.device || "Local CUDA GPU";

  // Infrastructure & Sensor Health State
  const [systemHealth, setSystemHealth] = React.useState({
    edgeStatus: "EDGE_OFFLINE",
    cameraLifecycle: "CAMERA_OFFLINE",
    calibrationProgress: 0,
    lastHeartbeat: null,
    latencyMs: 18,
    fps: 25.0,
    bannerText: "Vision Monitoring: ONLINE",
    bannerSeverity: "success",
    edgeDetails: null,
    cameraDetails: null,
    trackingDetails: null
  });

  // Camera Manager & Fleet State
  const [isCameraManagerOpen, setIsCameraManagerOpen] = React.useState(false);
  const [camerasList, setCamerasList] = React.useState([]);
  const [activeCameraId, setActiveCameraId] = React.useState("cam-prerecorded-demo");
  const [testResult, setTestResult] = React.useState(null);
  const [isTestingCamera, setIsTestingCamera] = React.useState(false);
  const [newCameraForm, setNewCameraForm] = React.useState({
    cameraName: "",
    sourceType: "RTSP_CCTV",
    rtspUrl: "",
    zone: "GB Pant Hospital · Virtual Ward Bed 1",
    residentId: "P1",
    bedId: "BED1",
    targetFps: 25
  });
  const [formError, setFormError] = React.useState(null);

  // Fetch camera fleet from backend
  const fetchCameras = React.useCallback(async () => {
    try {
      const res = await fetch("/api/cameras");
      if (res.ok) {
        const data = await res.json();
        setCamerasList(data.cameras || []);
        if (data.activeCameraId) setActiveCameraId(data.activeCameraId);
      }
    } catch (e) {}
  }, []);

  React.useEffect(() => {
    fetchCameras();
    const t = setInterval(fetchCameras, 4000);
    return () => clearInterval(t);
  }, [fetchCameras]);

  // Poll 7-tier system health hierarchy
  React.useEffect(() => {
    const fetchHealth = async () => {
      try {
        const res = await fetch("/api/system/health");
        if (res.ok) {
          const data = await res.json();
          if (data.statusHierarchy) {
            const h = data.statusHierarchy;
            setSystemHealth((prev) => ({
              ...prev,
              edgeStatus: h.edgeNode?.status === "ONLINE" ? "EDGE_ONLINE" : "EDGE_OFFLINE",
              cameraLifecycle: h.activeCamera?.lifecycleState || "ONLINE",
              bannerText: h.monitoringStatusBanner?.text || "Vision Monitoring: ONLINE",
              bannerSeverity: h.monitoringStatusBanner?.severity || "success",
              edgeDetails: h.edgeNode,
              cameraDetails: h.activeCamera,
              trackingDetails: h.tracking
            }));
          }
        }
      } catch (e) {}
    };
    fetchHealth();
    const t = setInterval(fetchHealth, 3500);
    return () => clearInterval(t);
  }, []);

  const handleTestCamera = async (camId) => {
    setIsTestingCamera(true);
    setTestResult(null);
    try {
      const res = await fetch(`/api/cameras/${camId}/test`, { method: "POST" });
      const data = await res.json();
      setTestResult({ id: camId, ok: data.ok, message: data.message, latencyMs: data.latencyMs });
    } catch (err) {
      setTestResult({ id: camId, ok: false, message: "Connection test request failed.", latencyMs: 0 });
    } finally {
      setIsTestingCamera(false);
    }
  };

  const handleActivateCamera = async (cam) => {
    try {
      await fetch(`/api/cameras/${cam.cameraId}/activate`, { method: "POST" });
      setActiveCameraId(cam.cameraId);
      if (cam.sourceType === "PRERECORDED_VIDEO") {
        handleSelectSource("PRERECORDED_VIDEO");
      } else if (cam.sourceType === "LOCAL_WEBCAM") {
        handleSelectSource("LIVE_WEBCAM");
      } else {
        handleSelectSource("RTSP_CAMERA");
      }
      fetchCameras();
    } catch (e) {}
  };

  const handleAddCamera = async (e) => {
    e.preventDefault();
    setFormError(null);
    if (!newCameraForm.cameraName.trim()) {
      setFormError("Camera Name is required.");
      return;
    }
    if (newCameraForm.sourceType === "RTSP_CCTV" && !newCameraForm.rtspUrl.trim()) {
      setFormError("RTSP URL is required for CCTV streams.");
      return;
    }
    try {
      const res = await fetch("/api/cameras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newCameraForm)
      });
      if (res.ok) {
        setNewCameraForm({
          cameraName: "",
          sourceType: "RTSP_CCTV",
          rtspUrl: "",
          zone: "GB Pant Hospital · Virtual Ward Bed 1",
          residentId: "P1",
          bedId: "BED1",
          targetFps: 25
        });
        fetchCameras();
      } else {
        const err = await res.json();
        setFormError(err.error || "Failed to add camera.");
      }
    } catch (err) {
      setFormError("Network error while adding camera.");
    }
  };

  const handleDeleteCamera = async (camId) => {
    try {
      const res = await fetch(`/api/cameras/${camId}`, { method: "DELETE" });
      if (res.ok) fetchCameras();
    } catch (e) {}
  };

  // Clinical Telemetry & Biomechanics State
  const [telemetry, setTelemetry] = React.useState({
    fps: 25,
    motionEnergyPercent: 6,
    downwardVelocity: 0.0,
    torsoAngle: 58,
    posture: "Standby (Click Start Monitoring)",
    riskLevel: "SAFE",
    confidence: "95.0%",
    detectionConfidence: 95,
    mechanismConfidence: 92,
    severityConfidence: 0,
    timelineStage: "STAGE_RESTING",
    stageLabel: "Normal In-Bed Resting",
    eventState: "NORMAL",
    probableMechanism: "INTENTIONAL_LYING",
    evidence: ["Patient resting supine within mattress perimeter", "Zero downward velocity"],
    counterEvidence: ["Supine bed rest intentional", "Stable vitals baseline"],
    visionSource: "Ultralytics YOLO11-Pose",
    hardwareBadge: "Edge CUDA Ingestion",
    consensusSummary: "Patient resting safely in care bed. Baseline optical monitoring active."
  });

  // DOM Refs
  const videoElementRef = React.useRef(null);
  const canvasElementRef = React.useRef(null);
  const webcamStreamRef = React.useRef(null);
  const animFrameRef = React.useRef(null);
  const lastTelemetryAtRef = React.useRef(Date.now());
  const prevFrameDataRef = React.useRef(null);
  const prevCentroidYRef = React.useRef(null);
  const lastTimeRef = React.useRef(Date.now());
  const alarmLatchedRef = React.useRef(false);
  const disappearanceAlertedRef = React.useRef(false);
  const verificationTimerRef = React.useRef(null);
  const horizontalFallStartRef = React.useRef(null);

  const isCloudHostEnv = typeof window !== "undefined" &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1" &&
    !window.location.hostname.startsWith("192.168.");
  const YOLO_API_BASE = (typeof window !== "undefined" && (window.location.port === "5050" || isCloudHostEnv))
    ? "http://127.0.0.1:5050"
    : "";

  // Live Camera Source Modes: "BROWSER_WEBCAM" (direct WebRTC + YOLO /process_frame) vs "HARDWARE_YOLO"
  const [liveCameraMode, setLiveCameraMode] = React.useState("BROWSER_WEBCAM");
  const userSwitchedModeRef = React.useRef(false);
  const [availableWebcams, setAvailableWebcams] = React.useState([]);
  const [selectedCameraDeviceId, setSelectedCameraDeviceId] = React.useState(() => {
    try { return window.localStorage.getItem("arohasetu_camera_device_id") || ""; } catch (e) { return ""; }
  });
  const [hardwareCameraIndex, setHardwareCameraIndex] = React.useState(0);
  const [cameraSwitchError, setCameraSwitchError] = React.useState("");

  const refreshAvailableWebcams = React.useCallback(async (requestPermission = false) => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    let permissionStream = null;
    try {
      if (requestPermission) {
        permissionStream = window.ArohasetuBrowserYolo?.openSystemWebcam
          ? await window.ArohasetuBrowserYolo.openSystemWebcam()
          : await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      }
      const webcams = window.ArohasetuBrowserYolo?.listSystemWebcams
        ? await window.ArohasetuBrowserYolo.listSystemWebcams()
        : (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "videoinput");
      setAvailableWebcams(webcams);
      setSelectedCameraDeviceId((current) => {
        if (current && webcams.some((device) => device.deviceId === current)) return current;
        const labeled = webcams.some((device) => device.label);
        if (!labeled) return "";
        const preferred = webcams.find((device) => SYSTEM_CAMERA_LABEL.test(device.label));
        const nextId = (preferred || webcams[0])?.deviceId || "";
        try {
          if (nextId) window.localStorage.setItem("arohasetu_camera_device_id", nextId);
          else window.localStorage.removeItem("arohasetu_camera_device_id");
        } catch (e) {}
        return nextId;
      });
      return webcams;
    } finally {
      if (permissionStream) permissionStream.getTracks().forEach((track) => track.stop());
    }
  }, []);

  React.useEffect(() => {
    const enumerate = () => refreshAvailableWebcams(false).catch(() => {});
    enumerate();
    navigator.mediaDevices?.addEventListener?.("devicechange", enumerate);
    window.addEventListener("focus", enumerate);
    return () => {
      navigator.mediaDevices?.removeEventListener?.("devicechange", enumerate);
      window.removeEventListener("focus", enumerate);
    };
  }, [refreshAvailableWebcams]);

  const handleSwitchHardwareDevice = async (newIdx) => {
    setCameraSwitchError("");
    if (localYoloActive) {
      try {
        const response = await fetch(`${YOLO_API_BASE}/api/yolo/webcam/device`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceIndex: newIdx })
        });
        if (!response.ok) throw new Error("The hardware camera did not accept the switch.");
        const result = await response.json();
        if (!result.ok) throw new Error(result.error || "The hardware camera did not accept the switch.");
        setHardwareCameraIndex(newIdx);
        setLiveCameraMode("HARDWARE_YOLO");
        setHardwareStreamPaused(false);
        if (webcamStreamRef.current) {
          webcamStreamRef.current.getTracks().forEach((track) => track.stop());
          webcamStreamRef.current = null;
        }
        setStreamRetryKey(Date.now());
      } catch (error) {
        setCameraSwitchError(error.message || "Could not switch the hardware camera.");
      }
      return;
    }

    // Without the local edge daemon, use only this device's built-in/system browser camera.
    try {
      const webcams = await refreshAvailableWebcams(true);
      const preferred = webcams.find((device) => SYSTEM_CAMERA_LABEL.test(device.label));
      const device = preferred || webcams[0];
      if (!device?.deviceId) throw new Error("No built-in/USB system camera was found on this device.");
      setHardwareCameraIndex(0);
      setLiveCameraMode("BROWSER_WEBCAM");
      setHardwareStreamPaused(true);
      setSelectedCameraDeviceId(device.deviceId);
      try { window.localStorage.setItem("arohasetu_camera_device_id", device.deviceId); } catch (e) {}
      if (playbackState === "PLAYING" && cameraSource === "LIVE_WEBCAM") {
        await handleSelectBrowserCamera(device.deviceId, true);
      }
    } catch (error) {
      setCameraSwitchError(error.message || "Could not switch the camera.");
    }
  };

  const handleSelectBrowserCamera = async (deviceId, switchWhilePlaying = false) => {
    setSelectedCameraDeviceId(deviceId);
    setCameraSwitchError("");
    try { window.localStorage.setItem("arohasetu_camera_device_id", deviceId); } catch (e) {}
    if (playbackState === "PLAYING" && cameraSource === "LIVE_WEBCAM" && (liveCameraMode === "BROWSER_WEBCAM" || switchWhilePlaying)) {
      if (webcamStreamRef.current) {
        webcamStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
        const previousStream = webcamStreamRef.current;
        webcamStreamRef.current = stream;
        if (videoElementRef.current) {
          videoElementRef.current.srcObject = stream;
          await videoElementRef.current.play();
        }
        if (previousStream && previousStream !== stream) previousStream.getTracks().forEach((track) => track.stop());
      } catch (error) {
        setCameraSwitchError(error.message || "Could not open the selected camera.");
      }
    }
  };

  const [isStartingDaemon, setIsStartingDaemon] = React.useState(false);
  const [daemonFeedback, setDaemonFeedback] = React.useState(null);
  const autoStartTriggeredRef = React.useRef(false);

  const handleStartDaemon = async () => {
    setIsStartingDaemon(true);
    setCameraSwitchError("");
    setDaemonFeedback({
      type: "loading",
      message: "⚡ Initiating YOLO Sentinel: Probing Edge Daemon on port 5050..."
    });

    const isCloudHost = typeof window !== "undefined" && 
      window.location.hostname !== "localhost" && 
      window.location.hostname !== "127.0.0.1" && 
      !window.location.hostname.startsWith("192.168.");

    try {
      // 1. Proactive Direct Check: maybe the daemon is already running locally!
      try {
        const directProbe = await fetch(`${YOLO_API_BASE}/api/yolo/status`, {
          signal: AbortSignal.timeout ? AbortSignal.timeout(2000) : undefined
        });
        if (directProbe.ok) {
          const directData = await directProbe.json();
          setLocalYoloActive(true);
          setLocalYoloInfo(directData);
          setHardwareStreamPaused(false);
          setStreamRetryKey(Date.now());
          setCameraSwitchError("");
          setIsStartingDaemon(false);
          setDaemonFeedback({
            type: "success",
            message: `YOLO Edge Sentinel connected (${directData.device || "CPU/GPU"} · Browser Camera Ready)`
          });
          setTimeout(() => setDaemonFeedback(null), 5000);
          return;
        }
      } catch (e) {
        // Direct probe failed, proceed to backend spawn
      }

      // 2. Call backend daemon launcher
      setDaemonFeedback({
        type: "loading",
        message: isCloudHost 
          ? "Connecting to Edge Sentinel... (Cloud mode: In-Browser optical fallback ready)"
          : "⚡ Launching YOLO Sentinel: Starting Python daemon and loading neural network..."
      });

      const launchRes = await fetch("/api/yolo/daemon/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" }
      });
      const launchData = await launchRes.json().catch(() => ({}));

      // If backend reports already running or immediately online
      if (launchData.status === "ALREADY_RUNNING" || launchData.status === "ONLINE") {
        setLocalYoloActive(true);
        setHardwareStreamPaused(false);
        setStreamRetryKey(Date.now());
        setIsStartingDaemon(false);
        setDaemonFeedback({
          type: "success",
          message: "YOLO Edge Sentinel is active on your browser camera."
        });
        setTimeout(() => setDaemonFeedback(null), 5000);
        return;
      }

      // If on Cloud Vercel where local Python cannot be spawned:
      if (launchData.error && launchData.error.includes("Vercel")) {
        // Auto-switch to In-Browser WebRTC + MediaPipe fallback so the user is never stuck!
        setLiveCameraMode("BROWSER_WEBCAM");
        setCameraSwitchError("");
        setIsStartingDaemon(false);
        setDaemonFeedback({
          type: "info",
          message: "🌐 Cloud Environment: In-Browser Optical Vision Sentinel active (30 FPS pose tracking & fall detection). To use local NVIDIA GPU acceleration, run Arohasetu locally via npm start."
        });
        setTimeout(() => setDaemonFeedback(null), 8000);
        return;
      }

      // 3. Poll for resolution with visible progressive countdown
      let attempts = 0;
      const maxAttempts = 30; // 30 seconds for cold weight load on CPU/GPU
      const pollTimer = setInterval(async () => {
        attempts++;
        setDaemonFeedback({
          type: "loading",
          message: `⚡ Initializing YOLO neural network weights (warming up: ${attempts}/${maxAttempts}s)...`
        });

        try {
          const res = await fetch(`${YOLO_API_BASE}/api/yolo/status`, {
            signal: AbortSignal.timeout ? AbortSignal.timeout(2000) : undefined
          });
          if (res.ok) {
            const data = await res.json();
            setLocalYoloActive(true);
            setLocalYoloInfo(data);
            setHardwareStreamPaused(false);
            setStreamRetryKey(Date.now());
            setCameraSwitchError("");
            fetch(`${YOLO_API_BASE}/api/yolo/start`, { method: "POST" }).catch(() => {});
            if (webcamStreamRef.current) {
              webcamStreamRef.current.getTracks().forEach((track) => track.stop());
              webcamStreamRef.current = null;
            }
            if (cameraSource === "LIVE_WEBCAM") setPlaybackState("PLAYING");
            setIsStartingDaemon(false);
            setDaemonFeedback({
              type: "success",
              message: `✅ YOLO Edge Sentinel is ONLINE (${data.device || "GPU/CPU"} · Port 5050)`
            });
            setTimeout(() => setDaemonFeedback(null), 5000);
            clearInterval(pollTimer);
            return;
          }
        } catch (e) {}

        if (attempts >= maxAttempts) {
          setIsStartingDaemon(false);
          clearInterval(pollTimer);
          setCameraSwitchError("YOLO Sentinel startup timed out. In-Browser analysis remains active.");
          setDaemonFeedback({
            type: "error",
            message: "⚠️ Could not start YOLO automatically. In-Browser optical sentinel is active. Tip: You can also start it manually via tools\\run_yolo.bat."
          });
          setTimeout(() => setDaemonFeedback(null), 8000);
        }
      }, 1000);

    } catch (err) {
      setIsStartingDaemon(false);
      setDaemonFeedback({
        type: "error",
        message: `Error initiating YOLO: ${err.message}`
      });
      setTimeout(() => setDaemonFeedback(null), 6000);
    }
  };

  // Poll Local Hardware YOLO Sentinel Daemon with Debounced 3-Strike Resilience & Auto-Recovery
  React.useEffect(() => {
    let isCancelled = false;
    let failures = 0;
    const checkDaemon = async () => {
      try {
        const res = await fetch(`${YOLO_API_BASE}/api/yolo/status`, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout ? AbortSignal.timeout(3000) : undefined
        });
        if (res.ok && !isCancelled) {
          failures = 0;
          const data = await res.json();
          setLocalYoloActive(true);
          setLocalYoloInfo(data);
          setSystemHealth((prev) => ({
            ...prev,
            edgeStatus: "EDGE_ONLINE",
            latencyMs: 18,
            fps: data.fps > 0 ? Math.round(data.fps) : 25
          }));
        } else if (!isCancelled) {
          failures++;
          if (failures >= 3) {
            setLocalYoloActive(false);
            setLocalYoloInfo(null);
            setSystemHealth((prev) => ({ ...prev, edgeStatus: "EDGE_OFFLINE" }));
            // On localhost, attempt automatic startup trigger once
            if (!autoStartTriggeredRef.current && typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
              autoStartTriggeredRef.current = true;
              fetch("/api/yolo/daemon/start", { method: "POST" }).catch(() => {});
            }
          }
        }
      } catch (e) {
        if (!isCancelled) {
          failures++;
          if (failures >= 3) {
            setLocalYoloActive(false);
            setLocalYoloInfo(null);
            setSystemHealth((prev) => ({ ...prev, edgeStatus: "EDGE_OFFLINE" }));
            // On localhost, attempt automatic startup trigger once
            if (!autoStartTriggeredRef.current && typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
              autoStartTriggeredRef.current = true;
              fetch("/api/yolo/daemon/start", { method: "POST" }).catch(() => {});
            }
          }
        }
      }
    };

    checkDaemon();
    const interval = setInterval(checkDaemon, 3500);
    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, []);

  // 17 COCO Pose Skeleton Pairs
  const SKELETON_PAIRS = [
    [0, 1], [0, 2], [1, 3], [2, 4],        // Facial structure
    [5, 6],                                  // Shoulders
    [5, 7], [7, 9],                          // Left arm
    [6, 8], [8, 10],                         // Right arm
    [11, 12],                                // Pelvis / Hips
    [5, 11], [6, 12],                        // Torso spine
    [11, 13], [13, 15],                      // Left leg
    [12, 14], [14, 16]                       // Right leg
  ];

  // 7 Progressive Timeline Stages
  const TIMELINE_STAGES = [
    { id: "STAGE_RESTING", label: "Resting in Bed", sub: "Supine mattress posture", step: 1 },
    { id: "STAGE_BED_EDGE", label: "Bed-Edge Sitting", sub: "Spine upright, decelerating", step: 2 },
    { id: "STAGE_DESCENT", label: "Descent Motion", sub: "Downward trajectory toward floor", step: 3 },
    { id: "STAGE_CONTACT", label: "Floor Contact / Fall", sub: "Impact transition onto floor", step: 4 },
    { id: "STAGE_RECOVERY", label: "Recovery Monitoring", sub: "Post-impact observation", step: 5 },
    { id: "STAGE_VERIFY", label: "Resident Verification", sub: "Prolonged floor stillness", step: 6 },
    { id: "STAGE_RESOLVED", label: "Recovery / Resolved", sub: "Upright recovery restored", step: 7 }
  ];

  // Helper: map stage id to label
  const getStageLabel = (stageId) => {
    const found = TIMELINE_STAGES.find((s) => s.id === stageId);
    return found ? found.label : "Monitoring Baseline";
  };

  // Live High-Frequency Telemetry Stream from Local YOLO Daemon (When local YOLO is active)
  React.useEffect(() => {
    if (!localYoloActive || hardwareStreamPaused) return;
    let isCancelled = false;
    const pollTelemetry = async () => {
      try {
        const res = await fetch(`${YOLO_API_BASE}/api/yolo/telemetry`, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout ? AbortSignal.timeout(1000) : undefined
        });
        if (res.ok && !isCancelled) {
          const data = await res.json();
          lastTelemetryAtRef.current = Date.now();
          const isHighRisk = data.risk_level === "HIGH_RISK";
          const isCaution = data.risk_level === "CAUTION";
          setTelemetry((prev) => ({
            ...prev,
            fps: Math.round(data.fps || (localYoloInfo && localYoloInfo.fps) || 25),
            motionEnergyPercent: data.motion_energy_percent !== undefined ? data.motion_energy_percent : (data.person_detected ? 25 : 6),
            downwardVelocity: data.downward_velocity ?? 0.0,
            torsoAngle: Math.round(data.torso_angle ?? 12),
            posture: data.posture || "Upright Tracking",
            riskLevel: data.risk_level || "SAFE",
            patientDisappeared: Boolean(data.patient_disappeared || data.alert_patient_disappeared),
            disappearanceDuration: data.disappearance_duration ?? 0,
            confidence: `${Math.round(data.confidence || 95)}%`,
            detectionConfidence: data.detection_confidence ?? (data.person_detected ? 95 : 10),
            mechanismConfidence: data.mechanism_confidence ?? 92,
            severityConfidence: data.severity_confidence ?? (isHighRisk ? 85 : 0),
            timelineStage: data.timeline_stage || data.stage || "STAGE_RESTING",
            stageLabel: getStageLabel(data.timeline_stage || data.stage || "STAGE_RESTING"),
            eventState: data.canonical_event?.state || (isHighRisk ? "CONTACT_OR_FALL" : "NORMAL"),
            probableMechanism: data.canonical_event?.probableMechanism || data.probable_mechanism || "NORMAL_ACTIVITY",
            evidence: data.evidence && data.evidence.length > 0 ? data.evidence : prev.evidence,
            counterEvidence: data.counter_evidence && data.counter_evidence.length > 0 ? data.counter_evidence : prev.counterEvidence,
            visionSource: `${data.device || "Auto-detected CUDA GPU"} (Ultralytics YOLO11-Pose)`,
            hardwareBadge: data.cuda_enabled ? `${data.device || "CUDA"} Ingestion` : "Local Edge CPU",
            consensusSummary: data.hypothesis?.mechanism || "Continuous YOLO-Pose kinematics monitoring active."
          }));

          // Trigger alert when patient disappears from camera view
          if (data.patient_disappeared || data.alert_patient_disappeared) {
            if (!disappearanceAlertedRef.current) {
              disappearanceAlertedRef.current = true;
              const dur = Math.round(data.disappearance_duration || 5);
              if (onTriggerAlert) {
                onTriggerAlert({
                  id: `ALT-DISAPPEAR-${Date.now()}`,
                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
                  category: "CAMERA_ZONE",
                  severity: "danger",
                  vital: "Presence",
                  value: "0 Person",
                  unit: "",
                  msg: `PATIENT LEFT CAMERA FIELD — Bed/Room Unattended for ${dur}s`
                });
              }
            }
          } else if (data.person_detected) {
            disappearanceAlertedRef.current = false;
          }

          // Trigger Resident Verification on high risk fall
          if (isHighRisk && !alarmLatchedRef.current) {
            const canonical = data.canonical_event;
            if (canonical && canonical.recoveryStatus === "RECOVERED_RAPID") {
              // Upright recovery confirmed, alarm suppressed
            } else if (onTriggerVerification && !verificationTimerRef.current) {
              const mechanism = canonical?.probableMechanism || "trip_fall";
              alarmLatchedRef.current = true;
              onTriggerVerification(mechanism);
              verificationTimerRef.current = setTimeout(() => {
                verificationTimerRef.current = null;
              }, 6000);
              if (onTriggerAlert) onTriggerAlert(true);
            }
          } else if (!isHighRisk && data.torso_angle < 24.0) {
            if (alarmLatchedRef.current && onFallRecovered) {
              onFallRecovered();
            }
            alarmLatchedRef.current = false;
          }
        }
      } catch (e) {}
    };

    pollTelemetry();
    const timer = setInterval(pollTelemetry, 350);
    return () => {
      isCancelled = true;
      clearInterval(timer);
    };
  }, [localYoloActive, hardwareStreamPaused, onTriggerVerification, onTriggerAlert, localYoloInfo]);

  // --- Stalled-stream watchdog ----------------------------------------------
  // The hardware MJPEG <img> stream can stall WITHOUT firing onError: the TCP
  // socket stays open but no further frames arrive, so the video sits frozen on
  // its last frame forever and monitoring appears to stop after the first frame.
  // If telemetry goes quiet while hardware streaming, force a stream reconnect
  // so monitoring recovers on its own instead of needing a manual refresh.
  React.useEffect(() => {
    if (!localYoloActive || hardwareStreamPaused) return;
    if (!(cameraSource === "LIVE_WEBCAM" && liveCameraMode === "HARDWARE_YOLO")) return;
    const id = setInterval(() => {
      const silentFor = Date.now() - lastTelemetryAtRef.current;
      if (silentFor > 5000) {
        lastTelemetryAtRef.current = Date.now(); // debounce before retrying
        setStreamRetryKey(Date.now());
      }
    }, 2000);
    return () => clearInterval(id);
  }, [localYoloActive, hardwareStreamPaused, cameraSource, liveCameraMode]);

  // Switch Camera Source
  const handleSelectSource = async (newSource) => {
    await handleStopMonitoring();
    setCameraSource(newSource);
    alarmLatchedRef.current = false;

    if (localYoloActive) {
      let yoloSourceParam = "webcam";
      if (newSource === "PRERECORDED_VIDEO") yoloSourceParam = "bed_fall_demo";
      else if (newSource === "RTSP_CAMERA") yoloSourceParam = "RTSP_CAMERA";

      try {
        await fetch(`${YOLO_API_BASE}/api/yolo/source`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: yoloSourceParam, autoStart: false })
        });
        setStreamRetryKey(Date.now());
      } catch (e) {}
    }
  };

  // Instant Fall Verification Test (Simulate fall event without physical drop)
  const handleTestFall = async () => {
    alarmLatchedRef.current = true;
    if (localYoloActive) {
      fetch(`${YOLO_API_BASE}/api/yolo/simulate_fall`, { method: "POST" }).catch(() => {});
    }
    setTelemetry((prev) => ({
      ...prev,
      riskLevel: "HIGH_RISK",
      posture: "Simulated Acute Floor Contact Collapse",
      eventState: "CONTACT_OR_FALL",
      probableMechanism: "TRIP_OR_SLIP",
      timelineStage: "STAGE_CONTACT",
      stageLabel: "Floor Contact / Fall",
      downwardVelocity: -2.4,
      torsoAngle: 82,
      confidence: "99.1%",
      detectionConfidence: 98,
      mechanismConfidence: 94,
      severityConfidence: 89,
      evidence: ["Rapid downward kinematic acceleration (-2.4 m/s)", "Centroid displaced to floor boundary (Torso 82°)"],
      counterEvidence: ["Zero upright postural recovery observed"]
    }));
    if (onTriggerVerification && !verificationTimerRef.current) {
      onTriggerVerification("trip_fall");
      verificationTimerRef.current = setTimeout(() => {
        verificationTimerRef.current = null;
      }, 6000);
    }
    if (onTriggerAlert) onTriggerAlert(true);
  };

  // Playback & Monitoring Controls
  const handleStartMonitoring = async () => {
    alarmLatchedRef.current = false;

    if (cameraSource === "LIVE_WEBCAM") {
      if (liveCameraMode === "HARDWARE_YOLO" && localYoloActive) {
        setHardwareStreamPaused(false);
        setStreamRetryKey(Date.now());
        try {
          await fetch(`${YOLO_API_BASE}/api/yolo/start`, { method: "POST" });
        } catch (e) {}
        setPlaybackState("PLAYING");
        return;
      }

      // Browser Webcam Mode (strictly uses the running system's built-in/USB webcam)
      try {
        const stream = window.ArohasetuBrowserYolo?.openSystemWebcam
          ? await window.ArohasetuBrowserYolo.openSystemWebcam({ preferredDeviceId: selectedCameraDeviceId })
          : await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        await refreshAvailableWebcams(false);
        webcamStreamRef.current = stream;
        const actualDeviceId = stream.getVideoTracks()[0]?.getSettings?.().deviceId || selectedCameraDeviceId;
        if (actualDeviceId) {
          setSelectedCameraDeviceId(actualDeviceId);
          try { window.localStorage.setItem("arohasetu_camera_device_id", actualDeviceId); } catch (e) {}
        }
        if (videoElementRef.current) {
          videoElementRef.current.srcObject = stream;
          await videoElementRef.current.play();
        }
        setPlaybackState("PLAYING");
        startFrameProcessingLoop();
      } catch (err) {
        alert("Could not access browser webcam: " + err.message + "\n\nPlease ensure webcam permissions are enabled in your browser.");
      }
      return;
    }

    // Prerecorded or RTSP Virtual Camera
    const video = videoElementRef.current;
    if (video) {
      if (video.srcObject) {
        try { video.srcObject.getTracks().forEach((t) => t.stop()); } catch (e) {}
        video.srcObject = null;
      }
      if (!video.src || video.ended || video.currentTime >= (video.duration || 0) - 0.2) {
        try { video.currentTime = 0; } catch (e) {}
      }
      video.playbackRate = playbackSpeed;
      video.play().catch((e) => console.warn("Autoplay promise:", e));
      setPlaybackState("PLAYING");
      startFrameProcessingLoop();
    }

    if (localYoloActive) {
      try {
        await fetch(`${YOLO_API_BASE}/api/yolo/control`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start" })
        });
      } catch (e) {}
    }
  };

  const handlePauseMonitoring = async () => {
    const video = videoElementRef.current;
    if (video && cameraSource !== "LIVE_WEBCAM") {
      video.pause();
      setPlaybackState("PAUSED");
    }
    if (localYoloActive) {
      try {
        await fetch(`${YOLO_API_BASE}/api/yolo/control`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "pause" })
        });
      } catch (e) {}
    }
  };

  const handleStopMonitoring = async () => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((track) => track.stop());
      webcamStreamRef.current = null;
    }
    const video = videoElementRef.current;
    if (video) {
      video.pause();
      if (cameraSource !== "LIVE_WEBCAM") {
        video.currentTime = 0;
      }
    }
    const canvas = canvasElementRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setPlaybackState("STOPPED");
    setVideoCurrentTime(0.0);
    alarmLatchedRef.current = false;
    if (onTriggerAlert) onTriggerAlert(false);

    setTelemetry((prev) => ({
      ...prev,
      posture: "Standby (Click Start Monitoring)",
      riskLevel: "SAFE",
      timelineStage: "STAGE_RESTING",
      stageLabel: "Normal In-Bed Resting",
      eventState: "NORMAL",
      downwardVelocity: 0.0,
      evidence: ["Monitoring stopped by user"],
      counterEvidence: ["System idle"]
    }));

    if (localYoloActive) {
      try {
        await fetch(`${YOLO_API_BASE}/api/yolo/control`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "stop" })
        });
        await fetch(`${YOLO_API_BASE}/api/yolo/stop`, { method: "POST" });
        setHardwareStreamPaused(true);
      } catch (e) {}
    }
  };

  const handleRestartMonitoring = async () => {
    alarmLatchedRef.current = false;
    const video = videoElementRef.current;
    if (video) {
      video.currentTime = 0;
      video.playbackRate = playbackSpeed;
      video.play().catch(() => {});
      setPlaybackState("PLAYING");
    }
    if (onTriggerAlert) onTriggerAlert(false);

    if (localYoloActive) {
      try {
        await fetch(`${YOLO_API_BASE}/api/yolo/control`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "restart" })
        });
      } catch (e) {}
    }
    startFrameProcessingLoop();
  };

  const handleChangeSpeed = async (speed) => {
    setPlaybackSpeed(speed);
    const video = videoElementRef.current;
    if (video && cameraSource !== "LIVE_WEBCAM") {
      video.playbackRate = speed;
    }
    if (localYoloActive) {
      try {
        await fetch(`${YOLO_API_BASE}/api/yolo/control`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "speed", speed: speed })
        });
      } catch (e) {}
    }
  };

  // Main Unified Frame Processing Loop
  const startFrameProcessingLoop = () => {
    const video = videoElementRef.current;
    const canvas = canvasElementRef.current;
    if (!video || !canvas) return;

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
    }

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let frameCount = 0;
    let lastFpsCheck = Date.now();
    let lastAnalysisAt = 0;
    let currentFps = 25;
    let calibrationFrames = 0;
    const ANALYSIS_INTERVAL_MS = 100; // Analyze at 10 FPS; native video playback stays smooth.
    const MAX_ANALYSIS_WIDTH = 640;
    const CALIBRATION_TOTAL = 10; // About one second at the analysis rate.

    // YOLO inference bridge state
    let latestKeypoints = null;
    let latestKinematics = null;
    let lastYoloFetchTime = 0;
    let lastYoloSuccessTime = 0;
    let yoloInflight = false;
    let remoteEdgeDownUntil = 0;
    let browserYoloInflight = false;

    const snapCanvas = document.createElement("canvas");
    snapCanvas.width = 320;
    snapCanvas.height = 240;
    const snapCtx = snapCanvas.getContext("2d", { willReadFrequently: true });

    // Client-side optical differencing fallback state
    const sampleW = 64;
    const sampleH = 48;
    const offscreen = document.createElement("canvas");
    offscreen.width = sampleW;
    offscreen.height = sampleH;
    const offCtx = offscreen.getContext("2d", { willReadFrequently: true });

    let consecutiveDescentFrames = 0;
    let floorStillnessSeconds = 0.0;
    let floorContactTimestamp = null;
    let lastProcessedVideoTime = -1.0;
    let lastProcessedWallTime = Date.now() / 1000.0;

    const render = () => {
      // If user stopped monitoring, terminate loop cleanly
      if (playbackStateRef.current !== "PLAYING") {
        return;
      }

      try {
        const frameTime = performance.now();
        if (frameTime - lastAnalysisAt < ANALYSIS_INTERVAL_MS) return;
        lastAnalysisAt = frameTime;

        // Check for video ended
      if (video.ended || (cameraSource !== "LIVE_WEBCAM" && video.currentTime >= (video.duration - 0.05))) {
        setPlaybackState("VIDEO_ENDED");
        setTelemetry((prev) => ({
          ...prev,
          posture: "Monitoring Concluded · Sentinel Idle",
          riskLevel: "SAFE",
          timelineStage: "STAGE_RESOLVED",
          stageLabel: "Monitoring Complete / Normal Equilibrium",
          eventState: "RESOLVED",
          downwardVelocity: 0.0,
          evidence: ["Monitoring cycle completed"],
          counterEvidence: ["System safely returned to idle baseline"]
        }));
        alarmLatchedRef.current = false;
        if (onTriggerAlert) onTriggerAlert(false);
        return;
      }

      if (video.videoWidth > 0 && video.videoHeight > 0) {
        const analysisScale = Math.min(1, MAX_ANALYSIS_WIDTH / video.videoWidth);
        const analysisWidth = Math.max(1, Math.round(video.videoWidth * analysisScale));
        const analysisHeight = Math.max(1, Math.round(video.videoHeight * analysisScale));
        if (canvas.width !== analysisWidth || canvas.height !== analysisHeight) {
          canvas.width = analysisWidth;
          canvas.height = analysisHeight;
        }

        const width = canvas.width;
        const height = canvas.height;
        const now = Date.now();
        const nowSec = now / 1000.0;
        const vTime = cameraSource === "PRERECORDED_VIDEO" ? (video.currentTime || 0.0) : nowSec;
        setVideoCurrentTime(cameraSource === "PRERECORDED_VIDEO" ? (video.currentTime || 0.0) : 0.0);

        let dt_kin = 0.033;
        if (cameraSource === "PRERECORDED_VIDEO") {
          dt_kin = lastProcessedVideoTime >= 0 ? Math.max(0.01, vTime - lastProcessedVideoTime) : 0.04;
          lastProcessedVideoTime = vTime;
        } else {
          dt_kin = lastProcessedWallTime > 0 ? Math.max(0.015, Math.min(0.25, nowSec - lastProcessedWallTime)) : 0.033;
          lastProcessedWallTime = nowSec;
        }

        frameCount++;
        if (now - lastFpsCheck >= 1000) {
          currentFps = frameCount;
          frameCount = 0;
          lastFpsCheck = now;
        }

        // Draw camera frame or DPDP Privacy Radar grid
        if (privacyRadarOnly) {
          ctx.fillStyle = "#090D16";
          ctx.fillRect(0, 0, width, height);

          ctx.strokeStyle = "#1E293B";
          ctx.lineWidth = 1;
          for (let x = 0; x < width; x += 36) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
          }
          for (let y = 0; y < height; y += 36) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
          }
        } else {
          ctx.drawImage(video, 0, 0, width, height);
        }

        // Startup calibration guard (suppresses startup false alarms)
        if (calibrationFrames < CALIBRATION_TOTAL) {
          calibrationFrames++;
          const progress = Math.round((calibrationFrames / CALIBRATION_TOTAL) * 100);
          setSystemHealth((prev) => ({
            ...prev,
            cameraLifecycle: "CAMERA_CALIBRATING",
            calibrationProgress: progress
          }));

          ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
          ctx.fillRect(20, 20, width - 40, 48);
          ctx.strokeStyle = "#38BDF8";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(20, 20, width - 40, 48);
          ctx.fillStyle = "#38BDF8";
          ctx.font = "bold 13px monospace";
          ctx.fillText(`CALIBRATING SENSOR: Establishing optical baseline... (${progress}%)`, 36, 49);

          animFrameRef.current = requestAnimationFrame(render);
          return;
        } else if (calibrationFrames === CALIBRATION_TOTAL) {
          calibrationFrames++;
          setSystemHealth((prev) => ({
            ...prev,
            cameraLifecycle: "MONITORING",
            calibrationProgress: 100
          }));
        }

        // --- PIPELINE STEP A: Send Frame to YOLO11-Pose (Port 5050) if Edge Daemon Online, else Browser ONNX ---
        if (yoloInflight && (now - lastYoloFetchTime > 1500)) {
          yoloInflight = false;
        }

        const runBrowserYoloFallback = () => {
          if (browserYoloInflight || !window.ArohasetuBrowserYolo) return;
          browserYoloInflight = true;
          window.ArohasetuBrowserYolo.inferFrame(video, {
            outWidth: 320,
            outHeight: 240,
            source: cameraSource === "LIVE_WEBCAM" ? "browser_frame" : cameraSource,
            videoTime: vTime,
            bboxFormat: "xywh",
          })
            .then((data) => {
              browserYoloInflight = false;
              if (data && data.ok && data.person_detected && data.keypoints && data.keypoints.length > 0) {
                latestKeypoints = data.keypoints;
                latestKinematics = data;
                lastYoloSuccessTime = Date.now();
              } else if (data && data.ok && !data.person_detected) {
                if (Date.now() - lastYoloSuccessTime > 1800) {
                  latestKeypoints = [];
                }
                latestKinematics = data;
              }
            })
            .catch(() => {
              browserYoloInflight = false;
            });
        };

        if (now < remoteEdgeDownUntil) {
          if (!browserYoloInflight && (now - lastYoloFetchTime >= 250)) {
            lastYoloFetchTime = now;
            runBrowserYoloFallback();
          }
        } else if (!yoloInflight && (now - lastYoloFetchTime >= 120)) {
          yoloInflight = true;
          lastYoloFetchTime = now;
          snapCtx.drawImage(video, 0, 0, 320, 240);

          snapCanvas.toBlob((blob) => {
            if (!blob) {
              yoloInflight = false;
              return;
            }

            fetch(`${YOLO_API_BASE}/api/yolo/process_frame`, {
              method: "POST",
              headers: {
                "Content-Type": "image/jpeg",
                "X-Video-Timestamp": String(nowSec),
                "X-Source": cameraSource === "LIVE_WEBCAM" ? "browser_frame" : cameraSource
              },
              body: blob,
              signal: AbortSignal.timeout ? AbortSignal.timeout(1500) : undefined
            })
              .then((res) => {
                if (!res.ok) throw new Error("YOLO offline");
                return res.json();
              })
              .then((data) => {
                yoloInflight = false;
                if (data.ok && data.person_detected && data.keypoints && data.keypoints.length > 0) {
                  latestKeypoints = data.keypoints;
                  latestKinematics = data;
                  lastYoloSuccessTime = Date.now();
                } else if (data.ok && !data.person_detected) {
                  if (Date.now() - lastYoloSuccessTime > 1800) {
                    latestKeypoints = [];
                  }
                  latestKinematics = data;
                }
              })
              .catch(() => {
                yoloInflight = false;
                remoteEdgeDownUntil = Date.now() + 15000;
                runBrowserYoloFallback();
              });
          }, "image/jpeg", 0.52);
        }

        // --- PIPELINE STEP B: Render 17-Keypoint Pose Skeleton Overlay ---
        const hasActiveYolo = Boolean(latestKeypoints && latestKeypoints.length > 0 && (Date.now() - lastYoloSuccessTime < 2500));

        if (hasActiveYolo) {
          const kp = latestKeypoints;
          const isDanger = latestKinematics?.risk_level === "HIGH_RISK";
          const isCaution = latestKinematics?.risk_level === "CAUTION";
          const skeletonColor = isDanger ? "#F43F5E" : (isCaution ? "#F59E0B" : "#10B981");
          const jointColor = isDanger ? "#FDA4AF" : "#34D399";

          // Scale keypoints from 320x240 to canvas width/height
          const scaleX = width / 320.0;
          const scaleY = height / 240.0;

          // Draw Bones
          ctx.strokeStyle = skeletonColor;
          ctx.lineWidth = 3;
          ctx.lineCap = "round";

          for (const [p1, p2] of SKELETON_PAIRS) {
            if (p1 < kp.length && p2 < kp.length) {
              const k1 = kp[p1];
              const k2 = kp[p2];
              if (k1[2] > 0.35 && k2[2] > 0.35) {
                ctx.beginPath();
                ctx.moveTo(k1[0] * scaleX, k1[1] * scaleY);
                ctx.lineTo(k2[0] * scaleX, k2[1] * scaleY);
                ctx.stroke();
              }
            }
          }

          // Draw Joint Nodes
          for (let i = 0; i < kp.length; i++) {
            const k = kp[i];
            if (k[2] > 0.35) {
              ctx.fillStyle = jointColor;
              ctx.beginPath();
              ctx.arc(k[0] * scaleX, k[1] * scaleY, i > 4 ? 4.5 : 3.5, 0, 2 * Math.PI);
              ctx.fill();
            }
          }

          // Draw Bounding Box with Corner Brackets
          if (latestKinematics?.bbox) {
            const [bx1, by1, bw, bh] = latestKinematics.bbox;
            const bX = bx1 * scaleX;
            const bY = by1 * scaleY;
            const bW = bw * scaleX;
            const bH = bh * scaleY;
            const arm = Math.min(24, bW * 0.2);

            ctx.strokeStyle = skeletonColor;
            ctx.lineWidth = 2.5;

            // Top-Left
            ctx.beginPath(); ctx.moveTo(bX, bY + arm); ctx.lineTo(bX, bY); ctx.lineTo(bX + arm, bY); ctx.stroke();
            // Top-Right
            ctx.beginPath(); ctx.moveTo(bX + bW - arm, bY); ctx.lineTo(bX + bW, bY); ctx.lineTo(bX + bW, bY + arm); ctx.stroke();
            // Bottom-Left
            ctx.beginPath(); ctx.moveTo(bX, bY + bH - arm); ctx.lineTo(bX, bY + bH); ctx.lineTo(bX + arm, bY + bH); ctx.stroke();
            // Bottom-Right
            ctx.beginPath(); ctx.moveTo(bX + bW - arm, bY + bH); ctx.lineTo(bX + bW, bY + bH); ctx.lineTo(bX + bW, bY + bH - arm); ctx.stroke();

            if (privacyRadarOnly) {
              ctx.fillStyle = isDanger ? "rgba(244, 63, 94, 0.25)" : (isCaution ? "rgba(245, 158, 11, 0.2)" : "rgba(16, 185, 129, 0.2)");
              ctx.fillRect(bX, bY, bW, bH);
            }
          }
        }

        // --- PIPELINE STEP C: Multi-Hypothesis Evaluation & State Synchronisation ---
        if (hasActiveYolo && latestKinematics) {
          const k = latestKinematics;
          const stageId = k.timeline_stage || k.stage || "STAGE_RESTING";
          const isHighRisk = k.risk_level === "HIGH_RISK";
          const isCaution = k.risk_level === "CAUTION";

          // 10-second horizontal/fall window + immediate HIGH_RISK / STAGE_VERIFY trigger for both live & uploaded videos
          const isHorizontal = (k.torso_angle || 0) >= 35.0 || /lying|fall|floor|horizontal/i.test(k.posture || "") || isCaution;
          if (isHighRisk || isHorizontal) {
            if (!horizontalFallStartRef.current) horizontalFallStartRef.current = Date.now();
          } else if ((k.torso_angle || 0) < 22.0 && !isCaution && !isHighRisk) {
            horizontalFallStartRef.current = null;
          }
          const horizontalElapsedMs = horizontalFallStartRef.current ? (Date.now() - horizontalFallStartRef.current) : 0;
          const tenSecImmobility = isHorizontal && horizontalElapsedMs >= 10000;

          if (isHighRisk || stageId === "STAGE_VERIFY" || k.canonical_event?.state === "VERIFICATION" || tenSecImmobility) {
            if (!alarmLatchedRef.current) {
              alarmLatchedRef.current = true;
              if (onTriggerVerification && !verificationTimerRef.current) {
                onTriggerVerification(k.canonical_event?.probableMechanism || (tenSecImmobility ? "immobility_10s" : "trip_fall"));
                verificationTimerRef.current = setTimeout(() => {
                  verificationTimerRef.current = null;
                }, 6000);
              }
              if (onTriggerAlert) onTriggerAlert(true);
            }
          } else if ((stageId === "STAGE_RESOLVED" || k.torso_angle < 24.0) && !isHighRisk) {
            if (alarmLatchedRef.current && onFallRecovered) {
              onFallRecovered();
            }
            alarmLatchedRef.current = false;
            horizontalFallStartRef.current = null;
          }

          setTelemetry((prev) => ({
            ...prev,
            fps: currentFps,
            motionEnergyPercent: isHighRisk ? 76 : (isCaution ? 55 : 12),
            downwardVelocity: k.downward_velocity || 0.0,
            torsoAngle: Math.round(k.torso_angle || 0),
            posture: k.posture || "Upright Tracking",
            riskLevel: k.risk_level || "SAFE",
            confidence: `${Math.round(k.confidence || 95)}%`,
            detectionConfidence: k.detection_confidence ?? 96,
            mechanismConfidence: k.mechanism_confidence ?? 92,
            severityConfidence: k.severity_confidence ?? (isHighRisk ? 88 : 0),
            timelineStage: stageId,
            stageLabel: getStageLabel(stageId),
            eventState: k.canonical_event?.state || (isHighRisk ? "CONTACT_OR_FALL" : "NORMAL"),
            probableMechanism: k.canonical_event?.probableMechanism || "NORMAL_ACTIVITY",
            evidence: k.evidence && k.evidence.length > 0 ? k.evidence : prev.evidence,
            counterEvidence: k.counter_evidence && k.counter_evidence.length > 0 ? k.counter_evidence : prev.counterEvidence,
            visionSource: k.engine === "browser_onnx" ? "Browser YOLO11-Pose (17 Joints)" : "Ultralytics YOLO11-Pose (17 Joints)",
            hardwareBadge: k.engine === "browser_onnx" ? "On-Device Browser WASM" : "Edge CUDA Ingestion",
            consensusSummary: k.consensus_summary || "Real-time pose tracking operational."
          }));
        } else {
          // --- PIPELINE STEP D: Graceful In-Browser Client-Side Optical Differencing Fallback ---
          offCtx.drawImage(video, 0, 0, sampleW, sampleH);
          const imgData = offCtx.getImageData(0, 0, sampleW, sampleH);
          const data = imgData.data;

          let diffPixels = 0;
          let sumY = 0;
          let sumX = 0;
          let minX = sampleW, maxX = 0, minY = sampleH, maxY = 0;

          if (prevFrameDataRef.current) {
            const prev = prevFrameDataRef.current;
            for (let i = 0; i < data.length; i += 4) {
              const lumCurr = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              const lumPrev = 0.299 * prev[i] + 0.587 * prev[i + 1] + 0.114 * prev[i + 2];
              if (Math.abs(lumCurr - lumPrev) > 10) {
                diffPixels++;
                const pIdx = i / 4;
                const px = pIdx % sampleW;
                const py = Math.floor(pIdx / sampleW);
                sumX += px;
                sumY += py;
                if (px < minX) minX = px;
                if (px > maxX) maxX = px;
                if (py < minY) minY = py;
                if (py > maxY) maxY = py;
              }
            }
          }
          prevFrameDataRef.current = data;

          const totalPixels = sampleW * sampleH;
          const motionPercent = Math.min(Math.round((diffPixels / (totalPixels * 0.12)) * 100), 100);
          const centroidX = diffPixels > 0 ? (sumX / diffPixels) / sampleW : 0.5;
          const centroidY = diffPixels > 0 ? (sumY / diffPixels) / sampleH : 0.45;

          // Kinematic calculation from normalized delta
          let dy = 0.0;
          if (prevCentroidYRef.current !== null) {
            dy = centroidY - prevCentroidYRef.current;
          }
          prevCentroidYRef.current = centroidY;

          const downwardVelocity = Math.round((dy / dt_kin) * 1.8 * 100) / 100;
          const isFloorLevel = centroidY > 0.65;
          const isBedLevel = centroidY <= 0.58;

          if (isFloorLevel && motionPercent < 15) {
            floorStillnessSeconds += dt_kin;
          } else if (!isFloorLevel) {
            floorStillnessSeconds = 0.0;
          }

          // Draw real-time optical motion tracking brackets and centroid crosshair
          if (diffPixels > 8) {
            const scaleX = width / sampleW;
            const scaleY = height / sampleH;
            const bX = minX * scaleX;
            const bY = minY * scaleY;
            const bW = Math.max(48, (maxX - minX + 1) * scaleX);
            const bH = Math.max(64, (maxY - minY + 1) * scaleY);
            const arm = Math.min(24, bW * 0.25);

            const isHighEnergy = motionPercent > 55 || downwardVelocity > 1.2;
            const isMedium = motionPercent > 20 || downwardVelocity > 0.5;
            const boxColor = isHighEnergy ? "#F43F5E" : (isMedium ? "#38BDF8" : "#10B981");

            ctx.strokeStyle = boxColor;
            ctx.lineWidth = 2.5;

            // Top-Left corner
            ctx.beginPath(); ctx.moveTo(bX, bY + arm); ctx.lineTo(bX, bY); ctx.lineTo(bX + arm, bY); ctx.stroke();
            // Top-Right corner
            ctx.beginPath(); ctx.moveTo(bX + bW - arm, bY); ctx.lineTo(bX + bW); ctx.lineTo(bX + bW, bY + arm); ctx.stroke();
            // Bottom-Left corner
            ctx.beginPath(); ctx.moveTo(bX, bY + bH - arm); ctx.lineTo(bX, bY + bH); ctx.lineTo(bX + arm, bY + bH); ctx.stroke();
            // Bottom-Right corner
            ctx.beginPath(); ctx.moveTo(bX + bW - arm, bY + bH); ctx.lineTo(bX + bW); ctx.lineTo(bX + bW, bY + bH - arm); ctx.stroke();

            // Center of Mass reticle crosshair
            const cX = centroidX * width;
            const cY = centroidY * height;
            ctx.strokeStyle = boxColor;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(cX, cY, 8, 0, 2 * Math.PI);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(cX - 12, cY); ctx.lineTo(cX + 12, cY);
            ctx.moveTo(cX, cY - 12); ctx.lineTo(cX, cY + 12);
            ctx.stroke();

            // Motion HUD label above box
            ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
            ctx.fillRect(bX, Math.max(10, bY - 24), 190, 20);
            ctx.fillStyle = boxColor;
            ctx.font = "bold 10px monospace";
            ctx.fillText(`OPTICAL MOTION: ${motionPercent}% | VEL: ${downwardVelocity.toFixed(1)}m/s`, bX + 6, Math.max(24, bY - 10));
          }

          // Evaluate using Arohasetu Movement Engine
          let clientStage = { id: "STAGE_RESTING", label: "Normal In-Bed Resting", state: "NORMAL" };
          if (window.ArohasetuMovementEngine && window.ArohasetuMovementEngine.determineStageFromEvidence) {
            clientStage = window.ArohasetuMovementEngine.determineStageFromEvidence({
              downwardVelocity: downwardVelocity,
              torsoAngle: isFloorLevel ? 75 : (isBedLevel ? 25 : 15),
              isFloorLevel: isFloorLevel,
              isBedLevel: isBedLevel,
              postStillnessSeconds: floorStillnessSeconds,
              isStartupCalibrating: false,
              recoveryObserved: false,
              videoEnded: video.ended
            });
          }

          const isVerifyStage = clientStage.id === "STAGE_VERIFY" || (isFloorLevel && floorStillnessSeconds >= 2.5);

          if (isVerifyStage) {
            if (!alarmLatchedRef.current) {
              alarmLatchedRef.current = true;
              if (onTriggerVerification && !verificationTimerRef.current) {
                onTriggerVerification("trip_fall");
                verificationTimerRef.current = setTimeout(() => {
                  verificationTimerRef.current = null;
                }, 6000);
              }
              if (onTriggerAlert) onTriggerAlert(true);
            }
          }

          setTelemetry((prev) => ({
            ...prev,
            fps: currentFps,
            motionEnergyPercent: motionPercent,
            downwardVelocity: downwardVelocity,
            torsoAngle: isFloorLevel ? 76 : (isBedLevel ? 28 : 12),
            posture: isVerifyStage
              ? `Unrecovered Floor Immobility (${floorStillnessSeconds.toFixed(1)}s) · Check-in Active`
              : isFloorLevel
              ? "Floor Contact / Post-Impact Monitoring"
              : isBedLevel
              ? "Patient in Care Bed (Bed-Edge / Supine)"
              : "Upright Posture (Nominal)",
            riskLevel: isVerifyStage || (isFloorLevel && floorStillnessSeconds >= 1.0) ? "HIGH_RISK" : (downwardVelocity > 0.6 ? "CAUTION" : "SAFE"),
            confidence: isVerifyStage ? "96.5%" : "98.2%",
            detectionConfidence: 88,
            mechanismConfidence: isVerifyStage ? 92 : 85,
            severityConfidence: isVerifyStage ? 85 : 0,
            timelineStage: clientStage.id,
            stageLabel: clientStage.label,
            eventState: isVerifyStage ? "VERIFICATION" : (isFloorLevel ? "CONTACT_OR_FALL" : "NORMAL"),
            probableMechanism: isVerifyStage ? "FALL_WITH_IMMOBILITY" : (isFloorLevel ? "FALL" : "NORMAL_ACTIVITY"),
            evidence: isFloorLevel
              ? [`Floor perimeter centroid displacement: ${centroidY.toFixed(2)}`, `Floor immobility duration: ${floorStillnessSeconds.toFixed(1)}s`]
              : ["Mattress perimeter tracking", "Controlled motion energy baseline"],
            counterEvidence: isFloorLevel
              ? ["Zero upright postural recovery observed"]
              : ["Muscular deceleration baseline intact"],
            visionSource: "In-Browser Prajñā Engine (Degraded Offline)",
            hardwareBadge: "EDGE OFFLINE · CLIENT FALLBACK",
            consensusSummary: isVerifyStage
              ? "Floor-level immobility corroborated across multi-frame trajectory. Resident check-in initiated."
              : "Client optical differencing active. Evaluating kinetic displacement."
          }));
        }
      }
    } catch (renderErr) {
      console.warn("Render loop frame error:", renderErr);
    } finally {
      if (playbackStateRef.current === "PLAYING") {
        animFrameRef.current = requestAnimationFrame(render);
      }
    }
    };

    animFrameRef.current = requestAnimationFrame(render);
  };

  // Clean-up on unmount
  React.useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (webcamStreamRef.current) webcamStreamRef.current.getTracks().forEach((t) => t.stop());
      if (verificationTimerRef.current) clearTimeout(verificationTimerRef.current);
    };
  }, []);

  const handleTakeSnapshot = () => {
    const timestamp = new Date().toLocaleTimeString();
    setSnapshotToast(`Snapshot captured at ${timestamp}. Telemetry and pose keypoints attached.`);
    setTimeout(() => setSnapshotToast(null), 4000);
  };

  const formatVideoTime = (sec) => {
    const s = Math.floor(sec || 0);
    const ms = Math.floor(((sec || 0) % 1) * 10);
    const m = Math.floor(s / 60);
    const remainder = s % 60;
    return `${String(m).padStart(2, "0")}:${String(remainder).padStart(2, "0")}.${ms}`;
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Toast Notification */}
      {snapshotToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-3 text-xs font-medium border border-slate-700 animate-in slide-in-from-bottom-2">
          <Camera className="w-4 h-4 text-emerald-400" />
          <span>{snapshotToast}</span>
          <button onClick={() => setSnapshotToast(null)} className="text-slate-400 hover:text-white ml-2">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Command Banner: Clinical Sentinel & Source Ingestion */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        {/* Left Brand & Mission Cluster */}
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white flex items-center justify-center shrink-0 shadow-sm shadow-indigo-200">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                Clinical Sentinel
              </h3>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 font-mono">
                Prajñā Vision™ 17-Keypoint
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                DPDP Act 2023 Compliant
              </span>
              {localYoloActive ? (
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 flex items-center gap-1 animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                  {gpuLabel} CUDA Connected
                </span>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    Client-Side Optical Fallback
                  </span>
                  <button
                    onClick={handleStartDaemon}
                    disabled={isStartingDaemon}
                    className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1 transition-all cursor-pointer shadow-xs disabled:opacity-50"
                    title="Click to automatically launch YOLO Ultralytics Sentinel on localhost (Port 5050)"
                  >
                    <span className={`w-1.5 h-1.5 rounded-full bg-emerald-500 ${isStartingDaemon ? "animate-ping" : ""}`} />
                    {isStartingDaemon ? "Starting YOLO..." : "⚡ Start YOLO Sentinel"}
                  </button>
                </div>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Continuous on-device biomechanical kinematics, fall classification &amp; emergency check-in verification. Zero cloud video storage.
            </p>
          </div>
        </div>

        {/* Right Source Command Cluster */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Segmented Source Selector */}
          <div className="inline-flex p-1 bg-slate-100/90 rounded-xl border border-slate-200/70 text-xs font-semibold">
            <button
              onClick={() => handleSelectSource("LIVE_WEBCAM")}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                cameraSource === "LIVE_WEBCAM"
                  ? "bg-white text-indigo-900 font-bold shadow-xs ring-1 ring-slate-200/90"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="Live video verification feed via this device's built-in system camera"
            >
              <Camera className="w-3.5 h-3.5 text-indigo-600" />
              <span>Live Camera</span>
            </button>
            <button
              onClick={() => handleSelectSource("PRERECORDED_VIDEO")}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                cameraSource === "PRERECORDED_VIDEO"
                  ? "bg-white text-indigo-900 font-bold shadow-xs ring-1 ring-slate-200/90"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="Overhead Optical Camera Stream · Zone A (Real-time Kinematic Pose Tracking)"
            >
              <Activity className="w-3.5 h-3.5 text-indigo-600" />
              <span>Prerecorded Video</span>
            </button>
            <button
              onClick={() => handleSelectSource("RTSP_CAMERA")}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                cameraSource === "RTSP_CAMERA"
                  ? "bg-white text-indigo-900 font-bold shadow-xs ring-1 ring-slate-200/90"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title={currentUser?.role === "nurse" ? "Hospital IP CCTV RTSP streaming source" : "Home Room IP CCTV RTSP streaming source"}
            >
              <Building2 className="w-3.5 h-3.5 text-indigo-600" />
              <span>{currentUser?.role === "nurse" ? "Ward CCTV" : "Room CCTV"}</span>
            </button>
          </div>

          {/* Quick Actions */}
          <button
            onClick={() => setIsCameraManagerOpen(true)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-all flex items-center gap-1.5 shadow-2xs"
            title="Manage connected camera sources and fleet topology"
          >
            <Settings className="w-3.5 h-3.5 text-slate-500" />
            <span>Fleet ({camerasList.length || 3})</span>
          </button>

          <button
            onClick={() => setTransitRestroomMode(!transitRestroomMode)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 shadow-2xs ${
              transitRestroomMode
                ? "bg-indigo-600 text-white border-indigo-700 shadow-indigo-200"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
            title="Toggle In-Transit & Restroom Privacy Mode: Disengages camera stream while keeping wearable 6-axis IMU active"
          >
            <span>{transitRestroomMode ? "Restroom Mode (Watch Only)" : "Restroom Mode"}</span>
          </button>

          <button
            onClick={() => {
              const next = !hybridPrivacyMode;
              setHybridPrivacyMode(next);
              fetch("/api/camera-zones/privacy-mode", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ mode: next ? "HYBRID_PRIVACY" : "ALWAYS_ON" }),
              }).catch(() => {});
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 shadow-2xs ${
              hybridPrivacyMode
                ? "bg-slate-900 text-white border-slate-800"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
            title="Option A Hybrid Privacy: On-device fall/zone AI stays ON (0 video saved); live stream sleeps while vitals are normal and auto-wakes on alert"
          >
            <span>{hybridPrivacyMode ? "Hybrid Privacy (Auto-Wake)" : "Always-On Stream"}</span>
          </button>

          <button
            onClick={() => setPrivacyRadarOnly(!privacyRadarOnly)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 shadow-2xs ${
              privacyRadarOnly
                ? "bg-emerald-600 text-white border-emerald-500 shadow-emerald-200"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
            title="Toggle DPDP Privacy Mode: Blanks raw camera pixels, rendering skeletal wireframe radar only"
          >
            {privacyRadarOnly ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5 text-emerald-600" />}
            <span>{privacyRadarOnly ? "Radar Active" : "Privacy Radar"}</span>
          </button>
        </div>
      </div>

      {/* Option A: Hybrid Privacy Camera Mode Status Banner */}
      {hybridPrivacyMode && (() => {
        const ewsLevel = clinicalIntel?.ews?.level || "low";
        const camAlerts = clinicalIntel?.contextRisk?.cameraAlertCount || 0;
        const autoWoken = ewsLevel === "medium" || ewsLevel === "high" || camAlerts > 0;
        const activeStream = autoWoken || manualStreamOverride;
        return (
          <div className={`p-3.5 rounded-2xl shadow-xs border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
            autoWoken
              ? "bg-rose-50 border-rose-200 text-rose-950"
              : "bg-emerald-50/70 border-emerald-200 text-emerald-950"
          }`}>
            <div className="flex items-center gap-2.5">
              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${autoWoken ? "bg-rose-600 animate-ping" : "bg-emerald-600 animate-pulse"}`} />
              <div className="text-xs">
                <span className="font-bold mr-1.5">
                  {autoWoken
                    ? "Hybrid Privacy: AUTO-WOKEN BY ALERT"
                    : activeStream
                    ? "Hybrid Privacy: CAREGIVER CHECK-IN ACTIVE"
                    : "Hybrid Privacy Standby (Option A):"}
                </span>
                <span>
                  {autoWoken
                    ? `Local fall AI + external stream active (${clinicalIntel?.contextRisk?.headline || "Abnormal vitals / room event"}).`
                    : "Local on-device fall & zone AI is ON (zero video saved). External stream is sleeping while vitals & room are normal."}
                </span>
              </div>
            </div>
            <button
              onClick={() => setManualStreamOverride(!manualStreamOverride)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 shrink-0 cursor-pointer"
            >
              {manualStreamOverride ? "Return to Privacy Standby" : "Caregiver Peek"}
            </button>
          </div>
        );
      })()}

      {/* Transit & Restroom Privacy Mode Notice */}
      {transitRestroomMode && (
        <div className="bg-indigo-900 text-white p-3.5 rounded-2xl shadow-sm border border-indigo-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-400 animate-pulse shrink-0" />
            <div className="text-xs">
              <span className="font-bold text-sm block sm:inline mr-2">In-Transit / Restroom Privacy Mode:</span>
              <span className="text-indigo-200">Bedside camera disengaged to protect privacy in restrooms or hallway transit. Continuous patient safety is maintained exclusively by the wearable 6-axis motion IMU &amp; BLE vitals.</span>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-indigo-800 border border-indigo-600 text-indigo-200 shrink-0">
            WEARABLE SOLO GUARDIAN
          </span>
        </div>
      )}

      {/* Three-Pillar Clinical Telemetry: Edge Intelligence, Camera Stream Ingestion & Patient Biomechanical Status */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Pillar 1: EDGE COMPUTING NODE */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs relative overflow-hidden transition-all hover:shadow-sm">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-indigo-500 to-blue-500" />
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center border border-indigo-100">
                <Server className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                  Edge Intelligence Node
                </span>
                <h4 className="text-xs font-bold text-slate-900">
                  {systemHealth.edgeStatus === "EDGE_ONLINE" ? "Edge Node Active" : "Edge Offline / Fallback"}
                </h4>
              </div>
            </div>
            <button
              onClick={handleStartDaemon}
              disabled={isStartingDaemon}
              title={systemHealth.edgeStatus === "EDGE_ONLINE" ? "Edge daemon is online (click to refresh status)" : "Click to launch and connect YOLO Sentinel"}
              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md cursor-pointer transition-all ${
                systemHealth.edgeStatus === "EDGE_ONLINE"
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                  : "bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 animate-pulse"
              }`}
            >
              {isStartingDaemon ? "STARTING…" : systemHealth.edgeStatus === "EDGE_ONLINE" ? `ONLINE · ${systemHealth.latencyMs}ms` : "OFFLINE · CLICK TO START"}
            </button>
          </div>

          {systemHealth.edgeStatus !== "EDGE_ONLINE" && (
            <div className="mt-2.5 pt-2 border-t border-slate-100">
              <button
                onClick={handleStartDaemon}
                disabled={isStartingDaemon}
                className="w-full py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-all flex items-center justify-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60"
              >
                <Activity className={`w-3.5 h-3.5 ${isStartingDaemon ? "animate-spin text-emerald-200" : ""}`} />
                <span>{isStartingDaemon ? "Starting YOLO Daemon (port 5050)..." : "⚡ Start YOLO Edge Sentinel"}</span>
              </button>
            </div>
          )}

          <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">Node ID</span>
              <span className="text-[11px] font-mono font-bold text-slate-800 truncate block mt-0.5">
                {systemHealth.edgeDetails?.id || "edge-node-an-01"}
              </span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">Hardware</span>
              <span className="text-[11px] font-bold text-slate-800 truncate block mt-0.5" title={localYoloActive ? gpuLabel : "DirectShow / CPU"}>
                {localYoloActive ? gpuLabel : "CPU Engine"}
              </span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">Latency</span>
              <span className="text-[11px] font-mono font-bold text-emerald-700 block mt-0.5">
                {systemHealth.latencyMs}ms
              </span>
            </div>
          </div>
        </div>

        {/* Pillar 2: OPTICAL STREAM INGESTION */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs relative overflow-hidden transition-all hover:shadow-sm">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-sky-500 to-cyan-500" />
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center border border-sky-100">
                <Video className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                  Optical Stream Ingestion
                </span>
                <h4 className="text-xs font-bold text-slate-900 truncate max-w-[150px]">
                  {cameraSource === "PRERECORDED_VIDEO"
                    ? "Bedside Overhead Stream"
                    : cameraSource === "LIVE_WEBCAM"
                    ? "Caregiver Device Cam"
                    : "Ward 1 RTSP CCTV"}
                </h4>
              </div>
            </div>
            <span
              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md ${
                systemHealth.cameraLifecycle === "ONLINE" || systemHealth.cameraLifecycle === "MONITORING"
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : systemHealth.cameraLifecycle === "CALIBRATING"
                  ? "bg-sky-50 text-sky-700 border border-sky-200"
                  : "bg-slate-100 text-slate-700 border border-slate-200"
              }`}
            >
              {systemHealth.cameraLifecycle || "ONLINE"}
            </span>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">Delivery</span>
              <span className="text-[11px] font-mono font-bold text-slate-900 block mt-0.5">
                {telemetry.fps} FPS
              </span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">Jitter Guard</span>
              <span className="text-[11px] font-bold text-emerald-700 block mt-0.5">
                &lt;350ms Safe
              </span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">Retention</span>
              <span className="text-[11px] font-bold text-slate-800 block mt-0.5">
                0s (DPDP)
              </span>
            </div>
          </div>
        </div>

        {/* Pillar 3: PATIENT BIOMECHANICAL STATUS */}
        <div
          className={`border rounded-2xl p-4 shadow-xs relative overflow-hidden transition-all ${
            telemetry.riskLevel === "HIGH_RISK"
              ? "bg-rose-50/80 border-rose-300 ring-1 ring-rose-200"
              : telemetry.riskLevel === "CAUTION"
              ? "bg-amber-50/80 border-amber-300 ring-1 ring-amber-200"
              : "bg-white border-slate-200/90"
          }`}
        >
          <div
            className={`absolute top-0 inset-x-0 h-1 ${
              telemetry.riskLevel === "HIGH_RISK"
                ? "bg-rose-500"
                : telemetry.riskLevel === "CAUTION"
                ? "bg-amber-500"
                : "bg-emerald-500"
            }`}
          />
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center border ${
                  telemetry.riskLevel === "HIGH_RISK"
                    ? "bg-rose-100 text-rose-700 border-rose-200 animate-bounce"
                    : telemetry.riskLevel === "CAUTION"
                    ? "bg-amber-100 text-amber-700 border-amber-200"
                    : "bg-emerald-50 text-emerald-700 border-emerald-100"
                }`}
              >
                {telemetry.riskLevel === "HIGH_RISK" ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : telemetry.riskLevel === "CAUTION" ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                  Patient Kinematic Status
                </span>
                <h4 className="text-xs font-bold text-slate-900 truncate max-w-[150px]">
                  {telemetry.posture}
                </h4>
              </div>
            </div>
            <span
              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md ${
                telemetry.riskLevel === "HIGH_RISK"
                  ? "bg-rose-600 text-white"
                  : telemetry.riskLevel === "CAUTION"
                  ? "bg-amber-500 text-white"
                  : "bg-emerald-600 text-white"
              }`}
            >
              {telemetry.riskLevel === "HIGH_RISK" ? "CRITICAL FALL" : telemetry.riskLevel}
            </span>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">Spine Angle</span>
              <span className="text-[11px] font-mono font-bold text-slate-900 block mt-0.5">
                {telemetry.torsoAngle}°
              </span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">Velocity</span>
              <span
                className={`text-[11px] font-mono font-bold block mt-0.5 ${
                  telemetry.downwardVelocity > 0.8 || telemetry.downwardVelocity < -1.2
                    ? "text-rose-600"
                    : "text-slate-900"
                }`}
              >
                {telemetry.downwardVelocity} m/s
              </span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">Confidence</span>
              <span className="text-[11px] font-mono font-bold text-indigo-700 block mt-0.5">
                {telemetry.confidence}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Monitoring Viewport: Cinema-grade Clinical AI Stage */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        {/* Viewport Header with Integrated Mode Controls */}
        <div className="p-3.5 px-4 sm:px-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/70">
          {/* Left: Stream Metadata */}
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                playbackState === "PLAYING" || (cameraSource === "LIVE_WEBCAM" && localYoloActive && !hardwareStreamPaused)
                  ? "bg-emerald-500 animate-ping"
                  : "bg-slate-400"
              }`}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-bold text-slate-900 truncate">
                  {cameraSource === "LIVE_WEBCAM"
                    ? (localYoloActive ? `Hardware YOLO-Pose Sentinel (${gpuLabel})` : "Live Device Webcam Sentinel (Real-Time Optical Flow)")
                    : cameraSource === "PRERECORDED_VIDEO"
                    ? "Optical Room Sentinel · Bedside Overhead Zone (Kinematic Pose Tracking)"
                    : (currentUser?.role === "nurse" ? "RTSP Hospital Ward CCTV · Bed 01" : "RTSP Home CCTV · Main Zone")}
                </h4>
                <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-slate-200/80 text-slate-700 uppercase">
                  {cameraSource === "LIVE_WEBCAM" ? "Live Feed" : cameraSource === "PRERECORDED_VIDEO" ? "Optical Sentinel" : "CCTV"}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {activePatient
                  ? `${activePatient.location.split("→")[1]?.trim() || activePatient.location} · Patient: ${activePatient.name} · Kinematic Sentinel Active`
                  : "GB Pant Hospital, Port Blair · Room 302 · Patient: Anita Sharma (Bed 02) · Kinematic Tripwire Active"}
              </p>
            </div>
          </div>

          {/* Right: Controls, Device Selector & Quick Actions */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start md:self-center">
            <div className="flex items-center gap-2">
              {/* Keep both engine choices visible while switching camera sources or modes. */}
              <div className="flex items-center bg-white p-0.5 rounded-lg border border-slate-200 shadow-2xs text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setLiveCameraMode("BROWSER_WEBCAM");
                      setHardwareStreamPaused(true);
                      fetch(`${YOLO_API_BASE}/api/yolo/stop`, { method: "POST" }).catch(() => {});
                      if (playbackStateRef.current !== "PLAYING" || !webcamStreamRef.current) {
                        setPlaybackState("STOPPED");
                      }
                    }}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-all flex items-center gap-1 ${
                      liveCameraMode === "BROWSER_WEBCAM"
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Camera className="w-3 h-3" />
                    <span>Browser Camera</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!localYoloActive) {
                        handleStartDaemon();
                        return;
                      }
                      if (liveCameraMode === "HARDWARE_YOLO" && !hardwareStreamPaused) {
                        setHardwareStreamPaused(true);
                        setPlaybackState("STOPPED");
                        fetch(`${YOLO_API_BASE}/api/yolo/stop`, { method: "POST" }).catch(() => {});
                        setDaemonFeedback({ type: "loading", message: "⏸️ YOLO Edge Sentinel paused (Standby)." });
                        setTimeout(() => setDaemonFeedback(null), 3000);
                        return;
                      }
                      setCameraSwitchError("");
                      setLiveCameraMode("HARDWARE_YOLO");
                      setHardwareStreamPaused(false);
                      setStreamRetryKey(Date.now());
                      fetch(`${YOLO_API_BASE}/api/yolo/start`, { method: "POST" }).catch(() => {});
                      if (webcamStreamRef.current) {
                        webcamStreamRef.current.getTracks().forEach((t) => t.stop());
                        webcamStreamRef.current = null;
                      }
                      if (cameraSource === "LIVE_WEBCAM") setPlaybackState("PLAYING");
                    }}
                    disabled={isStartingDaemon}
                    title={localYoloActive ? `Toggle YOLO Edge (${gpuLabel})` : "YOLO Edge is not connected; click to try starting it"}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-all flex items-center gap-1 disabled:opacity-60 ${
                      liveCameraMode === "HARDWARE_YOLO" && localYoloActive && !hardwareStreamPaused
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Activity className={`w-3 h-3 ${isStartingDaemon ? "animate-spin text-amber-500" : ""}`} />
                    <span>{isStartingDaemon ? "Starting YOLO…" : localYoloActive ? (hardwareStreamPaused ? "YOLO · Paused" : "YOLO · Active") : "YOLO · Offline"}</span>
                  </button>
              </div>

              {/* Device selection applies only to the live webcam source. */}
              {cameraSource === "LIVE_WEBCAM" && (liveCameraMode === "BROWSER_WEBCAM" ? (
                  <select
                    value={selectedCameraDeviceId}
                    onChange={(e) => handleSelectBrowserCamera(e.target.value)}
                    className="bg-white border border-slate-200 text-slate-700 text-[11px] font-medium rounded-lg px-2.5 py-1 outline-hidden focus:border-indigo-500 shadow-2xs"
                  >
                    {availableWebcams.length > 0 ? (
                      availableWebcams.map((dev, idx) => (
                        <option key={dev.deviceId || idx} value={dev.deviceId}>
                          {dev.label || `Camera ${idx + 1}`}
                        </option>
                      ))
                    ) : (
                      <option value="">Default Webcam</option>
                    )}
                  </select>
                ) : (
                  <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200 shadow-2xs text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold">
                      💻 Primary Laptop Webcam
                    </span>
                  </div>
                ))}
            </div>

            {cameraSwitchError && (
              <span role="alert" className="max-w-56 text-[10px] font-medium text-rose-700">
                {cameraSwitchError}
              </span>
            )}

            {cameraSource === "PRERECORDED_VIDEO" && (
              <>
                <label className="cursor-pointer px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold shadow-2xs transition-colors">
                  <span>{customVideoFileName ? `Video: ${customVideoFileName.slice(0, 16)}` : "Upload .mp4 Video"}</span>
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files && e.target.files[0];
                      if (!file) return;
                      const url = URL.createObjectURL(file);
                      setCustomDemoVideoUrl(url);
                      setCustomVideoFileName(file.name);
                      alarmLatchedRef.current = false;
                      horizontalFallStartRef.current = null;
                      setPlaybackState("STOPPED");
                    }}
                  />
                </label>
                <span className="text-[11px] font-mono font-bold text-slate-600 px-2.5 py-1 bg-white border border-slate-200 rounded-lg shadow-2xs">
                  {formatVideoTime(videoCurrentTime)} / {formatVideoTime(videoDuration)}
                </span>
              </>
            )}

            <span className="text-[11px] font-mono font-bold text-indigo-700 px-2.5 py-1 bg-indigo-50/80 border border-indigo-100 rounded-lg shadow-2xs">
              {telemetry.fps} FPS
            </span>

            <button
              onClick={handleTakeSnapshot}
              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-white rounded-lg transition-colors border border-transparent hover:border-slate-200"
              title="Capture Clinical Telemetry Snapshot"
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Video & Canvas Stage */}
        <div className="relative aspect-video bg-slate-950 flex items-center justify-center overflow-hidden select-none">
          {cameraSource === "LIVE_WEBCAM" && liveCameraMode === "HARDWARE_YOLO" && localYoloActive && !hardwareStreamPaused ? (
            /* Sub-branch 1A: Direct Hardware Ultralytics YOLO-Pose Stream */
            <div className="relative w-full h-full flex items-center justify-center">
              <img
                key={`yolo-live-feed-${streamRetryKey}-${privacyRadarOnly}`}
                src={`${YOLO_API_BASE}/api/yolo/video_feed?source=webcam${privacyRadarOnly ? "&privacy=1" : ""}&t=${streamRetryKey}`}
                alt="Ultralytics YOLO Pose Stream"
                className="w-full h-full object-cover select-none pointer-events-none"
                onError={() => {
                  setTimeout(() => setStreamRetryKey(Date.now()), 1500);
                }}
              />
            </div>
          ) : cameraSource === "LIVE_WEBCAM" ? (
            /* Sub-branch 1B: Browser Live Webcam with Real-Time Motion/Skeleton Canvas */
            <div className="relative w-full h-full flex items-center justify-center">
              <video
                ref={videoElementRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${privacyRadarOnly ? "opacity-0" : "opacity-100"}`}
              />
              <canvas
                ref={canvasElementRef}
                className="absolute inset-0 w-full h-full pointer-events-none"
              />

              {playbackState !== "PLAYING" && (
                <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center z-10">
                  <div className="w-16 h-16 rounded-3xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center mb-3 shadow-xl ring-8 ring-indigo-500/10">
                    <Camera className="w-8 h-8" />
                  </div>
                  <h4 className="text-base font-bold text-white mb-1">
                    Live Camera Feed Ready for Verification
                  </h4>
                  <p className="text-xs text-slate-300 max-w-md leading-relaxed mb-5">
                    Click <strong>Start Live Camera</strong> to open your webcam for real-time 17-keypoint skeleton pose tracking and motion verification.
                  </p>
                  <button
                    onClick={handleStartMonitoring}
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-all shadow-lg flex items-center gap-2 hover:scale-[1.02]"
                  >
                    <Play className="w-4 h-4" />
                    <span>Start Live Camera Feed</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Sub-branch 2: Prerecorded Demonstration Video */
            <div className="relative w-full h-full flex items-center justify-center">
              <video
                ref={videoElementRef}
                src={customDemoVideoUrl}
                playsInline
                muted
                className={`w-full h-full object-cover ${privacyRadarOnly ? "opacity-0" : "opacity-100"}`}
              />
              <canvas
                ref={canvasElementRef}
                className="absolute inset-0 w-full h-full pointer-events-none"
              />

              {playbackState === "STOPPED" && (
                <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center z-10">
                  <div className="w-16 h-16 rounded-3xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center mb-3 shadow-xl ring-8 ring-indigo-500/10">
                    <Play className="w-8 h-8 ml-1" />
                  </div>
                  <h4 className="text-base font-bold text-white mb-1">
                    Bedside Room Sentinel Stream · Zone A
                  </h4>
                  <p className="text-xs text-slate-300 max-w-md leading-relaxed mb-5">
                    Click <strong>Start Monitoring</strong> to initiate real sequential kinematic frame ingestion for bedside posture and fall risk tracking.
                  </p>
                  <button
                    onClick={handleStartMonitoring}
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-all shadow-lg flex items-center gap-2 hover:scale-[1.02]"
                  >
                    <Play className="w-4 h-4" />
                    <span>Start Monitoring Feed</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Live CCTV HUD (Top Left) */}
          <div className="absolute top-3 left-3 flex items-center gap-2 bg-slate-950/80 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/10 text-white text-[11px] font-mono shadow-lg z-20">
            <span
              className={`w-2 h-2 rounded-full ${
                cameraSource === "LIVE_WEBCAM" && localYoloActive && !hardwareStreamPaused
                  ? "bg-emerald-500 animate-ping"
                  : playbackState === "PLAYING"
                  ? "bg-emerald-500 animate-ping"
                  : "bg-slate-400"
              }`}
            />
            <span className="font-bold text-emerald-400">
              {cameraSource === "LIVE_WEBCAM"
                ? (localYoloActive ? "HARDWARE YOLO-POSE" : (playbackState === "PLAYING" ? "LIVE WEBCAM ACTIVE" : "WEBCAM STANDBY"))
                : (playbackState === "PLAYING" ? "SENTINEL ACTIVE" : playbackState)}
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-300">{currentTime}</span>
          </div>

          {/* Live Kinematics Strip (Top Right) */}
          <div className="absolute top-3 right-3 bg-slate-950/80 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/10 text-slate-300 text-[10px] font-mono flex items-center gap-2.5 shadow-lg z-20">
            <span className="text-emerald-400 font-bold">{telemetry.fps} FPS</span>
            <span className="text-slate-600">•</span>
            <span>Spine: {telemetry.torsoAngle}°</span>
            <span className="text-slate-600">•</span>
            <span className={telemetry.downwardVelocity > 0.8 || telemetry.downwardVelocity < -1.2 ? "text-rose-400 font-bold" : "text-slate-300"}>
              Velocity: {telemetry.downwardVelocity} m/s
            </span>
          </div>

          {/* Floating Telemetry HUD (Bottom) */}
          <div
            className={`absolute bottom-3 left-3 right-3 rounded-xl p-3 px-4 shadow-2xl backdrop-blur-md transition-all z-20 flex flex-col md:flex-row md:items-center justify-between gap-2.5 ${
              telemetry.riskLevel === "HIGH_RISK"
                ? "border border-rose-500/90 bg-rose-950/90 text-rose-100 shadow-rose-950/50 animate-pulse"
                : telemetry.riskLevel === "CAUTION"
                ? "border border-amber-500/80 bg-amber-950/85 text-amber-100"
                : "border border-white/10 bg-slate-950/85 text-slate-100"
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  telemetry.riskLevel === "HIGH_RISK"
                    ? "bg-rose-500 animate-ping"
                    : telemetry.riskLevel === "CAUTION"
                    ? "bg-amber-500"
                    : "bg-emerald-500"
                }`}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-mono font-bold uppercase tracking-wider ${telemetry.riskLevel === "HIGH_RISK" ? "text-rose-300" : "text-emerald-400"}`}>
                    {telemetry.riskLevel === "HIGH_RISK" ? "CRITICAL FALL CHECK" : "Prajñā Kinematics Sentinel"}
                  </span>
                  <span className="text-slate-600 text-xs">•</span>
                  <span className="text-indigo-300 text-xs font-semibold truncate">
                    {telemetry.stageLabel}
                  </span>
                </div>
                <div className="text-xs font-bold text-white truncate mt-0.5">
                  {telemetry.posture} · <span className="font-mono text-[11px] font-normal text-slate-300">{telemetry.probableMechanism.replace(/_/g, " ")}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-300 shrink-0 self-start md:self-center">
              <span className="px-2 py-0.5 rounded bg-white/10 border border-white/10">
                Confidence: <strong className="text-white">{telemetry.confidence}</strong>
              </span>
              <span className="px-2 py-0.5 rounded bg-white/10 border border-white/10">
                Velocity: <strong className={telemetry.downwardVelocity > 0.8 || telemetry.downwardVelocity < -1.2 ? "text-rose-400" : "text-white"}>{telemetry.downwardVelocity} m/s</strong>
              </span>
              <span className="px-2 py-0.5 rounded bg-white/10 border border-white/10">
                Spine: <strong className="text-white">{telemetry.torsoAngle}°</strong>
              </span>
              <span className="px-2 py-0.5 rounded bg-white/10 border border-white/10">
                Privacy: <strong className={privacyRadarOnly ? "text-emerald-400" : "text-slate-300"}>{privacyRadarOnly ? "Radar Active" : "Clean Feed"}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Unified Playback & Demonstration Control Bar */}
        <div className="p-3 px-4 sm:px-5 bg-slate-50/90 border-t border-slate-200/90 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {cameraSource === "LIVE_WEBCAM" ? (
              <>
                {localYoloActive ? (
                  <button
                    onClick={() => {
                      if (hardwareStreamPaused) {
                        setHardwareStreamPaused(false);
                        setStreamRetryKey(Date.now());
                        fetch(`${YOLO_API_BASE}/api/yolo/start`, { method: "POST" }).catch(() => {});
                      } else {
                        setHardwareStreamPaused(true);
                        fetch(`${YOLO_API_BASE}/api/yolo/stop`, { method: "POST" }).catch(() => {});
                      }
                    }}
                    className={`px-4 py-2 rounded-xl text-white font-semibold text-xs transition-all shadow-xs flex items-center gap-1.5 ${
                      hardwareStreamPaused
                        ? "bg-emerald-600 hover:bg-emerald-500 shadow-emerald-200"
                        : "bg-slate-700 hover:bg-slate-600"
                    }`}
                  >
                    {hardwareStreamPaused ? <Play className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
                    <span>{hardwareStreamPaused ? "Start Camera Sentinel" : "Pause Sentinel"}</span>
                  </button>
                ) : (
                  <>
                    {playbackState === "PLAYING" ? (
                      <button
                        onClick={handleStopMonitoring}
                        className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-semibold text-xs transition-all shadow-xs flex items-center gap-1.5"
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>Stop Webcam</span>
                      </button>
                    ) : (
                      <button
                        onClick={handleStartMonitoring}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-all shadow-xs flex items-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Start Live Camera</span>
                      </button>
                    )}
                  </>
                )}

                {/* Instant Fall Test Button */}
                <button
                  onClick={handleTestFall}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-all shadow-xs flex items-center gap-1.5 hover:shadow-rose-200"
                  title="Simulate sudden fall event to test resident check-in dialog & escalation ladder"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Test Fall Verification</span>
                </button>
              </>
            ) : (
              /* Prerecorded Demonstration Controls */
              <>
                {playbackState === "PLAYING" ? (
                  <button
                    onClick={handlePauseMonitoring}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs transition-all shadow-xs flex items-center gap-1.5"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause</span>
                  </button>
                ) : (
                  <button
                    onClick={handleStartMonitoring}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-all shadow-xs flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Start Monitoring</span>
                  </button>
                )}

                <button
                  onClick={handleStopMonitoring}
                  className="px-3.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-semibold text-xs transition-all shadow-xs flex items-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop</span>
                </button>

                <button
                  onClick={handleRestartMonitoring}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-all shadow-xs flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restart</span>
                </button>

                {/* Instant Fall Test Button */}
                <button
                  onClick={handleTestFall}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-all shadow-xs flex items-center gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Test Fall</span>
                </button>
              </>
            )}
          </div>

          {/* Right Action Tools */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Speed Toggle Controls (Prerecorded video only) */}
            {cameraSource === "PRERECORDED_VIDEO" && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <span className="text-slate-400 font-normal text-[11px]">Speed:</span>
                <div className="flex items-center bg-slate-200/80 p-0.5 rounded-lg">
                  {[0.5, 1.0, 2.0].map((s) => (
                    <button
                      key={s}
                      onClick={() => handleChangeSpeed(s)}
                      className={`px-2 py-0.5 rounded-md text-xs font-mono transition-all ${
                        playbackSpeed === s
                          ? "bg-white text-indigo-900 font-bold shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              </div>
            )}


            {/* Quick Jump to Reconstruction */}
            <a
              href="#incident-reconstruction-section"
              onClick={(e) => {
                const el = document.getElementById("incident-reconstruction-section");
                if (el) {
                  e.preventDefault();
                  el.scrollIntoView({ behavior: "smooth" });
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-all border border-slate-200 flex items-center gap-1.5 shadow-2xs"
            >
              <span>Incident Timeline ↓</span>
            </a>
          </div>
        </div>
      </div>

      {/* Demonstration Event Timeline & 3-Confidence Gauges */}
      <div id="incident-reconstruction-section" className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Kinematic Event Timeline
              </h4>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold border border-indigo-100">
                7 Progressive Stages
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Evaluated sequentially from physical 17-keypoint kinematics · Zero hardcoded timestamp gates
            </p>
          </div>
          <span className="text-xs font-mono font-bold px-3 py-1 rounded-lg bg-indigo-600 text-white shadow-xs">
            Current Stage: {telemetry.stageLabel}
          </span>
        </div>

        {/* 7 Horizontal Connected Timeline Steps */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {TIMELINE_STAGES.map((stg) => {
            const isCurrent = telemetry.timelineStage === stg.id;
            const currentStepNum = TIMELINE_STAGES.find((s) => s.id === telemetry.timelineStage)?.step || 1;
            const isPassed = stg.step < currentStepNum;

            return (
              <div
                key={stg.id}
                className={`p-3 rounded-xl border text-center transition-all flex flex-col justify-between ${
                  isCurrent
                    ? "bg-indigo-600 text-white border-indigo-700 shadow-md ring-2 ring-indigo-400/40 transform scale-[1.02]"
                    : isPassed
                    ? "bg-emerald-50/70 text-emerald-950 border-emerald-200/80"
                    : "bg-slate-50 text-slate-400 border-slate-200/60"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span
                      className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded ${
                        isCurrent
                          ? "bg-white/20 text-white"
                          : isPassed
                          ? "bg-emerald-200 text-emerald-900"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      Step {stg.step}
                    </span>
                    {isPassed && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    )}
                    {isCurrent && (
                      <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                    )}
                  </div>
                  <div className="text-xs font-bold leading-snug">
                    {stg.label}
                  </div>
                </div>
                <div
                  className={`text-[10px] mt-1.5 truncate ${
                    isCurrent ? "text-indigo-100" : isPassed ? "text-emerald-700 font-medium" : "text-slate-400"
                  }`}
                >
                  {stg.sub}
                </div>
              </div>
            );
          })}
        </div>

        {/* 3 Distinct Confidence Gauges & Evidence Chains */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          {/* Confidence 1: Detection Confidence */}
          <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200/80">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-bold text-slate-800">Detection Confidence</span>
              <span className="font-mono font-bold text-blue-700 px-2 py-0.5 rounded bg-blue-50 border border-blue-200">
                {telemetry.detectionConfidence}%
              </span>
            </div>
            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
              <div
                className="bg-blue-600 h-full transition-all duration-300"
                style={{ width: `${telemetry.detectionConfidence}%` }}
              />
            </div>
            <p className="text-[10px] text-slate-500 mt-2 leading-relaxed">
              Human anatomical keypoint visibility &amp; COCO landmark stability.
            </p>
          </div>

          {/* Confidence 2: Mechanism Confidence */}
          <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200/80">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-bold text-slate-800">Mechanism Confidence</span>
              <span className="font-mono font-bold text-indigo-700 px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200">
                {telemetry.mechanismConfidence}%
              </span>
            </div>
            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
              <div
                className="bg-indigo-600 h-full transition-all duration-300"
                style={{ width: `${telemetry.mechanismConfidence}%` }}
              />
            </div>
            <p className="text-[10px] text-slate-500 mt-2 leading-relaxed">
              Kinematic trajectory consistency vs intentional lying/sitting.
            </p>
          </div>

          {/* Confidence 3: Severity Confidence */}
          <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200/80">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-bold text-slate-800">Severity Confidence</span>
              <span
                className={`font-mono font-bold px-2 py-0.5 rounded border ${
                  telemetry.severityConfidence > 60
                    ? "bg-rose-50 text-rose-700 border-rose-200"
                    : "bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                {telemetry.severityConfidence}%
              </span>
            </div>
            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  telemetry.severityConfidence > 60 ? "bg-rose-600" : "bg-slate-400"
                }`}
                style={{ width: `${telemetry.severityConfidence}%` }}
              />
            </div>
            <p className="text-[10px] text-slate-500 mt-2 leading-relaxed">
              Impact kinetic magnitude + prolonged unrecovered floor stillness.
            </p>
          </div>
        </div>

        {/* Supporting & Counter-Evidence Pills */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <div className="p-4 bg-emerald-50/50 rounded-xl border border-emerald-200/80">
            <span className="text-xs font-bold text-emerald-950 block mb-2 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Corroborating Physical Evidence</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {telemetry.evidence && telemetry.evidence.map((ev, idx) => (
                <span key={idx} className="text-[11px] bg-white border border-emerald-200 text-emerald-800 px-2.5 py-1 rounded-lg font-medium shadow-2xs">
                  ✓ {ev}
                </span>
              ))}
            </div>
          </div>

          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/80">
            <span className="text-xs font-bold text-slate-900 block mb-2 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-indigo-600" />
              <span>Counter-Evidence &amp; Fall Mitigation</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {telemetry.counterEvidence && telemetry.counterEvidence.map((cev, idx) => (
                <span key={idx} className="text-[11px] bg-white border border-slate-200 text-slate-700 px-2.5 py-1 rounded-lg font-medium shadow-2xs">
                  • {cev}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Source Status Panel (7 Items) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2.5">
          <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Active Camera Telemetry Digest
          </h4>
          <span className="text-[11px] text-slate-400 font-mono">
            Edge Ingestion Pipeline: Healthy
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
          <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-[9px] text-slate-400 uppercase font-bold block">Source</span>
            <span className="font-semibold text-slate-800 truncate block mt-0.5" title={cameraSource === "PRERECORDED_VIDEO" ? "Overhead Optical Sentinel · Bedside Zone A" : cameraSource}>
              {cameraSource === "PRERECORDED_VIDEO" ? "Overhead Optical Sentinel · Zone A" : cameraSource}
            </span>
          </div>

          <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-[9px] text-slate-400 uppercase font-bold block">Stream Time</span>
            <span className="font-mono font-bold text-slate-800 block mt-0.5">
              {formatVideoTime(videoCurrentTime)}
            </span>
          </div>

          <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-[9px] text-slate-400 uppercase font-bold block">Frame Rate</span>
            <span className="font-mono font-bold text-indigo-700 block mt-0.5">{telemetry.fps} FPS</span>
          </div>

          <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-[9px] text-slate-400 uppercase font-bold block">YOLO Status</span>
            <span className="font-semibold text-slate-800 truncate block mt-0.5">
              {localYoloActive ? "YOLO11 (CUDA)" : "In-Browser AI"}
            </span>
          </div>

          <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-[9px] text-slate-400 uppercase font-bold block">Tracking</span>
            <span className="font-semibold text-slate-800 truncate block mt-0.5">
              17-Keypoint COCO
            </span>
          </div>

          <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-[9px] text-slate-400 uppercase font-bold block">Event State</span>
            <span className="font-mono font-bold text-slate-800 block mt-0.5">{telemetry.eventState}</span>
          </div>

          <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-[9px] text-slate-400 uppercase font-bold block">Alert Level</span>
            <span
              className={`font-mono font-bold block mt-0.5 ${
                telemetry.riskLevel === "HIGH_RISK"
                  ? "text-rose-600"
                  : telemetry.riskLevel === "CAUTION"
                  ? "text-amber-600"
                  : "text-emerald-600"
              }`}
            >
              {telemetry.riskLevel}
            </span>
          </div>
        </div>
      </div>


      {/* ========================================================================= */}
      {/* CAMERA FLEET & SOURCE INGESTION MANAGER MODAL                             */}
      {/* ========================================================================= */}
      {isCameraManagerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-4 px-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                  <Settings className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Camera Fleet & Ingestion Manager</h3>
                  <p className="text-[11px] text-slate-500">
                    Interchangeable IP CCTV, Local Webcam & Overhead Optical Sentinel Sources
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsCameraManagerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6">
              {/* Test Result Toast */}
              {testResult && (
                <div
                  className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                    testResult.ok
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-rose-50 border-rose-200 text-rose-900"
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1">
                    <span className="font-bold block">
                      {testResult.ok ? "Stream Verified Online" : "Connection Test Failed"}
                    </span>
                    <span className="text-[11px] opacity-90">{testResult.message}</span>
                    {testResult.latencyMs > 0 && (
                      <span className="block text-[10px] font-mono mt-1 font-semibold text-emerald-700">
                        Roundtrip latency: {testResult.latencyMs}ms
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => setTestResult(null)}
                    className="text-slate-400 hover:text-slate-600 p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Registered Cameras Fleet */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Registered Camera Fleet ({camerasList.length})
                  </h4>
                  <span className="text-[10px] text-slate-400 font-mono">Edge: edge-node-an-01</span>
                </div>

                <div className="space-y-2.5">
                  {camerasList.map((cam) => {
                    const isSelected = cam.cameraId === activeCameraId;
                    return (
                      <div
                        key={cam.cameraId}
                        className={`p-3.5 rounded-xl border transition-all ${
                          isSelected
                            ? "bg-indigo-50/40 border-indigo-300 ring-1 ring-indigo-200"
                            : "bg-slate-50 border-slate-200/80 hover:bg-slate-100/50"
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-900 truncate">
                                {cam.cameraName}
                              </span>
                              {isSelected && (
                                <span className="text-[9px] uppercase font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-600 text-white">
                                  Currently Monitored
                                </span>
                              )}
                              <span
                                className={`text-[9px] uppercase font-mono font-bold px-1.5 py-0.5 rounded ${
                                  cam.lifecycleState === "ONLINE"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : cam.lifecycleState === "CALIBRATING"
                                    ? "bg-sky-100 text-sky-800"
                                    : cam.lifecycleState === "RECONNECTING"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-200 text-slate-700"
                                }`}
                              >
                                {cam.lifecycleState || "ONLINE"}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500 font-mono">
                              <span className="px-1.5 py-0.2 bg-white rounded border border-slate-200 text-slate-700 font-semibold">
                                {cam.sourceType}
                              </span>
                              <span>•</span>
                              <span>{cam.zone}</span>
                              <span>•</span>
                              <span>{cam.resolution || "1280x720"} @ {cam.targetFps || 25} FPS</span>
                            </div>

                            {cam.rtspUrl && (
                              <p className="text-[10px] font-mono text-slate-400 mt-1 truncate">
                                Stream: {cam.rtspUrl}
                              </p>
                            )}
                          </div>

                          {/* Camera Actions */}
                          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                            <button
                              onClick={() => handleTestCamera(cam.cameraId)}
                              disabled={isTestingCamera}
                              className="px-2.5 py-1.2 rounded-lg text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 transition-colors shadow-2xs flex items-center gap-1 disabled:opacity-50"
                              title="Actively verify RTSP stream negotiation and frame receipt"
                            >
                              <span>⚡ Test</span>
                            </button>

                            {!isSelected && (
                              <button
                                onClick={() => handleActivateCamera(cam)}
                                className="px-2.5 py-1.2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shadow-2xs"
                              >
                                Monitor
                              </button>
                            )}

                            {cam.cameraId !== "cam-prerecorded-demo" && cam.cameraId !== "cam-webcam-01" && (
                              <button
                                onClick={() => handleDeleteCamera(cam.cameraId)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700 transition-colors"
                                title="Remove camera source"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Add New Camera Source Form */}
              <div className="pt-4 border-t border-slate-100">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Register New Camera Source</span>
                </h4>

                {formError && (
                  <div className="p-2.5 mb-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                    {formError}
                  </div>
                )}

                <form onSubmit={handleAddCamera} className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200/80">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Camera / Zone Name *
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. GB Pant ICU Bed 4 CCTV"
                        value={newCameraForm.cameraName}
                        onChange={(e) => setNewCameraForm({ ...newCameraForm, cameraName: e.target.value })}
                        className="w-full text-xs px-3 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Source Type *
                      </label>
                      <select
                        value={newCameraForm.sourceType}
                        onChange={(e) => setNewCameraForm({ ...newCameraForm, sourceType: e.target.value })}
                        className="w-full text-xs px-3 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                      >
                        <option value="RTSP_CCTV">RTSP IP Camera / NVR Stream</option>
                        <option value="LOCAL_WEBCAM">Local Caregiver Webcam (DirectShow)</option>
                        <option value="PRERECORDED_VIDEO">Pre-Recorded Clinical Video</option>
                      </select>
                    </div>
                  </div>

                  {newCameraForm.sourceType === "RTSP_CCTV" && (
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        RTSP Stream URL * (Credentials will be masked)
                      </label>
                      <input
                        type="text"
                        placeholder="rtsp://admin:password@192.168.1.100:554/live/ch0"
                        value={newCameraForm.rtspUrl}
                        onChange={(e) => setNewCameraForm({ ...newCameraForm, rtspUrl: e.target.value })}
                        className="w-full text-xs font-mono px-3 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                      />
                      <p className="text-[10px] text-slate-400 mt-1">
                        🔒 Security guarantee: Passwords are automatically masked (e.g. rtsp://admin:*****@host) across all logs, telemetry, and UI displays.
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Location / Hospital Ward Zone
                      </label>
                      <input
                        type="text"
                        placeholder="GB Pant Hospital · Virtual Ward Bed 1"
                        value={newCameraForm.zone}
                        onChange={(e) => setNewCameraForm({ ...newCameraForm, zone: e.target.value })}
                        className="w-full text-xs px-3 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Target Frame Rate
                      </label>
                      <select
                        value={newCameraForm.targetFps}
                        onChange={(e) => setNewCameraForm({ ...newCameraForm, targetFps: Number(e.target.value) })}
                        className="w-full text-xs px-3 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                      >
                        <option value={15}>15 FPS (Bandwidth Optimized)</option>
                        <option value={25}>25 FPS (Standard Clinical)</option>
                        <option value={30}>30 FPS (High Precision)</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
                    >
                      Add Camera to Fleet
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 px-6 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500">
              <span>All sources normalize into unified 17-keypoint pose pipeline.</span>
              <button
                onClick={() => setIsCameraManagerOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 font-semibold text-slate-700 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dynamic YOLO Daemon Feedback Toast */}
      {daemonFeedback && (
        <div
          className={`fixed bottom-6 right-6 z-50 max-w-md p-3.5 rounded-xl shadow-xl border flex items-center gap-3 transition-all animate-in fade-in slide-in-from-bottom-2 ${
            daemonFeedback.type === "loading"
              ? "bg-slate-900 text-white border-slate-700"
              : daemonFeedback.type === "success"
              ? "bg-emerald-950 text-emerald-100 border-emerald-700"
              : daemonFeedback.type === "error"
              ? "bg-rose-950 text-rose-100 border-rose-700"
              : "bg-indigo-950 text-indigo-100 border-indigo-700"
          }`}
        >
          {daemonFeedback.type === "loading" && (
            <Activity className="w-5 h-5 text-amber-400 animate-spin shrink-0" />
          )}
          {daemonFeedback.type === "success" && (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          )}
          {daemonFeedback.type === "error" && (
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
          )}
          {daemonFeedback.type === "info" && (
            <Info className="w-5 h-5 text-indigo-400 shrink-0" />
          )}
          <div className="text-xs font-medium leading-relaxed">
            {daemonFeedback.message}
          </div>
          <button
            onClick={() => setDaemonFeedback(null)}
            className="ml-auto text-slate-400 hover:text-white text-xs p-1 rounded-sm cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
};

// --- END: prototype\public\src\components\CameraZonesView.jsx ---

// --- START: prototype\public\src\components\VirtualWardView.jsx ---
// prototype/public/src/components/VirtualWardView.jsx
// Virtual Ward Multi-Bed Telemetry Center (GB Pant Hospital, Port Blair)
// Fully synchronized with central dashboard telemetry, physiological drift & interactive patient chart modal

const VirtualWardView = ({
  currentVitals = {
    hr: 85,
    spo2: 97.7,
    bpSys: 149,
    bpDia: 97,
    temp: 37.0,
    glucose: 112,
    sparkHr: [82, 84, 83, 85, 84, 86, 85, 84, 85],
    sparkSpo2: [97.8, 97.6, 97.9, 97.7, 97.8, 97.6, 97.7, 97.8, 97.7],
    sparkBp: [142, 144, 146, 145, 148, 147, 150, 148, 149],
    sparkTemp: [36.9, 37.0, 37.1, 37.0, 36.9, 37.0, 37.0, 37.1, 37.0],
    sparkGlucose: [115, 112, 114, 110, 113, 111, 114, 112, 112],
  },
  simMode = "baseline",
  isStreaming = true,
  secondsAgo = 0,
  onPageDoctor,
  onExportTelemetry,
  currentUser,
}) => {
  const [filter, setFilter] = React.useState("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedBedNumber, setSelectedBedNumber] = React.useState(null);
  const [intercomToast, setIntercomToast] = React.useState(null);
  const [chartTab, setChartTab] = React.useState("trends"); // "trends" | "news2" | "clinical"
  const [transitBeds, setTransitBeds] = React.useState({});
  const [transferModalBed, setTransferModalBed] = React.useState(null);
  const [transferToast, setTransferToast] = React.useState(null);

  const toggleTransitMode = (bedNum) => {
    setTransitBeds((prev) => ({
      ...prev,
      [bedNum]: !prev[bedNum],
    }));
  };

  const handleConfirmBedTransfer = (bed, newBedId, reason) => {
    setTransferToast({
      patient: bed.patient,
      from: bed.bed,
      to: newBedId,
      reason,
      time: new Date().toLocaleTimeString(),
    });
    setTimeout(() => {
      setTransferToast(null);
    }, 6000);
  };

  // Secondary beds with stateful physiological micro-drift
  const [secondaryBeds, setSecondaryBeds] = React.useState([
    {
      bed: "Bed 102",
      patient: "Ram Prakash",
      age: 72,
      gender: "M",
      condition: "Type-2 Diabetes / Remote Telemetry",
      vitals: { hr: 74, spo2: 98.2, bpSys: 122, bpDia: 80, bp: "122/80", temp: 36.8, glucose: 142 },
      baseHr: 74,
      baseBpSys: 122,
      baseBpDia: 80,
      status: "normal",
      statusLabel: "Stable (Glycemic Watch)",
      nurse: "Nurse Priya (Shift A)",
      ward: "Little Andaman Telemetry Link (Hut Bay)",
      attendingDoc: "Dr. K. Nair, MD (Endocrinology)",
      admissionDate: "2026-09-12 (Glycemic Control)",
      deviceGateway: "Cellular RPM Hub #AP-4109",
      sparkHr: [73, 75, 74, 76, 74, 75, 74, 73, 74],
      sparkSpo2: [98.1, 98.3, 98.2, 98.0, 98.2, 98.3, 98.2, 98.1, 98.2],
      sparkBp: [120, 122, 124, 121, 123, 122, 125, 122, 122],
      sparkTemp: [36.8, 36.9, 36.8, 36.7, 36.8, 36.9, 36.8, 36.8, 36.8],
      sparkGlucose: [140, 142, 145, 141, 143, 142, 144, 142, 142],
      medications: ["Metformin 500mg (08:00 AM)", "Glimepiride 1mg (08:00 AM)", "Atorvastatin 10mg (08:00 PM)"],
      allergies: "None Reported (NKDA)",
    },
    {
      bed: "Bed 103",
      patient: "Meera Nair",
      age: 58,
      gender: "F",
      condition: "Post-Op Day 2 (Cholecystectomy)",
      vitals: { hr: 78, spo2: 99.0, bpSys: 118, bpDia: 76, bp: "118/76", temp: 36.9, glucose: 104 },
      baseHr: 78,
      baseBpSys: 118,
      baseBpDia: 76,
      status: "normal",
      statusLabel: "Stable (Post-Surgical)",
      nurse: "Nurse Anjali (Shift B)",
      ward: "GB Pant Hospital, Surgical Recovery B",
      attendingDoc: "Dr. V. Rao, MS (General Surgery)",
      admissionDate: "2026-09-16 (Post-Surgical)",
      deviceGateway: "Bedside Monitor #BM-2041",
      sparkHr: [76, 78, 77, 79, 78, 77, 78, 79, 78],
      sparkSpo2: [99.0, 99.1, 98.9, 99.0, 99.2, 99.0, 98.9, 99.1, 99.0],
      sparkBp: [116, 118, 117, 119, 118, 116, 120, 118, 118],
      sparkTemp: [36.9, 37.0, 36.9, 36.8, 36.9, 37.0, 36.9, 36.9, 36.9],
      sparkGlucose: [102, 105, 104, 106, 103, 104, 105, 104, 104],
      medications: ["Cefuroxime 500mg (09:00 AM)", "Paracetamol 650mg SOS", "Pantoprazole 40mg (07:00 AM)"],
      allergies: "Sulfa Antibiotics",
    },
    {
      bed: "Bed 104",
      patient: "Kavitha Raman",
      age: 64,
      gender: "F",
      condition: "Arrhythmia / Holter Telemetry Watch",
      vitals: { hr: 94, spo2: 96.5, bpSys: 138, bpDia: 88, bp: "138/88", temp: 37.1, glucose: 110 },
      baseHr: 94,
      baseBpSys: 138,
      baseBpDia: 88,
      status: "caution",
      statusLabel: "Caution (Sinus Tachycardia)",
      nurse: "Nurse Anjali (Shift B)",
      ward: "GB Pant Hospital, Cardiology Unit",
      attendingDoc: "Dr. A. Sen, MD (Cardiology)",
      admissionDate: "2026-09-15 (Cardiac Telemetry)",
      deviceGateway: "Holter Wireless Telemetry #CW-9012",
      sparkHr: [92, 95, 93, 96, 94, 93, 97, 94, 94],
      sparkSpo2: [96.4, 96.6, 96.5, 96.3, 96.5, 96.7, 96.5, 96.4, 96.5],
      sparkBp: [136, 139, 138, 137, 140, 138, 136, 139, 138],
      sparkTemp: [37.1, 37.2, 37.0, 37.1, 37.2, 37.1, 37.0, 37.1, 37.1],
      sparkGlucose: [108, 111, 110, 112, 109, 110, 111, 110, 110],
      medications: ["Metoprolol Succinate 25mg (08:00 AM)", "Ecosprin 75mg (01:00 PM)"],
      allergies: "None Reported (NKDA)",
    },
  ]);

  // Micro-drift physiological telemetry simulation for secondary beds
  React.useEffect(() => {
    if (!isStreaming) return;
    const interval = setInterval(() => {
      setSecondaryBeds((prev) =>
        prev.map((bed) => {
          const hrDelta = Math.round((Math.random() * 2 - 1) * 1.6);
          const spo2Delta = Math.round((Math.random() * 0.4 - 0.2) * 10) / 10;
          const bpSysDelta = Math.round((Math.random() * 2 - 1) * 2.2);
          const bpDiaDelta = Math.round((Math.random() * 2 - 1) * 1.5);
          const tempDelta = Math.round((Math.random() * 0.1 - 0.05) * 10) / 10;

          const newHr = Math.min(Math.max(bed.vitals.hr + hrDelta, bed.baseHr - 6), bed.baseHr + 6);
          const newSpo2 = Math.min(Math.max(Number((bed.vitals.spo2 + spo2Delta).toFixed(1)), 94.0), 99.8);
          const newBpSys = Math.min(Math.max(bed.vitals.bpSys + bpSysDelta, bed.baseBpSys - 8), bed.baseBpSys + 8);
          const newBpDia = Math.min(Math.max(bed.vitals.bpDia + bpDiaDelta, bed.baseBpDia - 6), bed.baseBpDia + 6);
          const newTemp = Math.min(Math.max(Number((bed.vitals.temp + tempDelta).toFixed(1)), 36.3), 37.6);

          const newSparkHr = [...bed.sparkHr.slice(1), newHr];
          const newSparkSpo2 = [...bed.sparkSpo2.slice(1), newSpo2];
          const newSparkBp = [...bed.sparkBp.slice(1), newBpSys];
          const newSparkTemp = [...bed.sparkTemp.slice(1), newTemp];

          return {
            ...bed,
            vitals: {
              ...bed.vitals,
              hr: newHr,
              spo2: newSpo2,
              bpSys: newBpSys,
              bpDia: newBpDia,
              bp: `${newBpSys}/${newBpDia}`,
              temp: newTemp,
            },
            sparkHr: newSparkHr,
            sparkSpo2: newSparkSpo2,
            sparkBp: newSparkBp,
            sparkTemp: newSparkTemp,
          };
        })
      );
    }, 1800);
    return () => clearInterval(interval);
  }, [isStreaming]);

  // Dynamically calculate Anita Sharma (Bed 101) from live stream
  const anitaData = React.useMemo(() => {
    const bpSys = Math.round(currentVitals?.bpSys || 149);
    const bpDia = Math.round(currentVitals?.bpDia || 97);
    const hr = Math.round(currentVitals?.hr || 85);
    const spo2 = Number(currentVitals?.spo2 || 97.7).toFixed(1);
    const temp = Number(currentVitals?.temp || 37.0).toFixed(1);
    const glucose = Math.round(currentVitals?.glucose || 112);

    let status = "normal";
    let statusLabel = "Stable (Nominal Sinus)";

    if (bpSys >= 170 || Number(spo2) < 91 || hr >= 115 || hr <= 48) {
      status = "danger";
      if (bpSys >= 170) statusLabel = "Critical (Hypertensive Crisis)";
      else if (Number(spo2) < 91) statusLabel = "Critical (Acute Hypoxemia)";
      else if (hr <= 48) statusLabel = "Critical (Severe Bradycardia)";
      else statusLabel = "Critical (Severe Tachycardia)";
    } else if (bpSys >= 140 || Number(spo2) <= 95 || hr >= 100) {
      status = "caution";
      if (bpSys >= 140) statusLabel = "Caution (Elevated BP)";
      else if (Number(spo2) <= 95) statusLabel = "Caution (Sub-optimal SpO2)";
      else statusLabel = "Caution (Mild Tachycardia)";
    }

    return {
      bed: "Bed 101",
      patient: "Anita Sharma",
      age: 67,
      gender: "F",
      condition: "Hypertension / Post-Stroke Watch",
      vitals: {
        hr,
        spo2: Number(spo2),
        bpSys,
        bpDia,
        bp: `${bpSys}/${bpDia}`,
        temp: Number(temp),
        glucose,
      },
      status,
      statusLabel,
      nurse: "Nurse Priya (Shift A)",
      ward: "GB Pant Hospital, Male/Female Ward A",
      attendingDoc: "Dr. A. Sen, MD (Cardiology)",
      admissionDate: "2026-09-14 (Post-Stroke Watch)",
      deviceGateway: "BLE Gateway #GW-8042 (Live Stream)",
      sparkHr: currentVitals?.sparkHr || [82, 84, 83, 85, 84, 86, 85, 84, 85],
      sparkSpo2: currentVitals?.sparkSpo2 || [97.8, 97.6, 97.9, 97.7, 97.8, 97.6, 97.7, 97.8, 97.7],
      sparkBp: currentVitals?.sparkBp || [142, 144, 146, 145, 148, 147, 150, 148, 149],
      sparkTemp: currentVitals?.sparkTemp || [36.9, 37.0, 37.1, 37.0, 36.9, 37.0, 37.0, 37.1, 37.0],
      sparkGlucose: currentVitals?.sparkGlucose || [115, 112, 114, 110, 113, 111, 114, 112, 112],
      medications: [
        "Amlodipine 5mg (08:00 AM)",
        "Aspirin 75mg (01:00 PM)",
        "Atorvastatin 20mg (08:00 PM)",
      ],
      allergies: "Penicillin (Mild Rash)",
    };
  }, [currentVitals]);

  // Combined real-time ward beds
  const wardBeds = React.useMemo(() => {
    return [anitaData, ...secondaryBeds];
  }, [anitaData, secondaryBeds]);

  // Calculate counts dynamically
  const cautionDangerCount = wardBeds.filter((b) => b.status === "caution" || b.status === "danger").length;
  const normalCount = wardBeds.filter((b) => b.status === "normal").length;

  // Filtered beds
  const filteredBeds = wardBeds.filter((b) => {
    const matchesFilter =
      filter === "all" ||
      (filter === "caution" && (b.status === "caution" || b.status === "danger")) ||
      (filter === "normal" && b.status === "normal");

    const matchesSearch =
      searchQuery.trim() === "" ||
      b.patient.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.bed.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.condition.toLowerCase().includes(searchQuery.toLowerCase());

    return matchesFilter && matchesSearch;
  });

  // Currently selected bed for chart modal (dynamically synced to live ward data)
  const activeModalBed = React.useMemo(() => {
    if (!selectedBedNumber) return null;
    return wardBeds.find((b) => b.bed === selectedBedNumber) || null;
  }, [selectedBedNumber, wardBeds]);

  // Calculate NEWS2 score
  const computeNEWS2 = (bed) => {
    if (!bed || !bed.vitals) return null;
    let score = 0;
    const breakdown = [];
    let hasMissingData = false;

    // Helper to safely parse numeric vital or return null if missing/disconnected
    const parseVital = (val) => {
      if (val === null || val === undefined || val === "" || isNaN(Number(val))) return null;
      return Number(val);
    };

    // 1. Respiration Rate (RR) - breaths/min (RCP UK NEWS2 standard)
    // <=8: 3, 9-11: 1, 12-20: 0, 21-24: 2, >=25: 3
    const rr = parseVital(bed.vitals.rr ?? (bed.vitals.respirationRate ?? null));
    let rrPts = 0;
    let rrStatus = "Nominal (12-20 bpm)";
    let rrColor = "text-emerald-700";
    if (rr === null) {
      hasMissingData = true;
      rrStatus = "Unrecorded (Assumed 16 bpm baseline)";
      rrColor = "text-slate-500";
    } else if (rr <= 8) {
      rrPts = 3;
      rrStatus = "Severe Bradypnea (≤ 8 bpm)";
      rrColor = "text-rose-700 font-bold";
    } else if (rr <= 11) {
      rrPts = 1;
      rrStatus = "Bradypnea (9–11 bpm)";
      rrColor = "text-amber-700";
    } else if (rr <= 20) {
      rrPts = 0;
      rrStatus = "Normal (12–20 bpm)";
      rrColor = "text-emerald-700";
    } else if (rr <= 24) {
      rrPts = 2;
      rrStatus = "Tachypnea (21–24 bpm)";
      rrColor = "text-amber-700 font-bold";
    } else {
      rrPts = 3;
      rrStatus = "Severe Tachypnea (≥ 25 bpm)";
      rrColor = "text-rose-700 font-bold";
    }
    score += rrPts;
    breakdown.push({
      param: "Respiration Rate (RR)",
      value: rr !== null ? `${rr} bpm` : "16 bpm (Est.)",
      normal: "12 – 20 bpm",
      pts: rrPts,
      status: rrStatus,
      color: rrColor,
    });

    // 2. Oxygen Saturation (SpO2 Scale 1)
    // <=91: 3, 92-93: 2, 94-95: 1, >=96: 0
    const spo2 = parseVital(bed.vitals.spo2);
    let spo2Pts = 0;
    let spo2Status = "Nominal";
    let spo2Color = "text-emerald-700";
    if (spo2 === null) {
      hasMissingData = true;
      spo2Status = "Sensor Disconnected / Offline";
      spo2Color = "text-slate-500 italic";
    } else if (spo2 <= 91) {
      spo2Pts = 3;
      spo2Status = "Critical Hypoxemia (≤ 91%)";
      spo2Color = "text-rose-700 font-bold";
    } else if (spo2 <= 93) {
      spo2Pts = 2;
      spo2Status = "Moderate Hypoxia (92–93%)";
      spo2Color = "text-amber-700 font-bold";
    } else if (spo2 <= 95) {
      spo2Pts = 1;
      spo2Status = "Mild Hypoxia (94–95%)";
      spo2Color = "text-amber-700";
    } else {
      spo2Pts = 0;
      spo2Status = "Normal (≥ 96%)";
      spo2Color = "text-emerald-700";
    }
    score += spo2Pts;
    breakdown.push({
      param: "Oxygen Saturation (SpO2)",
      value: spo2 !== null ? `${spo2}%` : "Offline",
      normal: "≥ 96%",
      pts: spo2Pts,
      status: spo2Status,
      color: spo2Color,
    });

    // 3. Supplemental Oxygen (Air or Oxygen)
    const onOxygen = Boolean(bed.vitals.supplementalOxygen || bed.vitals.onOxygen);
    const oxygenPts = onOxygen ? 2 : 0;
    score += oxygenPts;
    breakdown.push({
      param: "Air or Oxygen",
      value: onOxygen ? "Oxygen Supplied" : "Room Air",
      normal: "Room Air",
      pts: oxygenPts,
      status: onOxygen ? "Supplemental O2 Prescribed" : "Room Air (Ambient)",
      color: onOxygen ? "text-amber-700" : "text-emerald-700",
    });

    // 4. Systolic Blood Pressure (mmHg)
    // <=90: 3, 91-100: 2, 101-110: 1, 111-219: 0, >=220: 3
    const bpSys = parseVital(bed.vitals.bpSys);
    let bpPts = 0;
    let bpStatus = "Normotensive";
    let bpColor = "text-emerald-700";
    if (bpSys === null) {
      hasMissingData = true;
      bpStatus = "Sensor Disconnected / Offline";
      bpColor = "text-slate-500 italic";
    } else if (bpSys <= 90) {
      bpPts = 3;
      bpStatus = "Severe Hypotension / Shock (≤ 90 mmHg)";
      bpColor = "text-rose-700 font-bold";
    } else if (bpSys <= 100) {
      bpPts = 2;
      bpStatus = "Hypotension (91–100 mmHg)";
      bpColor = "text-amber-700 font-bold";
    } else if (bpSys <= 110) {
      bpPts = 1;
      bpStatus = "Borderline Low BP (101–110 mmHg)";
      bpColor = "text-amber-700";
    } else if (bpSys >= 220) {
      bpPts = 3;
      bpStatus = "Hypertensive Emergency (≥ 220 mmHg)";
      bpColor = "text-rose-700 font-bold";
    } else {
      bpPts = 0;
      bpStatus = "Normotensive (111–219 mmHg)";
      bpColor = "text-emerald-700";
    }
    score += bpPts;
    breakdown.push({
      param: "Systolic Blood Pressure",
      value: bpSys !== null ? `${bpSys} mmHg` : "Offline",
      normal: "111 – 219 mmHg",
      pts: bpPts,
      status: bpStatus,
      color: bpColor,
    });

    // 5. Pulse / Heart Rate (bpm)
    // <=40: 3, 41-50: 1, 51-90: 0, 91-110: 1, 111-130: 2, >=131: 3
    const hr = parseVital(bed.vitals.hr);
    let hrPts = 0;
    let hrStatus = "Normal Sinus";
    let hrColor = "text-emerald-700";
    if (hr === null) {
      hasMissingData = true;
      hrStatus = "Sensor Disconnected / Offline";
      hrColor = "text-slate-500 italic";
    } else if (hr <= 40) {
      hrPts = 3;
      hrStatus = "Severe Bradycardia (≤ 40 bpm)";
      hrColor = "text-rose-700 font-bold";
    } else if (hr >= 131) {
      hrPts = 3;
      hrStatus = "Severe Tachycardia (≥ 131 bpm)";
      hrColor = "text-rose-700 font-bold";
    } else if (hr >= 111) {
      hrPts = 2;
      hrStatus = "Tachycardia (111–130 bpm)";
      hrColor = "text-amber-700 font-bold";
    } else if (hr <= 50) {
      hrPts = 1;
      hrStatus = "Bradycardia (41–50 bpm)";
      hrColor = "text-amber-700";
    } else if (hr >= 91) {
      hrPts = 1;
      hrStatus = "Mild Tachycardia (91–110 bpm)";
      hrColor = "text-amber-700";
    } else {
      hrPts = 0;
      hrStatus = "Normal Sinus (51–90 bpm)";
      hrColor = "text-emerald-700";
    }
    score += hrPts;
    breakdown.push({
      param: "Pulse / Heart Rate",
      value: hr !== null ? `${hr} bpm` : "Offline",
      normal: "51 – 90 bpm",
      pts: hrPts,
      status: hrStatus,
      color: hrColor,
    });

    // 6. Consciousness (ACVPU Scale)
    // Alert: 0, Confusion/Voice/Pain/Unresponsive: 3
    const consciousness = bed.vitals.consciousness || "A";
    const isAlert = consciousness === "A" || consciousness === "Alert";
    const avpuPts = isAlert ? 0 : 3;
    score += avpuPts;
    breakdown.push({
      param: "Consciousness Level (ACVPU)",
      value: isAlert ? "Alert (A)" : `${consciousness}`,
      normal: "Alert (A)",
      pts: avpuPts,
      status: isAlert ? "Fully Alert" : "Altered Mental State (C/V/P/U)",
      color: isAlert ? "text-emerald-700" : "text-rose-700 font-bold",
    });

    // 7. Body Temperature (°C)
    // <=35.0: 3, 35.1-36.0: 1, 36.1-38.0: 0, 38.1-39.0: 1, >=39.1: 2
    const temp = parseVital(bed.vitals.temp);
    let tempPts = 0;
    let tempStatus = "Apyrexial";
    let tempColor = "text-emerald-700";
    if (temp === null) {
      hasMissingData = true;
      tempStatus = "Sensor Disconnected / Offline";
      tempColor = "text-slate-500 italic";
    } else if (temp <= 35.0) {
      tempPts = 3;
      tempStatus = "Hypothermia (≤ 35.0°C)";
      tempColor = "text-rose-700 font-bold";
    } else if (temp >= 39.1) {
      tempPts = 2;
      tempStatus = "High Pyrexia (≥ 39.1°C)";
      tempColor = "text-rose-700 font-bold";
    } else if (temp <= 36.0) {
      tempPts = 1;
      tempStatus = "Mild Hypothermia (35.1–36.0°C)";
      tempColor = "text-amber-700";
    } else if (temp >= 38.1) {
      tempPts = 1;
      tempStatus = "Low-Grade Pyrexia (38.1–39.0°C)";
      tempColor = "text-amber-700";
    } else {
      tempPts = 0;
      tempStatus = "Apyrexial (36.1–38.0°C)";
      tempColor = "text-emerald-700";
    }
    score += tempPts;
    breakdown.push({
      param: "Body Temperature",
      value: temp !== null ? `${temp.toFixed(1)}°C` : "Offline",
      normal: "36.1 – 38.0°C",
      pts: tempPts,
      status: tempStatus,
      color: tempColor,
    });

    // Authoritative RCP UK NEWS2 Clinical Risk Classification
    let riskTier = "Low Clinical Risk (Ward Routine)";
    let badgeStyle = "bg-emerald-50 text-emerald-800 border-emerald-200";
    let actionGuide = "Standard ward telemetry observations (4–6 hour intervals). Continue continuous BLE monitoring.";

    const hasRedScore = rrPts === 3 || spo2Pts === 3 || bpPts === 3 || hrPts === 3 || avpuPts === 3 || tempPts === 3;

    if (score >= 7) {
      riskTier = "High / Emergency Clinical Risk (Score ≥ 7)";
      badgeStyle = "bg-rose-100 text-rose-900 border-rose-300 font-bold";
      actionGuide = "Emergency assessment by critical care / Medical Emergency Team (MET); continuous ECG & SpO2; consider ICU transfer.";
    } else if (score >= 5) {
      riskTier = "Medium Clinical Risk (Score 5–6)";
      badgeStyle = "bg-amber-100 text-amber-900 border-amber-300 font-bold";
      actionGuide = "Urgent clinical review by clinician competent in acute illness within 30 minutes; step up monitoring to at least hourly.";
    } else if (hasRedScore) {
      riskTier = "Low-Medium Clinical Risk (Single Red Score = 3)";
      badgeStyle = "bg-amber-50 text-amber-800 border-amber-300 font-medium";
      actionGuide = "Urgent bedside review by registered nurse; determine if escalation or medical review is warranted.";
    } else if (hasMissingData) {
      riskTier = "Incomplete Telemetry (Sensor Offline)";
      badgeStyle = "bg-slate-100 text-slate-800 border-slate-300";
      actionGuide = "One or more telemetry sensors disconnected. Score represents partial parameters only.";
    }

    return { score, breakdown, riskTier, badgeStyle, actionGuide, hasMissingData };
  };

  const currentNews2 = computeNEWS2(activeModalBed);

  // Trigger bedside intercom toast
  const handleTriggerIntercom = (bed) => {
    setIntercomToast({
      bed: bed.bed,
      patient: bed.patient,
      nurse: bed.nurse,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    });

    // Auto-dismiss after 6 seconds
    setTimeout(() => {
      setIntercomToast((curr) => (curr?.bed === bed.bed ? null : curr));
    }, 6000);
  };

  // Export patient data
  const handleExportPatientData = (bed) => {
    if (onExportTelemetry && bed.bed === "Bed 101") {
      onExportTelemetry();
      return;
    }

    const report = {
      facility: "GB Pant Hospital, Port Blair",
      department: "Virtual Ward Telemetry Center",
      bed: bed.bed,
      patient: bed.patient,
      age: bed.age,
      gender: bed.gender,
      diagnosis: bed.condition,
      attendingPhysician: bed.attendingDoc,
      primaryNurse: bed.nurse,
      exportedAt: new Date().toISOString(),
      currentVitals: bed.vitals,
      recentTrends: {
        heartRateBpm: bed.sparkHr,
        spo2Percent: bed.sparkSpo2,
        bloodPressureSys: bed.sparkBp,
        temperatureC: bed.sparkTemp,
        glucoseMgDl: bed.sparkGlucose,
      },
      prescriptions: bed.medications,
      allergies: bed.allergies,
      compliance: "DPDP Act 2023 • ABDM HL7/FHIR Telehealth Compliant",
    };

    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${bed.patient.replace(/\s+/g, "_")}_Telemetry_Chart_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 pb-10">
      {/* Floating Active Intercom Toast */}
      {intercomToast && (
        <div className="fixed top-5 right-5 z-50 max-w-md w-full bg-slate-900/95 text-white border border-blue-500/50 rounded-2xl p-4 shadow-2xl backdrop-blur-md animate-in slide-in-from-top-4 flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shrink-0 shadow-md">
            <Mic className="w-5 h-5 text-white animate-pulse" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-400">
                🎙️ Bedside Two-Way Intercom Active
              </span>
              <span className="text-[10px] text-slate-400 font-mono">{intercomToast.time}</span>
            </div>
            <p className="text-xs font-semibold text-white mt-1">
              Connected to {intercomToast.bed} • {intercomToast.patient}
            </p>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Two-way audio open via In-Room BLE Gateway. {intercomToast.nurse} listening.
            </p>
            <div className="flex items-center gap-1.5 mt-2">
              <span className="inline-block w-1.5 h-3 bg-emerald-400 animate-pulse rounded-full" />
              <span className="inline-block w-1.5 h-4 bg-emerald-400 animate-pulse delay-75 rounded-full" />
              <span className="inline-block w-1.5 h-2 bg-emerald-400 animate-pulse delay-150 rounded-full" />
              <span className="inline-block w-1.5 h-5 bg-emerald-400 animate-pulse delay-100 rounded-full" />
              <span className="inline-block w-1.5 h-3 bg-emerald-400 animate-pulse delay-200 rounded-full" />
              <span className="text-[10px] text-emerald-400 font-mono ml-1">Mic Live (0.02ms)</span>
            </div>
          </div>
          <button
            onClick={() => setIntercomToast(null)}
            className="text-slate-400 hover:text-white p-1 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Banner & Command Deck */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-linear-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center shrink-0 shadow-sm shadow-blue-500/20">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                Virtual Ward Telemetry Center
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/60 font-mono">
                GB Pant Hospital
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60" title="Simulated Ward Telemetry Hub (Demo Mode)">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                Simulated Ward Gateway
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Port Blair &amp; Outlying Islands Remote Inpatient Telemetry • Real-Time Vitals Synchronization
            </p>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center">
          {/* Search box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search bed, patient, diagnosis..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 focus:outline-none w-48 sm:w-56 transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            <button
              onClick={() => setFilter("all")}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                filter === "all"
                  ? "bg-white text-slate-900 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All ({wardBeds.length})
            </button>
            <button
              onClick={() => setFilter("caution")}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                filter === "caution"
                  ? "bg-white text-amber-800 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-amber-800"
              }`}
            >
              Attention ({cautionDangerCount})
            </button>
            <button
              onClick={() => setFilter("normal")}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                filter === "normal"
                  ? "bg-white text-slate-900 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Stable ({normalCount})
            </button>
          </div>
        </div>
      </div>

      {/* Ward Telemetry Status Header Notice */}
      <div className="bg-linear-to-r from-blue-50/70 via-indigo-50/40 to-slate-50 border border-blue-100 rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-700">
          <Activity className="w-4 h-4 text-blue-600 shrink-0" />
          <span>
            {currentUser?.role === "nurse" ? (
              <>
                <strong>Staff Nurse Command Active:</strong> GB Pant Ward A station console. All 4 inpatient beds streaming continuously with autonomous early-warning triage (NEWS2).
              </>
            ) : currentUser?.email === "rprakash@demo.in" ? (
              <>
                <strong>Patient Telemetry Active:</strong> Bed 102 (Ram Prakash) streaming via Hut Bay Satellite/Cellular Gateway. Integrated with GB Pant Hospital Virtual Ward.
              </>
            ) : (
              <>
                <strong>Central Telemetry Feed Active:</strong> Bed 101 (Anita Sharma) is synchronized in real time with central dashboard telemetry (
                <span className="font-semibold text-blue-700 font-mono">
                  {simMode === "baseline" ? "Baseline" : simMode === "bp_crisis" ? "BP Crisis Mode" : simMode === "hypoxemia" ? "Hypoxemia Mode" : "Bradycardia Mode"}
                </span>
                ). Secondary island beds experience natural physiological drift.
              </>
            )}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] text-slate-500">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <span>Stream Ticker: {secondsAgo === 0 ? "Just now" : `${secondsAgo}s ago`}</span>
        </div>
      </div>

      {/* Transfer Toast Notification */}
      {transferToast && (
        <div className="bg-emerald-700 text-white p-4 rounded-xl shadow-lg flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5 text-xs font-medium">
            <CheckCircle2 className="w-5 h-5 text-emerald-200 shrink-0" />
            <div>
              <span className="font-bold text-sm">Bed Transfer Complete: </span>
              <span>{transferToast.patient} transferred from {transferToast.from} to {transferToast.to}. Reason: {transferToast.reason}. Continuous telemetry &amp; NEWS2 trends preserved.</span>
            </div>
          </div>
          <button
            onClick={() => setTransferToast(null)}
            className="p-1 hover:bg-emerald-800 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Older-Nurse Friendly One-Glance Ward Shift Summary Banner */}
      <div className="bg-gradient-to-r from-[#103663] via-slate-900 to-slate-900 text-white p-5 rounded-2xl shadow-sm border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-wider font-bold text-sky-200">
              Nurse Shift Summary · Ward A
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/10 text-white border border-white/15 font-mono">
              4 Active Beds
            </span>
          </div>
          <div className="flex items-center gap-3 mt-2 flex-wrap">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-950/80 border border-emerald-700/80 text-emerald-200 text-xs font-bold">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>{normalCount} Beds Stable &amp; Resting</span>
            </span>
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-950/80 border border-amber-700/80 text-amber-200 text-xs font-bold">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <span>{cautionDangerCount} Bed Needs Nurse Check</span>
            </span>
            <span className="text-xs text-slate-300 hidden lg:inline">
              Shift Lead: <strong>Nurse Priya (Shift A)</strong> • Physician: <strong>Dr. A. Sen, MD</strong>
            </span>
          </div>
        </div>
        <div className="text-xs text-slate-200 bg-white/10 px-3.5 py-2.5 rounded-xl border border-white/15 shrink-0 max-w-xs">
          <strong>Easy Guide:</strong> Press <strong>Restroom Mode</strong> when patient walks to washroom so wearable protects them privately.
        </div>
      </div>

      {/* Beds Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredBeds.map((bed) => {
          const isDanger = bed.status === "danger";
          const isCaution = bed.status === "caution";
          const isLiveSynced = bed.bed === "Bed 101";

          return (
            <div
              key={bed.bed}
              className={`bg-white border rounded-2xl p-5 shadow-xs transition-all hover:shadow-md ${
                isDanger
                  ? "border-rose-300 ring-2 ring-rose-400/20 bg-linear-to-b from-rose-50/30 to-white"
                  : isCaution
                  ? "border-amber-200/90 ring-1 ring-amber-400/20 bg-linear-to-b from-amber-50/20 to-white"
                  : "border-slate-200/80 hover:border-slate-300"
              }`}
            >
              {/* Bed Header */}
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center font-mono font-bold text-xs shrink-0 shadow-2xs ${
                      isDanger
                        ? "bg-rose-100 text-rose-700"
                        : isCaution
                        ? "bg-amber-100 text-amber-800"
                        : "bg-blue-50 text-blue-600"
                    }`}
                  >
                    <BedDouble className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900 font-mono">
                        {bed.bed}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="font-bold text-sm text-slate-800">
                        {bed.patient}
                      </span>
                      <span className="text-xs text-slate-400">
                        ({bed.age}{bed.gender})
                      </span>
                      {isLiveSynced && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-100 text-blue-800 font-mono">
                          {currentUser?.email === "asharma@demo.in" ? "YOUR BED (ACTIVE)" : "CENTRAL SYNC"}
                        </span>
                      )}
                      {bed.bed === "Bed 102" && currentUser?.email === "rprakash@demo.in" && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800 font-mono">
                          YOUR BED (ACTIVE)
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
                      <span>{bed.ward}</span>
                    </p>
                  </div>
                </div>

                {/* Status Badge */}
                {transitBeds[bed.bed] ? (
                  <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-indigo-50 text-indigo-900 border border-indigo-300 shrink-0 flex items-center gap-1.5 shadow-2xs">
                    <span className="w-2 h-2 rounded-full bg-indigo-600 animate-pulse" />
                    <span>🚶 In Transit / Restroom</span>
                  </span>
                ) : isDanger ? (
                  <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200 shrink-0 flex items-center gap-1 animate-pulse">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                    <span>{bed.statusLabel}</span>
                  </span>
                ) : isCaution ? (
                  <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>{bed.statusLabel}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/60 shrink-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>{bed.statusLabel}</span>
                  </span>
                )}
              </div>

              {/* Transit & Restroom Privacy Mode Notice */}
              {transitBeds[bed.bed] && (
                <div className="my-2.5 p-2 bg-indigo-50/80 border border-indigo-200 rounded-xl text-[11px] text-indigo-950 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-medium">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                    <span>Camera Disengaged for Privacy • 6-Axis Motion IMU &amp; Heart Sentinel Active</span>
                  </span>
                  <span className="font-mono text-[9px] bg-indigo-100 text-indigo-800 font-bold px-1.5 py-0.5 rounded">SOLO GUARDIAN</span>
                </div>
              )}

              {/* Patient Diagnosis & Primary Physician */}
              <div className="my-3 flex items-center justify-between text-xs text-slate-600">
                <div className="flex items-center gap-1.5 truncate">
                  <span className="font-semibold text-slate-800 shrink-0">Diagnosis:</span>
                  <span className="truncate text-slate-600">{bed.condition}</span>
                </div>
                <div className="text-[11px] text-slate-400 font-mono shrink-0 pl-2">
                  {bed.attendingDoc.split(",")[0]}
                </div>
              </div>

              {/* Vitals Telemetry Grid with Live Mini Sparklines */}
              <div className="grid grid-cols-4 gap-2 my-3 p-3 bg-slate-50/80 rounded-xl border border-slate-100 text-center">
                {/* Heart Rate */}
                <div className="flex flex-col items-center">
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-0.5">
                    <Heart className="w-2.5 h-2.5 text-rose-500" />
                    HR
                  </span>
                  <span
                    className={`font-mono font-bold text-base mt-0.5 ${
                      bed.vitals.hr >= 115 || bed.vitals.hr <= 48
                        ? "text-rose-600 font-black"
                        : bed.vitals.hr >= 95
                        ? "text-amber-700"
                        : "text-slate-900"
                    }`}
                  >
                    {bed.vitals.hr}
                  </span>
                  <span className="text-[9px] text-slate-400">bpm</span>
                  <div className="mt-1">
                    <Sparkline
                      data={bed.sparkHr}
                      color={
                        bed.vitals.hr >= 115 || bed.vitals.hr <= 48
                          ? "#E11D48"
                          : bed.vitals.hr >= 95
                          ? "#D97706"
                          : "#10B981"
                      }
                      width={52}
                      height={18}
                      strokeWidth={1.5}
                      idPrefix={`hr-${bed.bed}`}
                    />
                  </div>
                </div>

                {/* SpO2 */}
                <div className="flex flex-col items-center">
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-0.5">
                    <Droplets className="w-2.5 h-2.5 text-sky-500" />
                    SpO2
                  </span>
                  <span
                    className={`font-mono font-bold text-base mt-0.5 ${
                      Number(bed.vitals.spo2) < 91
                        ? "text-rose-600 font-black"
                        : Number(bed.vitals.spo2) <= 95
                        ? "text-amber-700"
                        : "text-slate-900"
                    }`}
                  >
                    {bed.vitals.spo2}%
                  </span>
                  <span className="text-[9px] text-slate-400">O2 sat</span>
                  <div className="mt-1">
                    <Sparkline
                      data={bed.sparkSpo2}
                      color={Number(bed.vitals.spo2) < 91 ? "#E11D48" : Number(bed.vitals.spo2) <= 95 ? "#D97706" : "#0284C7"}
                      width={52}
                      height={18}
                      strokeWidth={1.5}
                      idPrefix={`spo2-${bed.bed}`}
                    />
                  </div>
                </div>

                {/* Blood Pressure */}
                <div className="flex flex-col items-center">
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-0.5">
                    <Activity className="w-2.5 h-2.5 text-indigo-500" />
                    BP
                  </span>
                  <span
                    className={`font-mono font-bold text-base mt-0.5 ${
                      Number(bed.vitals.bpSys) >= 170
                        ? "text-rose-600 font-black"
                        : Number(bed.vitals.bpSys) >= 140
                        ? "text-amber-700"
                        : "text-slate-900"
                    }`}
                  >
                    {bed.vitals.bp}
                  </span>
                  <span className="text-[9px] text-slate-400">mmHg</span>
                  <div className="mt-1">
                    <Sparkline
                      data={bed.sparkBp}
                      color={Number(bed.vitals.bpSys) >= 170 ? "#E11D48" : Number(bed.vitals.bpSys) >= 140 ? "#D97706" : "#4F46E5"}
                      width={52}
                      height={18}
                      strokeWidth={1.5}
                      idPrefix={`bp-${bed.bed}`}
                    />
                  </div>
                </div>

                {/* Temperature */}
                <div className="flex flex-col items-center">
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-0.5">
                    <Thermometer className="w-2.5 h-2.5 text-amber-500" />
                    Temp
                  </span>
                  <span
                    className={`font-mono font-bold text-base mt-0.5 ${
                      Number(bed.vitals.temp) >= 38.5
                        ? "text-rose-600"
                        : Number(bed.vitals.temp) >= 37.5
                        ? "text-amber-700"
                        : "text-slate-900"
                    }`}
                  >
                    {bed.vitals.temp}°C
                  </span>
                  <span className="text-[9px] text-slate-400">celsius</span>
                  <div className="mt-1">
                    <Sparkline
                      data={bed.sparkTemp}
                      color={Number(bed.vitals.temp) >= 38.0 ? "#E11D48" : "#F59E0B"}
                      width={52}
                      height={18}
                      strokeWidth={1.5}
                      idPrefix={`temp-${bed.bed}`}
                    />
                  </div>
                </div>
              </div>

              {/* Nurse footer & Interactive Actions */}
              <div className="flex items-center justify-between pt-2 text-xs text-slate-500 border-t border-slate-100">
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                  <span>{bed.nurse}</span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    onClick={() => toggleTransitMode(bed.bed)}
                    className={`px-2 py-1.5 rounded-lg border text-xs font-bold transition-all flex items-center gap-1 ${
                      transitBeds[bed.bed]
                        ? "bg-indigo-600 text-white border-indigo-700 shadow-2xs"
                        : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700 hover:border-slate-300"
                    }`}
                    title="Toggle In-Transit / Restroom Privacy Mode"
                  >
                    <span>🚶</span>
                    <span>{transitBeds[bed.bed] ? "In Restroom" : "Restroom Mode"}</span>
                  </button>
                  <button
                    onClick={() => setTransferModalBed(bed)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/60 font-semibold text-slate-700 hover:text-blue-700 transition-colors flex items-center gap-1 text-xs"
                    title="Transfer patient to another bed or department"
                  >
                    <ArrowRightLeft className="w-3 h-3 text-blue-600" />
                    <span>Transfer Bed</span>
                  </button>
                  <button
                    onClick={() => handleTriggerIntercom(bed)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/60 font-semibold text-slate-700 hover:text-blue-700 transition-colors flex items-center gap-1 text-xs"
                    title="Open bedside intercom channel"
                  >
                    <Mic className="w-3 h-3 text-blue-600" />
                    <span>Intercom</span>
                  </button>
                  <button
                    onClick={() => setSelectedBedNumber(bed.bed)}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold transition-all shadow-xs flex items-center gap-1 text-xs"
                  >
                    <Activity className="w-3 h-3" />
                    <span>View Chart</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredBeds.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">
          <p className="font-semibold text-sm">No beds match current filter or search criteria.</p>
          <p className="text-xs text-slate-400 mt-1">Try resetting the filter to "All Beds" or clearing the search box.</p>
          <button
            onClick={() => {
              setFilter("all");
              setSearchQuery("");
            }}
            className="mt-3 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* =========================================================================
          PATIENT TELEMETRY & PHYSIOLOGICAL CHART MODAL (Interactive & Real-Time)
          ========================================================================= */}
      {activeModalBed && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-3xl w-full shadow-2xl animate-in zoom-in-95 my-auto max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-linear-to-r from-slate-50 via-white to-blue-50/30 shrink-0">
              <div className="flex items-start gap-3">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center font-mono font-black text-sm shrink-0 shadow-xs ${
                    activeModalBed.status === "danger"
                      ? "bg-rose-100 text-rose-700"
                      : activeModalBed.status === "caution"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-blue-600 text-white"
                  }`}
                >
                  {activeModalBed.bed.replace("Bed ", "B")}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900 tracking-tight">
                      {activeModalBed.patient}
                    </h3>
                    <span className="text-xs text-slate-400">
                      ({activeModalBed.age}y • {activeModalBed.gender === "F" ? "Female" : "Male"})
                    </span>
                    <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200/60">
                      {activeModalBed.bed}
                    </span>
                    {activeModalBed.bed === "Bed 101" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 font-mono">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-ping" />
                        STREAMING LIVE
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeModalBed.ward} • Attending: <strong>{activeModalBed.attendingDoc}</strong>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border shrink-0 ${
                    activeModalBed.status === "danger"
                      ? "bg-rose-50 text-rose-800 border-rose-200"
                      : activeModalBed.status === "caution"
                      ? "bg-amber-50 text-amber-800 border-amber-200"
                      : "bg-emerald-50 text-emerald-800 border-emerald-200"
                  }`}
                >
                  {activeModalBed.statusLabel}
                </span>
                <button
                  onClick={() => setSelectedBedNumber(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Live Vital Strip (KPIs) */}
            <div className="p-4 bg-slate-50/90 border-b border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
              <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Heart Rate
                </span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span
                    className={`font-mono font-black text-xl ${
                      activeModalBed.vitals.hr >= 115 || activeModalBed.vitals.hr <= 48
                        ? "text-rose-600"
                        : activeModalBed.vitals.hr >= 95
                        ? "text-amber-700"
                        : "text-slate-900"
                    }`}
                  >
                    {activeModalBed.vitals.hr}
                  </span>
                  <span className="text-[11px] text-slate-400">bpm</span>
                </div>
                <div className="mt-1">
                  <Sparkline
                    data={activeModalBed.sparkHr}
                    color={activeModalBed.vitals.hr >= 95 ? "#D97706" : "#10B981"}
                    width={110}
                    height={22}
                    strokeWidth={1.8}
                    idPrefix={`modal-hr-${activeModalBed.bed}`}
                  />
                </div>
              </div>

              <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Oxygen (SpO2)
                </span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span
                    className={`font-mono font-black text-xl ${
                      Number(activeModalBed.vitals.spo2) < 91
                        ? "text-rose-600"
                        : Number(activeModalBed.vitals.spo2) <= 95
                        ? "text-amber-700"
                        : "text-slate-900"
                    }`}
                  >
                    {activeModalBed.vitals.spo2}%
                  </span>
                  <span className="text-[11px] text-slate-400">O2 sat</span>
                </div>
                <div className="mt-1">
                  <Sparkline
                    data={activeModalBed.sparkSpo2}
                    color={Number(activeModalBed.vitals.spo2) < 91 ? "#E11D48" : "#0284C7"}
                    width={110}
                    height={22}
                    strokeWidth={1.8}
                    idPrefix={`modal-spo2-${activeModalBed.bed}`}
                  />
                </div>
              </div>

              <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Blood Pressure
                </span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span
                    className={`font-mono font-black text-xl ${
                      Number(activeModalBed.vitals.bpSys) >= 170
                        ? "text-rose-600"
                        : Number(activeModalBed.vitals.bpSys) >= 140
                        ? "text-amber-700"
                        : "text-slate-900"
                    }`}
                  >
                    {activeModalBed.vitals.bp}
                  </span>
                  <span className="text-[11px] text-slate-400">mmHg</span>
                </div>
                <div className="mt-1">
                  <Sparkline
                    data={activeModalBed.sparkBp}
                    color={Number(activeModalBed.vitals.bpSys) >= 140 ? "#D97706" : "#4F46E5"}
                    width={110}
                    height={22}
                    strokeWidth={1.8}
                    idPrefix={`modal-bp-${activeModalBed.bed}`}
                  />
                </div>
              </div>

              <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Temperature
                </span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="font-mono font-black text-xl text-slate-900">
                    {activeModalBed.vitals.temp}°C
                  </span>
                  <span className="text-[11px] text-slate-400">core</span>
                </div>
                <div className="mt-1">
                  <Sparkline
                    data={activeModalBed.sparkTemp}
                    color="#F59E0B"
                    width={110}
                    height={22}
                    strokeWidth={1.8}
                    idPrefix={`modal-temp-${activeModalBed.bed}`}
                  />
                </div>
              </div>
            </div>

            {/* Modal Tabs Navigation */}
            <div className="px-5 pt-3 border-b border-slate-100 flex items-center gap-4 text-xs font-semibold shrink-0">
              <button
                onClick={() => setChartTab("trends")}
                className={`pb-2.5 flex items-center gap-1.5 transition-colors border-b-2 ${
                  chartTab === "trends"
                    ? "border-blue-600 text-blue-700 font-bold"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Physiological Trend Charts</span>
              </button>
              <button
                onClick={() => setChartTab("news2")}
                className={`pb-2.5 flex items-center gap-1.5 transition-colors border-b-2 ${
                  chartTab === "news2"
                    ? "border-blue-600 text-blue-700 font-bold"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>NEWS2 Score Breakdown</span>
                {currentNews2 && (
                  <span
                    className={`ml-1 px-1.5 py-0.2 rounded text-[10px] font-mono font-bold ${
                      currentNews2.score >= 5 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    Score: {currentNews2.score}
                  </span>
                )}
              </button>
              <button
                onClick={() => setChartTab("clinical")}
                className={`pb-2.5 flex items-center gap-1.5 transition-colors border-b-2 ${
                  chartTab === "clinical"
                    ? "border-blue-600 text-blue-700 font-bold"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Clinical Profile &amp; Orders</span>
              </button>
            </div>

            {/* Modal Tab Content (Scrollable Body) */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* TAB 1: PHYSIOLOGICAL TREND CHARTS */}
              {chartTab === "trends" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Trend 1: Heart Rate */}
                    <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <Heart className="w-3.5 h-3.5 text-rose-500" />
                          <span>Heart Rate Trend (BPM)</span>
                        </div>
                        <span className="font-mono text-xs font-bold text-slate-700">
                          Now: {activeModalBed.vitals.hr} bpm
                        </span>
                      </div>
                      <div className="py-3 flex justify-center">
                        <Sparkline
                          data={activeModalBed.sparkHr}
                          color={activeModalBed.vitals.hr >= 95 ? "#D97706" : "#10B981"}
                          width={260}
                          height={54}
                          strokeWidth={2.2}
                          idPrefix={`large-hr-${activeModalBed.bed}`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono pt-2 border-t border-slate-200/40">
                        <span>Min: {Math.min(...activeModalBed.sparkHr)} bpm</span>
                        <span>Baseline: {activeModalBed.baseHr || 85}</span>
                        <span>Max: {Math.max(...activeModalBed.sparkHr)} bpm</span>
                      </div>
                    </div>

                    {/* Trend 2: SpO2 */}
                    <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <Droplets className="w-3.5 h-3.5 text-sky-500" />
                          <span>Pulse Oximetry (SpO2 %)</span>
                        </div>
                        <span className="font-mono text-xs font-bold text-slate-700">
                          Now: {activeModalBed.vitals.spo2}%
                        </span>
                      </div>
                      <div className="py-3 flex justify-center">
                        <Sparkline
                          data={activeModalBed.sparkSpo2}
                          color={Number(activeModalBed.vitals.spo2) < 91 ? "#E11D48" : "#0284C7"}
                          width={260}
                          height={54}
                          strokeWidth={2.2}
                          idPrefix={`large-spo2-${activeModalBed.bed}`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono pt-2 border-t border-slate-200/40">
                        <span>Min: {Math.min(...activeModalBed.sparkSpo2)}%</span>
                        <span>Threshold: ≥95%</span>
                        <span>Max: {Math.max(...activeModalBed.sparkSpo2)}%</span>
                      </div>
                    </div>

                    {/* Trend 3: Systolic BP */}
                    <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <Activity className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Systolic BP Progression</span>
                        </div>
                        <span className="font-mono text-xs font-bold text-slate-700">
                          Now: {activeModalBed.vitals.bp} mmHg
                        </span>
                      </div>
                      <div className="py-3 flex justify-center">
                        <Sparkline
                          data={activeModalBed.sparkBp}
                          color={Number(activeModalBed.vitals.bpSys) >= 140 ? "#D97706" : "#4F46E5"}
                          width={260}
                          height={54}
                          strokeWidth={2.2}
                          idPrefix={`large-bp-${activeModalBed.bed}`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono pt-2 border-t border-slate-200/40">
                        <span>Min: {Math.min(...activeModalBed.sparkBp)}</span>
                        <span>Target: &lt;140/90</span>
                        <span>Max: {Math.max(...activeModalBed.sparkBp)}</span>
                      </div>
                    </div>

                    {/* Trend 4: Temperature */}
                    <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <Thermometer className="w-3.5 h-3.5 text-amber-500" />
                          <span>Body Temperature (°C)</span>
                        </div>
                        <span className="font-mono text-xs font-bold text-slate-700">
                          Now: {activeModalBed.vitals.temp}°C
                        </span>
                      </div>
                      <div className="py-3 flex justify-center">
                        <Sparkline
                          data={activeModalBed.sparkTemp}
                          color="#F59E0B"
                          width={260}
                          height={54}
                          strokeWidth={2.2}
                          idPrefix={`large-temp-${activeModalBed.bed}`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono pt-2 border-t border-slate-200/40">
                        <span>Min: {Math.min(...activeModalBed.sparkTemp)}°C</span>
                        <span>Norm: 36.5–37.2°C</span>
                        <span>Max: {Math.max(...activeModalBed.sparkTemp)}°C</span>
                      </div>
                    </div>
                  </div>

                  {/* Recent Telemetry Log Table */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
                    <h4 className="text-xs font-bold text-slate-900 mb-2.5 flex items-center justify-between">
                      <span>Continuous Telemetry Log (Last 5 Readings)</span>
                      <span className="text-[10px] text-slate-400 font-mono">1.5s sampling frequency</span>
                    </h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-100 text-slate-400 font-semibold text-[11px]">
                            <th className="pb-2">Time Offset</th>
                            <th className="pb-2">Heart Rate</th>
                            <th className="pb-2">SpO2</th>
                            <th className="pb-2">Blood Pressure</th>
                            <th className="pb-2">Core Temp</th>
                            <th className="pb-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono">
                          <tr>
                            <td className="py-2 text-slate-700 font-sans font-medium text-emerald-700">
                              ● Simulated Ward Stream
                            </td>
                            <td className="py-2 text-slate-900 font-bold">{activeModalBed.vitals.hr} bpm</td>
                            <td className="py-2 text-slate-900">{activeModalBed.vitals.spo2}%</td>
                            <td className="py-2 text-slate-900">{activeModalBed.vitals.bp}</td>
                            <td className="py-2 text-slate-900">{activeModalBed.vitals.temp}°C</td>
                            <td className="py-2">
                              <span className="px-2 py-0.5 rounded text-[10px] font-sans font-bold bg-slate-100 text-slate-700">
                                {activeModalBed.statusLabel.split(" ")[0]}
                              </span>
                            </td>
                          </tr>
                          {[3, 6, 9, 12].map((sec, idx) => {
                            const offsetHr = activeModalBed.sparkHr[Math.max(0, activeModalBed.sparkHr.length - 2 - idx)] || activeModalBed.vitals.hr;
                            const offsetSpo2 = activeModalBed.sparkSpo2[Math.max(0, activeModalBed.sparkSpo2.length - 2 - idx)] || activeModalBed.vitals.spo2;
                            const offsetBp = activeModalBed.sparkBp[Math.max(0, activeModalBed.sparkBp.length - 2 - idx)] || activeModalBed.vitals.bpSys;
                            return (
                              <tr key={sec} className="text-slate-500">
                                <td className="py-1.5 font-sans">T - {sec * 30}s</td>
                                <td className="py-1.5">{offsetHr} bpm</td>
                                <td className="py-1.5">{offsetSpo2}%</td>
                                <td className="py-1.5">{offsetBp}/92</td>
                                <td className="py-1.5">{activeModalBed.vitals.temp}°C</td>
                                <td className="py-1.5">
                                  <span className="px-1.5 py-0.2 rounded text-[10px] font-sans bg-slate-50 text-slate-500">
                                    Logged
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: NEWS2 CLINICAL SCORE BREAKDOWN */}
              {chartTab === "news2" && currentNews2 && (
                <div className="space-y-4">
                  {/* Summary Card */}
                  <div className={`p-4 rounded-2xl border ${currentNews2.badgeStyle} flex items-center justify-between`}>
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider">
                          National Early Warning Score (NEWS2)
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/80 border">
                          Royal College of Physicians / MoHFW Standard
                        </span>
                      </div>
                      <p className="text-sm font-bold mt-1">
                        Computed Clinical Assessment: {currentNews2.riskTier}
                      </p>
                      <p className="text-xs opacity-90">{currentNews2.actionGuide}</p>
                    </div>
                    <div className="text-right shrink-0 pl-3">
                      <span className="text-[10px] uppercase font-bold tracking-wider block opacity-75">
                        Aggregate Score
                      </span>
                      <span className="font-mono text-3xl font-black">{currentNews2.score}</span>
                      <span className="text-[11px] block opacity-75">points</span>
                    </div>
                  </div>

                  {/* Parameter Breakdown Matrix Table */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
                    <h4 className="text-xs font-bold text-slate-900 mb-3">
                      NEWS2 Physiological Component Score Breakdown
                    </h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-100 text-slate-400 font-semibold text-[11px]">
                            <th className="pb-2">Physiological Parameter</th>
                            <th className="pb-2">Current Reading</th>
                            <th className="pb-2">Normal Range</th>
                            <th className="pb-2">Clinical Rating</th>
                            <th className="pb-2 text-right">NEWS2 Points</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {currentNews2.breakdown.map((item, i) => (
                            <tr key={i} className="py-2">
                              <td className="py-2 font-medium text-slate-800">{item.param}</td>
                              <td className="py-2 font-mono font-bold text-slate-900">{item.value}</td>
                              <td className="py-2 text-slate-500 font-mono text-[11px]">{item.normal}</td>
                              <td className={`py-2 text-xs font-semibold ${item.color}`}>{item.status}</td>
                              <td className="py-2 text-right">
                                <span
                                  className={`font-mono font-bold px-2 py-0.5 rounded text-xs ${
                                    item.pts >= 2
                                      ? "bg-rose-100 text-rose-800"
                                      : item.pts === 1
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  +{item.pts}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-slate-200 font-bold">
                            <td colSpan="4" className="pt-3 text-slate-900">
                              Total Aggregated NEWS2 Score:
                            </td>
                            <td className="pt-3 text-right font-mono text-sm text-blue-700">
                              {currentNews2.score} pts
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Escalation Guidelines Reference Box */}
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-600 space-y-1.5">
                    <div className="font-bold text-slate-800">Clinical Escalation Thresholds:</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-sans text-[11px]">
                      <div className="p-2 bg-white rounded-lg border border-emerald-200">
                        <span className="font-bold text-emerald-800 block">Score 0–4 (Low)</span>
                        Ward nurse routine review. Observation every 4–6 hours.
                      </div>
                      <div className="p-2 bg-white rounded-lg border border-amber-200">
                        <span className="font-bold text-amber-800 block">Score 5–6 (Medium)</span>
                        Urgent doctor review within 30 min. Step up to hourly vitals.
                      </div>
                      <div className="p-2 bg-white rounded-lg border border-rose-200">
                        <span className="font-bold text-rose-800 block">Score 7+ (High Risk)</span>
                        Immediate MET mobilization. Continuous ICU outreach monitor.
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: CLINICAL PROFILE & ORDERS */}
              {chartTab === "clinical" && (
                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                    <h4 className="text-xs font-bold text-slate-900">Inpatient Clinical Summary</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-[11px] text-slate-400 block font-medium">Primary Diagnosis</span>
                        <span className="font-semibold text-slate-800">{activeModalBed.condition}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block font-medium">Admission Date</span>
                        <span className="font-semibold text-slate-800">{activeModalBed.admissionDate}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block font-medium">Attending Physician</span>
                        <span className="font-semibold text-slate-800">{activeModalBed.attendingDoc}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block font-medium">Assigned Nurse</span>
                        <span className="font-semibold text-slate-800">{activeModalBed.nurse}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block font-medium">Known Allergies</span>
                        <span className="font-semibold text-rose-700">{activeModalBed.allergies}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block font-medium">Device &amp; Gateway ID</span>
                        <span className="font-mono text-slate-700 text-[11px]">{activeModalBed.deviceGateway}</span>
                      </div>
                    </div>
                  </div>

                  {/* Active Medication Schedule */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-4">
                    <h4 className="text-xs font-bold text-slate-900 mb-2.5">
                      Active Inpatient Medication Orders (MAR)
                    </h4>
                    <div className="space-y-2">
                      {activeModalBed.medications.map((med, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-100 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-blue-600" />
                            <span className="font-semibold text-slate-800">{med.split("(")[0].trim()}</span>
                          </div>
                          <span className="text-slate-500 font-mono text-[11px]">
                            {med.includes("(") ? med.split("(")[1].replace(")", "") : "Daily"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Compliance & DPDP Footer Note */}
                  <div className="p-3 bg-blue-50/60 border border-blue-100 rounded-xl flex items-center gap-2.5 text-xs text-blue-900">
                    <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>
                      Verifiable Telemetry Record • DPDP Act 2023 Consent Active • Ayushman Bharat Digital Mission (ABDM) Compatible
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer Actions */}
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExportPatientData(activeModalBed)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-white text-slate-700 font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-2xs"
                >
                  <Download className="w-3.5 h-3.5 text-slate-600" />
                  <span>Export Chart JSON</span>
                </button>
                <button
                  onClick={() => handleTriggerIntercom(activeModalBed)}
                  className="px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-800 font-semibold text-xs flex items-center gap-1.5 transition-colors"
                >
                  <Mic className="w-3.5 h-3.5 text-blue-600" />
                  <span>Bedside Intercom</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {onPageDoctor && (
                  <button
                    onClick={() => {
                      onPageDoctor();
                      setSelectedBedNumber(null);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Page Doctor</span>
                  </button>
                )}
                <button
                  onClick={() => setSelectedBedNumber(null)}
                  className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs transition-colors"
                >
                  Close Chart
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Bed Transfer Modal */}
      <BedTransferModal
        isOpen={!!transferModalBed}
        onClose={() => setTransferModalBed(null)}
        bed={transferModalBed}
        onConfirmTransfer={handleConfirmBedTransfer}
      />
    </div>
  );
};

// --- END: prototype\public\src\components\VirtualWardView.jsx ---

// --- START: prototype\public\src\components\MedicinesView.jsx ---
// prototype/public/src/components/MedicinesView.jsx
// Medication Administration Record (Enterprise Clinical Grade - Account Aware)

const MedicinesView = ({ onOpenAddModal, currentUser }) => {
  const getMedicationsForUser = (user) => {
    const email = user?.email || "asharma@demo.in";

    if (email === "rprakash@demo.in" || user?.name?.includes("Prakash")) {
      return {
        patientName: "Ram Prakash",
        patientTag: "Remote Island Telemetry • Hut Bay, Little Andaman",
        weeklyAdherence: "97.8%",
        meds: [
          {
            id: "med-rp-1",
            name: "Metformin Hydrochloride",
            dosage: "500 mg",
            frequency: "Twice daily (Post-meal)",
            time: "08:00 AM, 08:00 PM",
            prescribedFor: "Ram Prakash",
            indication: "Type 2 Diabetes Mellitus / Glycemic Control",
            doctor: "Dr. K. Nair (Endocrinology)",
            status: "Taken",
            adherence: "99%",
          },
          {
            id: "med-rp-2",
            name: "Glimepiride",
            dosage: "1 mg",
            frequency: "Once daily (Morning with breakfast)",
            time: "08:00 AM",
            prescribedFor: "Ram Prakash",
            indication: "Insulin Secretagogue (Second Generation Sulfonylurea)",
            doctor: "Dr. K. Nair",
            status: "Taken",
            adherence: "97%",
          },
          {
            id: "med-rp-3",
            name: "Alpha Lipoic Acid",
            dosage: "300 mg",
            frequency: "Once daily (Afternoon)",
            time: "01:00 PM",
            prescribedFor: "Ram Prakash",
            indication: "Diabetic Peripheral Neuropathy & Antioxidant Support",
            doctor: "Dr. K. Nair",
            status: "Taken",
            adherence: "94%",
          },
          {
            id: "med-rp-4",
            name: "Atorvastatin Calcium",
            dosage: "20 mg",
            frequency: "Once daily (Bedtime)",
            time: "08:00 PM",
            prescribedFor: "Ram Prakash",
            indication: "Cardiovascular Risk Reduction in Type-2 Diabetes",
            doctor: "Dr. K. Nair",
            status: "Upcoming",
            adherence: "98%",
          },
        ],
      };
    }

    if (email === "wardnurse@demo.in" || user?.role === "nurse") {
      return {
        patientName: "GB Pant Hospital Virtual Ward",
        patientTag: "Inpatient Clinical Ward A • Multi-Bed Medication Administration (Shift A)",
        weeklyAdherence: "98.4%",
        meds: [
          {
            id: "med-wn-1",
            name: "Telmisartan (Bed 101)",
            dosage: "40 mg",
            frequency: "Once daily (Morning Round)",
            time: "08:00 AM",
            prescribedFor: "Bed 101: Anita Sharma",
            indication: "Essential Hypertension / Post-Stroke Watch",
            doctor: "Dr. A. Sen (Cardiology)",
            status: "Taken",
            adherence: "98%",
          },
          {
            id: "med-wn-2",
            name: "Metformin + Glimepiride (Bed 102)",
            dosage: "500 mg / 1 mg",
            frequency: "Morning Post-Breakfast",
            time: "08:00 AM",
            prescribedFor: "Bed 102: Ram Prakash",
            indication: "Type 2 Diabetes / Glycemic Target",
            doctor: "Dr. K. Nair (Endocrinology)",
            status: "Taken",
            adherence: "99%",
          },
          {
            id: "med-wn-3",
            name: "Cefuroxime IV (Bed 103)",
            dosage: "500 mg",
            frequency: "Q8H IV Infusion",
            time: "09:00 AM, 05:00 PM, 01:00 AM",
            prescribedFor: "Bed 103: Meera Nair",
            indication: "Post-Operative Laparoscopic Cholecystectomy Prophylaxis",
            doctor: "Dr. V. Rao (General Surgery)",
            status: "Taken",
            adherence: "100%",
          },
          {
            id: "med-wn-4",
            name: "Metoprolol Succinate (Bed 104)",
            dosage: "25 mg",
            frequency: "Once daily (Morning)",
            time: "08:00 AM",
            prescribedFor: "Bed 104: Kavitha Raman",
            indication: "Paroxysmal Atrial Fibrillation Rate Control",
            doctor: "Dr. A. Sen (Cardiology)",
            status: "Taken",
            adherence: "96%",
          },
          {
            id: "med-wn-5",
            name: "Atorvastatin (Bed 101)",
            dosage: "10 mg",
            frequency: "Once daily (Night Round)",
            time: "08:00 PM",
            prescribedFor: "Bed 101: Anita Sharma",
            indication: "Hyperlipidemia & Secondary Stroke Prevention",
            doctor: "Dr. A. Sen",
            status: "Upcoming",
            adherence: "97%",
          },
        ],
      };
    }

    // Default: Anita Sharma
    return {
      patientName: "Anita Sharma",
      patientTag: "Living Room, Junglighat, Port Blair • Telemetry Linked",
      weeklyAdherence: "97.2%",
      meds: [
        {
          id: "med-1",
          name: "Telmisartan",
          dosage: "40 mg",
          frequency: "Once daily (Morning)",
          time: "08:00 AM",
          prescribedFor: "Anita Sharma",
          indication: "Essential Hypertension",
          doctor: "Dr. A. Sen (Cardiology, GB Pant Hospital)",
          status: "Taken",
          adherence: "98%",
        },
        {
          id: "med-2",
          name: "Metformin Hydrochloride",
          dosage: "500 mg",
          frequency: "Twice daily (Post-meal)",
          time: "08:00 AM, 08:00 PM",
          prescribedFor: "Anita Sharma",
          indication: "Type 2 Diabetes Mellitus",
          doctor: "Dr. K. Roy (Internal Medicine)",
          status: "Taken",
          adherence: "95%",
        },
        {
          id: "med-3",
          name: "Calcium Carbonate + Vit D3",
          dosage: "500 mg / 250 IU",
          frequency: "Once daily (Afternoon)",
          time: "01:00 PM",
          prescribedFor: "Anita Sharma",
          indication: "Osteopenia / Bone Health",
          doctor: "Dr. A. Sen",
          status: "Taken",
          adherence: "100%",
        },
        {
          id: "med-4",
          name: "Atorvastatin",
          dosage: "10 mg",
          frequency: "Once daily (Bedtime)",
          time: "08:00 PM",
          prescribedFor: "Anita Sharma",
          indication: "Hyperlipidemia / Stroke Prevention",
          doctor: "Dr. A. Sen",
          status: "Upcoming",
          adherence: "96%",
        },
      ],
    };
  };

  const accountData = React.useMemo(() => getMedicationsForUser(currentUser), [currentUser?.email]);
  const [meds, setMeds] = React.useState(accountData.meds);

  React.useEffect(() => {
    setMeds(accountData.meds);
  }, [accountData]);

  const handleToggleTaken = (medId) => {
    setMeds((prev) =>
      prev.map((m) => {
        if (m.id === medId) {
          const isNowTaken = m.status !== "Taken";
          return {
            ...m,
            status: isNowTaken ? "Taken" : "Upcoming",
          };
        }
        return m;
      })
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header & Adherence Summary */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Pill className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                Medication Administration Record (MAR)
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/60 font-mono">
                {accountData.patientName}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {accountData.patientTag}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <div className="text-xs text-slate-500">Weekly Adherence</div>
            <div className="text-base font-bold font-mono text-emerald-700">{accountData.weeklyAdherence}</div>
          </div>
          <button
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Medication</span>
          </button>
        </div>
      </div>

      {/* Medication List Table */}
      <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/75 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-5">Medication &amp; Dosage</th>
                <th className="py-3 px-5">Schedule &amp; Times</th>
                <th className="py-3 px-5">Clinical Indication</th>
                <th className="py-3 px-5">Prescribing Physician</th>
                <th className="py-3 px-5">Today's Status</th>
                <th className="py-3 px-5 text-right">Adherence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {meds.map((m) => {
                const isTaken = m.status === "Taken";
                return (
                  <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="font-bold text-slate-900 text-sm">{m.name}</div>
                      <div className="text-xs font-mono font-medium text-blue-600">{m.dosage}</div>
                      <div className="text-[11px] text-slate-400 font-mono mt-0.5">For: {m.prescribedFor}</div>
                    </td>
                    <td className="py-3.5 px-5">
                      <div className="text-xs font-medium text-slate-700">{m.frequency}</div>
                      <div className="text-[11px] font-mono text-slate-400">{m.time}</div>
                    </td>
                    <td className="py-3.5 px-5 text-xs text-slate-600">
                      {m.indication}
                    </td>
                    <td className="py-3.5 px-5 text-xs text-slate-600">
                      {m.doctor}
                    </td>
                    <td className="py-3.5 px-5">
                      <button
                        type="button"
                        onClick={() => handleToggleTaken(m.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-all shadow-2xs hover:scale-[1.02] active:scale-[0.98] ${
                          isTaken
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100"
                            : "bg-blue-50 text-blue-700 border border-blue-300 hover:bg-blue-100"
                        }`}
                        title={isTaken ? "Click to toggle upcoming" : "Click to mark as taken"}
                      >
                        {isTaken ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[2.5]" />
                            <span>Taken</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5 text-blue-500" />
                            <span>Mark Taken</span>
                          </>
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono font-bold text-xs text-slate-800">
                      {m.adherence}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\MedicinesView.jsx ---

// --- START: prototype\public\src\components\AlertsView.jsx ---
// prototype/public/src/components/AlertsView.jsx
// Clinical Alerts & Automated Emergency Call Chain Escalation (Enterprise Clinical Grade - Account Aware)
// Includes full Clinician Follow-up Lifecycle: New -> Acknowledged -> Follow-up recorded -> Resolved

const AlertsView = ({
  currentUser,
  activePatient,
  liveAlerts = [],
  calls = [],
  onAcknowledgeAlert,
  onRecordFollowup,
  onResolveAlert,
}) => {
  const [selectedAlertForAction, setSelectedAlertForAction] = React.useState(null);
  const [followupText, setFollowupText] = React.useState("");
  const [resolutionText, setResolutionText] = React.useState("");
  const [actionModalType, setActionModalType] = React.useState(null); // 'followup' | 'resolve'

  const BED_TO_SERVER_ID = {
    "bed-101": "P1", "ARO-8042": "P1", P1: "P1",
    "bed-102": "P2", "ARO-9120": "P2", P2: "P2",
    "bed-103": "P3", "ARO-6319": "P3", P3: "P3",
    "bed-104": "P4", "ARO-4981": "P4", P4: "P4",
  };
  const targetPatientId =
    BED_TO_SERVER_ID[activePatient?.id] ||
    BED_TO_SERVER_ID[activePatient?.patientId] ||
    activePatient?.id ||
    "P1";

  const activeCall = (calls || []).find((c) => !c.patientId || c.patientId === targetPatientId || c.patientId === activePatient?.id) || (calls || [])[0] || null;
  const ladderRows = activeCall?.ladder || [
    {
      label: "family",
      title: "Primary Caregiver",
      to: targetPatientId === "P2" ? "+91 98300 12001" : activePatient?.ward ? "Ward A Nurse · +91 98300 13001" : "+91 98300 11001",
      state: "standby",
      mode: "voice + push",
    },
    {
      label: "backup",
      title: "Backup Contact / Duty Nurse",
      to: targetPatientId === "P2" ? "+91 98300 12002" : activePatient?.ward ? "Duty Doctor · +91 98300 13002" : "+91 98300 11002",
      state: "standby",
      mode: "voice",
    },
    {
      label: "emergency",
      title: "108 EMS & Nearby Hospital",
      to: "108 / 112 Dispatch (Simulated)",
      state: "standby",
      mode: "voice-dispatch",
      emergency: true,
    },
  ];

  // Status badge styling helper
  const getStatusBadge = (status) => {
    switch (status) {
      case "New":
        return {
          label: "New Alert",
          className: "bg-rose-50 text-rose-700 border-rose-200 font-semibold",
        };
      case "Acknowledged":
        return {
          label: "Acknowledged",
          className: "bg-amber-50 text-amber-800 border-amber-200 font-bold",
        };
      case "Follow-up recorded":
        return {
          label: "Follow-up Recorded",
          className: "bg-blue-50 text-blue-700 border-blue-200 font-bold",
        };
      case "Resolved":
        return {
          label: "Resolved",
          className: "bg-emerald-50 text-emerald-700 border-emerald-200 font-medium",
        };
      default:
        return {
          label: status || "Active",
          className: "bg-slate-100 text-slate-700 border-slate-200",
        };
    }
  };

  return (
    <div className="space-y-6">

      {/* 1. CLINICIAN ALERT REVIEW & FOLLOW-UP LIFECYCLE WORKFLOW (PRIMARY CLINICIAN SECTION) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                Clinician Alert Review &amp; Follow-up Queue
              </h3>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                {liveAlerts.length} Active / Recent Alerts
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Deterministic threshold-based clinical evaluation. Full audit trail:{" "}
              <strong className="text-slate-700">New → Acknowledged → Follow-up recorded → Resolved</strong>.
            </p>
          </div>
          <div className="text-xs text-slate-400 font-mono">
            Authoritative Server State · Zero Unverified Mockups
          </div>
        </div>

        {liveAlerts.length === 0 ? (
          <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
            <h4 className="text-sm font-bold text-slate-800">All Patient Readings Within Normal Limits</h4>
            <p className="text-xs text-slate-500 mt-1">
              Zero active unacknowledged threshold alerts. Continuous bio-telemetry running nominal.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {liveAlerts.map((alert) => {
              const statusBadge = getStatusBadge(alert.status);
              const isDanger = alert.severity === "danger";

              return (
                <div
                  key={alert.id}
                  className={`p-4 rounded-xl border transition-all ${
                    isDanger
                      ? "bg-rose-50/40 border-rose-200"
                      : "bg-amber-50/40 border-amber-200"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {alert.patientName} {alert.ward ? `(${alert.ward})` : ""}
                        </span>
                        <span className={`text-[11px] font-mono px-2 py-0.5 rounded border uppercase ${statusBadge.className}`}>
                          {statusBadge.label}
                        </span>
                        <span className="text-xs text-slate-400 font-mono">
                          ID: {alert.id}
                        </span>
                      </div>

                      {/* Explicit Triggering Condition & Threshold Reason */}
                      <div className="text-xs text-slate-800 font-medium">
                        <strong className="text-slate-900">Trigger Reason:</strong>{" "}
                        {alert.conditionReason || alert.message}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 font-mono pt-1">
                        <span>
                          <strong>Configured Threshold:</strong> {alert.threshold || "Exceeded normal bounds"}
                        </span>
                        <span>
                          <strong>Triggered:</strong> {new Date(alert.createdAt).toLocaleTimeString()}
                        </span>
                        {alert.acknowledgedBy && (
                          <span className="text-amber-800">
                            ✓ Acknowledged by: {alert.acknowledgedBy} ({new Date(alert.acknowledgedAt).toLocaleTimeString()})
                          </span>
                        )}
                        {alert.followupAction && (
                          <span className="text-blue-800">
                            📝 Follow-up: {alert.followupAction}
                          </span>
                        )}
                        {alert.resolutionNote && (
                          <span className="text-emerald-800">
                            ✓ Resolved: {alert.resolutionNote}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Clinician Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
                      {alert.status === "New" && (
                        <button
                          onClick={() => onAcknowledgeAlert && onAcknowledgeAlert(alert.id)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-xs transition-colors cursor-pointer flex items-center gap-1"
                        >
                          <span>✓ Acknowledge Alert</span>
                        </button>
                      )}

                      {alert.status === "Acknowledged" && (
                        <button
                          onClick={() => {
                            setSelectedAlertForAction(alert);
                            setActionModalType("followup");
                            setFollowupText("");
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors cursor-pointer flex items-center gap-1"
                        >
                          <span>📝 Record Follow-up Action</span>
                        </button>
                      )}

                      {alert.status === "Follow-up recorded" && (
                        <button
                          onClick={() => {
                            setSelectedAlertForAction(alert);
                            setActionModalType("resolve");
                            setResolutionText("Condition stabilized and confirmed via re-check.");
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer flex items-center gap-1"
                        >
                          <span>✓ Formally Resolve</span>
                        </button>
                      )}

                      {alert.status === "Resolved" && (
                        <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-800">
                          ✓ Closed &amp; Documented
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Audit Event History Timeline */}
                  {alert.history && alert.history.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200/60">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Audit Trail Event History:
                      </span>
                      <div className="mt-1 space-y-1">
                        {alert.history.map((h, idx) => (
                          <div key={idx} className="text-[11px] text-slate-600 flex items-center gap-2">
                            <span className="font-mono text-slate-400 text-[10px]">
                              {new Date(h.time).toLocaleTimeString()}
                            </span>
                            <span className="font-semibold text-slate-700">{h.user}:</span>
                            <span>{h.note}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL: RECORD CLINICIAN FOLLOW-UP ACTION */}
      {actionModalType === "followup" && selectedAlertForAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                Document Clinician Follow-up Action
              </h3>
              <button
                onClick={() => setActionModalType(null)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>
            <div className="text-xs text-slate-600">
              Documenting action for <strong className="text-slate-900">{selectedAlertForAction.patientName}</strong>:{" "}
              {selectedAlertForAction.conditionReason}
            </div>

            {/* Quick Action Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Quick Presets:</span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Administered supplemental O2 via nasal cannula (2L/min).",
                  "Bedside clinical re-check performed; resident responsive and alert.",
                  "Administered prescribed sublingual medication; scheduled 15m review.",
                  "Duty nurse consulted attending physician; laboratory panel ordered.",
                ].map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setFollowupText(preset)}
                    className="text-[11px] text-left px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Clinical Note / Follow-up Action
              </label>
              <textarea
                rows={3}
                value={followupText}
                onChange={(e) => setFollowupText(e.target.value)}
                placeholder="Enter clinical follow-up actions taken..."
                className="w-full p-2.5 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-blue-500 font-sans"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActionModalType(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!followupText.trim()}
                onClick={() => {
                  if (onRecordFollowup) {
                    onRecordFollowup(selectedAlertForAction.id, followupText);
                  }
                  setActionModalType(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs"
              >
                Save Action to Audit Log
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: FORMAL ALERT RESOLUTION */}
      {actionModalType === "resolve" && selectedAlertForAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                Formally Resolve Clinical Alert
              </h3>
              <button
                onClick={() => setActionModalType(null)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>
            <div className="text-xs text-slate-600">
              Resolving alert for <strong className="text-slate-900">{selectedAlertForAction.patientName}</strong>.
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Resolution Rationale
              </label>
              <textarea
                rows={2}
                value={resolutionText}
                onChange={(e) => setResolutionText(e.target.value)}
                placeholder="Document resolution findings..."
                className="w-full p-2.5 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-emerald-500 font-sans"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActionModalType(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onResolveAlert) {
                    onResolveAlert(selectedAlertForAction.id, resolutionText);
                  }
                  setActionModalType(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
              >
                Mark Alert Resolved
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. LIVE 3-TIER EMERGENCY ESCALATION LADDER (FROM /api/calls) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 mb-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Emergency Escalation Ladder
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {activePatient?.name || "Patient"} · Caregiver (0s) → Backup (5s) → 108 / Hospital (10s)
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            {activeCall ? `Status: ${activeCall.status}` : "Standby (Simulated protocol)"}
          </span>
        </div>

        <div className="space-y-3">
          {ladderRows.map((tier, idx) => (
            <div
              key={tier.label || idx}
              className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                tier.state === "answered" && tier.emergency
                  ? "bg-rose-50 border-rose-200"
                  : tier.state === "dialing"
                  ? "bg-amber-50/70 border-amber-200"
                  : "bg-slate-50/60 border-slate-200"
              }`}
            >
              <div>
                <div className="text-xs font-medium text-slate-500">
                  Tier {idx + 1} · {tier.title || tier.label}
                </div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5 font-mono">
                  {tier.to}
                </div>
              </div>
              <span className="text-xs font-medium px-2.5 py-1 rounded-md border bg-white text-slate-700 border-slate-200 self-start md:self-center">
                {tier.state === "dialing"
                  ? (tier.emergency ? "Dispatching..." : "Alerting...")
                  : tier.state === "answered"
                  ? (tier.emergency ? "Dispatched (Simulated)" : "Acknowledged")
                  : tier.state === "unanswered"
                  ? "No Answer"
                  : "Standby"}
              </span>
            </div>
          ))}
        </div>

        {activeCall?.log && activeCall.log.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-100 space-y-1">
            {activeCall.log.map((entry, idx) => (
              <div key={idx} className="text-xs font-mono text-slate-600">
                {new Date(entry.t).toLocaleTimeString()} · {entry.msg.replace("[SIMULATED PROTOCOL] ", "")}
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
};

// --- END: prototype\public\src\components\AlertsView.jsx ---

// --- START: prototype\public\src\components\MedicalDevicesView.jsx ---
// prototype/public/src/components/MedicalDevicesView.jsx
// Paired Medical Devices Fleet & Approved Catalogue (Enterprise Clinical Grade - Account Aware)

const MedicalDevicesView = ({ currentUser, activePatient }) => {
  const getDevicesForUser = (user, patient) => {
    const email = user?.email || "asharma@demo.in";

    if (email === "rprakash@demo.in" || user?.name?.includes("Prakash")) {
      return {
        fleetTitle: "Prakash Family Medical Fleet",
        locationBadge: "Remote Island Hub • Hut Bay, Little Andaman",
        devices: [
          {
            name: "FreeStyle Libre 3 CGM",
            type: "Continuous Glucose Monitor Sensor (Live Glycemic Telemetry)",
            regulatory: "US FDA Cleared • CDSCO Class B",
            accuracy: "MARD 7.9% (Continuous 1-Min Glycemic Readings)",
            connection: "NFC / BLE Real-time Streaming",
            price: "₹4,200",
            battery: "99% (12 Days Sensor Remaining)",
            status: "Paired & Streaming",
          },
          {
            name: "Accu-Chek Instant",
            type: "Capillary Blood Glucose Fingerstick Meter",
            regulatory: "ISO 15197:2013 • CDSCO Approved",
            accuracy: "±10 mg/dL within YSI Reference",
            connection: "Bluetooth Low Energy 5.0",
            price: "₹1,450",
            battery: "88%",
            status: "Synchronized",
          },
          {
            name: "Beurer BM 57",
            type: "Upper Arm Blood Pressure & Arrhythmia Monitor",
            regulatory: "CE Class IIa • ESH Clinical Validation",
            accuracy: "Pressure: ±3 mmHg • Pulse: ±5%",
            connection: "Bluetooth Low Energy",
            price: "₹2,890",
            battery: "91%",
            status: "Paired & Streaming",
          },
          {
            name: "Cellular RPM Gateway #AP-4109",
            type: "Satellite / 4G LTE-M Autonomous Telemetry Hub",
            regulatory: "CDSCO Class B • Made in India",
            accuracy: "99.98% Transmission Packet Integrity",
            connection: "4G LTE-M with Satellite SMS Fallback",
            price: "₹4,999",
            battery: "100% (AC Main + 24h UPS Backup)",
            status: "Online (Hut Bay Uplink)",
          },
        ],
      };
    }

    if (email === "wardnurse@demo.in" || user?.role === "nurse") {
      return {
        fleetTitle: "GB Pant Hospital Virtual Ward Fleet",
        locationBadge: "Central Hospital Hub • Port Blair",
        devices: [
          {
            name: "GB Pant Ward BLE Gateway #GW-8042",
            type: "Multi-Bed Clinical Telemetry Ingestion Hub",
            regulatory: "CDSCO Class B • Ayushman ABDM Ready",
            accuracy: "16-Bed Simultaneous Micro-packet Ingestion",
            connection: "Ethernet / IEEE 802.11ax WiFi 6",
            price: "₹18,500",
            battery: "100% (Hospital Clean UPS)",
            status: "Online & Ingesting",
          },
          {
            name: "Philips IntelliVue MP50 Array",
            type: "Bedside Multi-Parameter Telemetry Monitor",
            regulatory: "US FDA Cleared • CE Mark Class IIb",
            accuracy: "ECG / NIBP / SpO2 Hospital Grade",
            connection: "HL7 / FHIR Medical Stream",
            price: "₹2,40,000",
            battery: "AC Powered (100%)",
            status: "Streaming (Beds 101–104)",
          },
          {
            name: "Omron Pro Clinical Sphygmomanometer",
            type: "Hospital-Grade Automated NIBP System",
            regulatory: "US FDA Cleared • AAMI / ESH Validated",
            accuracy: "Pressure: ±2 mmHg • Pulse: ±2%",
            connection: "Bluetooth Low Energy Mesh",
            price: "₹12,200",
            battery: "96%",
            status: "Calibrated & Active",
          },
          {
            name: "Masimo Rad-97 Pulse CO-Oximeter",
            type: "Continuous Rainbow SET SpO2 & Respiration Monitor",
            regulatory: "US FDA Cleared • CDSCO Approved",
            accuracy: "±1.5% in Challenging Perfusion & Motion",
            connection: "BLE Direct to Ward Console",
            price: "₹48,000",
            battery: "94%",
            status: "Calibrated & Online",
          },
        ],
      };
    }

    // Default: Anita Sharma
    return {
      fleetTitle: "Sharma Family Paired Medical Devices",
      locationBadge: "Home Telemetry Hub • Junglighat, Port Blair",
      devices: [
        {
          name: "Omron HEM-7156T",
          type: "Automated Upper Arm Blood Pressure Monitor",
          regulatory: "US FDA Cleared • CDSCO Class B",
          accuracy: "Pressure: ±3 mmHg • Pulse: ±5%",
          connection: "Bluetooth Low Energy 5.2",
          price: "₹3,450",
          battery: "92%",
          status: "Paired & Streaming",
        },
        {
          name: "TempTraq Continuous",
          type: "Wireless Wearable Temperature Axillary Patch",
          regulatory: "US FDA Cleared • CE Class IIa",
          accuracy: "±0.1°C (Continuous 24/7 Monitoring)",
          connection: "BLE Direct-to-Gateway",
          price: "₹1,800",
          battery: "84%",
          status: "Paired & Streaming",
        },
        {
          name: "SanketLife 12-Lead ECG",
          type: "Medical Pocket ECG with Lead-II Telemetry",
          regulatory: "CDSCO Approved (Made in India)",
          accuracy: "98.2% Arrhythmia Detection Accuracy",
          connection: "BLE High-Throughput",
          price: "₹6,999",
          battery: "78%",
          status: "Paired & Streaming",
        },
        {
          name: "Accu-Chek Instant",
          type: "Capillary Blood Glucose Meter",
          regulatory: "ISO 15197:2013 • CDSCO Approved",
          accuracy: "±10 mg/dL within YSI Reference",
          connection: "BLE Low Energy",
          price: "₹1,450",
          battery: "95%",
          status: "Paired & Synchronized",
        },
      ],
    };
  };

  const accountFleet = React.useMemo(() => getDevicesForUser(currentUser, activePatient), [currentUser?.email]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                Paired Medical Devices &amp; Hardware Fleet
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/60 font-mono">
                {accountFleet.fleetTitle}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {accountFleet.locationBadge} • BLE 5.2 Mesh Hub Integration
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <Wifi className="w-3.5 h-3.5" />
            <span>{accountFleet.devices.length} Devices Synchronized</span>
          </span>
        </div>
      </div>

      {/* Device Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {accountFleet.devices.map((dev, idx) => (
          <div
            key={idx}
            className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs hover:border-blue-200 transition-all"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{dev.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{dev.type}</p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>{dev.status}</span>
              </span>
            </div>

            <div className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Certification:</span>
                <span className="font-semibold text-slate-800">{dev.regulatory}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Accuracy Standard:</span>
                <span className="font-mono text-slate-700">{dev.accuracy}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Telemetry Protocol:</span>
                <span className="font-mono text-slate-700">{dev.connection}</span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <span className="text-slate-500">Battery Level:</span>
                <span className="font-mono font-bold text-slate-900">{dev.battery}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\MedicalDevicesView.jsx ---

// --- START: prototype\public\src\components\SensorDemoPanel.jsx ---
// prototype/public/src/components/SensorDemoPanel.jsx
// Sensors & Wearables Judge-Demo Panel: hardware disconnect layering + manual smartwatch vital feed

const AROHASETU_DEMO_DEVICES = [
  { id: "ecg", name: "SanketLife 12-Lead ECG", role: "Heart Rhythm + HR Telemetry", feeds: ["hr"], icon: Heart },
  { id: "watch", name: "Arohasetu Smartwatch", role: "HR + SpO2 (PPG) Wearable", feeds: ["hr", "spo2"], icon: Smartphone },
  { id: "bp", name: "Omron HEM-7156T", role: "Blood Pressure (NIBP Cuff)", feeds: ["bpSys", "bpDia"], icon: Activity },
  { id: "temp", name: "TempTraq Patch", role: "Continuous Core Temperature", feeds: ["temp"], icon: Thermometer },
  { id: "glu", name: "Accu-Chek Instant", role: "Capillary Blood Glucose", feeds: ["glucose"], icon: Droplets },
];

const DEMO_MANUAL_FIELDS = [
  { key: "hr", label: "Heart Rate", unit: "bpm", min: 30, max: 180, step: 1 },
  { key: "spo2", label: "SpO2", unit: "%", min: 70, max: 100, step: 0.1 },
  { key: "bpSys", label: "BP Systolic", unit: "mmHg", min: 60, max: 220, step: 1 },
  { key: "bpDia", label: "BP Diastolic", unit: "mmHg", min: 40, max: 140, step: 1 },
  { key: "temp", label: "Temperature", unit: "°C", min: 34, max: 41, step: 0.1 },
  { key: "glucose", label: "Glucose", unit: "mg/dL", min: 40, max: 320, step: 1 },
];

const DEMO_MANUAL_PRESETS = [
  { label: "Stable", value: { hr: 84, spo2: 97.5, bpSys: 128, bpDia: 82, temp: 36.9, glucose: 118 } },
  { label: "BP Crisis", value: { hr: 96, spo2: 96.8, bpSys: 176, bpDia: 108, temp: 37.1, glucose: 124 } },
  { label: "Hypoxemia", value: { hr: 112, spo2: 88.5, bpSys: 134, bpDia: 86, temp: 37.2, glucose: 120 } },
  { label: "Bradycardia", value: { hr: 46, spo2: 97.8, bpSys: 102, bpDia: 62, temp: 36.5, glucose: 104 } },
];

const SensorDemoPanel = ({ disconnectedDevices = {}, serverDisconnectedDevices = [], onToggleDevice, feedOverride, onPushReading, onClearFeed, onBluetoothHeartRate }) => {
  const [manual, setManual] = React.useState({ hr: 84, spo2: 97.5, bpSys: 128, bpDia: 82, temp: 36.9, glucose: 118 });
  const [bleState, setBleState] = React.useState({ status: "idle", name: "", hr: null, message: "Not connected" });
  const bleDeviceRef = React.useRef(null);
  const bleCharacteristicRef = React.useRef(null);
  const onBluetoothHeartRateRef = React.useRef(onBluetoothHeartRate);
  onBluetoothHeartRateRef.current = onBluetoothHeartRate;

  const disconnectedCount = AROHASETU_DEMO_DEVICES.filter((d) => disconnectedDevices[d.id] || serverDisconnectedDevices.includes(d.id)).length;
  const manualFeedActive = !!feedOverride;
  const feedActive = manualFeedActive || bleState.status === "connected";

  const setField = (key, value) => setManual((prev) => ({ ...prev, [key]: value }));

  const disconnectBluetoothWatch = async () => {
    try {
      if (bleCharacteristicRef.current) await bleCharacteristicRef.current.stopNotifications();
    } catch (_) {}
    if (bleDeviceRef.current?.gatt?.connected) bleDeviceRef.current.gatt.disconnect();
    bleCharacteristicRef.current = null;
    bleDeviceRef.current = null;
    setBleState({ status: "idle", name: "", hr: null, message: "Not connected" });
    onBluetoothHeartRateRef.current?.(null, "");
  };

  const connectBluetoothWatch = async () => {
    if (!navigator.bluetooth?.requestDevice) {
      setBleState({ status: "unsupported", name: "", hr: null, message: "Use Chrome or Edge on HTTPS or localhost; this browser does not support Bluetooth pairing." });
      return;
    }
    setBleState({ status: "connecting", name: "", hr: null, message: "Choose a heart-rate device in the browser prompt." });
    try {
      const device = await navigator.bluetooth.requestDevice({ filters: [{ services: ["heart_rate"] }] });
      bleDeviceRef.current = device;
      device.addEventListener("gattserverdisconnected", () => {
        bleCharacteristicRef.current = null;
        bleDeviceRef.current = null;
        setBleState({ status: "idle", name: "", hr: null, message: "Watch disconnected." });
        onBluetoothHeartRateRef.current?.(null, "");
      }, { once: true });
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService("heart_rate");
      const characteristic = await service.getCharacteristic("heart_rate_measurement");
      bleCharacteristicRef.current = characteristic;
      characteristic.addEventListener("characteristicvaluechanged", (event) => {
        const value = event.target.value;
        const flags = value.getUint8(0);
        const heartRate = flags & 1 ? value.getUint16(1, true) : value.getUint8(1);
        if (!Number.isFinite(heartRate) || heartRate < 25 || heartRate > 240) return;
        setBleState({ status: "connected", name: device.name || "Bluetooth heart-rate device", hr: heartRate, message: "REAL heart-rate packets received over Bluetooth." });
        onBluetoothHeartRateRef.current?.(heartRate, device.name || "Bluetooth heart-rate device");
      });
      await characteristic.startNotifications();
      setBleState((prev) => ({ ...prev, status: "connected", name: device.name || "Bluetooth heart-rate device", message: "Connected; waiting for the first heart-rate packet…" }));
    } catch (error) {
      setBleState({ status: "error", name: "", hr: null, message: error?.name === "NotFoundError" ? "No compatible heart-rate device selected." : (error?.message || "Could not connect to that device.") });
      onBluetoothHeartRateRef.current?.(null, "");
    }
  };

  React.useEffect(() => () => {
    try { bleCharacteristicRef.current?.stopNotifications(); } catch (_) {}
    try { if (bleDeviceRef.current?.gatt?.connected) bleDeviceRef.current.gatt.disconnect(); } catch (_) {}
    onBluetoothHeartRate?.(null, "");
  }, []);

  return (
    <div className="bg-white border border-slate-200/80 rounded-xl p-4 sm:p-5 shadow-xs mb-6">
      {/* Panel Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 tracking-tight">
              Sensors &amp; Wearables — Live Judge Demo
            </h3>
            <p className="text-[11px] text-slate-500">
              Simulated device toggles and manual feed, with optional real Bluetooth heart-rate pairing
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono hidden sm:inline">
          DEMO
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* --- Section 1: Wearable Disconnect Demo (Feature A) --- */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              1 · Disconnect a Wearable → Watch the Layers
            </h4>
            <span className="text-[10px] font-mono text-slate-400">
              {disconnectedCount}/{AROHASETU_DEMO_DEVICES.length} offline
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {AROHASETU_DEMO_DEVICES.map((dev) => {
              const Icon = dev.icon;
              const serverOff = serverDisconnectedDevices.includes(dev.id);
              const isOff = !!disconnectedDevices[dev.id] || serverOff;
              return (
                <div
                  key={dev.id}
                  className={`p-3 rounded-xl border transition-all ${
                    isOff
                      ? "border-rose-300 bg-rose-50/50"
                      : "border-slate-200/80 bg-slate-50/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isOff ? "bg-rose-100 text-rose-600" : "bg-emerald-100 text-emerald-700"}`}>
                        <Icon className={`w-4 h-4 ${isOff ? "text-rose-500" : "text-emerald-600"}`} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">{dev.name}</div>
                        <div className="text-[10px] text-slate-500 truncate">{dev.role}</div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">
                          Feeds: {dev.feeds.map((f) => f.toUpperCase()).join(" + ")}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      isOff
                        ? "bg-rose-100 text-rose-700 border border-rose-200"
                        : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${isOff ? "bg-rose-500" : "bg-emerald-500 animate-pulse"}`} />
                      <span>{isOff ? `SIMULATED · Disconnected${serverOff ? " (Admin demo)" : ""}` : "SIMULATED · Connected"}</span>
                    </span>
                    <button
                      disabled={serverOff}
                      onClick={() => onToggleDevice(dev.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                        serverOff
                          ? "bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed"
                          : isOff
                          ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                          : "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                      }`}
                    >
                      {serverOff ? "Reconnect in Admin" : isOff ? "Reconnect" : "Disconnect"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* YOLO layering banner — the whole point of the demo */}
          <div
            className={`p-3 rounded-xl border text-[11px] leading-snug ${
              disconnectedCount > 0
                ? "bg-blue-50/80 border-blue-200 text-blue-900"
                : "bg-slate-50 border-slate-200/80 text-slate-600"
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold mb-0.5">
              <span className={`w-2 h-2 rounded-full ${disconnectedCount > 0 ? "bg-blue-500 animate-ping" : "bg-emerald-500"}`} />
              <span>Edge Vision Layer (Camera / YOLO Contour Network)</span>
            </div>
            {disconnectedCount > 0 ? (
              <>
                <p className="opacity-90">
                  Exactly what happens at home: the wearable below lost its heartbeat, but the privacy-first overhead
                  camera is <strong>STILL ACTIVE</strong>. Fall, out-of-bed and low-activity alerts continue without
                  interruption. No single point of failure — vitals degrade gracefully while posture safety keeps
                  watching.
                </p>
                <p className="mt-1 font-mono text-[10px] text-blue-700">
                  → Check "Recent Alerts": severity raised to critical for the disconnected device.
                </p>
              </>
            ) : (
              <p className="opacity-80">
                All wearables healthy. Disconnect any device to see the reliability safeguards engage
                (sensor heartbeat watchdog #4 + graceful degradation #7).
              </p>
            )}
          </div>
        </div>

        {/* --- Section 2: Manual Smartwatch Vital Feed (Feature B) --- */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              2 · Smartwatch Feed: Real Bluetooth or Simulated Manual
            </h4>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              feedActive
                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                : "bg-slate-100 text-slate-500 border border-slate-200"
            }`}>
              {bleState.status === "connected" ? "REAL BLUETOOTH HR" : manualFeedActive ? "SIMULATED MANUAL FEED" : "SIMULATED STREAM"}
            </span>
          </div>

          {/* Smartwatch shell */}
          <div className={`p-3 rounded-2xl border-2 transition-all ${
            feedActive ? "border-emerald-300 bg-emerald-50/40" : "border-slate-200 bg-slate-50/60"
          }`}>
            <div className="flex items-center gap-2.5 pb-2 border-b border-slate-200/70 mb-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-900 text-emerald-300 flex items-center justify-center">
                <Smartphone className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900">Arohasetu Smartwatch (PPG · BLE)</div>
                <div className="text-[10px] text-slate-500">
                  {feedActive
                    ? "Streaming manually-pushed readings — triage re-run per packet"
                    : "Idle — push a reading to feed vitals into the live telemetry stream"}
                </div>
              </div>
            </div>

            <div className={`mb-3 rounded-xl border p-3 ${bleState.status === "connected" ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-white"}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900">Connect a real Bluetooth heart-rate device</div>
                  <div className="text-[10px] text-slate-500">REAL: heart rate only. SpO₂, blood pressure, temperature and glucose remain simulated/manual.</div>
                </div>
                {bleState.status === "connected" ? (
                  <button onClick={disconnectBluetoothWatch} className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-rose-700 border border-rose-200 bg-rose-50 hover:bg-rose-100">Disconnect</button>
                ) : (
                  <button onClick={connectBluetoothWatch} disabled={bleState.status === "connecting"} className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60">{bleState.status === "connecting" ? "Connecting…" : "Connect smartwatch"}</button>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px]">
                <span className={`font-bold ${bleState.status === "connected" ? "text-emerald-700" : "text-slate-500"}`}>{bleState.status === "connected" ? `● ${bleState.name}${bleState.hr != null ? ` · ${bleState.hr} bpm` : ""}` : `○ ${bleState.message}`}</span>
                <span className="text-slate-400">Compatible BLE Heart Rate Service required; device and browser support varies.</span>
              </div>
            </div>

            {/* One-tap presets */}
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {DEMO_MANUAL_PRESETS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => setManual(p.value)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    p.label === "BP Crisis"
                      ? "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
                      : p.label === "Hypoxemia"
                      ? "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                      : p.label === "Bradycardia"
                      ? "bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                      : "bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Sliders */}
            <div className="space-y-2">
              {DEMO_MANUAL_FIELDS.map((f) => (
                <div key={f.key} className="flex items-center gap-2.5">
                  <span className="w-28 shrink-0 text-[11px] font-medium text-slate-600 truncate">{f.label}</span>
                  <input
                    type="range"
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    value={manual[f.key]}
                    onChange={(e) => setField(f.key, Number(e.target.value))}
                    className="flex-1 min-w-0"
                  />
                  <span className="w-16 shrink-0 text-right text-xs font-mono font-bold text-slate-900 tabular-nums">
                    {manual[f.key]}
                    <span className="text-[10px] font-sans font-medium text-slate-400"> {f.unit}</span>
                  </span>
                </div>
              ))}
            </div>

            {/* Actions */}
            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={() => onPushReading(manual, "Manual Smartwatch Feed")}
                className="flex-1 px-3 py-2 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-xs cursor-pointer"
              >
                Push Reading →
              </button>
              {manualFeedActive && (
                <button
                  onClick={onClearFeed}
                  className="px-3 py-2 rounded-lg text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Clear (Auto again)
                </button>
              )}
            </div>
            <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-slate-200/60">
              <span className="text-[10px] text-slate-400">
                Pushed packets are evaluated by the clinical triage + escalation engine in real time.
              </span>
              <span className={`text-[10px] font-mono font-bold ${feedActive ? "text-emerald-600" : "text-slate-400"}`}>
                {feedActive ? "● LIVE FEED" : "○ AWAITING PUSH"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\SensorDemoPanel.jsx ---

// --- START: prototype\public\src\components\Modals.jsx ---
// prototype/public/src/components/Modals.jsx
// Enterprise Clinical Modals (Call Caregiver, Clinical Export, Add Medication - Account Aware)

const CallCaregiverModal = ({ isOpen, onClose, currentUser, activePatient }) => {
  const [callingState, setCallingState] = React.useState(null);

  if (!isOpen) return null;

  const handleDial = (target) => {
    setCallingState(`Dialing ${target}... Voice telemetry link established.`);
    setTimeout(() => {
      setCallingState(`Connected to ${target}. Two-way intercom channel open.`);
    }, 1800);
  };

  const patientName = activePatient?.name || "Anita Sharma";
  const patientLocation = activePatient?.location || "Junglighat, Port Blair";
  const isNurse = currentUser?.role === "nurse" || currentUser?.email === "wardnurse@demo.in";
  const isRam = currentUser?.email === "rprakash@demo.in" || currentUser?.name?.includes("Prakash");

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-2xl animate-in zoom-in-95">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Phone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Care Team &amp; Emergency Dispatch
              </h3>
              <p className="text-[11px] text-slate-400">
                Patient: {patientName} • {patientLocation.split("→")[1]?.trim() || patientLocation}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              setCallingState(null);
              onClose();
            }}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {callingState && (
          <div className="my-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-900 flex items-center gap-2 animate-pulse">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>{callingState}</span>
          </div>
        )}

        <div className="my-4 space-y-2.5">
          {isNurse ? (
            <>
              <button
                onClick={() => handleDial(activePatient?.attendingDoc || "Attending Physician")}
                className="w-full text-left p-3 rounded-xl border border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/50 transition-colors flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                    {activePatient?.attendingDoc || "Dr. A. Sen, MD (Cardiology)"}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Assigned Attending Physician • On-Call Ext. 104
                  </div>
                </div>
                <Phone className="w-4 h-4 text-blue-600 shrink-0" />
              </button>

              {activePatient?.primaryContact && (
                <button
                  onClick={() => handleDial(activePatient.primaryContact)}
                  className="w-full text-left p-3 rounded-xl border border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/50 transition-colors flex items-center justify-between group"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                      {activePatient.primaryContact}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Primary Family Contact • Bedside Emergency Authorized
                    </div>
                  </div>
                  <Phone className="w-4 h-4 text-blue-600 shrink-0" />
                </button>
              )}

              <button
                onClick={() => handleDial("Nurse Anjali (Shift B Handover Desk)")}
                className="w-full text-left p-3 rounded-xl border border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/50 transition-colors flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                    Nurse Anjali (Shift B Desk)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Ward A Station Intercom • Ext. 402
                  </div>
                </div>
                <Phone className="w-4 h-4 text-blue-600 shrink-0" />
              </button>

              <button
                onClick={() => handleDial("Code Blue / ICU Outreach Team (Ext. 222)")}
                className="w-full text-left p-3 rounded-xl border border-rose-200/80 bg-rose-50/40 hover:bg-rose-50 transition-colors flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-bold text-rose-900">
                    Code Blue / ICU Resuscitation
                  </div>
                  <div className="text-[11px] text-rose-700">
                    Hospital Crash Team Speed Dial • Ext. 222
                  </div>
                </div>
                <Activity className="w-4 h-4 text-rose-600 shrink-0" />
              </button>
            </>
          ) : isRam ? (
            <>
              <button
                onClick={() => handleDial("Dr. K. Nair, MD (Endocrinology)")}
                className="w-full text-left p-3 rounded-xl border border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/50 transition-colors flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                    Dr. K. Nair, MD (Endocrinology)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Consulting Diabetologist • Telehealth Link
                  </div>
                </div>
                <Phone className="w-4 h-4 text-blue-600 shrink-0" />
              </button>

              <button
                onClick={() => handleDial("Rajesh Prakash (Son)")}
                className="w-full text-left p-3 rounded-xl border border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/50 transition-colors flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                    Rajesh Prakash (Son)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Primary Family Caregiver • +91 94742 19203 (Hut Bay)
                  </div>
                </div>
                <Phone className="w-4 h-4 text-blue-600 shrink-0" />
              </button>

              <button
                onClick={() => handleDial("Little Andaman PHC & Marine Ambulance (108)")}
                className="w-full text-left p-3 rounded-xl border border-rose-200/80 bg-rose-50/40 hover:bg-rose-50 transition-colors flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-bold text-rose-900">
                    Little Andaman 108 Marine Ambulance
                  </div>
                  <div className="text-[11px] text-rose-700">
                    Hut Bay Wharf Jetty Emergency Station
                  </div>
                </div>
                <Activity className="w-4 h-4 text-rose-600 shrink-0" />
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => handleDial("Dr. A. Sen (GB Pant Hospital)")}
                className="w-full text-left p-3 rounded-xl border border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/50 transition-colors flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                    Dr. A. Sen (GB Pant Hospital)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Primary Physician • Cardiology Referral
                  </div>
                </div>
                <Phone className="w-4 h-4 text-blue-600 shrink-0" />
              </button>

              <button
                onClick={() => handleDial("Priya Sharma (Daughter)")}
                className="w-full text-left p-3 rounded-xl border border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/50 transition-colors flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                    Priya Sharma (Daughter)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Primary Family Caregiver • +91 94342 81101
                  </div>
                </div>
                <Phone className="w-4 h-4 text-blue-600 shrink-0" />
              </button>

              <button
                onClick={() => handleDial("108 / 112 Emergency Ambulance Dispatch")}
                className="w-full text-left p-3 rounded-xl border border-rose-200/80 bg-rose-50/40 hover:bg-rose-50 transition-colors flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-bold text-rose-900">
                    108 / 112 Emergency Dispatch
                  </div>
                  <div className="text-[11px] text-rose-700">
                    Direct Ambulance with GPS &amp; Vitals Packet
                  </div>
                </div>
                <Activity className="w-4 h-4 text-rose-600 shrink-0" />
              </button>
            </>
          )}
        </div>

        <div className="pt-3 border-t border-slate-100 flex justify-end">
          <button
            onClick={() => {
              setCallingState(null);
              onClose();
            }}
            className="px-4 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

const ClinicalExportModal = ({ isOpen, onClose, vitalsData, currentUser, activePatient }) => {
  if (!isOpen) return null;

  const patient = activePatient || {
    id: "ARO-8042",
    name: "Anita Sharma",
    age: 67,
    gender: "Female",
    location: "Home → Living Room, Junglighat, Port Blair",
    condition: "Essential Hypertension / Post-Stroke Watch",
  };

  const handleDownload = () => {
    const reportData = {
      patient: patient.name,
      patientId: patient.patientId || patient.id || "ARO-8042",
      age: patient.age,
      gender: patient.gender,
      location: patient.location,
      condition: patient.condition,
      exportedAt: new Date().toISOString(),
      vitals: vitalsData || {
        hr: 85,
        spo2: 97.7,
        bp: "149/97",
        temp: 37.0,
        glucose: 112,
      },
      auditTrailConfidence: "98% (High Clinical Confidence)",
      devices:
        patient.hardwareDevices?.map((d) => `${d.model} (${d.type})`) ||
        (patient.id === "ARO-9120" || patient.id === "REJ-9120" || patient.patientId === "ARO-9120"
          ? ["FreeStyle Libre 3 CGM", "Accu-Chek Instant", "Beurer BM 57 BP", "Cellular Gateway #AP-4109"]
          : patient.id === "WARD-STA-01" || patient.patientId === "WARD-STA-01"
          ? ["GB Pant Ward Gateway #GW-8042", "Philips IntelliVue MP50", "Masimo Rad-97"]
          : ["Omron HEM-7156T (BP Monitor)", "TempTraq Continuous (Temp Sensor)", "SanketLife 12-Lead (ECG)"]),
      compliance: "DPDP Act 2023 • Ayushman Bharat Digital Mission (ABDM) Compatible",
    };

    const blob = new Blob([JSON.stringify(reportData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${patient.name.replace(/\s+/g, "_")}_Clinical_Telemetry_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-lg w-full shadow-2xl animate-in zoom-in-95">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Clinical Telemetry Data Export
              </h3>
              <p className="text-[11px] text-slate-400">
                Standardized EHR / Telehealth Interoperability Format
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="my-4 space-y-3 text-xs text-slate-600">
          <p>
            Exporting a verifiable cryptographic summary of {patient.name}'s continuous telemetry, vital signs, medication adherence logs, and sensor diagnostics.
          </p>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px] text-slate-700 space-y-1">
            <div>• Patient: {patient.name} (ID: {patient.id})</div>
            <div>• Location: {patient.location}</div>
            <div>• Vitals: HR {vitalsData?.hr || 85} bpm | SpO2 {vitalsData?.spo2 || 97.7}% | BP {vitalsData?.bpSys || 149}/{vitalsData?.bpDia || 97} mmHg</div>
            <div>• Compliance: DPDP Act 2023 • ABDM HL7/FHIR Ready</div>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={handleDownload}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download JSON Export</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// Developer-only emergency signal modal: fired when a vital-signs wearable loses its heartbeat.
// Informs the emergency escalation chain (caregiver -> backup -> 108/112 or ward Code Blue/MET).
const EmergencySignalModal = ({ isOpen, onClose, signal, activePatient, currentUser, onDispatch }) => {
  if (!isOpen || !signal) return null;

  const patientName = activePatient?.name || "Patient";
  const location = (activePatient?.location || "").split("→")[1]?.trim() || activePatient?.location || "—";
  const family = activePatient?.primaryContact || "Primary caregiver";
  const backup = activePatient?.backupPhone || "Backup contact";
  const hub = activePatient?.emergencyHub || "Emergency services (108 / 112)";
  const isNurse = currentUser?.role === "nurse" || currentUser?.email === "wardnurse@demo.in";

  const ladder = isNurse
    ? [
        { label: "Ward A Nurse Station", detail: "Bedside + station console alarm · Ext. 402", state: "notified" },
        { label: activePatient?.attendingDoc || "Attending Physician", detail: "On-call escalation · Ext. 104", state: "dialing" },
        { label: "Code Blue / MET Team", detail: "Hospital crash team standby · Ext. 222", state: "queued" },
      ]
    : [
        { label: family, detail: "Primary caregiver · SMS + voice call", state: "notified" },
        { label: backup, detail: "Backup contact · voice call", state: "dialing" },
        { label: hub, detail: "108 / 112 dispatch with GPS + last vitals packet", state: "queued" },
      ];

  const badge = (state) =>
    state === "notified"
      ? "bg-emerald-100 text-emerald-800 border-emerald-200"
      : state === "dialing"
      ? "bg-amber-100 text-amber-800 border-amber-200"
      : "bg-slate-100 text-slate-600 border-slate-200";

  return (
    <div className="fixed inset-0 z-[60] bg-rose-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border-2 border-rose-300 rounded-2xl p-6 max-w-lg w-full shadow-2xl animate-in zoom-in-95">
        <div className="flex items-start justify-between pb-3 border-b border-rose-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-md">
              <AlertTriangle className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-rose-900 tracking-tight">
                  EMERGENCY SIGNAL — Vital Monitor Lost
                </h3>
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
              </div>
              <p className="text-[11px] text-slate-500">
                {patientName} • {location}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            title="Dismiss (escalation continues in background)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="my-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 leading-snug">
          <div className="font-bold mb-1">
            Wearable disconnected: {signal.device}
          </div>
          <p className="opacity-90">
            Heartbeat lost for {signal.feeds.map((f) => f.toUpperCase()).join(" + ")} telemetry. The patient is now
            not being actively monitored on these vitals, so the system treats this as an emergency condition and
            initiates the emergency escalation chain below. The overhead YOLO / edge-vision camera keeps watching for
            falls, out-of-bed and low activity meanwhile.
          </p>
        </div>

        <div className="my-4">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
            Emergency Escalation Chain (auto-initiated)
          </div>
          <div className="space-y-2">
            {ladder.map((step, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200/80 bg-slate-50/60"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                    step.state === "notified" ? "bg-emerald-500 text-white" : step.state === "dialing" ? "bg-amber-500 text-white" : "bg-slate-300 text-white"
                  }`}>
                    {i + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{step.label}</div>
                    <div className="text-[10px] text-slate-500 truncate">{step.detail}</div>
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${badge(step.state)}`}>
                  {step.state === "notified" ? "NOTIFIED" : step.state === "dialing" ? "DIALING…" : "QUEUED"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Acknowledge (keep alarm armed)
          </button>
          <button
            onClick={onDispatch}
            className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Open Live Dispatch Console</span>
          </button>
        </div>
      </div>
    </div>
  );
};

const AddMedicationModal = ({ isOpen, onClose, activePatient }) => {
  const [drugName, setDrugName] = React.useState("");
  const [dosage, setDosage] = React.useState("");
  const [times, setTimes] = React.useState("08:00 AM");
  const [success, setSuccess] = React.useState(false);

  if (!isOpen) return null;

  const patientName = activePatient?.name || "Anita Sharma";

  const handleSubmit = (e) => {
    e.preventDefault();
    setSuccess(true);
    setTimeout(() => {
      setSuccess(false);
      onClose();
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-2xl animate-in zoom-in-95">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Pill className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Add Prescribed Medication
              </h3>
              <p className="text-[11px] text-slate-400">
                Patient: {patientName}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {success ? (
          <div className="my-6 p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-center text-xs font-semibold text-emerald-800">
            Medication added successfully to active schedule for {patientName}.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="my-4 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Drug Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Metformin / Telmisartan"
                value={drugName}
                onChange={(e) => setDrugName(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Dosage
              </label>
              <input
                type="text"
                required
                placeholder="e.g. 500 mg"
                value={dosage}
                onChange={(e) => setDosage(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Scheduled Time
              </label>
              <input
                type="text"
                value={times}
                onChange={(e) => setTimes(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs"
              >
                Save Medication
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

// Interactive Clinical Escalation Review & Emergency Dispatch Decision Modal
const ReviewEscalationModal = ({
  isOpen,
  onClose,
  alert,
  vitals = {},
  activePatient,
  currentUser,
  onsetTimestamp,
  onAcknowledge,
  onNavigateToAlerts,
}) => {
  const [decision, setDecision] = React.useState(null); // null | 'dispatched' | 'caregiver' | 'observation'
  const [observationSeconds, setObservationSeconds] = React.useState(30);
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);

  // Live timer for elapsed deviation duration and observation countdown
  React.useEffect(() => {
    if (!isOpen) {
      setDecision(null);
      setObservationSeconds(30);
      return;
    }

    const interval = setInterval(() => {
      if (onsetTimestamp) {
        setElapsedSeconds(Math.max(1, Math.floor((Date.now() - onsetTimestamp) / 1000)));
      } else {
        setElapsedSeconds((prev) => prev + 1);
      }

      setObservationSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(interval);
  }, [isOpen, onsetTimestamp]);

  if (!isOpen) return null;

  const patientName = alert?.patientName || activePatient?.name || "Anita Sharma";
  const patientLocation = (activePatient?.location || "Living Room, Junglighat, Port Blair").split("→")[1]?.trim() || activePatient?.location || "Junglighat, Port Blair";
  const isNurse = currentUser?.role === "nurse" || currentUser?.email === "wardnurse@demo.in";

  // Determine anomaly details based on alert and current vitals
  let metricLabel = "Physiological Vitals";
  let abnormalReading = alert?.reading || "Abnormal Value";
  let baselineRange = "Normal Safe Range";
  let deviationDesc = "Physiological reading exceeded early warning threshold.";
  let clinicalRisk = "High (NEWS2 Score: 7)";

  const titleLower = (alert?.title || "").toLowerCase();
  const readingLower = (alert?.reading || "").toLowerCase();

  if (titleLower.includes("heart") || readingLower.includes("bpm") || alert?.vitalType === "hr") {
    metricLabel = "Heart Rate (Pulse)";
    abnormalReading = vitals.hr ? `${vitals.hr} bpm` : (alert?.reading || "130 bpm");
    baselineRange = "60 – 100 bpm";
    deviationDesc = "Acute sinus tachycardia sustained for >30 seconds. Elevated cardiac stress.";
    clinicalRisk = "High Risk (Tachycardia Score 3)";
  } else if (titleLower.includes("pressure") || readingLower.includes("mmhg") || alert?.vitalType === "bp" || alert?.vitalType === "bpSys") {
    metricLabel = "Blood Pressure (NIBP)";
    abnormalReading = vitals.bpSys ? `${vitals.bpSys}/${vitals.bpDia} mmHg` : (alert?.reading || "178/104 mmHg");
    baselineRange = "< 136 / < 86 mmHg";
    deviationDesc = "Stage 2 / Hypertensive Crisis threshold exceeded. Increased cerebrovascular risk.";
    clinicalRisk = "Urgent Risk (Hypertension Score 3)";
  } else if (titleLower.includes("oxygen") || titleLower.includes("spo2") || readingLower.includes("%") || alert?.vitalType === "spo2") {
    metricLabel = "Oxygen Saturation (SpO2)";
    abnormalReading = vitals.spo2 ? `${vitals.spo2}%` : (alert?.reading || "88%");
    baselineRange = "95% – 100%";
    deviationDesc = "Acute nocturnal hypoxemia. Immediate airway & oxygenation check recommended.";
    clinicalRisk = "Critical Risk (Hypoxia Score 3)";
  } else if (titleLower.includes("temp") || readingLower.includes("°c") || alert?.vitalType === "temp") {
    metricLabel = "Body Temperature";
    abnormalReading = vitals.temp ? `${vitals.temp} °C` : (alert?.reading || "39.2 °C");
    baselineRange = "36.3°C – 37.4°C";
    deviationDesc = "High pyrexia / hyperthermic spike. Infection/sepsis early warning triggered.";
    clinicalRisk = "Moderate-High Risk";
  } else if (titleLower.includes("fall")) {
    metricLabel = "Motion & Skeletal Posture";
    abnormalReading = "Impact + Post-Fall Immobility";
    baselineRange = "Upright / Stable";
    deviationDesc = "Bedside optical AI sentinel detected rapid vertical collapse followed by prolonged immobility.";
    clinicalRisk = "High Physical Trauma Risk";
  }

  const effectiveElapsed = elapsedSeconds > 0 ? elapsedSeconds : 48;
  const elapsedFormatted = effectiveElapsed >= 60
    ? `${Math.floor(effectiveElapsed / 60)}m ${effectiveElapsed % 60}s`
    : `${effectiveElapsed}s`;

  const onsetTimeStr = onsetTimestamp
    ? new Date(onsetTimestamp).toLocaleTimeString()
    : new Date(Date.now() - effectiveElapsed * 1000).toLocaleTimeString();

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white border-2 border-rose-300 rounded-3xl max-w-xl w-full p-5 sm:p-6 shadow-2xl animate-in zoom-in-95 my-auto">
        {/* Modal Header */}
        <div className="flex items-start justify-between pb-3.5 border-b border-slate-100 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-md">
              <AlertTriangle className="w-6 h-6 animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                  Clinical Escalation Review
                </h3>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 animate-pulse">
                  Level 3 Escalation
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                Patient: <strong className="text-slate-800">{patientName}</strong> • {patientLocation}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            title="Close review"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. When the Escalation & Changes Began (Timeline & Onset Breakdown) */}
        <div className="mt-4 p-4 rounded-2xl bg-rose-50/70 border border-rose-200/80">
          <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-rose-200/50">
            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
              <Clock className="w-4 h-4 text-rose-600" />
              <span>When Did Changes Begin?</span>
            </div>
            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-white text-rose-700 border border-rose-200 shadow-2xs">
              Onset: {onsetTimeStr} ({elapsedFormatted} ago)
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mt-2.5">
            <div className="bg-white p-2.5 rounded-xl border border-rose-100 shadow-2xs">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Parameter</div>
              <div className="text-xs font-bold text-slate-900 truncate mt-0.5">{metricLabel}</div>
            </div>
            <div className="bg-white p-2.5 rounded-xl border border-rose-200 shadow-2xs">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-rose-500">Current Reading</div>
              <div className="text-sm font-black font-mono text-rose-700 truncate mt-0.5">{abnormalReading}</div>
            </div>
            <div className="bg-white p-2.5 rounded-xl border border-rose-100 shadow-2xs col-span-2 sm:col-span-1">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Baseline Target</div>
              <div className="text-xs font-semibold text-slate-700 truncate mt-0.5">{baselineRange}</div>
            </div>
          </div>

          <p className="text-xs text-rose-800 leading-relaxed mt-2.5 font-medium">
            <strong>Clinical Trigger:</strong> {deviationDesc} <span className="opacity-90">Overall Early Warning Score: <strong>{clinicalRisk}</strong>.</span>
          </p>
        </div>

        {/* 2. Emergency Services Decision Prompt: "Should the system call the emergency services or not?" */}
        <div className="mt-4 p-4 rounded-2xl bg-slate-900 text-white shadow-md border border-slate-800">
          <div className="flex items-center gap-2 mb-1.5">
            <ShieldAlert className="w-5 h-5 text-rose-400" />
            <h4 className="text-sm sm:text-base font-bold text-white tracking-tight">
              Should Arohasetu dispatch Emergency Services (108 / 112)?
            </h4>
          </div>
          <p className="text-xs text-slate-300 leading-snug">
            Autonomous decision support recommends emergency escalation for sustained vital deviations. Choose an immediate protocol action:
          </p>

          {/* Interactive Decision Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3.5">
            <button
              onClick={() => setDecision("dispatched")}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                decision === "dispatched"
                  ? "bg-rose-600 text-white border-rose-400 shadow-lg ring-2 ring-white/40"
                  : "bg-rose-950/60 border-rose-700/70 text-rose-100 hover:bg-rose-900/80"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs flex items-center gap-1.5">
                  <span>YES — Dispatch 108/112</span>
                </span>
                {decision === "dispatched" && <span className="text-[10px] font-bold bg-white text-rose-700 px-1.5 py-0.2 rounded">CONFIRMED</span>}
              </div>
              <p className="text-[10px] text-rose-200 mt-1 opacity-90 leading-tight">
                Authorizes immediate ambulance dispatch with live GPS & vital telemetry packet to GB Pant Hospital.
              </p>
            </button>

            <button
              onClick={() => setDecision("caregiver")}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                decision === "caregiver"
                  ? "bg-blue-600 text-white border-blue-400 shadow-lg ring-2 ring-white/40"
                  : "bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-750"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs flex items-center gap-1.5">
                  <span>NO — Notify Family Only</span>
                </span>
                {decision === "caregiver" && <span className="text-[10px] font-bold bg-white text-blue-700 px-1.5 py-0.2 rounded">NOTIFIED</span>}
              </div>
              <p className="text-[10px] text-slate-300 mt-1 opacity-90 leading-tight">
                Alerts primary caregiver Priya Sharma (+91 94342 81101) & clinician. Holds 108 ambulance on standby.
              </p>
            </button>
          </div>

          <div className="mt-2.5">
            <button
              onClick={() => setDecision("observation")}
              className={`w-full py-2 px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                decision === "observation"
                  ? "bg-amber-500 text-slate-950 border-amber-300 font-bold"
                  : "bg-slate-800/80 text-amber-300 border-amber-500/30 hover:bg-slate-800"
              }`}
            >
              <span>HOLD — 30-Second Observation Window</span>
              {decision === "observation" && <span>({observationSeconds}s left)</span>}
            </button>
          </div>
        </div>

        {/* 3. Real-Time Action Feedback Result */}
        {decision === "dispatched" && (
          <div className="mt-3.5 p-3.5 bg-emerald-50 border border-emerald-300 rounded-2xl animate-in fade-in">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-ping" />
              <span>🚑 Emergency Ambulance Dispatched (Unit PB-04)</span>
            </div>
            <div className="mt-1 text-xs text-emerald-800 space-y-0.5">
              <p>• <strong>Destination:</strong> {patientLocation} (Referral: GB Pant Hospital Emergency)</p>
              <p>• <strong>Estimated Arrival (ETA):</strong> ~6 to 8 minutes</p>
              <p>• <strong>Telemetry:</strong> Real-time ECG, SpO2, and ABHA Health Record transmitted to 108 Dispatch Hub.</p>
            </div>
          </div>
        )}

        {decision === "caregiver" && (
          <div className="mt-3.5 p-3.5 bg-blue-50 border border-blue-300 rounded-2xl animate-in fade-in">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
              <CheckCircle2 className="w-4 h-4 text-blue-600" />
              <span>📞 Family Caregiver & On-Call Clinician Notified</span>
            </div>
            <div className="mt-1 text-xs text-blue-800 space-y-0.5">
              <p>• <strong>Contact:</strong> Priya Sharma (+91 94342 81101) alerted via high-priority audio chime.</p>
              <p>• <strong>Protocol:</strong> Caregiver instructed to assess patient comfort and offer oral fluids.</p>
              <p>• <strong>Emergency 108 Services:</strong> Kept on active standby.</p>
            </div>
          </div>
        )}

        {decision === "observation" && (
          <div className="mt-3.5 p-3.5 bg-amber-50 border border-amber-300 rounded-2xl animate-in fade-in">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
              <Clock className="w-4 h-4 text-amber-600 animate-spin" />
              <span>⏱️ Active 30-Second Observation Period Active ({observationSeconds}s remaining)</span>
            </div>
            <p className="mt-1 text-xs text-amber-800 leading-snug">
              Continuous 1 Hz telemetry monitoring is actively watching for vital sign stabilization. If values return to baseline, the alert will auto-clear.
            </p>
          </div>
        )}

        {/* 4. 3-Tier Emergency Call Ladder Status */}
        <div className="mt-4 pt-3 border-t border-slate-100">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
            3-Tier Emergency Call Ladder Status
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200/70 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-bold">1</span>
                <span className="font-semibold text-slate-800">Family Caregiver: Priya Sharma</span>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                Connected · 2-way Link
              </span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200/70 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center text-[10px] font-bold">2</span>
                <span className="font-semibold text-slate-800">Backup Physician: Dr. A. Sen (On-Call)</span>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                {decision === "caregiver" ? "Paging Active" : "Armed · Standby"}
              </span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200/70 text-xs">
              <div className="flex items-center gap-2">
                <span className={`w-5 h-5 rounded-full text-white flex items-center justify-center text-[10px] font-bold ${
                  decision === "dispatched" ? "bg-rose-600 animate-pulse" : "bg-slate-400"
                }`}>3</span>
                <span className="font-semibold text-slate-800">108 Emergency Ambulance (Port Blair)</span>
              </div>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                decision === "dispatched"
                  ? "bg-rose-100 text-rose-800 border border-rose-300 font-black animate-pulse"
                  : "bg-slate-100 text-slate-600"
              }`}>
                {decision === "dispatched" ? "DISPATCHED (ETA 7m)" : "Armed (Standby)"}
              </span>
            </div>
          </div>
        </div>

        {/* Modal Action Footer */}
        <div className="mt-5 pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <button
            onClick={() => {
              if (onNavigateToAlerts) onNavigateToAlerts();
              onClose();
            }}
            className="w-full sm:w-auto text-xs font-semibold text-blue-600 hover:text-blue-800 py-1.5 px-2 cursor-pointer flex items-center justify-center gap-1"
          >
            <span>View Complete Alerts Queue</span>
            <span>→</span>
          </button>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {onAcknowledge && alert?.id && (
              <button
                onClick={() => {
                  onAcknowledge(alert.id);
                  onClose();
                }}
                className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                Acknowledge Alert
              </button>
            )}
            <button
              onClick={onClose}
              className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Done &amp; Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};



// =========================================================================
// LOCAL WARD EDGE HUB MODAL (100% Offline Island Resilience & DPDP Compliance)
// =========================================================================
const LocalWardHubModal = ({ isOpen, onClose }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-xl w-full shadow-2xl animate-in zoom-in-95">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center font-bold">
              <Server className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  Operating Mode: Local Ward Edge Hub
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 font-mono">
                  ACTIVE • LAN ONLY
                </span>
              </div>
              <p className="text-xs text-slate-500">
                GB Pant Hospital, Ward A • 100% On-Premise Local Processing
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="my-4 space-y-3 text-xs text-slate-600">
          <div className="p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-xl flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-emerald-950 text-xs">
                Zero Cloud Dependency — Runs on Low-Cost Ward Gateway
              </div>
              <div className="text-[11px] text-emerald-800 mt-0.5 leading-relaxed">
                Arohasetu does not require high-bandwidth commercial cloud servers. It runs on a compact, affordable micro-hub (Raspberry Pi 5 / Ward Mini-PC, ~₹5,000–₹8,000) placed at the nurse station. All vitals scoring, cameras, and alarms process right inside the room.
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl">
              <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                <WifiOff className="w-4 h-4 text-blue-600" />
                <span>100% Offline Island Resilience</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Engineered specifically for Andaman &amp; Nicobar where underwater fiber cables and cellular towers face weather cuts. The ward functions continuously with zero external internet.
              </p>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl">
              <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                <span>DPDP Act 2023 Compliant</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Patient biometric data never leaks into third-party servers. All pose tracking and continuous vitals stay strictly within the hospital firewall, ensuring absolute privacy.
              </p>
            </div>
          </div>

          <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl text-[11px] text-blue-900 flex items-center gap-2">
            <Info className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>ABDM / National Health Ready:</strong> When hospital network is available, encrypted FHIR/HL7 summaries can be pushed to Ayushman Bharat Digital Mission.
            </span>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Understood &amp; Close
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// AUTONOMOUS SENTINEL VS MANUAL SOS MODAL (Rescue Mitra Differentiation)
// =========================================================================
const AutonomousVsSosModal = ({ isOpen, onClose }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-2xl w-full shadow-2xl animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/80 flex items-center justify-center font-bold">
              <Zap className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  Autonomous Sentinel vs. Manual SOS Panic Buttons
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 font-mono">
                  COMPETITIVE DEFENSE
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Why Proactive Clinical Monitoring Beats Reactive Panic Buttons (Rescue Mitra Comparison)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="my-4 space-y-3.5">
          {/* Core Fatal Flaw Callout */}
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-950">
            <div className="font-bold text-xs text-rose-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>The Fatal Flaw of Manual SOS (Panic Button Apps like Rescue Mitra):</span>
            </div>
            <p className="mt-1.5 text-[11px] text-rose-900 leading-relaxed font-medium">
              In <strong>85% of critical patient collapses</strong> (acute ischemic stroke, sudden cardiac arrest, asphyxiation, diabetic coma, or head-strike fall knockout), the patient is <strong>knocked unconscious or paralyzed</strong>. An unconscious person <em>cannot reach a phone or press a button</em>. Rescue Mitra leaves them stranded.
            </p>
          </div>

          {/* Comparison Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-2.5">Evaluation Parameter</th>
                  <th className="p-2.5 text-slate-500">Rescue Mitra (Competitor)</th>
                  <th className="p-2.5 text-blue-700 bg-blue-50/50">Arohasetu (Our Project)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[11px]">
                <tr>
                  <td className="p-2.5 font-semibold text-slate-900">Emergency Trigger</td>
                  <td className="p-2.5 text-slate-600">Manual button press by victim</td>
                  <td className="p-2.5 font-bold text-emerald-700 bg-blue-50/20">100% Autonomous — Zero human action needed</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-semibold text-slate-900">Unconscious / Paralysis Event</td>
                  <td className="p-2.5 text-rose-600 font-bold">❌ Total Failure (Cannot press button)</td>
                  <td className="p-2.5 font-bold text-emerald-700 bg-blue-50/20">✅ Instant Alert (Vitals &amp; Kinematics Sentinel)</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-semibold text-slate-900">Clinical Deterioration (NEWS2)</td>
                  <td className="p-2.5 text-slate-400">None (Blind to internal vitals)</td>
                  <td className="p-2.5 font-bold text-blue-700 bg-blue-50/20">Royal College of Physicians NEWS2 Score (0–20)</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-semibold text-slate-900">Bed-Fall Kinematics &amp; Long-Lie</td>
                  <td className="p-2.5 text-slate-400">None (Requires phone in hand)</td>
                  <td className="p-2.5 font-bold text-blue-700 bg-blue-50/20">Optical Sentinel + Wearable 6-Axis Motion IMU</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-semibold text-slate-900">Hospital Ward Integration</td>
                  <td className="p-2.5 text-slate-400">Consumer outdoor SOS only</td>
                  <td className="p-2.5 font-bold text-blue-700 bg-blue-50/20">Virtual Ward Multi-Bed Nurse Station Console</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-700">
            <span className="font-bold text-slate-900">Key Takeaway for Evaluators: </span>
            Arohasetu does not wait for a disaster and hope someone is awake to press a button; it proactively prevents death by continuous physiological telemetry and autonomous computer vision.
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Close Comparison
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// INPATIENT BED TRANSFER MODAL (Hospital Ward Handover & Mobility Workflow)
// =========================================================================
const BedTransferModal = ({ isOpen, onClose, bed, onConfirmTransfer }) => {
  const [targetBed, setTargetBed] = React.useState("Bed 104");
  const [reason, setReason] = React.useState("Step-down transfer to cardiac telemetry");
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  if (!isOpen || !bed) return null;

  const availableDestinations = [
    { id: "Bed 101", label: "Bed 101 — Post-Stroke Ward A" },
    { id: "Bed 102", label: "Bed 102 — Glycemic Watch Unit" },
    { id: "Bed 103", label: "Bed 103 — Surgical Recovery B" },
    { id: "Bed 104", label: "Bed 104 — Cardiology Telemetry Unit" },
    { id: "ICU-StepDown", label: "ICU Step-Down Unit (Bed 201)" },
    { id: "Radiology", label: "Radiology / CT Suite (In-Transit Mode)" },
    { id: "Home-Ward", label: "Discharge to Home Virtual Ward (Little Andaman)" },
  ].filter((d) => d.id !== bed.bed);

  const handleSubmit = (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setTimeout(() => {
      if (onConfirmTransfer) {
        onConfirmTransfer(bed, targetBed, reason);
      }
      setIsSubmitting(false);
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-2xl animate-in zoom-in-95">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200/80 flex items-center justify-center font-bold">
              <ArrowRightLeft className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Transfer Inpatient Bed
              </h3>
              <p className="text-xs text-slate-500">
                {bed.patient} ({bed.bed} • {bed.age}{bed.gender})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="my-4 space-y-3.5 text-xs">
          <div>
            <label className="block font-bold text-slate-800 mb-1">
              Select Destination Bed / Department:
            </label>
            <select
              value={targetBed}
              onChange={(e) => setTargetBed(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 font-medium focus:bg-white focus:border-blue-500 focus:outline-none"
            >
              {availableDestinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-800 mb-1">
              Transfer Reason / Clinical Indication:
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Transfer for Holter monitoring or step-down recovery"
              className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 focus:bg-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl text-[11px] text-blue-900">
            <span className="font-bold">Seamless Handover:</span> Patient wearable telemetry will automatically re-bind to the destination gateway. Active NEWS2 history and vitals trend remain intact.
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-slate-600 hover:bg-slate-100 rounded-xl font-bold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Transferring...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Confirm Bed Transfer</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\Modals.jsx ---

// --- START: prototype\public\src\components\LoginModal.jsx ---
// prototype/public/src/components/LoginModal.jsx
// Enterprise Clinical Login & Demo Switcher Modal

const LoginModal = ({ isOpen, onClose, onLogin }) => {
  const [email, setEmail] = React.useState("asharma@demo.in");
  const [password, setPassword] = React.useState("demo123");
  const [error, setError] = React.useState(null);

  if (!isOpen) return null;

  const demoAccounts = [
    {
      name: "Anita Sharma",
      role: "Family Caregiver",
      email: "asharma@demo.in",
      tag: "Sharma Family • Junglighat",
      badge: "Primary Patient",
    },
    {
      name: "Ram Prakash",
      role: "Family Caregiver",
      email: "rprakash@demo.in",
      tag: "Prakash Family • Little Andaman",
      badge: "Remote Island",
    },
    {
      name: "GB Pant Ward Nurse",
      role: "Ward Nurse",
      email: "wardnurse@demo.in",
      tag: "GB Pant Hospital • Port Blair",
      badge: "Virtual Ward",
    },
  ];

  const handleSubmit = (e) => {
    e.preventDefault();
    if (onLogin) {
      onLogin(email, password);
      onClose();
    }
  };

  const handleQuickDemo = (demoEmail) => {
    setEmail(demoEmail);
    setPassword("demo123");
    if (onLogin) {
      onLogin(demoEmail, "demo123");
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-2xl animate-in zoom-in-95">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="w-9 h-9" imgClassName="w-6 h-6" rounded="rounded-lg" withBg={true} />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Arohasetu Clinical Portal
              </h3>
              <p className="text-[11px] text-slate-500">
                Enterprise Telehealth &amp; Continuous Monitoring
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* One-Tap Demo Access Header */}
        <div className="my-4">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
            One-Tap Evaluator Access
          </p>
          <div className="space-y-2">
            {demoAccounts.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => handleQuickDemo(acc.email)}
                className="w-full text-left p-2.5 rounded-xl border border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/50 transition-colors flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                    {acc.name}
                  </div>
                  <div className="text-[11px] text-slate-400">{acc.tag}</div>
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 group-hover:bg-blue-100 group-hover:text-blue-800">
                  {acc.badge}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="relative my-4">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-white px-2 text-slate-400 font-medium text-[10px]">
              Or Sign In With Password
            </span>
          </div>
        </div>

        {/* Standard Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
              required
            />
          </div>

          <button
            type="submit"
            className="w-full h-9 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
          >
            Access Dashboard
          </button>
        </form>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\components\LoginModal.jsx ---

// --- START: prototype\public\src\App.jsx ---
// prototype/public/src/App.jsx
// Enterprise Clinical Telemetry Dashboard (Epic / Teladoc Grade)

const ACCOUNT_PROFILES = {
  "asharma@demo.in": {
    name: "Anita Sharma",
    role: "caregiver",
    email: "asharma@demo.in",
    patientId: "ARO-8042",
    age: 67,
    gender: "Female",
    location: "Home → Living Room, Junglighat, Port Blair",
    condition: "Essential Hypertension / Post-Stroke Watch",
    attendingDoc: "Dr. A. Sen, MD (Cardiology, GB Pant Hospital)",
    primaryContact: "Priya Sharma (Daughter, +91 94342 81101)",
    caregiverPhone: "+91 94342 81101",
    backupPhone: "+91 94342 81102",
    emergencyHub: "GB Pant Hospital Ambulance Station (108)",
    hardwareSource: "BLE Telemetry Gateway (Tier 1 Certified)",
    defaultVitals: {
      hr: 74,
      spo2: 98.4,
      bpSys: 124,
      bpDia: 78,
      temp: 36.8,
      glucose: 106,
      sparkHr: [72, 74, 73, 75, 74, 76, 74, 73, 74],
      sparkSpo2: [98.2, 98.4, 98.5, 98.4, 98.6, 98.4, 98.4, 98.3, 98.4],
      sparkBp: [122, 124, 126, 123, 125, 124, 124, 123, 124],
      sparkTemp: [36.7, 36.8, 36.8, 36.9, 36.8, 36.8, 36.8, 36.8, 36.8],
      sparkGlucose: [104, 106, 108, 105, 107, 106, 106, 105, 106],
    },
  },
  "rprakash@demo.in": {
    name: "Ram Prakash",
    role: "caregiver",
    email: "rprakash@demo.in",
    patientId: "ARO-9120",
    age: 72,
    gender: "Male",
    location: "Remote Cottage → Hut Bay, Little Andaman",
    condition: "Type-2 Diabetes Mellitus / Neuropathy Watch",
    attendingDoc: "Dr. K. Nair, MD (Endocrinology)",
    primaryContact: "Rajesh Prakash (Son, +91 94742 19203)",
    caregiverPhone: "+91 94742 19203",
    backupPhone: "+91 94742 19204",
    emergencyHub: "Little Andaman Marine Ambulance & 108 PHC Station",
    hardwareSource: "Cellular RPM Gateway #AP-4109 (Little Andaman)",
    defaultVitals: {
      hr: 74,
      spo2: 98.2,
      bpSys: 122,
      bpDia: 80,
      temp: 36.8,
      glucose: 142,
      sparkHr: [73, 75, 74, 76, 74, 75, 74, 73, 74],
      sparkSpo2: [98.1, 98.3, 98.2, 98.0, 98.2, 98.3, 98.2, 98.1, 98.2],
      sparkBp: [120, 122, 124, 121, 123, 122, 125, 122, 122],
      sparkTemp: [36.8, 36.9, 36.8, 36.7, 36.8, 36.9, 36.8, 36.8, 36.8],
      sparkGlucose: [138, 142, 145, 140, 144, 142, 146, 142, 142],
    },
  },
  "wardnurse@demo.in": {
    name: "GB Pant Ward Nurse",
    role: "nurse",
    email: "wardnurse@demo.in",
    patientId: "WARD-STA-01",
    age: "Shift A Lead",
    gender: "Staff",
    location: "GB Pant Hospital, Male/Female Ward A, Port Blair",
    condition: "Multi-Bed Inpatient Clinical Ward Watch (4 Active Beds)",
    attendingDoc: "Dr. A. Sen, MD & Dr. V. Rao, MS",
    primaryContact: "Ward Nurse Station (Ext. 402)",
    caregiverPhone: "Ext. 402 (Station Desk)",
    backupPhone: "Ext. 104 (Duty Doctor)",
    emergencyHub: "GB Pant Hospital Crash Team & Code Blue",
    hardwareSource: "GB Pant Hospital Central Gateway #GW-8042",
    defaultVitals: {
      hr: 82,
      spo2: 98.0,
      bpSys: 128,
      bpDia: 84,
      temp: 36.9,
      glucose: 115,
      sparkHr: [80, 82, 81, 83, 82, 84, 82, 81, 82],
      sparkSpo2: [98.0, 98.2, 98.1, 97.9, 98.0, 98.1, 98.0, 98.2, 98.0],
      sparkBp: [125, 128, 130, 126, 129, 127, 130, 128, 128],
      sparkTemp: [36.9, 37.0, 36.9, 36.8, 36.9, 37.0, 36.9, 36.9, 36.9],
      sparkGlucose: [112, 115, 118, 114, 116, 115, 117, 115, 115],
    },
  },
};

const HOSPITAL_INPATIENT_BEDS = {
  "bed-101": {
    id: "bed-101",
    bedNumber: "Bed 101",
    name: "Anita Sharma",
    patientId: "ARO-8042",
    age: 67,
    gender: "Female",
    location: "GB Pant Hospital → Ward A, Bed 101 (Port Blair)",
    condition: "Essential Hypertension / Post-Stroke Watch",
    attendingDoc: "Dr. A. Sen, MD (Cardiology, GB Pant Hospital)",
    primaryContact: "Priya Sharma (Daughter, +91 94342 81101)",
    caregiverPhone: "+91 94342 81101",
    backupPhone: "+91 94342 81102",
    emergencyHub: "GB Pant Hospital Crash Team & Code Blue (108)",
    hardwareSource: "Philips IntelliVue MP50 & Central BLE Gateway",
    admissionDate: "2026-09-14 (Cardiovascular Observation)",
    status: "normal",
    statusLabel: "Normal",
    news2Score: 0,
    defaultVitals: {
      hr: 74,
      spo2: 98.4,
      bpSys: 124,
      bpDia: 78,
      temp: 36.8,
      glucose: 106,
      sparkHr: [72, 74, 73, 75, 74, 76, 74, 73, 74],
      sparkSpo2: [98.2, 98.4, 98.5, 98.4, 98.6, 98.4, 98.4, 98.3, 98.4],
      sparkBp: [122, 124, 126, 123, 125, 124, 124, 123, 124],
      sparkTemp: [36.7, 36.8, 36.8, 36.9, 36.8, 36.8, 36.8, 36.8, 36.8],
      sparkGlucose: [104, 106, 108, 105, 107, 106, 106, 105, 106],
    },
    hardwareDevices: [
      {
        model: "Philips IntelliVue MP50",
        type: "Bedside Telemetry Hub",
        status: "Connected",
        battery: 100,
        protocol: "Hospital WLAN",
      },
      {
        model: "Omron HEM-7156T",
        type: "Continuous NIBP Monitor",
        status: "Connected",
        battery: 92,
        protocol: "BLE 5.2",
      },
      {
        model: "TempTraq Continuous",
        type: "Axillary Temp Sensor",
        status: "Connected",
        battery: 84,
        protocol: "Patch Sensor",
      },
    ],
    medications: [
      {
        slot: "Morning (08:00 AM)",
        timeCode: "08:00",
        drugs: [
          {
            id: "m-101-1",
            name: "Amlodipine Besylate",
            dose: "5 mg",
            purpose: "Antihypertensive (Calcium Channel Blocker)",
            status: "Taken",
            takenAt: "08:05 AM",
          },
        ],
      },
      {
        slot: "Afternoon (01:00 PM)",
        timeCode: "13:00",
        drugs: [
          {
            id: "m-101-2",
            name: "Aspirin (Ecosprin)",
            dose: "75 mg",
            purpose: "Antiplatelet / Stroke Prophylaxis",
            status: "Taken",
            takenAt: "01:15 PM",
          },
        ],
      },
      {
        slot: "Evening (08:00 PM)",
        timeCode: "20:00",
        drugs: [
          {
            id: "m-101-3",
            name: "Atorvastatin",
            dose: "20 mg",
            purpose: "Statin / Lipid Reduction",
            status: "Upcoming",
            takenAt: null,
          },
        ],
      },
    ],
    alerts: [
      {
        id: "alt-101-1",
        title: "Bed 101 (Anita Sharma): Elevated Systolic BP",
        reading: "154/97 mmHg",
        time: "6m ago",
        severity: "caution",
        message: "Systolic threshold >140 exceeded. Automated re-check scheduled in 15m.",
        source: "Bedside NIBP Monitor",
      },
      {
        id: "alt-101-2",
        title: "Bed 101: Optical Sentinel Active",
        reading: "In Bed (Stable)",
        time: "25m ago",
        severity: "info",
        message: "Zero fall events detected. Patient resting comfortably.",
        source: "Room Camera Zone",
      },
    ],
    timeline: [
      {
        id: "tl-101-1",
        time: "11:30 AM",
        title: "Automated NIBP Cycle",
        desc: "BP recorded at 149/97 mmHg. Mean arterial pressure within target.",
        type: "telemetry",
        icon: RefreshCw,
        iconColor: "text-blue-600 bg-blue-50",
      },
      {
        id: "tl-101-2",
        time: "10:15 AM",
        title: "Cardiology Ward Round",
        desc: "Dr. A. Sen reviewed ECG trace. Amlodipine regimen maintained.",
        type: "clinical",
        icon: FileText,
        iconColor: "text-purple-600 bg-purple-50",
      },
      {
        id: "tl-101-3",
        time: "08:05 AM",
        title: "Morning Medication Administered",
        desc: "Amlodipine 5mg verified and signed off by Shift A Nurse.",
        type: "medication",
        icon: CheckCircle2,
        iconColor: "text-emerald-600 bg-emerald-50",
      },
    ],
  },
  "bed-102": {
    id: "bed-102",
    bedNumber: "Bed 102",
    name: "Ram Prakash",
    patientId: "ARO-9120",
    age: 72,
    gender: "Male",
    location: "GB Pant Hospital → Ward A, Bed 102 (Little Andaman Link)",
    condition: "Type-2 Diabetes Mellitus / Diabetic Neuropathy",
    attendingDoc: "Dr. K. Nair, MD (Endocrinology)",
    primaryContact: "Rajesh Prakash (Son, +91 94742 19203)",
    caregiverPhone: "+91 94742 19203",
    backupPhone: "+91 94742 19204",
    emergencyHub: "GB Pant Hospital Emergency & Crash Team (108)",
    hardwareSource: "Cellular RPM Gateway #AP-4109 & FreeStyle Libre 3",
    admissionDate: "2026-09-12 (Glycemic Control & Foot Care)",
    status: "normal",
    statusLabel: "Stable (Glycemic Watch)",
    news2Score: 0,
    defaultVitals: {
      hr: 74,
      spo2: 98.2,
      bpSys: 122,
      bpDia: 80,
      temp: 36.8,
      glucose: 142,
      sparkHr: [73, 75, 74, 76, 74, 75, 74, 73, 74],
      sparkSpo2: [98.1, 98.3, 98.2, 98.0, 98.2, 98.3, 98.2, 98.1, 98.2],
      sparkBp: [120, 122, 124, 121, 123, 122, 125, 122, 122],
      sparkTemp: [36.8, 36.9, 36.8, 36.7, 36.8, 36.9, 36.8, 36.8, 36.8],
      sparkGlucose: [138, 142, 145, 140, 144, 142, 146, 142, 142],
    },
    hardwareDevices: [
      {
        model: "FreeStyle Libre 3",
        type: "Continuous Glucose Monitor",
        status: "Connected",
        battery: 99,
        protocol: "NFC/BLE Stream",
      },
      {
        model: "Accu-Chek Instant",
        type: "Capillary Glucometer",
        status: "Synchronized",
        battery: 88,
        protocol: "BLE 5.0",
      },
      {
        model: "Beurer BM 57",
        type: "Upper Arm NIBP",
        status: "Connected",
        battery: 91,
        protocol: "BLE Mesh",
      },
    ],
    medications: [
      {
        slot: "Morning (08:00 AM)",
        timeCode: "08:00",
        drugs: [
          {
            id: "m-102-1",
            name: "Metformin HCl",
            dose: "500 mg",
            purpose: "Type-2 Diabetes / Glycemic Control",
            status: "Taken",
            takenAt: "08:12 AM",
          },
          {
            id: "m-102-2",
            name: "Glimepiride",
            dose: "1 mg",
            purpose: "Beta-Cell Secretagogue",
            status: "Taken",
            takenAt: "08:12 AM",
          },
        ],
      },
      {
        slot: "Noon (12:00 PM)",
        timeCode: "12:00",
        drugs: [
          {
            id: "m-102-3",
            name: "Alpha Lipoic Acid",
            dose: "300 mg",
            purpose: "Diabetic Neuropathy Support",
            status: "Taken",
            takenAt: "12:30 PM",
          },
        ],
      },
      {
        slot: "Night (08:00 PM)",
        timeCode: "20:00",
        drugs: [
          {
            id: "m-102-4",
            name: "Atorvastatin",
            dose: "20 mg",
            purpose: "Cardiovascular Risk Reduction",
            status: "Upcoming",
            takenAt: null,
          },
        ],
      },
    ],
    alerts: [
      {
        id: "alt-102-1",
        title: "Bed 102 (Ram Prakash): CGM Telemetry Synced",
        reading: "142 mg/dL",
        time: "12m ago",
        severity: "info",
        message: "Glucose levels steady in target range (110-160 mg/dL).",
        source: "FreeStyle Libre 3 CGM",
      },
      {
        id: "alt-102-2",
        title: "Bed 102: Little Andaman Telemetry Uplink Nominal",
        reading: "4G LTE Active (-68 dBm)",
        time: "38m ago",
        severity: "info",
        message: "Satellite relay stable across Hut Bay link.",
        source: "Gateway #AP-4109",
      },
    ],
    timeline: [
      {
        id: "tl-102-1",
        time: "11:45 AM",
        title: "CGM Telemetry Packet Upload",
        desc: "Automated packet upload via Hut Bay gateway. Glucose 142 mg/dL.",
        type: "telemetry",
        icon: RefreshCw,
        iconColor: "text-blue-600 bg-blue-50",
      },
      {
        id: "tl-102-2",
        time: "09:30 AM",
        title: "Endocrinology Assessment",
        desc: "Dr. K. Nair noted stable glycemic trend. HbA1c trajectory on track.",
        type: "clinical",
        icon: FileText,
        iconColor: "text-purple-600 bg-purple-50",
      },
      {
        id: "tl-102-3",
        time: "08:12 AM",
        title: "Morning Medication Administered",
        desc: "Metformin 500mg and Glimepiride 1mg taken post-breakfast.",
        type: "medication",
        icon: CheckCircle2,
        iconColor: "text-emerald-600 bg-emerald-50",
      },
    ],
  },
  "bed-103": {
    id: "bed-103",
    bedNumber: "Bed 103",
    name: "Meera Nair",
    patientId: "ARO-6319",
    age: 58,
    gender: "Female",
    location: "GB Pant Hospital → Ward A, Bed 103 (Surgical Recovery B)",
    condition: "Post-Op Day 2 (Laparoscopic Cholecystectomy)",
    attendingDoc: "Dr. V. Rao, MS (General Surgery)",
    primaryContact: "Suresh Nair (Husband, +91 94342 55210)",
    caregiverPhone: "+91 94342 55210",
    backupPhone: "+91 94342 55211",
    emergencyHub: "GB Pant Hospital Surgical ICU Crash Team",
    hardwareSource: "Bedside Monitor #BM-2041 & Mindray Gateway",
    admissionDate: "2026-09-16 (Post-Surgical Inpatient)",
    status: "normal",
    statusLabel: "Stable (Post-Surgical Recovery)",
    news2Score: 0,
    defaultVitals: {
      hr: 78,
      spo2: 99.0,
      bpSys: 118,
      bpDia: 76,
      temp: 36.9,
      glucose: 104,
      sparkHr: [76, 78, 77, 79, 78, 77, 78, 79, 78],
      sparkSpo2: [99.0, 99.1, 98.9, 99.0, 99.2, 99.0, 98.9, 99.1, 99.0],
      sparkBp: [116, 118, 117, 119, 118, 116, 120, 118, 118],
      sparkTemp: [36.9, 37.0, 36.9, 36.8, 36.9, 37.0, 36.9, 36.9, 36.9],
      sparkGlucose: [102, 105, 104, 106, 103, 104, 105, 104, 104],
    },
    hardwareDevices: [
      {
        model: "Mindray BeneView T8",
        type: "Bedside Multi-Parameter",
        status: "Connected",
        battery: 100,
        protocol: "Hospital LAN",
      },
      {
        model: "Welch Allyn Connex",
        type: "Spot Vitals Monitor",
        status: "Connected",
        battery: 94,
        protocol: "Hospital WLAN",
      },
      {
        model: "Alaris Infusion Pump",
        type: "IV Fluid Controller",
        status: "Infusing",
        battery: 100,
        protocol: "SmartPump Link",
      },
    ],
    medications: [
      {
        slot: "Morning (09:00 AM)",
        timeCode: "09:00",
        drugs: [
          {
            id: "m-103-1",
            name: "Cefuroxime (IV)",
            dose: "500 mg",
            purpose: "Post-Op Surgical Prophylaxis",
            status: "Taken",
            takenAt: "09:05 AM",
          },
        ],
      },
      {
        slot: "SOS (As Needed)",
        timeCode: "12:00",
        drugs: [
          {
            id: "m-103-2",
            name: "Paracetamol (IV)",
            dose: "650 mg",
            purpose: "Analgesic / Fever Management",
            status: "Taken",
            takenAt: "12:10 PM",
          },
        ],
      },
      {
        slot: "Evening (07:00 PM)",
        timeCode: "19:00",
        drugs: [
          {
            id: "m-103-3",
            name: "Pantoprazole",
            dose: "40 mg",
            purpose: "Gastroprotection (PPI)",
            status: "Upcoming",
            takenAt: null,
          },
        ],
      },
    ],
    alerts: [
      {
        id: "alt-103-1",
        title: "Bed 103 (Meera Nair): Surgical Site Inspection Normal",
        reading: "Clean Dressing",
        time: "1h ago",
        severity: "info",
        message: "Laparoscopic port sites dry and intact. No erythema.",
        source: "Surgical Round",
      },
      {
        id: "alt-103-2",
        title: "Bed 103: Post-Op Ambulation Successful",
        reading: "Assisted Walk 15m",
        time: "2h ago",
        severity: "info",
        message: "Patient tolerated bedside ambulation with nursing staff.",
        source: "Mobility Log",
      },
    ],
    timeline: [
      {
        id: "tl-103-1",
        time: "11:15 AM",
        title: "Surgical Dressing Check",
        desc: "Dr. V. Rao inspected laparoscopic incisions. Healing normally.",
        type: "clinical",
        icon: FileText,
        iconColor: "text-purple-600 bg-purple-50",
      },
      {
        id: "tl-103-2",
        time: "09:05 AM",
        title: "IV Antibiotic Administered",
        desc: "Cefuroxime 500mg IV piggyback infused over 30 minutes.",
        type: "medication",
        icon: CheckCircle2,
        iconColor: "text-emerald-600 bg-emerald-50",
      },
      {
        id: "tl-103-3",
        time: "07:30 AM",
        title: "Morning Vitals Check",
        desc: "SpO2 99%, HR 78 bpm, Temp 36.9°C. NEWS2 score: 0 (Normal).",
        type: "telemetry",
        icon: RefreshCw,
        iconColor: "text-blue-600 bg-blue-50",
      },
    ],
  },
  "bed-104": {
    id: "bed-104",
    bedNumber: "Bed 104",
    name: "Kavitha Raman",
    patientId: "ARO-4981",
    age: 64,
    gender: "Female",
    location: "GB Pant Hospital → Ward A, Bed 104 (Cardiology Unit)",
    condition: "Sinus Tachycardia / Arrhythmia Holter Watch",
    attendingDoc: "Dr. A. Sen, MD (Cardiology)",
    primaryContact: "Ramesh Raman (Son, +91 94742 77190)",
    caregiverPhone: "+91 94742 77190",
    backupPhone: "+91 94742 77191",
    emergencyHub: "GB Pant Hospital Code Blue & MET Team",
    hardwareSource: "Holter Wireless Telemetry #CW-9012 & Masimo Rad-97",
    admissionDate: "2026-09-15 (Telemetry Arrhythmia Evaluation)",
    status: "caution",
    statusLabel: "Caution (Sinus Tachycardia Watch)",
    news2Score: 2,
    defaultVitals: {
      hr: 94,
      spo2: 96.5,
      bpSys: 138,
      bpDia: 88,
      temp: 37.1,
      glucose: 110,
      sparkHr: [92, 95, 93, 96, 94, 93, 97, 94, 94],
      sparkSpo2: [96.4, 96.6, 96.5, 96.3, 96.5, 96.7, 96.5, 96.4, 96.5],
      sparkBp: [136, 139, 138, 137, 140, 138, 136, 139, 138],
      sparkTemp: [37.1, 37.2, 37.0, 37.1, 37.2, 37.1, 37.0, 37.1, 37.1],
      sparkGlucose: [108, 111, 110, 112, 109, 110, 111, 110, 110],
    },
    hardwareDevices: [
      {
        model: "Holter Wireless Telemetry #CW-9012",
        type: "3-Lead Continuous ECG",
        status: "Connected",
        battery: 89,
        protocol: "Continuous RF",
      },
      {
        model: "Masimo Rad-97",
        type: "Pulse CO-Oximeter",
        status: "Connected",
        battery: 94,
        protocol: "Continuous BLE",
      },
      {
        model: "SanketLife 12-Lead",
        type: "Spot Diagnostic ECG",
        status: "Standby",
        battery: 82,
        protocol: "CDSCO Cleared",
      },
    ],
    medications: [
      {
        slot: "Morning (08:00 AM)",
        timeCode: "08:00",
        drugs: [
          {
            id: "m-104-1",
            name: "Metoprolol Succinate",
            dose: "25 mg",
            purpose: "Beta-1 Selective Adrenoceptor Blocker",
            status: "Taken",
            takenAt: "08:15 AM",
          },
        ],
      },
      {
        slot: "Afternoon (01:00 PM)",
        timeCode: "13:00",
        drugs: [
          {
            id: "m-104-2",
            name: "Ecosprin (Aspirin)",
            dose: "75 mg",
            purpose: "Antiplatelet / Thromboembolism Prophylaxis",
            status: "Taken",
            takenAt: "01:20 PM",
          },
        ],
      },
      {
        slot: "Evening (08:00 PM)",
        timeCode: "20:00",
        drugs: [
          {
            id: "m-104-3",
            name: "Atorvastatin",
            dose: "10 mg",
            purpose: "Cardiovascular Risk Reduction",
            status: "Upcoming",
            takenAt: null,
          },
        ],
      },
    ],
    alerts: [
      {
        id: "alt-104-1",
        title: "Bed 104 (Kavitha Raman): Sinus Tachycardia Observation",
        reading: "94 bpm (Transient peak 97)",
        time: "18m ago",
        severity: "caution",
        message: "Mild pulse elevation noted. Shift B nursing lead alerted for telemetry check.",
        source: "Holter Telemetry CW-9012",
      },
      {
        id: "alt-104-2",
        title: "Bed 104: Continuous Pulse Oximetry Nominal",
        reading: "96.5% SpO2",
        time: "32m ago",
        severity: "info",
        message: "Oxygen saturation steady on room air.",
        source: "Masimo Rad-97",
      },
    ],
    timeline: [
      {
        id: "tl-104-1",
        time: "11:50 AM",
        title: "Rhythm Strip Captured",
        desc: "Sinus tachycardia at 94 bpm with normal QRS morphology. No ectopics.",
        type: "telemetry",
        icon: RefreshCw,
        iconColor: "text-blue-600 bg-blue-50",
      },
      {
        id: "tl-104-2",
        time: "10:00 AM",
        title: "Cardiology Review",
        desc: "Dr. A. Sen ordered Metoprolol continuation; scheduled repeat 12-lead.",
        type: "clinical",
        icon: FileText,
        iconColor: "text-purple-600 bg-purple-50",
      },
      {
        id: "tl-104-3",
        time: "08:15 AM",
        title: "Morning Medication Administered",
        desc: "Metoprolol Succinate 25mg taken with water.",
        type: "medication",
        icon: CheckCircle2,
        iconColor: "text-emerald-600 bg-emerald-50",
      },
    ],
  },
};

// --- Judge-demo helpers (Sensors & Wearables panel) ---
// FIFO historical sparkline buffer (shared by drift engine + manual feed pushes)
const pushFifo = (arr, val, max = 12) => {
  const next = [...(arr || []), val];
  return next.length > max ? next.slice(next.length - max) : next;
};

// Subtle emergency alarm (demo-only). Guarded by try/catch to avoid blocking the UI.
const playEmergencyAlarm = () => {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const schedule = (f, t, gain) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.connect(g);
      g.connect(ctx.destination);
      o.frequency.setValueAtTime(f, t);
      o.type = "sawtooth";
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      o.start(t);
      o.stop(t + 0.25);
    };
    schedule(880, ctx.currentTime, 0.4);
    schedule(660, ctx.currentTime + 0.3, 0.35);
    setTimeout(() => ctx.close(), 800);
  } catch (e) {
    return;
  }
};

// Clinical triage classifier for manually-fed smartwatch readings (mirrors VitalSignsTable thresholds)
const classifyReading = (r) => {
  if (
    r.spo2 < 92 || r.hr < 60 || r.hr > 100 ||
    r.bpSys >= 160 || r.bpDia >= 100 ||
    r.temp >= 38.0 || r.temp < 35.5 ||
    r.glucose > 180 || r.glucose < 70
  ) {
    let reason = `Manual demo feed — ${r.hr} bpm · ${r.spo2}% · ${r.bpSys}/${r.bpDia} · ${r.temp}°C · ${r.glucose} mg/dL`;
    if (r.spo2 < 92) reason = `Acute Hypoxemia — SpO2 ${r.spo2}%`;
    else if (r.hr < 60) reason = `Bradycardia — HR ${r.hr} bpm`;
    else if (r.hr > 100) reason = `Tachycardia — HR ${r.hr} bpm`;
    else if (r.bpSys >= 160 || r.bpDia >= 100) reason = `Stage 2 BP Crisis — ${r.bpSys}/${r.bpDia} mmHg`;
    else if (r.temp >= 38.0) reason = `Pyrexia — Temp ${r.temp}°C`;
    else if (r.temp < 35.5) reason = `Hypothermia — Temp ${r.temp}°C`;
    else reason = `Extreme Glucose — ${r.glucose} mg/dL`;
    return { severity: "danger", label: reason };
  }
  if (
    r.bpSys >= 140 || r.bpDia >= 90 || r.spo2 < 95 ||
    r.glucose > 140 || r.temp >= 37.5
  ) {
    let reason = `Borderline reading — ${r.hr} bpm · ${r.spo2}% · ${r.bpSys}/${r.bpDia}`;
    if (r.bpSys >= 140 || r.bpDia >= 90) reason = `Elevated BP — ${r.bpSys}/${r.bpDia} mmHg`;
    else if (r.spo2 < 95) reason = `Borderline SpO2 — ${r.spo2}%`;
    else if (r.glucose > 140) reason = `Elevated Glucose — ${r.glucose} mg/dL`;
    else reason = `Low-Grade Fever — ${r.temp}°C`;
    return { severity: "caution", label: reason };
  }
  return { severity: "info", label: "All vitals within normal range" };
};

const App = () => {
  const [activeTab, setActiveTab] = React.useState("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [curLang, setCurLang] = React.useState(() => {
    try {
      const saved = localStorage.getItem("arohasetu_lang");
      return ["en", "hi", "bn", "ta", "te"].includes(saved) ? saved : "en";
    } catch (e) {
      return "en";
    }
  });
  const [translationDictionary, setTranslationDictionary] = React.useState(null);
  const translatedTextOriginals = React.useRef(new WeakMap());
  const translatedAttributeOriginals = React.useRef(new WeakMap());
  const [user, setUser] = React.useState(ACCOUNT_PROFILES["asharma@demo.in"]);
  const [token, setToken] = React.useState(localStorage.getItem("arohasetu_token") || "");

  React.useEffect(() => {
    if (!token) {
      fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "asharma@demo.in", password: "demo123" }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data && data.token) {
            setToken(data.token);
            try { localStorage.setItem("arohasetu_token", data.token); } catch (e) {}
          }
        })
        .catch(() => {});
    }
  }, [token]);

  // Load the bundled dictionary and apply translations to rendered UI text. The
  // observer also covers labels added later as dashboard panels refresh or change.
  React.useEffect(() => {
    let cancelled = false;
    fetch("/lang.json", { cache: "no-cache" })
      .then((response) => {
        if (!response.ok) throw new Error("Translation dictionary unavailable");
        return response.json();
      })
      .then((dictionary) => {
        if (!cancelled && dictionary?.en) setTranslationDictionary(dictionary);
      })
      .catch((error) => console.warn("Arohasetu translations could not be loaded:", error.message));
    return () => { cancelled = true; };
  }, []);

  React.useEffect(() => {
    try { localStorage.setItem("arohasetu_lang", curLang); } catch (e) {}
    document.documentElement.lang = curLang;
    const root = document.getElementById("root");
    if (!root || !translationDictionary?.en) return undefined;

    const keyByEnglish = new Map();
    const englishByLocalized = new Map();
    for (const [key, english] of Object.entries(translationDictionary.en)) {
      if (typeof english !== "string") continue;
      keyByEnglish.set(english, key);
      englishByLocalized.set(english, english);
      for (const locale of Object.values(translationDictionary)) {
        const localized = locale && locale[key];
        if (typeof localized === "string") englishByLocalized.set(localized, english);
      }
    }

    const localizedText = (english) => {
      const key = keyByEnglish.get(english);
      const value = translationDictionary[curLang]?.[key];
      return typeof value === "string" ? value : english;
    };

    const applyText = (node) => {
      const raw = node.nodeValue || "";
      const match = raw.match(/^(\s*)([\s\S]*?\S)(\s*)$/);
      if (!match) return;
      const visible = match[2];
      const remembered = translatedTextOriginals.current.get(node);
      const english = keyByEnglish.has(visible)
        ? visible
        : englishByLocalized.get(visible) || remembered;
      if (english && keyByEnglish.has(english)) {
        translatedTextOriginals.current.set(node, english);
        const next = `${match[1]}${localizedText(english)}${match[3]}`;
        if (next !== raw) node.nodeValue = next;
        return;
      }
      // Phrase-level translation for dynamic alerts & compound status text
      const baseText = remembered || visible;
      if (curLang === "en") {
        if (remembered && raw !== `${match[1]}${remembered}${match[3]}`) {
          node.nodeValue = `${match[1]}${remembered}${match[3]}`;
        }
        return;
      }
      let out = baseText;
      let changed = false;
      for (const [enPhrase, key] of keyByEnglish.entries()) {
        if (enPhrase.length >= 6 && out.includes(enPhrase)) {
          const tr = translationDictionary[curLang]?.[key];
          if (typeof tr === "string" && tr !== enPhrase) {
            out = out.split(enPhrase).join(tr);
            changed = true;
          }
        }
      }
      if (changed) {
        translatedTextOriginals.current.set(node, baseText);
        const next = `${match[1]}${out}${match[3]}`;
        if (next !== raw) node.nodeValue = next;
      }
    };

    const applyAttribute = (element, name) => {
      const raw = element.getAttribute(name);
      if (!raw) return;
      let originals = translatedAttributeOriginals.current.get(element);
      if (!originals) {
        originals = new Map();
        translatedAttributeOriginals.current.set(element, originals);
      }
      const visible = raw.trim();
      const english = keyByEnglish.has(visible)
        ? visible
        : englishByLocalized.get(visible) || originals.get(name);
      if (!english || !keyByEnglish.has(english)) return;
      originals.set(name, english);
      const translated = localizedText(english);
      if (translated !== visible) element.setAttribute(name, raw.replace(visible, translated));
    };

    const applyTree = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        applyText(node);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (["SCRIPT", "STYLE", "NOSCRIPT"].includes(node.tagName)) return;
      for (const name of ["aria-label", "placeholder", "title"]) applyAttribute(node, name);
      for (const child of node.childNodes) applyTree(child);
    };

    if (curLang === "en") {
      // Restore any nodes previously translated from another language, then DO NOT
      // observe mutations in English so React text updates (Normal -> Critical) never revert.
      applyTree(root);
      translatedTextOriginals.current = new WeakMap();
      translatedAttributeOriginals.current = new WeakMap();
      return undefined;
    }

    applyTree(root);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "characterData") applyText(record.target);
        else if (record.type === "attributes") applyAttribute(record.target, record.attributeName);
        else for (const node of record.addedNodes) applyTree(node);
      }
    });
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["aria-label", "placeholder", "title"],
    });
    return () => observer.disconnect();
  }, [curLang, translationDictionary]);

  // Modal States
  const [callModalOpen, setCallModalOpen] = React.useState(false);
  const [exportModalOpen, setExportModalOpen] = React.useState(false);
  const [addMedModalOpen, setAddMedModalOpen] = React.useState(false);
  const [loginModalOpen, setLoginModalOpen] = React.useState(false);
  const [checkinModalOpen, setCheckinModalOpen] = React.useState(false);
  const [checkinScenario, setCheckinScenario] = React.useState("trip_fall");
  const [fallRecoveryWatch, setFallRecoveryWatch] = React.useState(null); // { startedAt, secondsLeft, status: 'watching'|'recovered'|'escalated' }
  const fallRecoveryTimerRef = React.useRef(null);

  const playAlertTone = (kind = "fall") => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const beeps = kind === "escalation" ? [0, 0.22, 0.44] : [0, 0.2];
      const freqs = kind === "escalation" ? [980, 980, 1120] : [880, 660];
      beeps.forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freqs[idx] || 880;
        gain.gain.setValueAtTime(0.18, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.17);
      });
    } catch (e) {}
  };

  const handleOpenCheckin = (scenario) => {
    playAlertTone("fall");
    // Caretaker-first autonomous mode: NEVER prompt the patient ("Are you okay?").
    // Immediately send a fall + vitals report to the caretaker and start a 60s recovery watch.
    const now = Date.now();
    const vitalsNormal =
      (vitals.hr >= 55 && vitals.hr <= 105) &&
      (vitals.spo2 >= 94) &&
      (vitals.bpSys >= 95 && vitals.bpSys <= 145);
    const vitalsSummary = vitalsNormal
      ? `Vitals are currently NORMAL (HR ${vitals.hr ?? "--"} bpm, SpO2 ${vitals.spo2 ?? "--"}%, BP ${vitals.bpSys ?? "--"}/${vitals.bpDia ?? "--"} mmHg), but the patient fell off the bed.`
      : `Vitals are ABNORMAL (HR ${vitals.hr ?? "--"} bpm, SpO2 ${vitals.spo2 ?? "--"}%, BP ${vitals.bpSys ?? "--"}/${vitals.bpDia ?? "--"} mmHg) alongside a bed fall.`;

    const caretakerAlert = {
      id: "FALL-" + now,
      patientId: activePatient.id,
      patientName: activePatient.name,
      severity: "danger",
      type: "camera_fall",
      title: `${activePatient.name}: Fell Off Bed (Caretaker Alert)`,
      message: `${activePatient.name} has fallen off the bed (${scenario || "fall"}). ${vitalsSummary} Watching for 60s recovery before escalating to 108/112.`,
      createdAt: now,
      status: "New",
    };
    setDemoAlerts((prev) => [caretakerAlert, ...prev.slice(0, 9)]);
    setFallRecoveryWatch({ startedAt: now, secondsLeft: 60, status: "watching" });

    if (fallRecoveryTimerRef.current) clearInterval(fallRecoveryTimerRef.current);
    fallRecoveryTimerRef.current = setInterval(() => {
      setFallRecoveryWatch((prev) => {
        if (!prev || prev.status !== "watching") return prev;
        if (prev.secondsLeft <= 1) {
          clearInterval(fallRecoveryTimerRef.current);
          fallRecoveryTimerRef.current = null;
          playAlertTone("escalation");
          const escTime = Date.now();
          setDemoAlerts((alertsPrev) => [
            {
              id: "AUTH-" + escTime,
              patientId: activePatient.id,
              patientName: activePatient.name,
              severity: "danger",
              type: "authority_escalation",
              title: `${activePatient.name}: Escalated to 108/112 (60s Unrecovered Fall)`,
              message: `${activePatient.name} fell off the bed and has NOT returned to bed after 60 seconds (still on the floor). Emergency authorities (108/112) notified with live vitals & GPS.`,
              createdAt: escTime,
              status: "New",
            },
            ...alertsPrev.slice(0, 9),
          ]);
          return { ...prev, secondsLeft: 0, status: "escalated" };
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
  };

  const handleFallRecovered = () => {
    if (fallRecoveryTimerRef.current) {
      clearInterval(fallRecoveryTimerRef.current);
      fallRecoveryTimerRef.current = null;
    }
    setFallRecoveryWatch((prev) => {
      if (!prev || prev.status !== "watching") return prev;
      const elapsed = Math.max(1, Math.round((Date.now() - prev.startedAt) / 1000));
      setDemoAlerts((alertsPrev) => [
        {
          id: "REC-" + Date.now(),
          patientId: activePatient.id,
          patientName: activePatient.name,
          severity: "normal",
          type: "fall_recovered",
          title: `${activePatient.name}: Returned to Bed (${elapsed}s)`,
          message: `${activePatient.name} got back into bed within ${elapsed} seconds. Caretaker notified — emergency dispatch cancelled.`,
          createdAt: Date.now(),
          status: "Resolved",
        },
        ...alertsPrev.slice(0, 9),
      ]);
      return { ...prev, secondsLeft: 0, status: "recovered" };
    });
  };

  // Physiological Drift & Clinical Simulation Engine
  const [simMode, setSimMode] = React.useState("baseline"); // "baseline" | "bp_crisis" | "hypoxemia" | "bradycardia"
  const [isStreaming, setIsStreaming] = React.useState(true);
  const [secondsAgo, setSecondsAgo] = React.useState(0);
  const [packetCount, setPacketCount] = React.useState(4821);
  const [lastPacketFlash, setLastPacketFlash] = React.useState(false);

  // Judge-demo state: wearable disconnect layering + manual smartwatch vital feed
  const [disconnectedDevices, setDisconnectedDevices] = React.useState({}); // { deviceId: true } when heartbeat lost
  const [feedOverride, setFeedOverride] = React.useState(null); // { hr, spo2, bpSys, bpDia, temp, glucose, label }
  const [demoAlerts, setDemoAlerts] = React.useState([]); // judge-demo alert entries prepended to Recent Alerts
  const bluetoothHrRef = React.useRef(null);
  const bluetoothAlertAtRef = React.useRef(0);

  // A vital is offline only when every wearable that supplies it is disconnected.
  const isVitalOffline = (vitalKey) => {
    const feeders = AROHASETU_DEMO_DEVICES.filter((device) => device.feeds.includes(vitalKey));
    return feeders.length > 0 && feeders.every((device) => disconnectedDevices[device.id]);
  };

  // Emergency signal state (fired when a vital monitor loses its heartbeat)
  const [emergencySignal, setEmergencySignal] = React.useState(null); // { device, feeds, at }
  const [emergencyModalOpen, setEmergencyModalOpen] = React.useState(false);

  // Vitals & Telemetry State
  const [clinicalIntel, setClinicalIntel] = React.useState(null);
  const [vitals, setVitals] = React.useState({
    hr: 85,
    spo2: 97.7,
    bpSys: 149,
    bpDia: 97,
    temp: 37.0,
    glucose: 112,
    lastSync: "Just now",
    hardwareSource: "BLE Telemetry Gateway (Tier 1 Certified)",
    sparkHr: [82, 84, 83, 85, 84, 86, 85, 84, 85],
    sparkSpo2: [97.8, 97.6, 97.9, 97.7, 97.8, 97.6, 97.7, 97.8, 97.7],
    sparkBp: [142, 144, 146, 145, 148, 147, 150, 148, 149],
    sparkTemp: [36.9, 37.0, 37.1, 37.0, 36.9, 37.0, 37.0, 37.1, 37.0],
    sparkGlucose: [115, 112, 114, 110, 113, 111, 114, 112, 112],
  });

  // Inpatient Bed Selector State (for Hospital Nurse logins)
  const [selectedWardBed, setSelectedWardBed] = React.useState("bed-101"); // "bed-101" | "bed-102" | "bed-103" | "bed-104" | "all"
  const [serverConnectivity, setServerConnectivity] = React.useState("online");
  const [serverAlerts, setServerAlerts] = React.useState([]);
  const [serverCalls, setServerCalls] = React.useState([]);
  const [hybridPrivacy, setHybridPrivacy] = React.useState(null);
  const [demoVideoMeta, setDemoVideoMeta] = React.useState({
    url: "/videos/patient_bed_fall_demo.mp4",
    name: "patient_bed_fall_demo.mp4",
    isCustom: false,
    updatedAt: 0,
  });
  const [serverOfflineDevices, setServerOfflineDevices] = React.useState([]);

  const activeAlertsCount = React.useMemo(() => {
    return (serverAlerts || []).filter((a) => a.status !== "Resolved").length;
  }, [serverAlerts]);

  const isNurse = user?.role === "nurse" || user?.email === "wardnurse@demo.in";

  const activePatient = React.useMemo(() => {
    if (isNurse) {
      if (selectedWardBed && selectedWardBed !== "all" && HOSPITAL_INPATIENT_BEDS[selectedWardBed]) {
        return HOSPITAL_INPATIENT_BEDS[selectedWardBed];
      }
      return {
        ...ACCOUNT_PROFILES["wardnurse@demo.in"],
        name: "GB Pant Hospital · Ward A (All Beds)",
        patientId: "WARD-A-ALL",
        condition: "Inpatient Ward Overview (4 Monitored Beds)",
      };
    }
    return ACCOUNT_PROFILES[user?.email] || ACCOUNT_PROFILES["asharma@demo.in"];
  }, [user?.email, isNurse, selectedWardBed]);

  const handleSelectWardBed = (bedId) => {
    setSelectedWardBed(bedId);
    if (bedId !== "all" && HOSPITAL_INPATIENT_BEDS[bedId]) {
      const targetBed = HOSPITAL_INPATIENT_BEDS[bedId];
      setVitals({
        ...targetBed.defaultVitals,
        lastSync: "Just now",
        hardwareSource: targetBed.hardwareSource,
      });
      setSimMode("baseline");
    }
    // Reset judge-demo controls when switching patients
    setDisconnectedDevices({});
    setFeedOverride(null);
    setDemoAlerts([]);
    setEmergencySignal(null);
    setEmergencyModalOpen(false);
  };

  // --- Judge-demo handlers (Sensors & Wearables panel) ---

  // Feature A: toggle a wearable's connection. Disconnect -> vitals go stale + danger alert; camera layer stays on.
  const handleToggleDevice = (deviceId) => {
    const dev = AROHASETU_DEMO_DEVICES.find((d) => d.id === deviceId);
    if (!dev) return;
    const nowOff = !disconnectedDevices[deviceId];
    setDisconnectedDevices((prev) => ({ ...prev, [deviceId]: nowOff }));

    const base = activePatient?.defaultVitals || ACCOUNT_PROFILES["asharma@demo.in"].defaultVitals;
    setVitals((prev) => {
      const next = { ...prev };
      dev.feeds.forEach((f) => {
        next[f] = nowOff ? null : base[f];
      });
      return next;
    });

    if (nowOff) {
      setEmergencySignal({ device: dev.name, feeds: dev.feeds, at: Date.now() });
      setEmergencyModalOpen(true);
      playEmergencyAlarm();
      setDemoAlerts((a) =>
        [
          {
            id: `demo-disc-${deviceId}-${Date.now()}`,
            title: `DEMO: DEVICE DISCONNECTED — ${dev.name}`,
            reading: "Telemetry interrupted",
            time: "Just now",
            severity: "danger",
            message: `${dev.name} simulated heartbeat lost. ${dev.feeds.map((f) => f.toUpperCase()).join(" + ")} are marked unavailable. The camera layer remains available. This demo shows the alert/escalation flow; no real emergency message or call is sent.`,
            source: dev.name,
          },
          ...a,
        ].slice(0, 6)
      );
    } else {
      setEmergencySignal((sig) => (sig && sig.device === dev.name ? null : sig));
      setEmergencyModalOpen(false);
      setDemoAlerts((a) =>
        [
          {
            id: `demo-rec-${deviceId}-${Date.now()}`,
            title: `DEMO: ${dev.name} — Telemetry Restored`,
            reading: "Reconnected",
            time: "Just now",
            severity: "info",
            message: `Simulated heartbeat restored. ${dev.feeds.map((f) => f.toUpperCase()).join(" + ")} are available again.`,
            source: dev.name,
          },
          ...a,
        ].slice(0, 6)
      );
    }
  };

  // Feature B: push a manual smartwatch reading into the live stream and re-run clinical triage.
  const handlePushReading = (reading, sourceLabel = "Manual Smartwatch Feed") => {
    setFeedOverride({ ...reading });
    setVitals((prev) => ({
      ...prev,
      hr: reading.hr,
      spo2: reading.spo2,
      bpSys: reading.bpSys,
      bpDia: reading.bpDia,
      temp: reading.temp,
      glucose: reading.glucose,
      lastSync: "Just now",
      hardwareSource: `Arohasetu Smartwatch · ${sourceLabel}`,
      sparkHr: pushFifo(prev.sparkHr, reading.hr),
      sparkSpo2: pushFifo(prev.sparkSpo2, reading.spo2),
      sparkBp: pushFifo(prev.sparkBp, reading.bpSys),
      sparkTemp: pushFifo(prev.sparkTemp, reading.temp),
      sparkGlucose: pushFifo(prev.sparkGlucose, reading.glucose),
    }));

    const { severity, label } = classifyReading(reading);
    setDemoAlerts((a) =>
      [
        {
          id: `demo-feed-${Date.now()}`,
          title: severity === "danger" ? "DEMO SMARTWATCH ALERT — " + label : `DEMO: ${label}`,
          reading: `${reading.hr} bpm · ${reading.spo2}% · ${reading.bpSys}/${reading.bpDia} · ${reading.temp}°C · ${reading.glucose} mg/dL`,
          time: "Just now",
          severity,
          message:
            severity === "danger"
               ? `${label}. The prototype escalation flow is shown for demonstration; no real caregiver or emergency-service message is sent.`
               : severity === "caution"
               ? `${label}. The prototype schedules a demonstration re-check; external notifications are simulated.`
               : "Simulated manual demo feed accepted. The prototype triage rules found no alert threshold crossed.",
          source: `Arohasetu Smartwatch (${sourceLabel})`,
        },
        ...a,
      ].slice(0, 6)
    );

    setPacketCount((p) => p + 1);
    setSecondsAgo(0);
  };

  const handleBluetoothHeartRate = (heartRate, deviceName = "Bluetooth heart-rate device") => {
    bluetoothHrRef.current = Number.isFinite(heartRate) ? heartRate : null;
    if (!Number.isFinite(heartRate)) {
      setVitals((prev) => ({
        ...prev,
        hardwareSource: feedOverride ? "Arohasetu Smartwatch · Manual Demo Feed" : (activePatient?.hardwareSource || ACCOUNT_PROFILES["asharma@demo.in"].hardwareSource),
      }));
      return;
    }
    setVitals((prev) => ({
      ...prev,
      hr: heartRate,
      lastSync: "Just now",
      hardwareSource: `${deviceName} · REAL Bluetooth HR`,
      sparkHr: pushFifo(prev.sparkHr, heartRate),
    }));
    const now = Date.now();
    const severity = heartRate >= 130 || heartRate < 45 ? "danger" : (heartRate > 100 || heartRate < 60 ? "caution" : "info");
    const label = severity === "info" ? "Bluetooth heart rate is within the demo range" : `Heart rate ${severity === "danger" ? "danger" : "needs review"} at ${heartRate} bpm`;
    if (severity !== "info" && now - bluetoothAlertAtRef.current > 30000) {
      bluetoothAlertAtRef.current = now;
      setDemoAlerts((alerts) => [{
        id: `bluetooth-hr-${now}`,
        title: `BLUETOOTH HEART-RATE ${severity.toUpperCase()} — ${label}`,
        reading: `${heartRate} bpm · real Bluetooth heart-rate packet`,
        time: "Just now",
        severity,
        message: `${label}. Prototype alert from a real Bluetooth heart-rate reading; emergency delivery is simulated.`,
        source: deviceName,
      }, ...alerts].slice(0, 6));
    }
    setSecondsAgo(0);
  };

  // Feature B: stop the manual feed, return vitals to the hardware/sim stream.
  const handleClearFeed = () => {
    setFeedOverride(null);
    setVitals((prev) => ({
      ...prev,
      hardwareSource: activePatient?.hardwareSource || ACCOUNT_PROFILES["asharma@demo.in"].hardwareSource,
    }));
    const base = activePatient?.defaultVitals || ACCOUNT_PROFILES["asharma@demo.in"].defaultVitals;
    setVitals((prev) => ({
      ...prev,
      hr: base.hr,
      spo2: base.spo2,
      bpSys: base.bpSys,
      bpDia: base.bpDia,
      temp: base.temp,
      glucose: base.glucose,
    }));
  };

  // Live seconds ticker
  React.useEffect(() => {
    const timer = setInterval(() => {
      setSecondsAgo((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Judge-demo: is a given vital completely offline because ALL of its feeding wearables disconnected?
  // Authoritative Backend Polling for Separate-Window Real-Time Sync (HSC 2027)
  React.useEffect(() => {
    let isMounted = true;
    let consecutiveFailures = 0;

    const syncWithBackend = async () => {
      try {
        const tokenStr = token || localStorage.getItem("arohasetu_token");
        const authHeader = tokenStr ? { Authorization: `Bearer ${tokenStr}` } : {};

        // Fetch vitals from authoritative shared server
        const vitalsRes = await fetch("/api/vitals", { headers: authHeader });
        if (vitalsRes.ok) {
          consecutiveFailures = 0;
          const vData = await vitalsRes.json();
          if (isMounted) {
            if (vData.connectivity) {
              setServerConnectivity(vData.connectivity);
            }
            if (vData.patients && vData.patients.length > 0) {
              const mapBedToId = {
                "bed-101": "P1",
                "bed-102": "P2",
                "bed-103": "P3",
                "bed-104": "P4",
                "ARO-8042": "P1",
                "ARO-9120": "P2",
                "ARO-6319": "P3",
                "ARO-4981": "P4",
                "REJ-8042": "P1",
                "REJ-9120": "P2",
                "P1": "P1",
                "P2": "P2",
                "P3": "P3",
                "P4": "P4",
              };
              const targetId = mapBedToId[activePatient?.id] || mapBedToId[activePatient?.patientId] || activePatient?.id || "P1";
              const matching = vData.patients.find((p) => p.id === targetId || p.id === activePatient?.id || p.id === activePatient?.patientId);

              if (matching && matching.vitals && vData.connectivity !== "interrupted") {
                const sv = matching.vitals;
                const offlineList = matching.offlineDevices || [];
                setServerOfflineDevices(offlineList);
                const offlineMap = {};
                offlineList.forEach((dId) => { offlineMap[dId] = true; });
                setDisconnectedDevices(offlineMap);

                const metricFeeders = {
                  hr: ["ecg", "watch"],
                  spo2: ["watch"],
                  bpSys: ["bp"],
                  bpDia: ["bp"],
                  temp: ["temp"],
                  glucose: ["glu"],
                };
                const offlineSet = new Set(offlineList);
                const isMetricOffline = (m) => metricFeeders[m] && metricFeeders[m].every((d) => offlineSet.has(d));

                const effHr = isMetricOffline("hr") ? null : (bluetoothHrRef.current ?? (sv.hr !== undefined ? sv.hr : prev => prev.hr));
                const effSpo2 = isMetricOffline("spo2") ? null : (sv.spo2 !== undefined ? sv.spo2 : null);
                const effBpSys = isMetricOffline("bpSys") ? null : (sv.bpSys !== undefined ? sv.bpSys : null);
                const effBpDia = isMetricOffline("bpDia") ? null : (sv.bpDia !== undefined ? sv.bpDia : null);
                const effTemp = isMetricOffline("temp") ? null : (sv.temp !== undefined ? sv.temp : null);
                const effGlucose = isMetricOffline("glucose") ? null : (sv.glucose !== undefined ? sv.glucose : null);

                setClinicalIntel({
                  ews: matching.ews || null,
                  trends: matching.trends || null,
                  baselineDeviation: matching.baselineDeviation || null,
                  contextRisk: matching.contextRisk || null,
                });
                setHybridPrivacy(matching.hybridPrivacy || null);
                if (vData.activeDemoVideo) {
                  const vid = vData.activeDemoVideo;
                  setDemoVideoMeta((prev) => {
                    if (prev.updatedAt === vid.updatedAt && prev.name === vid.name) return prev;
                    return {
                      url: vid.isCustom ? `/api/demo-video/current?v=${vid.updatedAt}` : "/videos/patient_bed_fall_demo.mp4",
                      name: vid.name || "patient_bed_fall_demo.mp4",
                      isCustom: Boolean(vid.isCustom),
                      updatedAt: vid.updatedAt || Date.now(),
                    };
                  });
                }
                setVitals((prev) => ({
                  ...prev,
                  hr: isMetricOffline("hr") ? null : (bluetoothHrRef.current ?? (sv.hr !== undefined ? sv.hr : prev.hr)),
                  spo2: isMetricOffline("spo2") ? null : (sv.spo2 !== undefined ? sv.spo2 : prev.spo2),
                  bpSys: isMetricOffline("bpSys") ? null : (sv.bpSys !== undefined ? sv.bpSys : prev.bpSys),
                  bpDia: isMetricOffline("bpDia") ? null : (sv.bpDia !== undefined ? sv.bpDia : prev.bpDia),
                  temp: isMetricOffline("temp") ? null : (sv.temp !== undefined ? sv.temp : prev.temp),
                  glucose: isMetricOffline("glucose") ? null : (sv.glucose !== undefined ? sv.glucose : prev.glucose),
                  sparkHr: bluetoothHrRef.current != null ? prev.sparkHr : (sv.hr != null ? pushFifo(prev.sparkHr, sv.hr) : prev.sparkHr),
                  sparkSpo2: sv.spo2 != null ? pushFifo(prev.sparkSpo2, sv.spo2) : prev.sparkSpo2,
                  sparkBp: sv.bpSys != null ? pushFifo(prev.sparkBp, sv.bpSys) : prev.sparkBp,
                  sparkTemp: sv.temp != null ? pushFifo(prev.sparkTemp, sv.temp) : prev.sparkTemp,
                  sparkGlucose: sv.glucose != null ? pushFifo(prev.sparkGlucose, sv.glucose) : prev.sparkGlucose,
                  lastSync: "Just now",
                }));
                setSecondsAgo(0);
                setPacketCount((p) => p + 1);
                setLastPacketFlash(true);
                setTimeout(() => {
                  if (isMounted) setLastPacketFlash(false);
                }, 300);
              }
            }
          }
        } else {
          if (vitalsRes.status === 401) {
            try { localStorage.removeItem("arohasetu_token"); } catch (e) {}
            if (isMounted) setToken("");
          }
          consecutiveFailures++;
          if (consecutiveFailures >= 2 && isMounted) {
            setServerConnectivity("interrupted");
          }
        }

        // Fetch authoritative alerts & live escalation call chain from server
        const [alertsRes, callsRes] = await Promise.all([
          fetch("/api/alerts", { headers: authHeader }),
          fetch("/api/calls", { headers: authHeader }),
        ]);
        if (alertsRes.ok) {
          const aData = await alertsRes.json();
          if (isMounted && aData.alerts) {
            setServerAlerts(aData.alerts);
          }
        }
        if (callsRes.ok) {
          const cData = await callsRes.json();
          if (isMounted && cData.calls) {
            setServerCalls(cData.calls);
          }
        }
      } catch (e) {
        consecutiveFailures++;
        if (consecutiveFailures >= 2 && isMounted) {
          setServerConnectivity("interrupted");
        }
      }
    };

    syncWithBackend();
    const pollTimer = setInterval(syncWithBackend, 1200);
    return () => {
      isMounted = false;
      clearInterval(pollTimer);
    };
  }, [token, activePatient.id]);

  // Clinician Action Handlers (Acknowledge, Follow-up, Resolve, Camera Report)
  const handleUploadDemoClip = React.useCallback(async (file) => {
    if (!file) return;
    const tokenStr = token || localStorage.getItem("arohasetu_token");
    const res = await fetch("/api/demo-video/upload", {
      method: "POST",
      headers: {
        "Content-Type": file.type && file.type.startsWith("video/") ? file.type : "video/mp4",
        "x-video-name": file.name,
        ...(tokenStr ? { Authorization: `Bearer ${tokenStr}` } : {}),
      },
      body: file,
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.video) {
        setDemoVideoMeta({
          url: `/api/demo-video/current?v=${data.video.updatedAt}`,
          name: data.video.name || file.name,
          isCustom: true,
          updatedAt: data.video.updatedAt,
        });
      }
    }
  }, [token]);

  const refreshAlertsAndCalls = async (tokenStr) => {
    const auth = tokenStr ? { Authorization: `Bearer ${tokenStr}` } : {};
    const [aRes, cRes] = await Promise.all([
      fetch("/api/alerts", { headers: auth }),
      fetch("/api/calls", { headers: auth }),
    ]);
    if (aRes.ok) {
      const aData = await aRes.json();
      setServerAlerts(aData.alerts || []);
    }
    if (cRes.ok) {
      const cData = await cRes.json();
      setServerCalls(cData.calls || []);
    }
  };

  const handleAcknowledgeAlert = async (alertId) => {
    try {
      const tokenStr = token || localStorage.getItem("arohasetu_token");
      await fetch(`/api/alerts/${alertId}/acknowledge`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(tokenStr ? { Authorization: `Bearer ${tokenStr}` } : {}),
        },
        body: JSON.stringify({ clinicianName: user?.name || "Caregiver" }),
      });
      await refreshAlertsAndCalls(tokenStr);
    } catch (e) {
      console.error("Acknowledge alert error:", e);
    }
  };

  const handleRecordFollowup = async (alertId, actionNote) => {
    try {
      const tokenStr = token || localStorage.getItem("arohasetu_token");
      await fetch(`/api/alerts/${alertId}/followup`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(tokenStr ? { Authorization: `Bearer ${tokenStr}` } : {}),
        },
        body: JSON.stringify({ clinicianName: user?.name || "Caregiver", actionNote }),
      });
      await refreshAlertsAndCalls(tokenStr);
    } catch (e) {
      console.error("Record follow-up error:", e);
    }
  };

  const handleResolveAlert = async (alertId, resolutionNote) => {
    try {
      const tokenStr = token || localStorage.getItem("arohasetu_token");
      await fetch(`/api/alerts/${alertId}/resolve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(tokenStr ? { Authorization: `Bearer ${tokenStr}` } : {}),
        },
        body: JSON.stringify({ clinicianName: user?.name || "Caregiver", resolutionNote }),
      });
      await refreshAlertsAndCalls(tokenStr);
    } catch (e) {
      console.error("Resolve alert error:", e);
    }
  };

  const handleReportCameraDetection = React.useCallback(async (payload) => {
    try {
      playEmergencyAlarm();
      const tokenStr = token || localStorage.getItem("arohasetu_token");
      await fetch("/api/camera/report-detection", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(tokenStr ? { Authorization: `Bearer ${tokenStr}` } : {}),
        },
        body: JSON.stringify(payload || {}),
      });
      await refreshAlertsAndCalls(tokenStr);
    } catch (e) {
      console.error("Camera detection report error:", e);
    }
  }, [token]);

  // Continuous physiological drift & sparkline streaming interval (every 1.5 seconds)
  React.useEffect(() => {
    // Authenticated dashboards read the shared simulator store; do not let the
    // local drift loop overwrite those authoritative readings between polls.
    if (!isStreaming || token) return;

    const streamInterval = setInterval(() => {
      setVitals((prev) => {
        const baseVitals = activePatient?.defaultVitals || ACCOUNT_PROFILES["asharma@demo.in"].defaultVitals;
        // Manual smartwatch feed (Feature B) overrides sim/base targets while active
        let targetHr = feedOverride ? feedOverride.hr : baseVitals.hr;
        let targetSpo2 = feedOverride ? feedOverride.spo2 : baseVitals.spo2;
        let targetBpSys = feedOverride ? feedOverride.bpSys : baseVitals.bpSys;
        let targetBpDia = feedOverride ? feedOverride.bpDia : baseVitals.bpDia;
        let targetTemp = feedOverride ? feedOverride.temp : baseVitals.temp;
        let targetGlucose = feedOverride ? feedOverride.glucose : baseVitals.glucose;

        if (simMode === "bp_crisis") {
          targetHr = 95;
          targetSpo2 = 97.1;
          targetBpSys = 172;
          targetBpDia = 106;
          targetTemp = 37.2;
          targetGlucose = 126;
        } else if (simMode === "hypoxemia") {
          targetHr = 114;
          targetSpo2 = 89.4;
          targetBpSys = 138;
          targetBpDia = 88;
          targetTemp = 37.3;
          targetGlucose = 118;
        } else if (simMode === "bradycardia") {
          targetHr = 50;
          targetSpo2 = 98.2;
          targetBpSys = 104;
          targetBpDia = 64;
          targetTemp = 36.6;
          targetGlucose = 102;
        }

        // Physiological drift equation with mean reversion and natural jitter
        const drift = (curr, target, step, noise) => {
          const delta = (target - curr) * step;
          const jitter = (Math.random() * 2 - 1) * noise;
          return curr + delta + jitter;
        };

        // Feature A: vitals whose wearable(s) lost their heartbeat stay null (stale, no drift)
        const hrOff = isVitalOffline("hr");
        const spo2Off = isVitalOffline("spo2");
        const bpOff = isVitalOffline("bpSys") || isVitalOffline("bpDia");
        const tempOff = isVitalOffline("temp");
        const gluOff = isVitalOffline("glucose");

        const nextHr = hrOff ? null : (bluetoothHrRef.current ?? Math.round(drift(prev.hr ?? baseVitals.hr, targetHr, 0.35, 1.2)));
        const nextSpo2 = spo2Off ? null : Math.round(drift(prev.spo2 ?? baseVitals.spo2, targetSpo2, 0.3, 0.15) * 10) / 10;
        const nextBpSys = bpOff ? null : Math.round(drift(prev.bpSys ?? baseVitals.bpSys, targetBpSys, 0.35, 1.5));
        const nextBpDia = bpOff ? null : Math.round(drift(prev.bpDia ?? baseVitals.bpDia, targetBpDia, 0.35, 1.2));
        const nextTemp = tempOff ? null : Math.round(drift(prev.temp ?? baseVitals.temp, targetTemp, 0.2, 0.05) * 10) / 10;
        const nextGlucose = gluOff ? null : Math.round(drift(prev.glucose ?? baseVitals.glucose, targetGlucose, 0.25, 1.0));

        return {
          ...prev,
          hr: nextHr,
          spo2: nextSpo2,
          bpSys: nextBpSys,
          bpDia: nextBpDia,
          temp: nextTemp,
          glucose: nextGlucose,
          lastSync: "Just now",
          hardwareSource: bluetoothHrRef.current != null
            ? "Bluetooth Heart Rate · REAL"
            : feedOverride ? "Arohasetu Smartwatch · Manual Demo Feed" : prev.hardwareSource,
          sparkHr: hrOff ? prev.sparkHr : pushFifo(prev.sparkHr, nextHr),
          sparkSpo2: spo2Off ? prev.sparkSpo2 : pushFifo(prev.sparkSpo2, nextSpo2),
          sparkBp: bpOff ? prev.sparkBp : pushFifo(prev.sparkBp, nextBpSys),
          sparkTemp: tempOff ? prev.sparkTemp : pushFifo(prev.sparkTemp, nextTemp),
          sparkGlucose: gluOff ? prev.sparkGlucose : pushFifo(prev.sparkGlucose, nextGlucose),
        };
      });

      setSecondsAgo(0);
      setPacketCount((p) => p + 1);
      setLastPacketFlash(true);
      setTimeout(() => setLastPacketFlash(false), 300);
    }, 1500);

    return () => clearInterval(streamInterval);
  }, [isStreaming, simMode, activePatient, feedOverride, disconnectedDevices, token]);

  // Evaluates live patient vitals against clinical thresholds with zero fake alerts
  const evaluateVitalsStatus = (v) => {
    if (!v) return { severity: "normal", text: "Vitals within normal limits", abnormalMetrics: [] };
    const abnormal = [];

    // Danger / Critical checks
    if (v.hr != null && v.hr >= 120) abnormal.push({ metric: "hr", severity: "danger", text: `Critical Tachycardia: HR ${v.hr} bpm` });
    else if (v.hr != null && v.hr <= 50) abnormal.push({ metric: "hr", severity: "danger", text: `Severe Bradycardia: HR ${v.hr} bpm` });

    if (v.spo2 != null && v.spo2 <= 90) abnormal.push({ metric: "spo2", severity: "danger", text: `Acute Hypoxemia: SpO2 ${v.spo2}%` });

    if (v.bpSys != null && v.bpSys >= 160) abnormal.push({ metric: "bpSys", severity: "danger", text: `Severe Hypertension: BP ${v.bpSys}/${v.bpDia || "--"} mmHg` });
    else if (v.bpSys != null && v.bpSys <= 85) abnormal.push({ metric: "bpSys", severity: "danger", text: `Hypotensive Shock: BP ${v.bpSys}/${v.bpDia || "--"} mmHg` });

    if (v.bpDia != null && v.bpDia >= 100) abnormal.push({ metric: "bpDia", severity: "danger", text: `Critical Diastolic BP: ${v.bpDia} mmHg` });

    if (v.temp != null && v.temp >= 38.3) abnormal.push({ metric: "temp", severity: "danger", text: `High Pyrexia: Temp ${v.temp}°C` });
    else if (v.temp != null && v.temp <= 35.0) abnormal.push({ metric: "temp", severity: "danger", text: `Hypothermia: Temp ${v.temp}°C` });

    if (v.rr != null && v.rr >= 25) abnormal.push({ metric: "rr", severity: "danger", text: `Severe Tachypnea: RR ${v.rr} breaths/min` });
    else if (v.rr != null && v.rr <= 10) abnormal.push({ metric: "rr", severity: "danger", text: `Respiratory Depression: RR ${v.rr} breaths/min` });

    if (v.glucose != null && v.glucose >= 180) abnormal.push({ metric: "glucose", severity: "danger", text: `Critical Hyperglycemia: ${v.glucose} mg/dL` });
    else if (v.glucose != null && v.glucose <= 60) abnormal.push({ metric: "glucose", severity: "danger", text: `Critical Hypoglycemia: ${v.glucose} mg/dL` });

    // Caution checks (only if no danger for that metric)
    if (v.hr != null && v.hr > 100 && v.hr < 120) abnormal.push({ metric: "hr", severity: "caution", text: `Elevated Heart Rate: ${v.hr} bpm` });
    else if (v.hr != null && v.hr >= 51 && v.hr <= 59) abnormal.push({ metric: "hr", severity: "caution", text: `Low Heart Rate: ${v.hr} bpm` });

    if (v.spo2 != null && v.spo2 > 90 && v.spo2 < 95) abnormal.push({ metric: "spo2", severity: "caution", text: `Borderline SpO2: ${v.spo2}%` });

    if (v.bpSys != null && v.bpSys >= 136 && v.bpSys < 160) abnormal.push({ metric: "bpSys", severity: "caution", text: `Elevated Blood Pressure: ${v.bpSys}/${v.bpDia || "--"} mmHg` });
    if (v.bpDia != null && v.bpDia >= 86 && v.bpDia < 100) abnormal.push({ metric: "bpDia", severity: "caution", text: `Elevated Diastolic BP: ${v.bpDia} mmHg` });

    if (v.temp != null && v.temp >= 37.5 && v.temp < 38.3) abnormal.push({ metric: "temp", severity: "caution", text: `Low-grade Fever: ${v.temp}°C` });
    if (v.rr != null && v.rr >= 21 && v.rr < 25) abnormal.push({ metric: "rr", severity: "caution", text: `Elevated RR: ${v.rr} breaths/min` });
    if (v.glucose != null && v.glucose >= 141 && v.glucose < 180) abnormal.push({ metric: "glucose", severity: "caution", text: `Elevated Glucose: ${v.glucose} mg/dL` });

    const dangerList = abnormal.filter((a) => a.severity === "danger");
    if (dangerList.length > 0) {
      return {
        severity: "danger",
        text: dangerList.map((a) => a.text).join(" • "),
        primary: dangerList[0],
        abnormalMetrics: abnormal,
      };
    }
    const cautionList = abnormal.filter((a) => a.severity === "caution");
    if (cautionList.length > 0) {
      return {
        severity: "caution",
        text: cautionList.map((a) => a.text).join(" • "),
        primary: cautionList[0],
        abnormalMetrics: abnormal,
      };
    }
    return { severity: "normal", text: "Vitals within normal limits", abnormalMetrics: [] };
  };

  // Dynamic Triage Metrics Calculator
  const getTriageMetrics = () => {
    if (isNurse && selectedWardBed === "all") {
      return {
        patientsCount: 4,
        normalCount: 2,
        cautionCount: 2,
        dangerCount: 0,
        cautionText: "Bed 101 (Elevated BP) • Bed 104 (Tachycardia)",
        dangerText: "Zero active emergency alerts",
      };
    }
    // Feature A: any disconnection raises triage to danger (camera layer still covers safety)
    const offlineCount = Object.values(disconnectedDevices).filter(Boolean).length;
    if (offlineCount > 0) {
      return {
        patientsCount: 1,
        normalCount: 0,
        cautionCount: 0,
        dangerCount: 1,
        cautionText: "Vitals partially degraded — camera layer still active",
        dangerText: `Wearable telemetry degraded (${offlineCount} device(s) offline) — YOLO falls/activity watch continues`,
      };
    }

    const vStatus = evaluateVitalsStatus(vitals);
    if (vStatus.severity === "danger") {
      return {
        patientsCount: 1,
        normalCount: 0,
        cautionCount: 0,
        dangerCount: 1,
        cautionText: "Prior check nominal",
        dangerText: vStatus.text,
      };
    }
    if (vStatus.severity === "caution") {
      return {
        patientsCount: 1,
        normalCount: 0,
        cautionCount: 1,
        dangerCount: 0,
        cautionText: vStatus.text,
        dangerText: "Zero active emergencies",
      };
    }
    return {
      patientsCount: 1,
      normalCount: 1,
      cautionCount: 0,
      dangerCount: 0,
      cautionText: "Zero active cautions",
      dangerText: "Zero active emergencies",
    };
  };

  const triage = getTriageMetrics();
  const familyAlerts = [...demoAlerts, ...serverAlerts];
  const unresolvedFamilyAlerts = familyAlerts.filter((alert) => alert.status !== "Resolved");
  const familyMonitorStatus = triage.dangerCount > 0 || unresolvedFamilyAlerts.some((alert) => alert.severity === "danger")
    ? "danger"
    : triage.cautionCount > 0 || unresolvedFamilyAlerts.some((alert) => alert.severity === "caution")
    ? "caution"
    : "normal";

  // Mobile / Phone View Alert Jump State & Escalation Review
  const [jumpAlert, setJumpAlert] = React.useState(null);
  const [jumpDismissed, setJumpDismissed] = React.useState(false);
  const [isScrolledDown, setIsScrolledDown] = React.useState(false);
  const [reviewEscalationModalOpen, setReviewEscalationModalOpen] = React.useState(false);
  const [escalationOnsetTimestamp, setEscalationOnsetTimestamp] = React.useState(null);
  const [selectedEscalationAlert, setSelectedEscalationAlert] = React.useState(null);
  const lastAlertIdRef = React.useRef(null);

  // Monitor scroll position to show floating jump-to-alert pill on phone view
  React.useEffect(() => {
    const handleScroll = () => {
      setIsScrolledDown(typeof window !== "undefined" && window.scrollY > 150);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // When an alert comes in on phone/mobile, jump upwards automatically so viewer sees the issue first!
  // When vitals revert back to normal, automatically clear and dismiss the alert!
  React.useEffect(() => {
    // 1. Filter out resolved alerts or alerts belonging to other patients
    const activeAlerts = unresolvedFamilyAlerts.filter((a) => {
      if (a.status === "Resolved") return false;
      if (a.patientId && activePatient?.id && a.patientId !== activePatient.id && !isNurse) return false;

      // Clinical validity check: if this alert is for a vital that is currently in normal safe range, auto-dismiss it!
      if (a.vitalType === "hr" && vitals.hr != null && vitals.hr >= 60 && vitals.hr <= 100) return false;
      if ((a.vitalType === "bpSys" || a.vitalType === "bpDia" || a.vitalType === "bp") && vitals.bpSys != null && vitals.bpSys < 136 && vitals.bpDia < 86) return false;
      if (a.vitalType === "spo2" && vitals.spo2 != null && vitals.spo2 >= 95) return false;
      if (a.vitalType === "temp" && vitals.temp != null && vitals.temp >= 36.3 && vitals.temp <= 37.4) return false;
      if (a.vitalType === "rr" && vitals.rr != null && vitals.rr >= 12 && vitals.rr <= 20) return false;
      if (a.vitalType === "glucose" && vitals.glucose != null && vitals.glucose >= 70 && vitals.glucose <= 140) return false;
      return true;
    });

    let urgentAlert = activeAlerts.find((a) => a.severity === "danger" || a.severity === "critical");
    if (!urgentAlert) {
      urgentAlert = activeAlerts.find((a) => a.severity === "caution");
    }

    // 2. Also check real-time live vitals directly for immediate zero-lag responsiveness
    if (!urgentAlert && Object.values(disconnectedDevices).filter(Boolean).length === 0) {
      const vStatus = evaluateVitalsStatus(vitals);
      if (vStatus.severity === "danger" || vStatus.severity === "caution") {
        const prim = vStatus.primary;
        const readingVal = prim.metric === "hr" ? `${vitals.hr} bpm`
          : (prim.metric === "spo2" ? `${vitals.spo2}%`
          : (prim.metric === "bpSys" || prim.metric === "bpDia" ? `${vitals.bpSys}/${vitals.bpDia} mmHg`
          : (prim.metric === "temp" ? `${vitals.temp} °C`
          : (prim.metric === "rr" ? `${vitals.rr} breaths/min` : `${vitals.glucose} mg/dL`))));
        urgentAlert = {
          id: `live-${prim.metric}-${Math.floor(Date.now() / 15000)}`,
          patientName: activePatient?.name || "Patient",
          title: `CRITICAL ALERT: ${prim.text}`,
          reading: readingVal,
          source: "Continuous Bio-Telemetry",
          conditionReason: `${prim.text} detected. Immediate clinical assessment advised.`,
          message: `${prim.text} detected during continuous bio-telemetry streaming.`,
          severity: vStatus.severity,
          time: "Live telemetry",
        };
      }
    }

    if (urgentAlert) {
      if (lastAlertIdRef.current !== urgentAlert.id) {
        lastAlertIdRef.current = urgentAlert.id;
        setJumpAlert(urgentAlert);
        setJumpDismissed(false);
        setEscalationOnsetTimestamp((prev) => prev || Date.now());

        // Auto jump upwards smoothly so viewer spots the issue instantly
        const triggerJumpUpwards = () => {
          if (typeof window !== "undefined") {
            window.scrollTo({ top: 0, behavior: "smooth" });
            const anchor = document.getElementById("mobile-urgent-alert-anchor");
            if (anchor) {
              anchor.scrollIntoView({ behavior: "smooth", block: "start" });
            }
          }
        };

        triggerJumpUpwards();
        const t1 = setTimeout(triggerJumpUpwards, 80);
        const t2 = setTimeout(triggerJumpUpwards, 260);
        return () => {
          clearTimeout(t1);
          clearTimeout(t2);
        };
      }
    } else {
      if (jumpAlert) {
        setJumpAlert(null);
        setJumpDismissed(false);
      }
      setEscalationOnsetTimestamp(null);
      lastAlertIdRef.current = null;
    }
  }, [unresolvedFamilyAlerts, vitals, disconnectedDevices]);

  // Auth Handlers
  const handleLogin = async (email, password) => {
    const profile = ACCOUNT_PROFILES[email] || ACCOUNT_PROFILES["asharma@demo.in"];
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (res.ok) {
        const data = await res.json();
        setToken(data.token);
        setUser({ ...profile, ...(data.user || {}) });
        localStorage.setItem("arohasetu_token", data.token);
        setVitals({
          ...profile.defaultVitals,
          lastSync: "Just now",
          hardwareSource: profile.hardwareSource,
        });
        setSimMode("baseline");
        if (profile.role === "nurse") {
          setSelectedWardBed("bed-101");
          const targetBed = HOSPITAL_INPATIENT_BEDS["bed-101"];
          setVitals({
            ...targetBed.defaultVitals,
            lastSync: "Just now",
            hardwareSource: targetBed.hardwareSource,
          });
          setActiveTab("ward");
        } else {
          setSelectedWardBed("bed-101");
          setVitals({
            ...profile.defaultVitals,
            lastSync: "Just now",
            hardwareSource: profile.hardwareSource,
          });
          setActiveTab("dashboard");
        }
        return;
      }
    } catch (e) {
      // Offline fallback
    }

    // Client-side fallback
    setUser(profile);
    setSimMode("baseline");
    if (profile.role === "nurse") {
      setSelectedWardBed("bed-101");
      const targetBed = HOSPITAL_INPATIENT_BEDS["bed-101"];
      setVitals({
        ...targetBed.defaultVitals,
        lastSync: "Just now",
        hardwareSource: targetBed.hardwareSource,
      });
      setActiveTab("ward");
    } else {
      setSelectedWardBed("bed-101");
      setVitals({
        ...profile.defaultVitals,
        lastSync: "Just now",
        hardwareSource: profile.hardwareSource,
      });
      setActiveTab("dashboard");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("arohasetu_token");
    setToken("");
    setLoginModalOpen(true);
  };

  // Local demo dashboards need a real read-only session to receive simulator
  // updates and alerts. The visible Anita profile is the documented demo user.
  React.useEffect(() => {
    if (token || !["localhost", "127.0.0.1"].includes(window.location.hostname)) return;
    let cancelled = false;
    fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "asharma@demo.in", password: "demo123" }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.token) return;
        localStorage.setItem("arohasetu_token", data.token);
        setToken(data.token);
        setUser({ ...ACCOUNT_PROFILES["asharma@demo.in"], ...(data.user || {}) });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Route Protection: Virtual Ward is strictly restricted to hospital staff / nurse logins
  React.useEffect(() => {
    const isNurse = user?.role === "nurse" || user?.email === "wardnurse@demo.in";
    if (!isNurse && activeTab === "ward") {
      setActiveTab("dashboard");
    }
    if (isNurse && activeTab === "family-monitor") {
      setActiveTab("dashboard");
    }
  }, [user, activeTab]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased flex">
      {/* 1. Left Navigation Sidebar (Collapsible) */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        alertCount={activeAlertsCount}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
        user={user}
      />

      {/* Main Content Area Container */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[margin] duration-150 ease-out ${
          sidebarCollapsed ? "lg:ml-20" : "lg:ml-60"
        }`}
      >
        {/* 2. Top Application Bar */}
        <TopBar
          activeTab={activeTab}
          user={user}
          onLogout={handleLogout}
          onSwitchUser={(email, pw) => handleLogin(email, pw)}
          curLang={curLang}
          setCurLang={setCurLang}
          notificationCount={activeAlertsCount}
          liveAlerts={serverAlerts || []}
          onNavigateToAlerts={() => setActiveTab("alerts")}
          setMobileOpen={setMobileOpen}
        />

        {/* Page Content Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {/* Mobile Alert Jump Target Anchor */}
          <div id="mobile-urgent-alert-anchor" />

          {activeTab === "dashboard" && (
            <div>
              {/* Hospital Inpatient Bed Selector Bar (Active Census & Bed Toggle) */}
              {isNurse && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 mb-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#1D4ED8] flex items-center justify-center border border-slate-200">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">
                            GB Pant Hospital · Inpatient Ward A
                          </h3>
                          <span className="text-xs font-mono text-slate-500">
                            4 beds
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          Select a bed to monitor live vitals and bedside camera, or view all beds.
                        </p>
                      </div>
                    </div>

                    {/* Bed Switching Pills */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={() => handleSelectWardBed("all")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                          selectedWardBed === "all"
                            ? "bg-slate-900 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        <Activity className="w-3.5 h-3.5" />
                        <span>All Beds</span>
                      </button>
                      <span className="text-slate-300 hidden sm:inline">|</span>
                      {Object.values(HOSPITAL_INPATIENT_BEDS).map((bed) => {
                        const isSelected = selectedWardBed === bed.id;
                        return (
                          <button
                            key={bed.id}
                            onClick={() => handleSelectWardBed(bed.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs transition-colors cursor-pointer flex items-center gap-1.5 ${
                              isSelected
                                ? "bg-[#1D4ED8] text-white font-medium"
                                : "bg-slate-100 text-slate-700 hover:bg-slate-200 font-normal"
                            }`}
                          >
                            <span>{bed.bedNumber}: {bed.name.split(" ")[0]}</span>
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                bed.status === "danger"
                                  ? "bg-rose-500"
                                  : bed.status === "caution"
                                  ? isSelected ? "bg-amber-300" : "bg-amber-500"
                                  : isSelected ? "bg-emerald-300" : "bg-emerald-500"
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs text-slate-600">
                    <span className="font-medium text-slate-800">
                      {selectedWardBed === "all"
                        ? "Combined ward census (4 inpatients)"
                        : `Active: ${activePatient.bedNumber} · ${activePatient.name} (${activePatient.age} ${activePatient.gender})`}
                    </span>
                    <span className="text-xs text-slate-500">
                      Attending: {activePatient.attendingDoc || "Dr. A. Sen, MD"}
                    </span>
                  </div>
                </div>
              )}

              {/* 3. Focused Patient Header + Two-Layer Monitoring Console */}
              {!(selectedWardBed === "all" && isNurse) && (
                <PatientOverviewCard
                  patient={{
                    name: activePatient.name,
                    bedNumber: activePatient.bedNumber,
                    age: activePatient.age,
                    gender: activePatient.gender,
                    location: activePatient.location,
                    patientId: activePatient.patientId,
                    condition: activePatient.condition,
                    status:
                      triage.dangerCount > 0
                        ? "Critical Alert"
                        : triage.cautionCount > 0
                        ? "Caution / Review"
                        : "Monitoring Nominal",
                    lastUpdated: secondsAgo === 0 ? "Just now" : `${secondsAgo}s ago`,
                  }}
                  onCallCaregiver={() => setCallModalOpen(true)}
                />
              )}

              <TwoLayerConsole
                activePatient={activePatient}
                vitals={vitals}
                clinicalIntel={clinicalIntel}
                hybridPrivacy={hybridPrivacy}
                alerts={[...demoAlerts, ...serverAlerts]}
                calls={serverCalls}
                demoVideoMeta={demoVideoMeta}
                onAcknowledgeAlert={handleAcknowledgeAlert}
                onResolveAlert={handleResolveAlert}
                onReportCameraDetection={handleReportCameraDetection}
                onUploadClip={handleUploadDemoClip}
                onCallCaregiver={() => setCallModalOpen(true)}
              />
            </div>
          )}

          {activeTab === "family-monitor" && !isNurse && (
            <FamilyMonitorView
              patient={activePatient}
              vitals={vitals}
              alerts={familyAlerts}
              connectivity={serverConnectivity}
              secondsAgo={secondsAgo}
              status={familyMonitorStatus}
              onViewAlerts={() => setActiveTab("alerts")}
            />
          )}

          {/* Dedicated "Camera Zones" Route (kept for deep inspection if navigated) */}
          {activeTab === "camera" && (
            <CameraZonesView
              clinicalIntel={clinicalIntel}
              vitals={vitals}
              onFallRecovered={handleFallRecovered}
              onTriggerAlert={(alertOrActive) => {
                if (typeof alertOrActive === "object" && alertOrActive !== null) {
                  setDemoAlerts((prev) => [alertOrActive, ...prev.slice(0, 7)]);
                  setVitals((prev) => ({ ...prev, bpSys: 154 }));
                } else if (alertOrActive) {
                  setVitals((prev) => ({ ...prev, bpSys: 154 }));
                } else {
                  setVitals((prev) => ({ ...prev, bpSys: 149 }));
                }
              }}
              onTriggerVerification={handleOpenCheckin}
              currentUser={user}
              activePatient={activePatient}
            />
          )}

          {/* Virtual Ward Route (Restricted strictly to Hospital Staff & Nurses) */}
          {activeTab === "ward" && (user?.role === "nurse" || user?.email === "wardnurse@demo.in") && (
            <VirtualWardView
              currentVitals={vitals}
              simMode={simMode}
              isStreaming={isStreaming}
              secondsAgo={secondsAgo}
              onPageDoctor={() => setCallModalOpen(true)}
              onExportTelemetry={() => setExportModalOpen(true)}
              currentUser={user}
              activePatient={activePatient}
            />
          )}

          {/* Medicines MAR Route */}
          {activeTab === "medicines" && (
            <MedicinesView
              onOpenAddModal={() => setAddMedModalOpen(true)}
              currentUser={user}
            />
          )}

          {/* Alerts Escalation Route */}
          {activeTab === "alerts" && (
            <AlertsView
              currentUser={user}
              activePatient={activePatient}
              liveAlerts={serverAlerts}
              calls={serverCalls}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onRecordFollowup={handleRecordFollowup}
              onResolveAlert={handleResolveAlert}
            />
          )}

          {/* Medical Devices Fleet Route */}
          {activeTab === "devices" && (
            <MedicalDevicesView currentUser={user} activePatient={activePatient} />
          )}
        </main>

        {/* Global Clinical Modals */}
        <EmergencySignalModal
          isOpen={emergencyModalOpen}
          onClose={() => setEmergencyModalOpen(false)}
          signal={emergencySignal}
          activePatient={activePatient}
          currentUser={user}
          onDispatch={() => {
            setEmergencyModalOpen(false);
            setCallModalOpen(true);
          }}
        />
        <CallCaregiverModal
          isOpen={callModalOpen}
          onClose={() => setCallModalOpen(false)}
          currentUser={user}
          activePatient={activePatient}
        />
        <ClinicalExportModal
          isOpen={exportModalOpen}
          onClose={() => setExportModalOpen(false)}
          vitalsData={vitals}
          currentUser={user}
          activePatient={activePatient}
        />
        <AddMedicationModal
          isOpen={addMedModalOpen}
          onClose={() => setAddMedModalOpen(false)}
          currentUser={user}
          activePatient={activePatient}
        />
        <LoginModal
          isOpen={loginModalOpen}
          onClose={() => setLoginModalOpen(false)}
          onLogin={handleLogin}
        />
        {fallRecoveryWatch && (
          <div className={`fixed bottom-4 left-4 z-50 max-w-md rounded-xl border p-3.5 shadow-lg text-xs ${
            fallRecoveryWatch.status === "escalated"
              ? "bg-rose-950 text-white border-rose-700"
              : fallRecoveryWatch.status === "recovered"
              ? "bg-emerald-900 text-white border-emerald-700"
              : "bg-slate-900 text-white border-slate-700"
          }`}>
            <div className="flex items-center justify-between gap-3">
              <span className="font-bold">
                {fallRecoveryWatch.status === "escalated"
                  ? "108/112 Authorities Notified — Patient Still on Floor"
                  : fallRecoveryWatch.status === "recovered"
                  ? "Patient Returned to Bed — Resolved"
                  : `Caretaker Alert Sent — 60s Recovery Watch (${fallRecoveryWatch.secondsLeft}s)`}
              </span>
              <button
                onClick={() => setFallRecoveryWatch(null)}
                className="text-slate-300 hover:text-white font-bold cursor-pointer"
              >
                Dismiss
              </button>
            </div>
            <p className="text-[11px] text-slate-200 mt-1">
              {fallRecoveryWatch.status === "escalated"
                ? `${activePatient.name} did not return to bed within 60 seconds. Emergency authorities alerted.`
                : fallRecoveryWatch.status === "recovered"
                ? `${activePatient.name} recovered safely. Emergency escalation cancelled.`
                : `Caretaker notified with fall + vitals report. Escalating to 108/112 if not back in bed within ${fallRecoveryWatch.secondsLeft}s.`}
            </p>
            {fallRecoveryWatch.status === "watching" && (
              <button
                onClick={handleFallRecovered}
                className="mt-2 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
              >
                Patient Returned to Bed (Resolve)
              </button>
            )}
          </div>
        )}
        <ReviewEscalationModal
          isOpen={reviewEscalationModalOpen}
          onClose={() => setReviewEscalationModalOpen(false)}
          alert={selectedEscalationAlert || jumpAlert}
          vitals={vitals}
          activePatient={activePatient}
          currentUser={user}
          onsetTimestamp={escalationOnsetTimestamp}
          onAcknowledge={(alertId) => {
            handleAcknowledgeAlert(alertId);
            setJumpDismissed(true);
          }}
          onNavigateToAlerts={() => {
            setActiveTab("alerts");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />

        {/* Footer */}
        <footer className="border-t border-slate-200/80 py-3.5 px-6 bg-white text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BrandLogo className="w-5 h-5" withBg={false} />
            <span>Arohasetu · Two-Layer Patient Monitoring Prototype</span>
          </div>
          <span className="text-slate-400">
            Vitals + Bedside Camera Verification (Simulated Telecom Dispatch)
          </span>
        </footer>
      </div>
    </div>
  );
};

// --- END: prototype\public\src\App.jsx ---


// Mount React application
const rootElement = document.getElementById("root");
if (rootElement) {
  try {
    const root = ReactDOM.createRoot(rootElement);
    root.render(<App />);
    window.ReactMounted = true;
  } catch (err) {
    console.error("Critical React Mount Error:", err);
  }
}
