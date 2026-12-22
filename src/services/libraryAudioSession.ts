import { validLoop, type PracticeLoop } from '@/domain/practiceLoop';
export interface LibraryAudioState {
  loop?: PracticeLoop | null;
  pass?: number;
  rate?: number;
  error?: string;
  ready: boolean;
  /** The element gave up on the source: the browser cannot open or decode it. */
  failed?: boolean;
  playing: boolean;
  currentSeconds: number;
  duration: number;
}

export interface LibraryMediaElement {
  currentTime: number;
  duration: number;
  playbackRate?: number;
  preservesPitch?: boolean;
  muted?: boolean;
  ended?: boolean;
  paused?: boolean;
  preload: string;
  src: string;
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface LibraryAudioSession {
  play(): Promise<void>;
  pause(): void;
  seek(seconds: number): void;
  dispose(): void;
}

export interface LibraryAnimationClock {
  request(callback: () => void): number;
  cancel(id: number): void;
}

function browserAnimationClock(): LibraryAnimationClock | null {
  if (typeof requestAnimationFrame === 'undefined') return null;
  return {
    request: (callback) => requestAnimationFrame(callback),
    cancel: (id) => cancelAnimationFrame(id),
  };
}

export function createLibraryAudioSession(
  media: LibraryMediaElement,
  onStateChange: (state: LibraryAudioState) => void,
  animationClock: LibraryAnimationClock | null = browserAnimationClock(),
): LibraryAudioSession & {
  setLoop(loop: PracticeLoop | null): void;
  setRate(rate: number): void;
} {
  let intent = false;
  let generation = 0;
  let disposed = false;
  let animationFrame: number | null = null;
  let state: LibraryAudioState = {
    ready: false,
    failed: false,
    playing: false,
    currentSeconds: 0,
    duration: 0,
  };

  let silenced = false;
  function responseTurn(active: boolean) {
    if (active && !media.muted) {
      media.muted = true;
      silenced = true;
    } else if (!active && silenced) {
      media.muted = false;
      silenced = false;
    }
  }
  function setRate(rate: number) {
    if (disposed || !(rate >= 0.5 && rate <= 1)) return;
    if ('preservesPitch' in media) media.preservesPitch = true;
    media.playbackRate = rate;
    update({ rate: media.playbackRate });
  }
  const update = (next: Partial<LibraryAudioState>) => {
    if (disposed) return;
    state = { ...state, ...next };
    if (next.pass !== undefined || next.loop !== undefined) {
      responseTurn(!!state.loop?.alternate && (state.pass ?? 1) % 2 === 0);
    }
    onStateChange(state);
  };
  const onLoaded = () => {
    const duration =
      Number.isFinite(media.duration) && media.duration > 0
        ? media.duration
        : 0;
    update({
      ready: true,
      failed: false,
      duration,
      loop: state.loop && validLoop(state.loop, duration) ? state.loop : null,
    });
  };
  const play = async () => {
    if (disposed) return;
    intent = true;
    const ticket = ++generation;
    const { loop } = state;
    if (
      loop &&
      (media.currentTime < loop.start || media.currentTime >= loop.end)
    ) {
      media.currentTime = loop.start;
      update({ pass: 1, currentSeconds: loop.start });
    }
    if (state.error) update({ error: undefined });
    try {
      await media.play();
    } catch {
      if (disposed || ticket !== generation) return;
      intent = false;
      stopFrames();
      update({
        playing: false,
        error: 'Não foi possível tocar. Toque novamente ou confira a gravação.',
      });
    }
  };
  const pause = () => {
    intent = false;
    generation++;
    media.pause();
  };
  // Always compare against the recording clock. A delayed frame must never
  // skip the attack at A or accumulate offsets across repetitions.
  const wrap = () => {
    const { loop, pass = 1 } = state;
    if (!intent || !loop || media.currentTime < loop.end) return false;
    if (loop.repeats && pass >= loop.repeats) {
      pause();
      stopFrames();
      media.currentTime = loop.start;
      update({ playing: false, currentSeconds: loop.start, pass: 1 });
    } else {
      const restart = media.ended;
      if (loop.accelerate && pass % 2 === 0) {
        setRate(Math.min(100, Math.round((state.rate ?? 1) * 100) + 5) / 100);
      }
      media.currentTime = loop.start;
      update({ currentSeconds: loop.start, pass: pass + 1 });
      if (restart) void play();
    }
    return true;
  };
  const onTime = () => {
    if (!media.ended && wrap()) return;
    update({ currentSeconds: media.currentTime });
  };
  const stopFrames = () => {
    if (animationClock && animationFrame !== null) {
      animationClock.cancel(animationFrame);
      animationFrame = null;
    }
  };
  const scheduleFrame = () => {
    if (!animationClock || animationFrame !== null || !state.playing) return;
    animationFrame = animationClock.request(() => {
      animationFrame = null;
      if (disposed || !state.playing) return;
      onTime();
      scheduleFrame();
    });
  };
  const onPlay = () => {
    if (media.paused) return;
    update({ playing: true, currentSeconds: media.currentTime });
    scheduleFrame();
  };
  const onPause = () => {
    // A pause event can arrive after a subsequent call to play().
    if (media.paused === false) return;
    if (!media.ended) intent = false;
    stopFrames();
    update({ playing: false, currentSeconds: media.currentTime });
  };
  const onEnded = () => {
    if (wrap()) return;
    stopFrames();
    update({ playing: false, currentSeconds: media.currentTime });
  };
  const listeners = [
    ['loadedmetadata', onLoaded],
    [
      'durationchange',
      () => {
        if (state.ready) onLoaded();
      },
    ],
    ['timeupdate', onTime],
    ['seeked', onTime],
    ['play', onPlay],
    ['pause', onPause],
    ['ended', onEnded],
    [
      'error',
      () => {
        pause();
        stopFrames();
        update({
          ready: false,
          failed: true,
          playing: false,
          error:
            'Não foi possível ler o áudio. Vincule uma gravação compatível com este navegador.',
        });
      },
    ],
  ] as const;

  for (const [type, listener] of listeners) {
    media.addEventListener(type, listener);
  }

  return {
    play,
    pause,
    setRate,
    setLoop(loop) {
      if (disposed || (loop && !validLoop(loop, media.duration))) return;
      if (
        loop &&
        (media.currentTime < loop.start || media.currentTime >= loop.end)
      )
        media.currentTime = loop.start;
      update({ loop, pass: 1, currentSeconds: media.currentTime });
    },
    seek: (seconds) => {
      const end =
        Number.isFinite(media.duration) && media.duration > 0
          ? media.duration
          : seconds;
      const clamped = Math.max(0, Math.min(seconds, end));
      if (disposed || !Number.isFinite(clamped)) return;
      if (
        state.loop &&
        (clamped < state.loop.start || clamped >= state.loop.end)
      ) {
        update({ loop: null, pass: 1 });
      }
      media.currentTime = clamped;
      update({ currentSeconds: media.currentTime });
    },
    dispose: () => {
      if (disposed) return;
      stopFrames();
      responseTurn(false);
      disposed = true;
      media.pause();
      for (const [type, listener] of listeners) {
        media.removeEventListener(type, listener);
      }
      media.src = '';
    },
  };
}
