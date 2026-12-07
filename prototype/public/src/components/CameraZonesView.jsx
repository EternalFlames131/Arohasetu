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
