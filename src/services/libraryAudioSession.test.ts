import { describe, expect, it, vi } from 'vitest';
import {
  createLibraryAudioSession,
  type LibraryAnimationClock,
  type LibraryMediaElement,
} from '@/services/libraryAudioSession';
import {
  resolveLibraryChordAt,
  type ChordSegment,
  type LibraryChordVisualState,
} from '@/domain/libraryChordSync';

class FakeMediaElement implements LibraryMediaElement {
  private mediaCurrentTime = 0;
  normalizeSeek: (seconds: number) => number = (seconds) => seconds;
  duration = 120;
  preload = '';
  src = 'blob:track';
  readonly pause = vi.fn();
  readonly play = vi.fn(async () => {});
  private readonly listeners = new Map<string, Set<() => void>>();

  get currentTime(): number {
    return this.mediaCurrentTime;
  }

  set currentTime(seconds: number) {
    this.mediaCurrentTime = this.normalizeSeek(seconds);
  }

  addEventListener(type: string, listener: () => void): void {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

class FakeAnimationClock implements LibraryAnimationClock {
  private nextId = 1;
  private callbacks = new Map<number, () => void>();

  request(callback: () => void): number {
    const id = this.nextId;
    this.nextId += 1;
    this.callbacks.set(id, callback);
    return id;
  }

  cancel(id: number): void {
    this.callbacks.delete(id);
  }

  frame(): void {
    const callbacks = [...this.callbacks.values()];
    this.callbacks.clear();
    for (const callback of callbacks) callback();
  }
}

describe('createLibraryAudioSession', () => {
  it('plays and pauses through the media element', async () => {
    const media = new FakeMediaElement();
    const session = createLibraryAudioSession(media, () => {});

    await session.play();
    session.pause();

    expect(media.play).toHaveBeenCalledOnce();
    expect(media.pause).toHaveBeenCalledOnce();
  });

  it('reports playback transitions and media time through its state callback', () => {
    const media = new FakeMediaElement();
    const states: Array<{ playing: boolean; currentSeconds: number }> = [];
    createLibraryAudioSession(media, (state) => states.push(state));

    media.currentTime = 12;
    media.emit('play');
    media.emit('timeupdate');
    media.emit('pause');

    expect(states[states.length - 1]).toMatchObject({
      playing: false,
      currentSeconds: 12,
    });
    expect(states.some((state) => state.playing)).toBe(true);
  });

  it('becomes ready once the media element reads the metadata', () => {
    const media = new FakeMediaElement();
    const states: Array<{
      ready: boolean;
      failed?: boolean;
      duration: number;
    }> = [];
    createLibraryAudioSession(media, (state) => states.push(state));

    media.emit('loadedmetadata');

    expect(states[states.length - 1]).toMatchObject({
      ready: true,
      failed: false,
      duration: 120,
    });
  });

  it('reports a failed source instead of waiting for metadata forever', () => {
    const media = new FakeMediaElement();
    const states: Array<{
      ready: boolean;
      failed?: boolean;
      playing: boolean;
    }> = [];
    createLibraryAudioSession(media, (state) => states.push(state));

    media.emit('error');

    expect(states[states.length - 1]).toMatchObject({
      ready: false,
      failed: true,
      playing: false,
    });
  });

  it('reads the media clock on every animation frame while playing', () => {
    const media = new FakeMediaElement();
    const clock = new FakeAnimationClock();
    const states: Array<{ currentSeconds: number }> = [];
    createLibraryAudioSession(media, (state) => states.push(state), clock);

    media.currentTime = 0.999;
    media.emit('play');
    media.currentTime = 1;
    clock.frame();
    media.currentTime = 1.04;
    clock.frame();

    expect(states.map((state) => state.currentSeconds)).toEqual([
      0.999, 1, 1.04,
    ]);
  });

  it('drives exact chord states from a controllable media clock', () => {
    const rapidSegments: ChordSegment[] = [
      {
        start_seconds: 1,
        end_seconds: 1.04,
        label: 'minor',
        root_pc: 2,
        candidate_label: 'Dm',
        confidence: 0.8,
      },
      {
        start_seconds: 1.04,
        end_seconds: 2,
        label: 'no_chord',
        root_pc: null,
        candidate_label: 'N',
        confidence: null,
      },
      {
        start_seconds: 3,
        end_seconds: 4,
        label: 'unknown',
        root_pc: null,
        candidate_label: 'X',
        confidence: null,
      },
    ];
    const media = new FakeMediaElement();
    const clock = new FakeAnimationClock();
    const chordStates: LibraryChordVisualState[] = [];
    createLibraryAudioSession(
      media,
      (state) =>
        chordStates.push(
          resolveLibraryChordAt(rapidSegments, state.currentSeconds),
        ),
      clock,
    );

    media.currentTime = 1;
    media.emit('play');
    media.currentTime = 1.02;
    media.emit('pause');
    media.currentTime = 1.04;
    clock.frame();
    media.emit('play');
    media.currentTime = 2.5;
    clock.frame();
    media.currentTime = 3;
    clock.frame();
    media.currentTime = 4;
    clock.frame();

    expect(chordStates).toEqual([
      { text: 'Dm', rootPitchClass: 2, pitchClasses: [2, 5, 9] },
      { text: 'Dm', rootPitchClass: 2, pitchClasses: [2, 5, 9] },
      { text: 'N.C.', rootPitchClass: null, pitchClasses: [] },
      { text: null, rootPitchClass: null, pitchClasses: [] },
      { text: '?', rootPitchClass: null, pitchClasses: [] },
      { text: null, rootPitchClass: null, pitchClasses: [] },
    ]);
  });

  it('freezes at the pause time and resumes from the media clock', () => {
    const media = new FakeMediaElement();
    const clock = new FakeAnimationClock();
    const states: Array<{ playing: boolean; currentSeconds: number }> = [];
    createLibraryAudioSession(media, (state) => states.push(state), clock);

    media.currentTime = 5;
    media.emit('play');
    media.currentTime = 6;
    media.emit('pause');
    media.currentTime = 7;
    clock.frame();
    expect(states[states.length - 1]).toMatchObject({
      playing: false,
      currentSeconds: 6,
    });

    media.currentTime = 8;
    media.emit('play');
    expect(states[states.length - 1]).toMatchObject({
      playing: true,
      currentSeconds: 8,
    });
  });

  it('immediately reports seeks made by the media element', () => {
    const media = new FakeMediaElement();
    const states: Array<{ currentSeconds: number }> = [];
    createLibraryAudioSession(media, (state) => states.push(state));

    media.currentTime = 33;
    media.emit('seeked');

    expect(states[states.length - 1]?.currentSeconds).toBe(33);
  });

  it('seeks the media element and immediately reports the clamped position', () => {
    const media = new FakeMediaElement();
    const states: Array<{ currentSeconds: number }> = [];
    const session = createLibraryAudioSession(media, (state) =>
      states.push(state),
    );
    media.normalizeSeek = (seconds) => Math.floor(seconds);

    session.seek(17.8);

    expect(media.currentTime).toBe(17);
    expect(states[states.length - 1]?.currentSeconds).toBe(17);
  });

  it('stops replaced media and ignores its stale events', () => {
    const firstMedia = new FakeMediaElement();
    const secondMedia = new FakeMediaElement();
    const firstUpdates = vi.fn();
    const secondUpdates = vi.fn();
    const first = createLibraryAudioSession(firstMedia, firstUpdates);

    first.dispose();
    createLibraryAudioSession(secondMedia, secondUpdates);
    firstMedia.currentTime = 42;
    firstMedia.emit('timeupdate');
    secondMedia.currentTime = 7;
    secondMedia.emit('timeupdate');

    expect(firstMedia.pause).toHaveBeenCalledOnce();
    expect(firstMedia.src).toBe('');
    expect(firstUpdates).not.toHaveBeenCalled();
    expect(secondUpdates).toHaveBeenCalledWith(
      expect.objectContaining({ currentSeconds: 7 }),
    );
  });
});

describe('recording practice', () => {
  it('restarts at A on the media clock and stops after the selected passes', async () => {
    const media = new FakeMediaElement();
    const clock = new FakeAnimationClock();
    const session = createLibraryAudioSession(media, () => {}, clock);
    session.setLoop({ start: 2.31, end: 4, repeats: 2 });
    await session.play();
    media.emit('play');
    media.currentTime = 4.03;
    clock.frame();
    expect(media.currentTime).toBe(2.31);
    expect(media.pause).not.toHaveBeenCalled();
    media.currentTime = 4;
    clock.frame();
    expect(media.pause).toHaveBeenCalledOnce();
    expect(media.currentTime).toBe(2.31);
  });
  it('cancels a pending final-bar restart on explicit pause', async () => {
    const media = Object.assign(new FakeMediaElement(), { ended: false });
    const session = createLibraryAudioSession(media, () => {});
    session.setLoop({ start: 115, end: 120, repeats: 0 });
    await session.play();
    media.ended = true;
    media.currentTime = 120;
    media.emit('pause');
    media.emit('ended');
    expect(media.play).toHaveBeenCalledTimes(2);
    expect(media.currentTime).toBe(115);
    session.pause();
    media.currentTime = 120;
    media.emit('ended');
    expect(media.play).toHaveBeenCalledTimes(2);
  });
  it('preserves pitch and releases a loop on an outside seek', () => {
    const media = Object.assign(new FakeMediaElement(), {
      preservesPitch: false,
      playbackRate: 1,
    });
    const update = vi.fn();
    const session = createLibraryAudioSession(media, update);
    session.setRate(0.65);
    expect(media.preservesPitch).toBe(true);
    expect(media.playbackRate).toBe(0.65);
    session.setLoop({ start: 12, end: 15, repeats: 0 });
    session.seek(4);
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({ loop: null, currentSeconds: 4 }),
    );
  });
  it('reports a failed play and supports a fresh retry', async () => {
    const media = new FakeMediaElement();
    media.play.mockRejectedValueOnce(new Error('blocked'));
    const update = vi.fn();
    const session = createLibraryAudioSession(media, update);
    await session.play();
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({ playing: false, error: expect.any(String) }),
    );
    await session.play();
    media.emit('play');
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({ playing: true, error: undefined }),
    );
  });
});

