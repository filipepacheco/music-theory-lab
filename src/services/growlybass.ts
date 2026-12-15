import {
  resolveGrowlybassSample,
  type GrowlybassSamplePlan,
} from '@/utils/growlybass';

export const GROWLYBASS_RELEASE_SECONDS = 0.5;
export const GROWLYBASS_SEQUENCE_RELEASE_SECONDS = 0.08;

export interface GrowlybassAssetCache<T> {
  load(url: string): Promise<T>;
  size(): number;
}

export function createGrowlybassAssetCache<T>(
  loader: (url: string) => Promise<T>,
): GrowlybassAssetCache<T> {
  const assets = new Map<string, Promise<T>>();

  return {
    load(url) {
      const existing = assets.get(url);
      if (existing) return existing;

      const pending = loader(url).catch((error: unknown) => {
        assets.delete(url);
        throw error;
      });
      assets.set(url, pending);
      return pending;
    },
    size() {
      return assets.size;
    },
  };
}

export type GrowlybassSamplerStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface GrowlybassSampler {
  trigger(
    midiNote: number,
    velocity?: number,
    duration?: string,
    signal?: AbortSignal,
  ): Promise<void>;
  cancelAuditions(): void;
  preload(midiNotes: number[], velocity?: number): Promise<void>;
  schedule(
    midiNote: number,
    velocity: number,
    durationSeconds: number,
    time: number,
    transposeSemitones?: number,
  ): void;
  getStatus(): GrowlybassSamplerStatus;
  subscribe(listener: (status: GrowlybassSamplerStatus) => void): () => void;
}

interface GrowlybassSamplerDependencies<T> {
  load(url: string): Promise<T>;
  play(
    asset: T,
    plan: GrowlybassSamplePlan,
    duration: string | number,
    releaseSeconds: number,
    time?: number,
  ): void;
}

export function createGrowlybassSampler<T>({
  load,
  play,
}: GrowlybassSamplerDependencies<T>): GrowlybassSampler {
  const loaded = new Map<string, T>();
  const cache = createGrowlybassAssetCache(async (url: string) => {
    const asset = await load(url);
    loaded.set(url, asset);
    return asset;
  });
  const listeners = new Set<(status: GrowlybassSamplerStatus) => void>();
  let generation = 0;
  let status: GrowlybassSamplerStatus = 'idle';

  function setStatus(next: GrowlybassSamplerStatus) {
    status = next;
    listeners.forEach((listener) => listener(status));
  }

  return {
    cancelAuditions() {
      generation++;
    },
    async trigger(midiNote, velocity = 0.6, duration = '8n', signal) {
      const ticket = generation;
      const plan = resolveGrowlybassSample(midiNote, velocity);
      setStatus('loading');
      try {
        const asset = await cache.load(plan.url);
        setStatus('ready');
        // A file can finish decoding long after navigation or a stop.
        // Keep the decoded asset available for subsequent requests.
        if (ticket === generation && !signal?.aborted)
          play(asset, plan, duration, GROWLYBASS_RELEASE_SECONDS);
      } catch (error) {
        setStatus('error');
        throw error;
      }
    },
    async preload(midiNotes, velocity = 0.6) {
      const urls = new Set(
        midiNotes.map((note) => resolveGrowlybassSample(note, velocity).url),
      );
      setStatus('loading');
      try {
        await Promise.all([...urls].map((url) => cache.load(url)));
        setStatus('ready');
      } catch (error) {
        setStatus('error');
        throw error;
      }
    },
    schedule(
      midiNote,
      velocity,
      durationSeconds,
      time,
      transposeSemitones = 0,
    ) {
      const original = resolveGrowlybassSample(midiNote, velocity);
      const plan = {
        ...original,
        requestedMidi: midiNote + transposeSemitones,
        semitones: original.semitones + transposeSemitones,
        playbackRate: original.playbackRate * 2 ** (transposeSemitones / 12),
      };
      const asset = loaded.get(plan.url);
      if (asset === undefined) return;
      play(
        asset,
        plan,
        durationSeconds,
        GROWLYBASS_SEQUENCE_RELEASE_SECONDS,
        time,
      );
    },
    getStatus() {
      return status;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
