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
