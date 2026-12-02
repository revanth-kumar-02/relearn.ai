import React, { useState } from 'react';
import {
  Monitor,
  Smartphone,
  Tablet,
  Laptop,
  RotateCw,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  SlidersHorizontal,
} from 'lucide-react';
import {
  VIEWPORT_CATEGORIES,
  VIEWPORT_PRESETS,
  MIN_VIEWPORT_DIM,
  MAX_VIEWPORT_DIM,
  clampViewportDimension,
  type ViewportCategory,
  type ViewportOrientation,
  type ViewportZoom,
  type ViewportDiagnostics,
} from './viewportPresets';

interface ViewportToolbarProps {
  category: ViewportCategory;
  presetId: string;
  width: number;
  height: number;
  orientation: ViewportOrientation;
  zoom: ViewportZoom;
  effectiveScale: number;
  diagnostics: ViewportDiagnostics | null;
  onSelectCategory: (cat: ViewportCategory) => void;
  onSelectPreset: (presetId: string) => void;
  onCustomSizeChange: (width: number, height: number) => void;
  onToggleOrientation: () => void;
  onZoomChange: (zoom: ViewportZoom) => void;
  onReset: () => void;
}

const CATEGORY_ICON: Record<ViewportCategory, React.ReactNode> = {
  responsive: <Monitor size={11} />,
  mobile: <Smartphone size={11} />,
  tablet: <Tablet size={11} />,
  laptop: <Laptop size={11} />,
  desktop: <Monitor size={11} />,
  custom: <SlidersHorizontal size={11} />,
};

