import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, Globe, RotateCcw } from 'lucide-react';
import { ROMANTIC_PHRASES, RomanticPhrase } from './data/phrases';
import { PhaseState, RoseSceneController } from './three/roseScene';
import { prewarmAllPhrases, speakPhrase, stopSpeaking } from './utils/speech';
import { PhraseCard } from './components/PhraseCard';
import { LanguageDrawer } from './components/LanguageDrawer';
import { PhaseDock } from './components/PhaseDock';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<RoseSceneController | null>(null);

  const [wordCount, setWordCount] = useState<number>(4800);
  const [phaseState, setPhaseState] = useState<PhaseState>({
    phase: 'bud',
    phaseIndex: 0,
    overallProgress: 0,
    isInteractive: false,
  });
  const [selectedPhrase, setSelectedPhrase] = useState<RomanticPhrase | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [speakingPhraseId, setSpeakingPhraseId] = useState<number | null>(null);
  const [audioErrorNote, setAudioErrorNote] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const playPhraseNow = useCallback((phrase: RomanticPhrase, silentIfBlocked = false) => {
    setAudioErrorNote(null);
    speakPhrase(
      phrase,
      {
        onStart: () => {
          setSpeakingPhraseId(phrase.id);
        },
        onEnd: () => {
          setSpeakingPhraseId((curr) => (curr === phrase.id ? null : curr));
        },
        onError: (msg) => {
          setAudioErrorNote(msg);
        },
      },
      silentIfBlocked
    );
  }, []);

  const playPhraseRef = useRef(playPhraseNow);
  playPhraseRef.current = playPhraseNow;

  // Quietly pre-warm browser audio cache for all 120 pre-generated clips
  useEffect(() => {
    prewarmAllPhrases(ROMANTIC_PHRASES);
    return () => {
      stopSpeaking();
    };
  }, []);

  // Mount Three.js scene once in dedicated empty ref container
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    try {
      const controller = new RoseSceneController(container, ROMANTIC_PHRASES, {
        onPhaseChange: (state) => {
          setPhaseState(state);
        },
        onPhraseSelect: (phrase) => {
          setSelectedPhrase(phrase);
          setAudioErrorNote(null);
          // Immediately play the pre-generated voice clip when she clicks a word
          playPhraseRef.current(phrase, true);
        },
        onWordCountReady: (count) => {
          setWordCount(count);
        },
        onContextLost: (lost) => {
          setContextLost(lost);
        },
      });
      sceneRef.current = controller;

      return () => {
        controller.dispose();
        sceneRef.current = null;
      };
    } catch {
      setWebglError('Interactive 3D view requires WebGL support in your browser.');
      return undefined;
    }
  }, []);

  // Escape key closes card or drawer gracefully
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (drawerOpen) {
          setDrawerOpen(false);
        } else if (selectedPhrase) {
          setSelectedPhrase(null);
          sceneRef.current?.clearSelection();
          stopSpeaking();
          setSpeakingPhraseId(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawerOpen, selectedPhrase]);

  const handleListen = useCallback(
    (phrase: RomanticPhrase) => {
      playPhraseNow(phrase, false);
    },
    [playPhraseNow]
  );

  const handleStopSpeaking = useCallback(() => {
    stopSpeaking();
    setSpeakingPhraseId(null);
  }, []);

  const handleSurpriseMe = useCallback(() => {
    stopSpeaking();
    setSpeakingPhraseId(null);
    setAudioErrorNote(null);
    setDrawerOpen(false);
    sceneRef.current?.surpriseMe();
  }, []);

  const handleReplayBloom = useCallback(() => {
    stopSpeaking();
    setSpeakingPhraseId(null);
    setAudioErrorNote(null);
    setSelectedPhrase(null);
    setDrawerOpen(false);
    sceneRef.current?.replayBloom();
  }, []);

  const handleCloseCard = useCallback(() => {
    setSelectedPhrase(null);
    setAudioErrorNote(null);
    stopSpeaking();
    setSpeakingPhraseId(null);
    sceneRef.current?.clearSelection();
  }, []);

  const handleSelectFromDrawer = useCallback((phrase: RomanticPhrase) => {
    stopSpeaking();
    setSpeakingPhraseId(null);
    setAudioErrorNote(null);
    setDrawerOpen(false);
    sceneRef.current?.focusPhraseById(phrase.id);
  }, []);

  return (
    <main className="relative h-full w-full overflow-hidden select-none">
      {/* Dedicated WebGL Mount Container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 z-0"
        aria-label="Interactive 3D typographic blooming rose for Haydi"
      />

      {/* Graceful WebGL fallback if unavailable */}
      {(webglError || contextLost) && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-6 text-center">
          <div className="max-w-md rounded-2xl border border-rose-200/20 bg-[#1a0a1a]/90 p-6">
            <h1 className="font-romantic italic text-3xl text-rose-50">For Haydi</h1>
            <p className="mt-2 text-sm text-rose-200/75">
              {webglError || 'Restoring the 3D rose view...'}
            </p>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="mt-4 rounded-xl bg-rose-500/85 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"
            >
              Browse All {ROMANTIC_PHRASES.length} Languages
            </button>
          </div>
        </div>
      )}

      {/* Top HUD Bar: Left Counter & Right Discovery Actions */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5">
        {/* Top-Left Title & Glowing Word Counter */}
        <div className="pointer-events-auto">
          <h1 className="font-romantic italic text-2xl sm:text-3xl font-semibold tracking-wide text-rose-50 drop-shadow-[0_2px_14px_rgba(244,63,126,0.3)] leading-none">
            For Haydi
          </h1>
          <div className="mt-1.5 flex items-center gap-2 text-xs font-medium text-rose-200/70 tabular-nums">
            <span>{wordCount.toLocaleString()} glowing words</span>
            <span aria-hidden="true" className="text-rose-300/40">
              ·
            </span>
            <span>{ROMANTIC_PHRASES.length} languages</span>
          </div>
        </div>

        {/* Top-Right Floating Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={handleSurpriseMe}
            className="flex min-h-[40px] items-center gap-1.5 rounded-full border border-rose-300/30 bg-rose-500/25 px-3.5 py-2 text-xs sm:text-sm font-semibold text-rose-50 shadow-[0_0_24px_rgba(244,63,126,0.22)] transition-all hover:bg-rose-500/40 hover:border-rose-200/45 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-rose-300"
          >
            <Sparkles className="h-3.5 w-3.5 text-rose-200" />
            <span>Surprise Me ✨</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-full border border-rose-200/18 bg-[#180818]/75 px-3.5 py-2 text-xs sm:text-sm font-medium text-rose-100/90 transition-colors hover:bg-rose-400/18 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-rose-300"
          >
            <Globe className="h-3.5 w-3.5 text-rose-300/90" />
            <span className="hidden sm:inline">All Languages</span>
            <span className="sm:hidden">Languages</span>
          </button>

          <button
            type="button"
            onClick={handleReplayBloom}
            title="Replay Bloom"
            aria-label="Replay Bloom"
            className="flex min-h-[40px] items-center gap-1.5 rounded-full border border-rose-200/18 bg-[#180818]/75 px-3 py-2 text-xs sm:text-sm font-medium text-rose-100/85 transition-colors hover:bg-rose-400/18 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-rose-300"
          >
            <RotateCcw className="h-3.5 w-3.5 text-rose-300/85" />
            <span className="hidden md:inline">Replay Bloom</span>
          </button>
        </div>
      </header>

      {/* Bottom Heartfelt Quote Overlay (no stage bar) */}
      <PhaseDock phaseState={phaseState} hasSelectedCard={selectedPhrase !== null} />

      {/* Floating Frosted-Glass Phrase Card */}
      <PhraseCard
        phrase={selectedPhrase}
        isSpeaking={selectedPhrase !== null && speakingPhraseId === selectedPhrase.id}
        errorNote={audioErrorNote}
        onListen={handleListen}
        onStop={handleStopSpeaking}
        onSurpriseNext={handleSurpriseMe}
        onClose={handleCloseCard}
      />

      {/* Searchable Slide-Out All Languages Drawer */}
      <LanguageDrawer
        isOpen={drawerOpen}
        phrases={ROMANTIC_PHRASES}
        selectedPhraseId={selectedPhrase?.id ?? null}
        speakingPhraseId={speakingPhraseId}
        onClose={() => setDrawerOpen(false)}
        onSelectPhrase={handleSelectFromDrawer}
        onListenPhrase={handleListen}
        onStopSpeaking={handleStopSpeaking}
      />
    </main>
  );
}
