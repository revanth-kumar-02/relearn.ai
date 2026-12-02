export type ViewportCategory = 'responsive' | 'mobile' | 'tablet' | 'laptop' | 'desktop' | 'custom';
export type ViewportOrientation = 'portrait' | 'landscape';
export type ViewportZoom = 'fit' | 0.5 | 0.75 | 1;

export interface ViewportPreset {
  id: string;
  category: Exclude<ViewportCategory, 'responsive' | 'custom'>;
  label: string;
  width: number;
  height: number;
}

export interface ViewportDiagnostics {
  viewportWidth: number;
  viewportHeight: number;
  scrollWidth: number;
  scrollHeight: number;
  hasOverflow: boolean;
  overflowingSelectors: string[];
}

export const MIN_VIEWPORT_DIM = 240;
export const MAX_VIEWPORT_DIM = 3840;

export const VIEWPORT_CATEGORIES: Array<{ id: ViewportCategory; label: string }> = [
  { id: 'responsive', label: 'Auto' },
  { id: 'mobile', label: 'Mobile' },
  { id: 'tablet', label: 'Tablet' },
  { id: 'laptop', label: 'Laptop' },
  { id: 'desktop', label: 'Desktop' },
  { id: 'custom', label: 'Custom' },
];

export const VIEWPORT_PRESETS: ViewportPreset[] = [
  // Mobile
  { id: 'mobile-sm', category: 'mobile', label: 'Small Mobile', width: 320, height: 568 },
  { id: 'mobile-std', category: 'mobile', label: 'Standard Mobile', width: 375, height: 812 },
  { id: 'mobile-lg', category: 'mobile', label: 'Large Mobile', width: 390, height: 844 },
  { id: 'mobile-xl', category: 'mobile', label: 'Extra Large Mobile', width: 430, height: 932 },
  // Tablet
  { id: 'tablet-sm', category: 'tablet', label: 'Small Tablet', width: 768, height: 1024 },
  { id: 'tablet-lg', category: 'tablet', label: 'Large Tablet', width: 820, height: 1180 },
  { id: 'tablet-land', category: 'tablet', label: 'Landscape Tablet', width: 1024, height: 768 },
  // Laptop
  { id: 'laptop-sm', category: 'laptop', label: 'Small Laptop', width: 1280, height: 800 },
  { id: 'laptop-std', category: 'laptop', label: 'Standard Laptop', width: 1366, height: 768 },
  { id: 'laptop-lg', category: 'laptop', label: 'Large Laptop', width: 1440, height: 900 },
  // Desktop
  { id: 'desktop-fhd', category: 'desktop', label: 'Full HD', width: 1920, height: 1080 },
  { id: 'desktop-qhd', category: 'desktop', label: 'Large Desktop', width: 2560, height: 1440 },
];

export function clampViewportDimension(value: number, fallback: number): number {
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(MAX_VIEWPORT_DIM, Math.max(MIN_VIEWPORT_DIM, Math.round(value)));
}

export function getOrientedDimensions(
  baseWidth: number,
  baseHeight: number,
  orientation: ViewportOrientation
): { width: number; height: number } {
  const w = clampViewportDimension(baseWidth, 375);
  const h = clampViewportDimension(baseHeight, 812);
  if (orientation === 'portrait') {
    return w <= h ? { width: w, height: h } : { width: h, height: w };
  }
  return w >= h ? { width: w, height: h } : { width: h, height: w };
}
