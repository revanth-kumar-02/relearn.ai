export const createFallbackSVG = (title: string, subject?: string): string => {
  const safeTitle = (title || 'Learning Plan').trim();
  const safeSubject = (subject || 'Curriculum').trim();
  const hash = `${safeTitle}:${safeSubject}`
    .split('')
    .reduce((acc, char) => char.charCodeAt(0) + ((acc << 5) - acc), 0);
  const hue1 = Math.abs(hash % 360);
  const hue2 = (hue1 + 38) % 360;
  const cx = 860 + (Math.abs(hash) % 180);
  const cy = 220 + (Math.abs(hash >> 3) % 180);

  // Clean, text-free geometric vector cover so the frontend title and badges never collide with baked-in text.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
    <defs>
      <linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="hsl(${hue1}, 42%, 17%)" />
        <stop offset="100%" stop-color="hsl(${hue2}, 44%, 10%)" />
      </linearGradient>
      <radialGradient id="glow" cx="72%" cy="35%" r="55%">
        <stop offset="0%" stop-color="hsla(${hue1}, 75%, 56%, 0.24)" />
        <stop offset="100%" stop-color="hsla(${hue2}, 60%, 20%, 0)" />
      </radialGradient>
      <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
        <path d="M 48 0 L 0 0 0 48" fill="none" stroke="rgba(255,255,255,0.045)" stroke-width="1" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#grad)" />
    <rect width="100%" height="100%" fill="url(#grid)" />
    <rect width="100%" height="100%" fill="url(#glow)" />
    <circle cx="${cx}" cy="${cy}" r="170" fill="none" stroke="hsla(${hue1}, 75%, 70%, 0.16)" stroke-width="1.5" />
    <circle cx="${cx}" cy="${cy}" r="110" fill="none" stroke="hsla(${hue2}, 75%, 72%, 0.22)" stroke-width="1.5" />
    <rect x="760" y="140" width="380" height="260" rx="20" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.09)" stroke-width="1.2" />
    <rect x="810" y="190" width="220" height="14" rx="7" fill="hsla(${hue1}, 70%, 72%, 0.22)" />
    <rect x="810" y="224" width="280" height="10" rx="5" fill="rgba(255,255,255,0.10)" />
    <rect x="810" y="250" width="190" height="10" rx="5" fill="rgba(255,255,255,0.08)" />
    <rect x="810" y="294" width="120" height="58" rx="10" fill="hsla(${hue2}, 65%, 65%, 0.14)" stroke="hsla(${hue2}, 65%, 65%, 0.25)" stroke-width="1" />
    <rect x="950" y="294" width="140" height="58" rx="10" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.10)" stroke-width="1" />
  </svg>`;

  const encoded = btoa(unescape(encodeURIComponent(svg)));
  return `data:image/svg+xml;base64,${encoded}`;
};
