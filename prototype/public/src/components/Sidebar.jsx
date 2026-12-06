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
