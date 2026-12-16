import { useMemo, useState } from 'react';
import { Search, Volume2, Square, X, Compass } from 'lucide-react';
import { PHRASE_REGIONS, PhraseRegion, RomanticPhrase } from '../data/phrases';

interface LanguageDrawerProps {
  isOpen: boolean;
  phrases: RomanticPhrase[];
  selectedPhraseId: number | null;
  speakingPhraseId: number | null;
  onClose: () => void;
  onSelectPhrase: (phrase: RomanticPhrase) => void;
  onListenPhrase: (phrase: RomanticPhrase) => void;
  onStopSpeaking: () => void;
}

export function LanguageDrawer({
  isOpen,
  phrases,
  selectedPhraseId,
  speakingPhraseId,
  onClose,
  onSelectPhrase,
  onListenPhrase,
  onStopSpeaking,
}: LanguageDrawerProps) {
  const [query, setQuery] = useState('');
  const [activeRegion, setActiveRegion] = useState<PhraseRegion | 'All'>('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return phrases.filter((item) => {
      if (activeRegion !== 'All' && item.region !== activeRegion) return false;
      if (!q) return true;
      return (
        item.lang.toLowerCase().includes(q) ||
        item.phrase.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q) ||
        (item.pronunciation && item.pronunciation.toLowerCase().includes(q))
      );
    });
  }, [phrases, query, activeRegion]);

  return (
    <>
      {/* Subtle click-away backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-black/45 transition-opacity duration-300 ${
          isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {/* Slide-out drawer */}
      <aside
        aria-label="All languages directory"
        aria-hidden={!isOpen}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-[420px] flex-col border-l border-rose-200/15 bg-[#160817]/95 shadow-[-20px_0_60px_rgba(0,0,0,0.6)] backdrop-blur-md transition-transform duration-300 ease-out ${
          isOpen ? 'translate-x-0 pointer-events-auto' : 'translate-x-full pointer-events-none'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-rose-200/10 px-5 py-4">
          <div>
            <h2 className="font-romantic italic text-2xl font-semibold text-rose-50 leading-none">
              All Languages
            </h2>
            <p className="mt-1 text-xs text-rose-200/65 tabular-nums">
              {filtered.length} of {phrases.length} love notes for Haydi
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close languages drawer"
            className="flex h-10 w-10 items-center justify-center rounded-full text-rose-200/70 transition-colors hover:bg-rose-400/15 hover:text-rose-50 focus-visible:outline-2 focus-visible:outline-rose-300"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search & Region Filter */}
        <div className="border-b border-rose-200/10 px-5 py-3.5 space-y-3">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-rose-200/50"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search language, phrase, or meaning..."
              className="w-full rounded-xl border border-rose-200/15 bg-white/[0.05] py-2.5 pl-10 pr-9 text-sm text-rose-50 placeholder:text-rose-200/40 focus:border-rose-300/45 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-rose-200/60 hover:text-rose-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 rose-scroll">
            <button
              type="button"
              onClick={() => setActiveRegion('All')}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeRegion === 'All'
                  ? 'bg-rose-400/25 text-rose-50'
                  : 'text-rose-200/65 hover:bg-white/5 hover:text-rose-100'
              }`}
            >
              All
            </button>
            {PHRASE_REGIONS.map((region) => (
              <button
                key={region}
                type="button"
                onClick={() => setActiveRegion(region)}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeRegion === region
                    ? 'bg-rose-400/25 text-rose-50'
                    : 'text-rose-200/65 hover:bg-white/5 hover:text-rose-100'
                }`}
              >
                {region}
              </button>
            ))}
          </div>
        </div>

        {/* Phrase list */}
        <div className="flex-1 overflow-y-auto px-3 py-3 rose-scroll">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center px-6">
              <p className="font-romantic italic text-xl text-rose-100/80">
                No matching languages found
              </p>
              <p className="mt-1 text-xs text-rose-200/55">
                Try another search term or switch back to All regions.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveRegion('All');
                }}
                className="mt-4 rounded-xl border border-rose-300/25 bg-rose-400/15 px-4 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-400/25"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {filtered.map((item) => {
                const isSelected = selectedPhraseId === item.id;
                const isSpeaking = speakingPhraseId === item.id;

                return (
                  <li key={item.id}>
                    <div
                      className={`group flex items-center gap-3 rounded-xl border p-3 transition-colors ${
                        isSelected
                          ? 'border-rose-300/35 bg-rose-400/15'
                          : 'border-transparent bg-white/[0.025] hover:border-rose-200/15 hover:bg-white/[0.055]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectPhrase(item)}
                        className="flex min-w-0 flex-1 flex-col text-left focus-visible:outline-none"
                      >
                        <div className="flex items-center gap-2 text-xs text-rose-200/75">
                          <span aria-hidden="true">{item.flag}</span>
                          <span className="font-semibold text-rose-100/90 truncate">
                            {item.lang}
                          </span>
                          <span aria-hidden="true" className="text-rose-200/35">
                            ·
                          </span>
                          <span className="truncate text-rose-200/55">{item.region}</span>
                        </div>
                        <p
                          className="mt-1 text-base font-semibold text-rose-50 truncate"
                          lang={item.langCode}
                        >
                          {item.phrase}
                        </p>
                        <p className="mt-0.5 text-xs text-rose-200/65 truncate">
                          {item.meaning}
                          {item.pronunciation ? ` — ${item.pronunciation}` : ''}
                        </p>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectPhrase(item)}
                          title="Find on the rose"
                          aria-label={`Find ${item.lang} phrase on the rose`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-200/55 transition-colors hover:bg-rose-400/15 hover:text-rose-100"
                        >
                          <Compass className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => (isSpeaking ? onStopSpeaking() : onListenPhrase(item))}
                          title={isSpeaking ? 'Stop audio' : `Listen in ${item.lang}`}
                          aria-label={isSpeaking ? 'Stop audio' : `Listen in ${item.lang}`}
                          className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                            isSpeaking
                              ? 'bg-rose-500 text-white shadow-[0_0_16px_rgba(244,63,126,0.45)]'
                              : 'bg-rose-400/15 text-rose-200 hover:bg-rose-400/28 hover:text-white'
                          }`}
                        >
                          {isSpeaking ? (
                            <Square className="h-3.5 w-3.5 fill-current" />
                          ) : (
                            <Volume2 className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
}
