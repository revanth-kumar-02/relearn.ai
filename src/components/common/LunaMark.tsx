import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface LunaMarkProps {
  size?: 'sm' | 'md' | 'lg';
  animate?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'w-8 h-8', svg: 18 },
  md: { box: 'w-10 h-10', svg: 22 },
  lg: { box: 'w-24 h-24 sm:w-28 sm:h-28', svg: 48 },
} as const;

/**
 * Distinctive geometric crescent-and-orbit mark for Luna.
 * Respects `prefers-reduced-motion` and avoids generic AI/robot iconography.
 */
export const LunaMark: React.FC<LunaMarkProps> = ({
  size = 'md',
  animate = true,
  className = '',
}) => {
  const shouldReduceMotion = useReducedMotion();
  const dims = SIZE_MAP[size];
  const allowMotion = animate && !shouldReduceMotion;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${dims.box} ${className}`}
      aria-hidden="true"
    >
      {size === 'lg' && (
        <motion.div
          initial={false}
          animate={
            allowMotion
              ? { opacity: [0.35, 0.55, 0.35], scale: [0.96, 1.03, 0.96] }
              : { opacity: 0.4, scale: 1 }
          }
          transition={
            allowMotion
              ? { duration: 6, repeat: Infinity, ease: 'easeInOut' }
              : { duration: 0 }
          }
          className="absolute inset-0 rounded-full bg-primary/20 blur-2xl pointer-events-none"
        />
      )}

      <motion.svg
        width={dims.svg}
        height={dims.svg}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        animate={allowMotion && size === 'lg' ? { y: [0, -3, 0] } : undefined}
        transition={
          allowMotion && size === 'lg'
            ? { duration: 5.5, repeat: Infinity, ease: 'easeInOut' }
            : undefined
        }
        className="relative z-10"
      >
        <defs>
          <linearGradient id="lunaCrescentGrad" x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="currentColor" stopOpacity="1" />
            <stop offset="100%" stopColor="#60A5FA" stopOpacity="0.85" />
          </linearGradient>
        </defs>

        {/* Subtle outer orbital hairline */}
        <circle
          cx="24"
          cy="24"
          r="20"
          stroke="currentColor"
          strokeOpacity="0.16"
          strokeWidth="1.25"
          strokeDasharray="3 4"
        />

        {/* Geometric crescent */}
        <path
          d="M27.8 10.2C20.1 11.4 14.2 18.0 14.2 26.0C14.2 34.8 21.4 42.0 30.2 42.0C33.4 42.0 36.4 41.0 38.9 39.4C31.9 38.9 26.4 33.1 26.4 26.0C26.4 19.6 30.9 14.2 36.9 12.9C34.2 11.2 31.1 10.2 27.8 10.2Z"
          fill="url(#lunaCrescentGrad)"
        />

        {/* Precision companion node */}
        <circle cx="35.5" cy="17.5" r="2.2" fill="currentColor" fillOpacity="0.9" />
      </motion.svg>
    </div>
  );
};

export default LunaMark;
