import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import LunaMark from '../../components/common/LunaMark';
import LunaWordmark from '../../components/common/LunaWordmark';

interface LunaEntryCardProps {
  onMeetLuna: () => void;
}

/**
 * Refined dashboard entry point for Luna (Relearn.ai's learning companion).
 * Opens the existing assistant drawer directly without creating a separate chat UI.
 */
export const LunaEntryCard: React.FC<LunaEntryCardProps> = ({ onMeetLuna }) => {
  const shouldReduceMotion = useReducedMotion();

  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="relative overflow-hidden rounded-2xl border border-stone-200/80 dark:border-zinc-800/90 bg-white/80 dark:bg-surface-dark/90 backdrop-blur-xl p-6 sm:p-8 md:p-10 shadow-xl shadow-black/[0.03] dark:shadow-black/30"
    >
      {/* Subtle ambient top-right lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-primary/10 dark:bg-primary/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/30 to-transparent"
      />

      <div className="relative z-10 flex flex-col-reverse sm:flex-row items-start sm:items-center justify-between gap-6 sm:gap-8">
        {/* Copy & CTA */}
        <div className="space-y-4 max-w-lg min-w-0">
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500 dark:text-zinc-400">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            <span>Luna · Your learning companion</span>
          </div>

          <div className="space-y-2">
            <h3 className="flex items-center gap-2 text-2xl sm:text-[1.75rem] font-bold tracking-tight text-stone-900 dark:text-zinc-100 leading-tight">
              <span>Meet</span>
              <LunaWordmark height={32} className="translate-y-[1px]" />
            </h3>
            <p className="text-sm sm:text-[15px] font-medium text-stone-600 dark:text-zinc-300 leading-relaxed">
              Your learning journey deserves a better starting point.
            </p>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-zinc-400 leading-relaxed">
              Tell Luna what you want to learn. She&apos;ll help you turn your goal into a structured learning plan.
            </p>
          </div>

          <div className="pt-1">
            <motion.button
              type="button"
              onClick={onMeetLuna}
              whileHover={shouldReduceMotion ? undefined : { x: 2 }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
              transition={{ duration: 0.15 }}
              className="group inline-flex items-center gap-2.5 px-5 py-3 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs sm:text-sm font-semibold tracking-wide shadow-lg shadow-primary/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-dark"
            >
              <span>Meet Luna</span>
              <span
                aria-hidden="true"
                className="inline-block transition-transform duration-150 group-hover:translate-x-0.5"
              >
                &rarr;
              </span>
            </motion.button>
          </div>
        </div>

        {/* Visual Mark */}
        <div className="self-center sm:self-auto shrink-0">
          <div className="relative flex items-center justify-center w-28 h-28 sm:w-32 sm:h-32 rounded-3xl border border-stone-200/70 dark:border-zinc-800 bg-stone-50/70 dark:bg-zinc-900/70 shadow-inner">
            <LunaMark size="lg" className="text-primary dark:text-blue-400" />
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default LunaEntryCard;
