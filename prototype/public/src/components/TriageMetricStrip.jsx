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
