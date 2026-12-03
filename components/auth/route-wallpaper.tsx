/**
 * Quiet "route map" wallpaper for the login panel: a faint dot grid, a few roads and one dotted trip between cities.
 * Pure SVG, no images; sits behind the content and never takes clicks.
 */
export function RouteWallpaper() {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice">
      <defs>
        <pattern id="fp-login-dots" width="28" height="28" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.1" fill="#ffffff" fillOpacity="0.07" />
        </pattern>
      </defs>
      <rect width="800" height="1000" fill="url(#fp-login-dots)" />

      {/* roads */}
      <g fill="none" stroke="#ffffff" strokeOpacity="0.07" strokeWidth="1.5" strokeLinecap="round">
        <path d="M-50 820 C150 760 260 640 420 600 S700 470 860 380" />
        <path d="M-40 300 C120 340 240 420 330 520 S520 760 700 1060" />
        <path d="M120 -40 C160 140 300 220 460 240 S760 300 860 220" />
        <path d="M560 -40 C540 120 600 260 720 330 S860 420 880 460" />
        <path d="M-60 560 C80 540 180 600 260 700 S380 920 360 1060" />
      </g>
      {/* second, thinner lane next to the main road */}
      <path d="M-50 832 C150 772 260 652 420 612 S700 482 860 392" fill="none" stroke="#ffffff" strokeOpacity="0.035" strokeWidth="1" />

      {/* one trip: dotted line between three cities */}
      <path d="M110 905 C260 830 360 720 520 676 S740 560 800 500" fill="none" stroke="#8fd8c3" strokeOpacity="0.35" strokeWidth="2" strokeDasharray="1 9" strokeLinecap="round" />
      <g fill="#0f5448" stroke="#8fd8c3" strokeOpacity="0.5" strokeWidth="2">
        <circle cx="110" cy="905" r="5" />
        <circle cx="520" cy="676" r="5" />
        <circle cx="800" cy="500" r="5" />
      </g>
      <g fill="#8fd8c3" fillOpacity="0.18">
        <circle cx="430" cy="245" r="3" />
        <circle cx="330" cy="520" r="3" />
        <circle cx="700" cy="330" r="3" />
        <circle cx="255" cy="700" r="3" />
      </g>
    </svg>
  );
}
