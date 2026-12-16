import { PhaseState } from '../three/roseScene';

interface PhaseDockProps {
  phaseState: PhaseState;
  hasSelectedCard: boolean;
}

export function PhaseDock({ phaseState, hasSelectedCard }: PhaseDockProps) {
  const showQuote = phaseState.phase === 'forYou';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-20 flex flex-col items-center px-4">
      {/* Heartfelt Quote */}
      <div
        className={`max-w-xl text-center transition-all duration-1000 ease-out ${
          showQuote && !hasSelectedCard
            ? 'translate-y-0 opacity-100'
            : showQuote && hasSelectedCard
              ? 'hidden sm:block sm:translate-y-0 sm:opacity-75'
              : 'translate-y-3 opacity-0'
        }`}
      >
        <p className="font-romantic italic text-xl sm:text-2xl md:text-[26px] leading-snug text-rose-50/95 drop-shadow-[0_2px_18px_rgba(244,63,126,0.35)] [text-wrap:balance]">
          “In every language on earth, my favorite story is you, Haydi.”
        </p>
      </div>

      {/* Subtle interaction hint once unlocked */}
      <p
        className={`mt-2 text-[11px] tracking-wide text-rose-200/50 transition-opacity duration-700 ${
          phaseState.isInteractive && !hasSelectedCard ? 'opacity-100' : 'opacity-0'
        }`}
      >
        Drag to orbit · Scroll to zoom · Click any glowing word
      </p>
    </div>
  );
}
