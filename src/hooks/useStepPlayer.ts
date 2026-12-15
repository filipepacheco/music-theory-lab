import { useCallback, useRef } from 'react';
import * as Tone from 'tone';
import { useAppStore } from '@/store/useAppStore';
import { useMetronome } from '@/hooks/useMetronome';
import { useSynth } from '@/hooks/useSynth';
import { createEighthPlaybackEvents } from '@/domain/playbackSchedule';
import { resolveStep } from '@/domain/stepResolution';
import type {
  ProgressionExample,
  ProgressionStep,
} from '@/constants/progressions';

export interface StepPlayerOptions {
  id: string;
  steps: ProgressionStep[];
  mode: 'major' | 'minor';
  presetId: string;
  bpm: number;
  applyGlobals?: boolean;
  segmentLengths?: number[];
  onStepChange?: (stepIndex: number) => void;
  onSegmentChange?: (segmentIndex: number | undefined) => void;
}

export function useStepPlayer(defaults: StepPlayerOptions) {
  const defaultsRef = useRef(defaults);
  defaultsRef.current = defaults;

  const { playChord } = useSynth();
  const { start: startMetronome, stop: stopMetronome, onBeat } = useMetronome();

  const queued = useRef(new Set<number>());
  const playingRef = useRef(false);
  const eighthCountRef = useRef(0);
  const currentIdRef = useRef<string | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  const playingProgression = useAppStore((s) => s.playingProgression);
  const isPlaying = playingProgression?.id === currentIdRef.current;

  const reset = useCallback(() => {
    for (const id of queued.current) Tone.getTransport().clear(id);
    queued.current.clear();
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    playingRef.current = false;
    eighthCountRef.current = 0;
    currentIdRef.current = null;

    const state = useAppStore.getState();
    state.selectChord(null);
    state.setCurrentEighth(-1);
    state.setPlayingProgression(null);
    defaultsRef.current.onStepChange?.(-1);
    defaultsRef.current.onSegmentChange?.(undefined);
  }, []);

  const play = useCallback(
    async (overrides?: Partial<StepPlayerOptions>) => {
      const opts = { ...defaultsRef.current, ...overrides };
      if (opts.steps.length === 0) return;

      if (playingRef.current) {
        const same = currentIdRef.current === opts.id;
        stopMetronome();
        if (same) return;
      }

      if (opts.applyGlobals) {
        const state = useAppStore.getState();
        if ((opts.mode === 'minor') !== state.isMinor) {
          state.setIsMinor(opts.mode === 'minor');
        }
        state.setActivePresetId(opts.presetId);
        state.setBpm(opts.bpm);
      }

      const prog: ProgressionExample = {
        id: opts.id,
        name: opts.id,
        description: '',
        steps: opts.steps,
        mode: opts.mode,
        presetId: opts.presetId,
        bpm: opts.bpm,
      };

      playingRef.current = true;
      eighthCountRef.current = -2;
      currentIdRef.current = opts.id;

      const playStep = (stepIndex: number, scheduleTime: number) => {
        const resolved = resolveStep(
          prog.steps[stepIndex],
          useAppStore.getState().harmonicField,
          useAppStore.getState().rootNote,
        );
        if (resolved.notes.length > 0) {
          playChord(resolved.notes, 3, '2n', opts.presetId, scheduleTime);
        }
        Tone.getDraw().schedule(() => {
          if (
            !playingRef.current ||
            useAppStore.getState().playingProgression !== prog
          )
            return;
          opts.onStepChange?.(stepIndex);
          const state = useAppStore.getState();
          if (resolved.degree !== null) {
            state.selectChord(resolved.degree);
          } else if (resolved.notes.length > 0) {
            state.selectChord(null);
            state.setHighlightedNotes(resolved.notes, 'var(--color-accent)');
          }
        }, scheduleTime);
      };

      const segmentIndexAt = (cycleEighth: number): number | undefined => {
        const lengths = opts.segmentLengths;
        if (!lengths || lengths.length === 0) return undefined;
        let accumulated = 0;
        for (let i = 0; i < lengths.length; i++) {
          if (cycleEighth < accumulated + lengths[i]) return i;
          accumulated += lengths[i];
        }
        return undefined;
      };

      unsubscribeRef.current = onBeat((_beat, time) => {
        if (!playingRef.current) return;
        eighthCountRef.current += 2;
        const eighthDuration = Tone.Time('8n').toSeconds();
        const events = createEighthPlaybackEvents(
          prog.steps,
          eighthCountRef.current,
          time,
          eighthDuration,
        );
        for (const event of events) {
          if (event.type === 'timeline') {
            Tone.getDraw().schedule(() => {
              if (
                !playingRef.current ||
                useAppStore.getState().playingProgression !== prog
              )
                return;
              useAppStore.getState().setCurrentEighth(event.cycleEighth);
              opts.onSegmentChange?.(segmentIndexAt(event.cycleEighth));
            }, event.scheduleTime);
          } else if (event.scheduleTime <= time) {
            playStep(event.stepIndex, time);
          } else {
            // Offbeats stay cancellable and follow tempo until the audio
            // clock actually reaches them. Sampler attacks cannot be recalled.
            const transport = Tone.getTransport();
            const tick = Math.round(
              transport.getTicksAtTime(event.scheduleTime),
            );
            const id = transport.scheduleOnce((when) => {
              queued.current.delete(id);
              if (useAppStore.getState().playingProgression === prog)
                playStep(event.stepIndex, when);
            }, tick + 'i');
            queued.current.add(id);
          }
        }
      });

      // Starting releases the previous owner, including its UI, synchronously.
      const started = startMetronome(reset);
      useAppStore.getState().setPlayingProgression(prog);
      await started;
    },
    [onBeat, playChord, startMetronome, stopMetronome, reset],
  );

  return {
    play,
    stop: stopMetronome,
    isPlaying,
    currentId: currentIdRef.current,
  };
}
