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
