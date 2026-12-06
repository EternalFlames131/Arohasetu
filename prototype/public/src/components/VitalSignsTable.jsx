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
