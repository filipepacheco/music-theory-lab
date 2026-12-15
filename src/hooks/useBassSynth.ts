import { useCallback, useEffect, useState, useRef } from 'react';
import { playbackEngine } from '@/services/playbackEngine';

export function useBassSynth() {
  const [samplerStatus, setSamplerStatus] = useState(
    playbackEngine.getBassSamplerStatus(),
  );

  const auditions = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    auditions.current = controller;
    const unsubscribe = playbackEngine.subscribeBassSampler(setSamplerStatus);
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, []);

  const playBassNote = useCallback(
    (midiNote: number, velocity = 0.6, duration = '8n') => {
      void playbackEngine
        .playBassNote(midiNote, velocity, duration, auditions.current?.signal)
        .catch(() => {});
    },
    [],
  );

  return { playBassNote, samplerStatus };
}
