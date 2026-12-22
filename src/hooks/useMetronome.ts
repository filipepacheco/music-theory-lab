import { takeToneClock, stopToneClock } from '@/services/toneClock';
import { useEffect, useRef, useCallback } from 'react';
import * as Tone from 'tone';
import { useAppStore } from '@/store/useAppStore';
import { ensureAudio } from '@/services/playbackEngine';
import { playbackSession } from '@/services/playbackSession';

const clickHigh = new Tone.MembraneSynth({
  pitchDecay: 0.01,
  octaves: 6,
  envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 },
  volume: -10,
}).toDestination();

const clickLow = new Tone.MembraneSynth({
  pitchDecay: 0.01,
  octaves: 4,
  envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.04 },
  volume: -14,
}).toDestination();

type BeatCallback = (beat: number, time: number) => void;

export function useMetronome() {
  const bpm = useAppStore((s) => s.bpm);
  const isMetronomeOn = useAppStore((s) => s.isMetronomeOn);
  const setBpm = useAppStore((s) => s.setBpm);
  const setIsMetronomeOn = useAppStore((s) => s.setIsMetronomeOn);
  const setCurrentBeat = useAppStore((s) => s.setCurrentBeat);

  const releaseRef = useRef<(() => void) | null>(null);
  const listenersRef = useRef<Set<BeatCallback>>(new Set());

  useEffect(() => {
    if (releaseRef.current) Tone.getTransport().bpm.value = bpm;
  }, [bpm]);

  const start = useCallback(
    async (onStopped?: () => void) => {
      const sessionId = Symbol('metronome');
      const transport = Tone.getTransport();
      let loop: Tone.Loop | undefined;
      const release = takeToneClock(() => {
        releaseRef.current = null;
        loop?.dispose();
        playbackSession.stop(sessionId);
        transport.stop();
        transport.position = 0;
        setIsMetronomeOn(false);
        setCurrentBeat(-1);
        onStopped?.();
      });
      releaseRef.current = release;
      if (!(await ensureAudio()) || releaseRef.current !== release) {
        release();
        return false;
      }

      transport.bpm.value = useAppStore.getState().bpm;
      let count = 0;
      loop = new Tone.Loop((time) => {
        if (releaseRef.current !== release) return;
        const beat = count++ % 4;
        if (beat === 0) {
          clickHigh.triggerAttackRelease('C5', '32n', time);
        } else {
          clickLow.triggerAttackRelease('C4', '32n', time);
        }

        listenersRef.current.forEach((cb) => cb(beat, time));

        Tone.getDraw().schedule(() => {
          if (releaseRef.current === release) setCurrentBeat(beat);
        }, time);
      }, '4n');

      loop.start(0);
      transport.start();
      playbackSession.start(sessionId);
      setIsMetronomeOn(true);
      return true;
    },
    [setIsMetronomeOn, setCurrentBeat],
  );

  const stop = useCallback(() => releaseRef.current?.(), []);

  const toggle = useCallback(() => {
    if (useAppStore.getState().isMetronomeOn || releaseRef.current) {
      stopToneClock();
    } else {
      void start();
    }
  }, [start]);

  const onBeat = useCallback((cb: BeatCallback) => {
    listenersRef.current.add(cb);
    return () => {
      listenersRef.current.delete(cb);
    };
  }, []);

  useEffect(() => stop, [stop]);

  return { start, stop, toggle, setBpm, bpm, isMetronomeOn, onBeat };
}