export const ViewportToolbar: React.FC<ViewportToolbarProps> = ({
  category,
  presetId,
  width,
  height,
  orientation,
  zoom,
  effectiveScale,
  diagnostics,
  onSelectCategory,
  onSelectPreset,
  onCustomSizeChange,
  onToggleOrientation,
  onZoomChange,
  onReset,
}) => {
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const categoryPresets = VIEWPORT_PRESETS.filter((p) => p.category === category);
  const isFixedViewport = category !== 'responsive';

  return (
    <div className="bg-stone-950/95 border-b border-stone-800 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono relative flex-shrink-0">
      {/* Left: Device Category & Preset Selector */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex items-center bg-stone-900 border border-stone-800 rounded-md p-0.5 gap-0.5">
          {VIEWPORT_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(cat.id)}
              title={`${cat.label} viewport`}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] transition-colors ${
                category === cat.id
                  ? 'bg-primary text-white font-semibold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              {CATEGORY_ICON[cat.id]}
              <span className="hidden sm:inline">{cat.label}</span>
            </button>
          ))}
        </div>

        {/* Preset Dropdown */}
        {categoryPresets.length > 0 && (
          <select
            aria-label="Viewport Preset"
            value={presetId}
            onChange={(e) => onSelectPreset(e.target.value)}
            className="bg-stone-900 border border-stone-800 text-stone-200 rounded-md px-2 py-0.5 text-[10px] outline-none focus:border-primary"
          >
            {categoryPresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label} ({preset.width}×{preset.height})
              </option>
            ))}
          </select>
        )}

        {/* Custom / Active Dimensions */}
        {isFixedViewport && (
          <div className="flex items-center gap-1">
            <input
              type="number"
              aria-label="Viewport Width"
              min={MIN_VIEWPORT_DIM}
              max={MAX_VIEWPORT_DIM}
              value={width}
              onChange={(e) => onCustomSizeChange(clampViewportDimension(Number(e.target.value), width), height)}
              className="w-14 bg-stone-900 border border-stone-800 text-stone-200 rounded px-1.5 py-0.5 text-[10px] text-center outline-none focus:border-primary"
            />
            <span className="text-stone-500">×</span>
            <input
              type="number"
              aria-label="Viewport Height"
              min={MIN_VIEWPORT_DIM}
              max={MAX_VIEWPORT_DIM}
              value={height}
              onChange={(e) => onCustomSizeChange(width, clampViewportDimension(Number(e.target.value), height))}
              className="w-14 bg-stone-900 border border-stone-800 text-stone-200 rounded px-1.5 py-0.5 text-[10px] text-center outline-none focus:border-primary"
            />

            <button
              type="button"
              onClick={onToggleOrientation}
              title={`Switch to ${orientation === 'portrait' ? 'Landscape' : 'Portrait'}`}
              aria-label="Toggle Orientation"
              className="p-1 rounded bg-stone-900 border border-stone-800 text-stone-300 hover:text-white hover:border-stone-700 transition-colors"
            >
              <RotateCw size={11} />
            </button>
          </div>
        )}
      </div>

      {/* Right: Zoom, Diagnostics, Reset */}
      <div className="flex items-center gap-1.5">
        {isFixedViewport && (
          <div className="flex items-center bg-stone-900 border border-stone-800 rounded-md p-0.5 gap-0.5">
            {(['fit', 0.5, 0.75, 1] as ViewportZoom[]).map((z) => (
              <button
                key={String(z)}
                type="button"
                onClick={() => onZoomChange(z)}
                title={z === 'fit' ? `Fit to workspace (${Math.round(effectiveScale * 100)}%)` : `${z * 100}% zoom`}
                className={`px-1.5 py-0.5 rounded text-[10px] transition-colors ${
                  zoom === z
                    ? 'bg-stone-700 text-white font-semibold'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {z === 'fit' ? `Fit` : `${z * 100}%`}
              </button>
            ))}
          </div>
        )}

        {/* Live Responsive Diagnostics */}
        {diagnostics && (
          <button
            type="button"
            onClick={() => setShowDiagnostics((prev) => !prev)}
            title="Toggle Responsive Viewport Diagnostics"
            className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] transition-colors ${
              diagnostics.hasOverflow
                ? 'bg-amber-950/60 border-amber-700/60 text-amber-300'
                : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
            }`}
          >
            {diagnostics.hasOverflow ? (
              <AlertTriangle size={11} className="text-amber-400" />
            ) : (
              <CheckCircle2 size={11} className="text-emerald-400" />
            )}
            <span>
              {diagnostics.viewportWidth}×{diagnostics.viewportHeight}
              {diagnostics.hasOverflow ? ` (+${diagnostics.scrollWidth - diagnostics.viewportWidth}px)` : ''}
            </span>
          </button>
        )}

        {isFixedViewport && (
          <button
            type="button"
            onClick={onReset}
            title="Reset to Auto Responsive Viewport"
            aria-label="Reset Viewport"
            className="p-1 rounded bg-stone-900 border border-stone-800 text-stone-400 hover:text-white hover:border-stone-700 transition-colors"
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>

      {/* Diagnostics Popover */}
      {showDiagnostics && diagnostics && (
        <div className="absolute right-2 top-full mt-1 z-40 w-72 bg-stone-900 border border-stone-700 rounded-lg shadow-2xl p-2.5 text-[11px] text-stone-200 space-y-1.5">
          <div className="flex items-center justify-between font-semibold border-b border-stone-800 pb-1">
            <span>Viewport Diagnostics</span>
            <span className="text-[10px] text-stone-400 uppercase">{category}</span>
          </div>
          <div className="grid grid-cols-2 gap-1 text-[10px]">
            <span className="text-stone-400">CSS Viewport:</span>
            <span className="text-right">{diagnostics.viewportWidth} × {diagnostics.viewportHeight}px</span>
            <span className="text-stone-400">Document Width:</span>
            <span className={`text-right ${diagnostics.hasOverflow ? 'text-amber-400 font-bold' : ''}`}>
              {diagnostics.scrollWidth}px
            </span>
            <span className="text-stone-400">Document Height:</span>
            <span className="text-right">{diagnostics.scrollHeight}px</span>
            <span className="text-stone-400">Horizontal Overflow:</span>
            <span className={`text-right ${diagnostics.hasOverflow ? 'text-amber-400 font-bold' : 'text-emerald-400'}`}>
              {diagnostics.hasOverflow ? `Yes (+${diagnostics.scrollWidth - diagnostics.viewportWidth}px)` : 'None'}
            </span>
          </div>
          {diagnostics.hasOverflow && diagnostics.overflowingSelectors.length > 0 && (
            <div className="pt-1 border-t border-stone-800">
              <div className="text-[10px] text-amber-300 mb-1">Overflowing Elements:</div>
              <ul className="space-y-0.5 text-[10px] text-stone-300">
                {diagnostics.overflowingSelectors.map((sel, idx) => (
                  <li key={idx} className="truncate font-mono">• {sel}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