it('releases an invalidated loop if the browser revises duration', () => {
  const media = new FakeMediaElement();
  const update = vi.fn();
  const session = createLibraryAudioSession(media, update);
  media.emit('loadedmetadata');
  session.setLoop({ start: 112, end: 120, repeats: 0 });
  media.duration = 110;
  media.emit('durationchange');
  expect(update).toHaveBeenLastCalledWith(
    expect.objectContaining({ loop: null, duration: 110 }),
  );
  session.seek(121);
  session.seek(Number.NaN);
  expect(media.currentTime).toBe(110);
});

it('ignores a delayed pause event and an old play rejection after restart', async () => {
  const media = Object.assign(new FakeMediaElement(), { paused: false });
  const update = vi.fn();
  const session = createLibraryAudioSession(media, update);
  media.play.mockRejectedValueOnce(new Error('interrupted'));
  const first = session.play();
  session.pause();
  await session.play();
  media.emit('play');
  media.emit('pause');
  await first;
  expect(update).toHaveBeenLastCalledWith(
    expect.objectContaining({ playing: true }),
  );
});

it('alternates silent responses and returns to full speed without leaving the song muted', async () => {
  const media = Object.assign(new FakeMediaElement(), {
    muted: false,
    playbackRate: 1,
  });
  const session = createLibraryAudioSession(media, () => {});
  session.setRate(0.93);
  session.setLoop({
    start: 1,
    end: 2,
    repeats: 0,
    alternate: true,
    accelerate: true,
  });
  await session.play();
  for (const [muted, rate] of [
    [true, 0.93],
    [false, 0.98],
    [true, 0.98],
    [false, 1],
    [true, 1],
  ]) {
    media.currentTime = 2;
    media.emit('timeupdate');
    expect(media.muted).toBe(muted);
    expect(media.playbackRate).toBe(rate);
  }
  session.seek(10);
  expect(media.muted).toBe(false);
});
