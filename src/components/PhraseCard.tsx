import { Volume2, Square, Sparkles, X } from 'lucide-react';
import { RomanticPhrase } from '../data/phrases';

interface PhraseCardProps {
  phrase: RomanticPhrase | null;
  isSpeaking: boolean;
  errorNote: string | null;
  onListen: (phrase: RomanticPhrase) => void;
  onStop: () => void;
  onSurpriseNext: () => void;
  onClose: () => void;
}

export function PhraseCard({
  phrase,
  isSpeaking,
  errorNote,
  onListen,
  onStop,
  onSurpriseNext,
  onClose,
}: PhraseCardProps) {
  if (!phrase) return null;

  return (
    <aside
      aria-label="Selected romantic phrase"
      className="pointer-events-auto fixed bottom-20 left-1/2 z-30 w-[min(390px,calc(100vw-2rem))] -translate-x-1/2 sm:bottom-20 sm:left-auto sm:right-6 sm:translate-x-0 transition-all duration-300"
    >
      <div className="relative overflow-hidden rounded-2xl border border-rose-200/20 bg-gradient-to-br from-[#2b1029]/92 via-[#1f0b1f]/92 to-[#160717]/94 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.55),0_0_32px_rgba(244,63,126,0.16)] backdrop-blur-md">
        {/* Soft inner top rose sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-rose-200/45 to-transparent"
        />

        {/* Top header row: Flag + Language + Region + Close */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xl leading-none select-none" aria-hidden="true">
              {phrase.flag}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-200/95">
                <span className="truncate">{phrase.lang}</span>
                <span aria-hidden="true" className="text-rose-300/45">
                  ·
                </span>
                <span className="truncate font-normal text-rose-200/65">{phrase.region}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close phrase card"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-rose-200/65 transition-colors hover:bg-rose-400/15 hover:text-rose-50 focus-visible:outline-2 focus-visible:outline-rose-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Native script phrase */}
        <div className="mt-4">
          <p
            className="text-2xl sm:text-[26px] font-semibold leading-snug tracking-wide text-rose-50 break-words"
            lang={phrase.langCode}
          >
            {phrase.phrase}
          </p>

          {phrase.pronunciation && (
            <p className="mt-1.5 text-sm italic text-rose-200/75 font-romantic tracking-wide">
              {phrase.pronunciation}
            </p>
          )}
        </div>

        {/* Divider & English meaning */}
        <div className="mt-3.5 border-t border-rose-200/12 pt-3">
          <p className="font-romantic italic text-lg text-rose-100/90 leading-snug">
            “{phrase.meaning}”
          </p>
        </div>

        {/* Audio & Quick Next Actions */}
        <div className="mt-4 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => (isSpeaking ? onStop() : onListen(phrase))}
            className={`flex min-h-[42px] flex-1 items-center justify-center gap-2.5 rounded-xl px-4 py-2 text-sm font-semibold transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-rose-300 ${
              isSpeaking
                ? 'bg-rose-500 text-white shadow-[0_0_22px_rgba(244,63,126,0.45)]'
                : 'bg-rose-400/20 text-rose-50 border border-rose-300/25 hover:bg-rose-400/30'
            }`}
          >
            {isSpeaking ? (
              <>
                <span className="flex h-4 items-end gap-[3px]" aria-hidden="true">
                  <span className="w-[3px] h-full rounded-full bg-white origin-bottom animate-soundwave-1" />
                  <span className="w-[3px] h-full rounded-full bg-white origin-bottom animate-soundwave-2" />
                  <span className="w-[3px] h-full rounded-full bg-white origin-bottom animate-soundwave-3" />
                  <span className="w-[3px] h-full rounded-full bg-white origin-bottom animate-soundwave-4" />
                </span>
                <span>Listening</span>
                <Square className="h-3 w-3 fill-current opacity-80" />
              </>
            ) : (
              <>
                <Volume2 className="h-4 w-4 text-rose-200" />
                <span>Listen</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onSurpriseNext}
            className="flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-200/15 bg-white/5 px-3.5 py-2 text-sm font-medium text-rose-100/90 transition-colors hover:bg-rose-300/15 hover:text-white whitespace-nowrap focus-visible:outline-2 focus-visible:outline-rose-300"
            title="Fly to another surprise phrase"
          >
            <Sparkles className="h-3.5 w-3.5 text-rose-300" />
            <span>Another</span>
          </button>
        </div>

        {errorNote && (
          <p className="mt-2.5 text-[11px] leading-relaxed text-rose-300/90">
            {errorNote}
          </p>
        )}
      </div>
    </aside>
  );
}
