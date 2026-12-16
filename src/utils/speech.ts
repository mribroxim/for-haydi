import { RomanticPhrase } from '../data/phrases';

export interface SpeakCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

// Preloaded HTMLAudioElement pool so every phrase plays with zero delay
const audioPool = new Map<number, HTMLAudioElement>();
let currentAudio: HTMLAudioElement | null = null;
let warmQueueStarted = false;

function getClipUrl(phraseId: number): string {
  return `/audio/phrase_${phraseId}.mp3`;
}

function getOrCreateAudio(phraseId: number): HTMLAudioElement {
  let audio = audioPool.get(phraseId);
  if (!audio) {
    audio = new Audio(getClipUrl(phraseId));
    audio.preload = 'auto';
    audioPool.set(phraseId, audio);
  }
  return audio;
}

/**
 * Quietly pre-warms browser cache for all pre-generated clips in gentle waves
 * so every single language plays instantaneously the moment she taps.
 */
export function prewarmAllPhrases(phrases: RomanticPhrase[]): void {
  if (warmQueueStarted || typeof window === 'undefined') return;
  warmQueueStarted = true;

  let index = 0;
  const BATCH = 6;

  const warmNextWave = () => {
    const end = Math.min(phrases.length, index + BATCH);
    for (let i = index; i < end; i++) {
      const id = phrases[i].id;
      if (!audioPool.has(id)) {
        // Trigger low-priority HTTP cache fetch without blocking 3D animation
        void fetch(getClipUrl(id), { priority: 'low' } as RequestInit).catch(() => {});
      }
    }
    index = end;
    if (index < phrases.length) {
      window.setTimeout(warmNextWave, 350);
    }
  };

  window.setTimeout(warmNextWave, 1200);
}

export function stopSpeaking(): void {
  if (currentAudio) {
    currentAudio.onended = null;
    currentAudio.onerror = null;
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
}

export function speakPhrase(
  phrase: RomanticPhrase,
  callbacks: SpeakCallbacks = {},
  silentIfBlocked = false
): void {
  stopSpeaking();

  const audio = getOrCreateAudio(phrase.id);
  currentAudio = audio;
  audio.currentTime = 0;

  audio.onended = () => {
    if (currentAudio === audio) {
      currentAudio = null;
    }
    callbacks.onEnd?.();
  };

  audio.onerror = () => {
    if (currentAudio === audio) {
      currentAudio = null;
    }
    if (!silentIfBlocked) {
      callbacks.onError?.('Could not play this clip right now. Tap Listen to retry.');
    }
    callbacks.onEnd?.();
  };

  const playPromise = audio.play();
  if (playPromise) {
    callbacks.onStart?.();
    playPromise.catch(() => {
      if (currentAudio === audio) {
        currentAudio = null;
      }
      if (!silentIfBlocked) {
        callbacks.onError?.('Tap Listen to start playback.');
      }
      callbacks.onEnd?.();
    });
  } else {
    callbacks.onStart?.();
  }
}
