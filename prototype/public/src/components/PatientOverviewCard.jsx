// prototype/public/src/components/PatientOverviewCard.jsx
// Patient Overview Card (Enterprise Clinical Grade)

const PatientOverviewCard = ({
  patient = {
    name: "Anita Sharma",
    age: 67,
    gender: "Female",
    location: "Home → Living Room, Junglighat, Port Blair",
    status: "Monitoring",
    lastUpdated: "2 min ago",
  },
  clinicalIntel = null,
  onCallCaregiver,
  onClinicalExport,
}) => {
  const [isTransitMode, setIsTransitMode] = React.useState(false);
  const initials = patient.name
    ? patient.name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
    : "AS";

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs hover:shadow-sm transition-shadow mb-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Left: Avatar + Identity + Location */}
        <div className="flex items-start sm:items-center gap-4">
          {/* Clinical Avatar Badge */}
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#103663] to-blue-700 text-white font-bold text-lg flex items-center justify-center shrink-0 shadow-sm border border-blue-400/20">
            {initials}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                {patient.name}
              </h2>
              {patient.bedNumber && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-blue-100 text-blue-900 border border-blue-300 shadow-2xs">
                  🛏️ {patient.bedNumber}
                </span>
              )}
              {/* Monitoring Status Badge with Live Pulse & WCAG Non-Color Cues */}
              {(() => {
                const s = String(patient.status || "Monitoring");
                const isCrit = /critical|danger/i.test(s);
                const isCaut = /caution|warning/i.test(s);
                const badgeClass = isCrit
                  ? "bg-rose-50 text-rose-800 border-rose-300 font-semibold"
                  : isCaut
                  ? "bg-amber-50 text-amber-800 border-amber-300 font-semibold"
                  : "bg-emerald-50 text-emerald-800 border-emerald-200/80 font-medium";
                const dotClass = isCrit
                  ? "bg-rose-500 animate-ping"
                  : isCaut
                  ? "bg-amber-500 animate-pulse"
                  : "bg-emerald-500 animate-pulse";
                const cue = isCrit ? "● Critical: " : isCaut ? "▲ Caution: " : "✓ ";
                return (
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs border ${badgeClass}`}>
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
                    <span>{cue}{s}</span>
                  </span>
                );
              })()}
              <span className="text-xs text-slate-400 font-mono">
                ID: {patient.patientId || patient.id || "ARO-8042"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1">
              <span className="font-medium text-slate-700">
                {patient.age} {typeof patient.age === "number" ? "years" : ""} | {patient.gender}
              </span>
              <span className="text-slate-300">•</span>
              <div className="flex items-center gap-1 text-slate-600">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{patient.location}</span>
              </div>
              {patient.condition && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-700 font-semibold truncate max-w-xs">{patient.condition}</span>
                </>
              )}
              {patient.attendingDoc && (
                <>
                  <span className="text-slate-300 hidden sm:inline">•</span>
                  <span className="text-indigo-700 font-medium hidden sm:inline truncate max-w-xs">{patient.attendingDoc}</span>
                </>
              )}
              <span className="text-slate-300 hidden md:inline">•</span>
              <span className="text-slate-400 hidden md:inline">
                Last updated: <span className="font-mono text-slate-600">{patient.lastUpdated}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Right: Quick-Action Buttons */}
        <div className="flex items-center gap-2 sm:self-center shrink-0">
          <button
            onClick={() => setIsTransitMode(!isTransitMode)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold transition-all shadow-2xs cursor-pointer ${
              isTransitMode
                ? "bg-indigo-600 text-white border-indigo-700"
                : "border-slate-200/90 bg-white hover:bg-slate-50 text-slate-800 hover:border-slate-300"
            }`}
            title="Toggle In-Transit / Restroom Privacy Mode"
          >
            <span>🚶</span>
            <span>{isTransitMode ? "In Restroom (Guarded)" : "Restroom / Transit"}</span>
          </button>

          <button
            onClick={onCallCaregiver}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200/90 hover:border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition-colors cursor-pointer"
            title="Initiate Caregiver / Nurse Voice Link"
          >
            <Phone className="w-3.5 h-3.5 text-blue-600" />
            <span>Call Caregiver</span>
          </button>

          <button
            onClick={onClinicalExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200/90 hover:border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition-colors cursor-pointer"
            title="Download Telemetry Audit & Vitals Summary"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span>Clinical Export</span>
          </button>
        </div>
      </div>

      {clinicalIntel && clinicalIntel.ews && (
        <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold border ${
                clinicalIntel.ews.level === "high"
                  ? "bg-rose-50 text-rose-800 border-rose-200"
                  : clinicalIntel.ews.level === "medium"
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-emerald-50 text-emerald-800 border-emerald-200"
              }`}
            >
              <span>EWS {clinicalIntel.ews.score}/{clinicalIntel.ews.maxScore}</span>
              <span>•</span>
              <span>{clinicalIntel.ews.label}</span>
            </span>

            {clinicalIntel.trends && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium border ${
                  clinicalIntel.trends.status === "trending"
                    ? "bg-amber-50/70 text-amber-900 border-amber-200"
                    : "bg-slate-50 text-slate-700 border-slate-200"
                }`}
              >
                <span>📈 {clinicalIntel.trends.summary}</span>
              </span>
            )}
          </div>

          {clinicalIntel.contextRisk && (
            <div className="text-[11px] font-medium text-slate-600 flex items-center gap-1.5">
              <span className="font-semibold text-slate-800">Context Fusion:</span>
              <span>{clinicalIntel.contextRisk.headline}</span>
            </div>
          )}
        </div>
      )}

      {isTransitMode && (
        <div className="mt-3.5 p-3 bg-indigo-50/80 border border-indigo-200 rounded-xl text-xs text-indigo-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 animate-pulse shrink-0" />
            <span className="font-bold">In-Transit / Restroom Privacy Active:</span>
            <span className="text-[11px] text-indigo-900">Overhead camera disengaged for privacy. Wearable 6-axis accelerometer &amp; pulse telemetry are actively protecting the patient.</span>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-100 text-indigo-800 shrink-0">SOLO GUARDIAN</span>
        </div>
      )}
    </div>
  );
};
