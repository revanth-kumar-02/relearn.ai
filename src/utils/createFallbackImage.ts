function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const createFallbackSVG = (title: string, subject?: string): string => {
  const safeTitle = (title || 'Learning Plan').trim();
  const safeSubject = (subject || 'Curriculum').trim();
  const hash = `${safeTitle}:${safeSubject}`
    .split('')
    .reduce((acc, char) => char.charCodeAt(0) + ((acc << 5) - acc), 0);
  const hue1 = Math.abs(hash % 360);
  const hue2 = (hue1 + 32) % 360;

  const displayTitle = escapeXml(
    safeTitle.length > 34 ? `${safeTitle.substring(0, 31)}...` : safeTitle
  );
  const displaySubject = escapeXml(
    safeSubject.length > 28 ? `${safeSubject.substring(0, 25)}...` : safeSubject
  ).toUpperCase();

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
    <defs>
      <linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="hsl(${hue1}, 38%, 16%)" />
        <stop offset="100%" stop-color="hsl(${hue2}, 42%, 10%)" />
      </linearGradient>
      <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
        <path d="M 48 0 L 0 0 0 48" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#grad)" />
    <rect width="100%" height="100%" fill="url(#grid)" />
    <rect x="96" y="180" width="1088" height="360" rx="24" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.12)" stroke-width="1.5" />
    <text x="640" y="305" dominant-baseline="middle" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="22" font-weight="700" letter-spacing="4" fill="hsl(${hue1}, 75%, 72%)">
      ${displaySubject}
    </text>
    <text x="640" y="378" dominant-baseline="middle" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="48" font-weight="700" fill="rgba(255,255,255,0.92)">
      ${displayTitle}
    </text>
  </svg>`;

  const encoded = btoa(unescape(encodeURIComponent(svg)));
  return `data:image/svg+xml;base64,${encoded}`;
};
