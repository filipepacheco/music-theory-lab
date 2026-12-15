import { useCallback, useEffect, useRef, useState } from 'react';
import * as Tone from 'tone';
import { DEFAULT_GROOVE_SUBDIVISION } from '@/constants/groove';
import {
  grooveHasHits,
  grooveHitsAtTick,
  grooveStepAtTick,
  GROOVE_TICKS_PER_BEAT,
} from '@/domain/grooveSchedule';
import { takeToneClock } from '@/services/toneClock';
import {
  ensureAudio,
  ensureGrooveSamples,
  playbackEngine,
} from '@/services/playbackEngine';
import { useAppStore } from '@/store/useAppStore';
import { playbackSession } from '@/services/playbackSession';
import type { GroovePattern } from '@/types';

import { groovePosition, type GrooveMode } from '@/domain/groovePractice';

type Position = ReturnType<typeof groovePosition>;

export interface GroovePlayer {
  position?: Position | null;
  play: (
    groove: GroovePattern,
    bpm: number,
    mode?: GrooveMode,
  ) => Promise<void>;
  stop: () => void;
  isPlaying: boolean;
  playingSectionId: string | null;
  currentTick: number;
}

interface ScheduledGroove {
  groove: GroovePattern;
}

function toScheduledGroove(groove: GroovePattern): ScheduledGroove {
  return {
    groove: {
      ...groove,
      subdivision: groove.subdivision ?? DEFAULT_GROOVE_SUBDIVISION,
    },
  };
}

export function useGroovePlayer(): GroovePlayer {
  const focusedSectionId = useAppStore((state) => state.focusedSectionId);
  const structureSections = useAppStore((state) => state.structureSections);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);

  const loopRef = useRef<Tone.Loop | null>(null);
  const sessionId = useRef(Symbol('groove'));
  const tickRef = useRef(0);
  const grooveRef = useRef<ScheduledGroove | null>(null);
  const tokenRef = useRef(0);
  const playingRef = useRef(false);
  const playingSectionIdRef = useRef<string | null>(null);
  const releaseRef = useRef<(() => void) | null>(null);
  const previousTransportBpmRef = useRef<number | null>(null);

  const cleanup = useCallback(() => {
    playbackSession.stop(sessionId.current);
    tokenRef.current += 1;
    playingRef.current = false;
    tickRef.current = 0;
    grooveRef.current = null;
    playingSectionIdRef.current = null;

    loopRef.current?.dispose();
    loopRef.current = null;
    playbackEngine.stopGroove();

    const transport = Tone.getTransport();
    transport.stop();
    transport.position = 0;
    if (previousTransportBpmRef.current !== null) {
      transport.bpm.value = previousTransportBpmRef.current;
    }
    releaseRef.current = null;
    previousTransportBpmRef.current = null;
    setPosition(null);
    setIsPlaying(false);
  }, []);

  const stop = useCallback(() => releaseRef.current?.(), []);

  const play = useCallback(
    async (groove: GroovePattern, bpm: number, mode: GrooveMode = 'loop') => {
      if (!grooveHasHits(groove)) return;

      releaseRef.current = takeToneClock(cleanup);

      const state = useAppStore.getState();
      const sectionId = state.focusedSectionId;
      const transport = Tone.getTransport();

      previousTransportBpmRef.current = transport.bpm.value;
      state.setIsMetronomeOn(false);
      state.setCurrentBeat(-1);
      state.setCurrentEighth(-1);
      state.setPlayingProgression(null);

      playingSectionIdRef.current = sectionId;
      setIsPlaying(true);
      const token = tokenRef.current;
      const audioReady = await ensureAudio();
      if (audioReady) await ensureGrooveSamples();
      const latestSection = useAppStore
        .getState()
        .structureSections.find((section) => section.id === sectionId);
      const latestGroove = latestSection?.groove;
      if (
        !audioReady ||
        token !== tokenRef.current ||
        useAppStore.getState().focusedSectionId !== sectionId ||
        !latestGroove ||
        !grooveHasHits(latestGroove)
      ) {
        if (token === tokenRef.current) stop();
        return;
      }

      // Unlock shortens Tone's look-ahead. A stop scheduled before unlock
      // can otherwise land after the first start and cut off the groove.
      transport.stop();
      transport.position = 0;
      let tempo = groovePosition(0, latestGroove, bpm, mode).bpm;
      transport.bpm.value = tempo;
      tickRef.current = 0;
      grooveRef.current = toScheduledGroove(latestGroove);
      playingRef.current = true;

      const loop = new Tone.Loop(
        (time) => {
          if (!playingRef.current || tokenRef.current !== token) return;

          const currentGroove = grooveRef.current;
          if (!currentGroove) return;

          const tick = tickRef.current++;
          const pattern = currentGroove.groove;
          const next = groovePosition(tick, pattern, bpm, mode);
          if (next.bpm !== tempo) {
            tempo = next.bpm;
            transport.bpm.setValueAtTime(tempo, time);
          }

          if (next.phase === 'count') {
            if (tick % GROOVE_TICKS_PER_BEAT !== 0) return;
            playbackEngine.playGrooveHit('chimbal', time);
          } else {
            // Only redraw the chart on actual grid steps, including silent steps.
            if (!grooveStepAtTick(pattern, next.tick).onStep) return;
            if (next.phase === 'listen') {
              for (const piece of grooveHitsAtTick(pattern, next.tick)) {
                playbackEngine.playGrooveHit(piece, time);
              }
            }
          }

          Tone.getDraw().schedule(() => {
            if (playingRef.current && tokenRef.current === token) {
              setPosition(next);
            }
          }, time);
        },
        `${transport.PPQ / GROOVE_TICKS_PER_BEAT}i`,
      );

      loopRef.current = loop;
      loop.start(0);
      transport.start();
      playbackSession.start(sessionId.current);
    },
    [cleanup, stop],
  );

  useEffect(() => {
    const playingSectionId = playingSectionIdRef.current;
    if (!playingSectionId || !playingRef.current) return;

    const section = structureSections.find(
      (item) => item.id === playingSectionId,
    );
    if (!section?.groove || !grooveHasHits(section.groove)) {
      stop();
      return;
    }

    grooveRef.current = toScheduledGroove(section.groove);
  }, [structureSections, stop]);

  useEffect(() => {
    const playingSectionId = playingSectionIdRef.current;
    if (playingSectionId && focusedSectionId !== playingSectionId) {
      stop();
    }
  }, [focusedSectionId, stop]);

  useEffect(() => {
    const playingSectionId = playingSectionIdRef.current;
    if (
      playingSectionId &&
      !structureSections.some((section) => section.id === playingSectionId)
    ) {
      stop();
    }
  }, [structureSections, stop]);

  useEffect(() => stop, [stop]);

  return {
    play,
    stop,
    isPlaying,
    playingSectionId: playingSectionIdRef.current,
    currentTick: position?.tick ?? -1,
    position,
  };
}
