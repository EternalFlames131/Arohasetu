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
  const [streamEpoch, setStreamEpoch] = React.useState(Date.now());
  const [yoloState, setYoloState] = React.useState({
    connected: false,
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
      fetch("/api/yolo/control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "stop" }),
      }).catch(() => {});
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
      if (overlayCanvasRef.current) {
        const ctx = overlayCanvasRef.current.getContext("2d");
        ctx.clearRect(0, 0, overlayCanvasRef.current.width, overlayCanvasRef.current.height);
      }
      fetch("/api/yolo/control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "stop" }),
      }).catch(() => {});
      return;
    }

    let cancelled = false;
    let inFlight = false;

    const startLiveCam = async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error("Browser webcam API unavailable");
        }
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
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
          setWebcamError("Camera permission denied or no webcam found — falling back to local edge camera.");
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

    if ((cameraMode === "upload" && !localVideoUrl) || (cameraMode === "live" && webcamError)) {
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

    // Frame-by-frame YOLO11-Pose verification (works identically for Live Webcam and Browser Upload)
    const processFrame = async () => {
      if (cancelled || inFlight) return;
      const vid = videoRef.current;

      // Default bed_fall_demo or denied getUserMedia: poll /api/yolo/telemetry
      if ((cameraMode === "upload" && !localVideoUrl) || (cameraMode === "live" && webcamError)) {
        inFlight = true;
        try {
          const res = await fetch("/api/yolo/telemetry");
          if (res.ok && !cancelled) {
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
      cap.getContext("2d").drawImage(vid, 0, 0, cap.width, cap.height);

      inFlight = true;
      try {
        const blob = await new Promise((resolve) => cap.toBlob(resolve, "image/jpeg", 0.78));
        if (!blob || cancelled) return;
        const res = await fetch("/api/yolo/process_frame", {
          method: "POST",
          headers: {
            "Content-Type": "image/jpeg",
            "X-Source": cameraMode === "live" ? "browser_frame" : "PRERECORDED_VIDEO",
            "X-Video-Timestamp": (cameraMode === "upload" ? (vid.currentTime || 0) : Date.now() / 1000).toFixed(2),
          },
          body: blob,
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!data?.ok || cancelled) return;

        const ev = evaluatePoseWithBaseline(
          data,
          data.consensus_summary || data.posture || "Monitoring posture.",
          cameraMode === "live" ? "Layer 2 Live Camera (YOLO11-Pose)" : "Layer 2 Browser Video (YOLO11-Pose)"
        );

        setYoloState({
          connected: true,
          personDetected: Boolean(data.person_detected),
          posture: ev.displayPosture,
          riskLevel: ev.confirmed ? "HIGH_RISK" : (ev.isFallenNow ? "CAUTION" : (ev.inBedStartZone ? "SAFE" : (data.risk_level || "SAFE"))),
          torsoAngle: Math.round(ev.angle),
          downwardVelocity: Number(data.downward_velocity || 0),
          motionEnergy: Math.round(ev.motion),
          confidence: Math.round(Number(data.confidence || 90)),
          summary: ev.statusSummary,
        });

        drawOverlay(data, cap.width, cap.height, ev.confirmed);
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
  const usingMjpegFallback =
    (cameraMode === "upload" && !localVideoUrl) ||
    (cameraMode === "live" && Boolean(webcamError));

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
                  ) : (
                    <>
                      <video
                        ref={videoRef}
                        src={cameraMode === "upload" ? uploadSourceUrl : undefined}
                        autoPlay
                        loop={cameraMode === "upload" ? (loopUpload && !cameraConfirmed && !hasActiveCameraAlert && fallenSeconds === 0) : false}
                        muted
                        playsInline
                        controls={cameraMode === "upload"}
                        onError={() => {
                          if (cameraMode === "upload") {
                            if (!localVideoUrl) setVideoCodecFallback(true);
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
                    {cameraMode === "live" ? "Live Camera" : "Browser Video"} · {yoloState.connected ? "YOLO11-Pose" : "Starting..."}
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
                      {localVideoUrl
                        ? `Local browser playback only (${loopUpload ? "Looping ON" : "Play once"}) — zero video uploaded to server.`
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
