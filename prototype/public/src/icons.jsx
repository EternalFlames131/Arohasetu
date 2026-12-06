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




