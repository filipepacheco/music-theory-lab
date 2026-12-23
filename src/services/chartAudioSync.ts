import {
  CHART_AUDIO_CHUNK_BYTES,
  CHART_AUDIO_MAX_BYTES,
  chartAudioChunks,
  parseCloudChartAudio,
  type CloudChartAudio,
} from '@/domain/chartAudio';
import { compressRecording } from '@/services/compressRecording';
import {
  rocksmithLibrary,
  type RocksmithLibraryRepository,
  type StoredChartAudio,
} from '@/services/rocksmithLibrary';

const ROUTE = '/api/chart-audio';
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 1_000;

export interface ChartAudioCloud {
  list(): Promise<CloudChartAudio[]>;
  upload(audio: CloudChartAudio, blob: Blob): Promise<void>;
  download(audio: CloudChartAudio): Promise<Blob>;
}

/** The cloud holds no live chart for the recording, so it cannot take it. */
export class ChartMissingError extends Error {}

type LocalAudio = Pick<
  RocksmithLibraryRepository,
  'listAudioVersions' | 'stampAudio' | 'getAudio' | 'applyAudio'
>;

export type CloudAudioIndex = ReadonlyMap<string, CloudChartAudio>;

export interface ChartAudioSync {
  index(): CloudAudioIndex;
  subscribe(listener: () => void): () => void;
  /** Reads the list, then sends what `charts` has already made known. */
  synchronize(charts?: Promise<unknown>): Promise<void>;
  /** Null when the cloud has no recording for the chart. */
  download(chartId: string): Promise<StoredChartAudio | null>;
}

async function request(url: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, init).catch((error: unknown) => {
      if (attempt >= ATTEMPTS) throw error;
      return null;
    });
    if (response?.ok) return response;
    if (response?.status === 409) throw new ChartMissingError();
    if (response && (response.status < 500 || attempt >= ATTEMPTS)) {
      throw new Error(`Chart audio sync: HTTP ${response.status}`);
    }
    await new Promise((resolve) =>
      setTimeout(resolve, RETRY_DELAY_MS * attempt),
    );
  }
}

function chunkUrl(audio: CloudChartAudio, chunk: number): string {
  const query = new URLSearchParams({
    chart_id: audio.chartId,
    version: audio.updatedAt,
    chunk: String(chunk),
  });
  return `${ROUTE}?${query}`;
}

export const chartAudioCloud: ChartAudioCloud = {
  async list() {
    const rows: unknown = await (await request(ROUTE)).json();
    if (!Array.isArray(rows)) throw new Error('Invalid chart audio response');
    return rows.flatMap((row) => parseCloudChartAudio(row) ?? []);
  },
  async upload(audio, blob) {
    for (let chunk = 0; chunk < chartAudioChunks(blob.size); chunk++) {
      const start = chunk * CHART_AUDIO_CHUNK_BYTES;
      await request(chunkUrl(audio, chunk), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: blob.slice(start, start + CHART_AUDIO_CHUNK_BYTES),
      });
    }
    await request(ROUTE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(audio),
    });
  },
  async download(audio) {
    const chunks = await Promise.all(
      Array.from({ length: chartAudioChunks(audio.size) }, async (_, chunk) =>
        (await request(chunkUrl(audio, chunk))).arrayBuffer(),
      ),
    );
    return new Blob(chunks, { type: audio.mimeType });
  },
};

export function createChartAudioSync(
  local: LocalAudio,
  cloud: ChartAudioCloud,
  compress = compressRecording,
): ChartAudioSync {
  let index: CloudAudioIndex = new Map();
  const listeners = new Set<() => void>();
  const downloads = new Map<string, Promise<StoredChartAudio>>();
  let running: Promise<void> | null = null;
  let again: Promise<unknown> | null = null;

  function setIndex(next: CloudAudioIndex) {
    const same =
      next.size === index.size &&
      [...next].every(([id, a]) => index.get(id)?.updatedAt === a.updatedAt);
    if (same) return;
    index = next;
    listeners.forEach((listener) => listener());
  }

  async function fetchRecording(
    remote: CloudChartAudio,
  ): Promise<StoredChartAudio> {
    const blob = await cloud.download(remote);
    if (blob.size !== remote.size) throw new Error('Incomplete chart audio');
    const audio: StoredChartAudio = {
      chartId: remote.chartId,
      fileName: remote.fileName,
      blob,
      origin: remote.origin,
      updatedAt: remote.updatedAt,
    };
    // Without room to keep it, the recording can still play this time.
    await local.applyAudio(audio).catch(() => {});
    return audio;
  }

  function download(remote: CloudChartAudio): Promise<StoredChartAudio> {
    const key = `${remote.chartId} ${remote.updatedAt}`;
    let current = downloads.get(key);
    if (!current) {
      current = fetchRecording(remote).finally(() => downloads.delete(key));
      downloads.set(key, current);
    }
    return current;
  }

  async function upload(chartId: string): Promise<void> {
    await local.stampAudio(chartId);
    const audio = await local.getAudio(chartId);
    if (!audio?.updatedAt) return;
    const { blob, fileName } = await compress(audio);
    if (blob.size === 0 || blob.size > CHART_AUDIO_MAX_BYTES) return;
    const entry: CloudChartAudio = {
      chartId,
      updatedAt: audio.updatedAt,
      fileName,
      mimeType: blob.type,
      origin: audio.origin,
      size: blob.size,
    };
    await cloud.upload(entry, blob);
    setIndex(new Map(index).set(chartId, entry));
  }

  async function pass(charts: Promise<unknown>): Promise<void> {
    setIndex(new Map((await cloud.list()).map((a) => [a.chartId, a])));
    await charts;
    for (const { chartId, updatedAt } of await local.listAudioVersions()) {
      const remote = index.get(chartId);
      try {
        // A file linked before the cloud existed has no version. It is never
        // replaced by the recording of another device.
        if (!remote || (updatedAt && updatedAt > remote.updatedAt)) {
          await upload(chartId);
        } else if (updatedAt && updatedAt < remote.updatedAt) {
          await download(remote);
        }
      } catch (error) {
        // Any other failure ends the pass: the next one tries again, and a
        // cloud that takes nothing does not cost an encoding of each song.
        if (!(error instanceof ChartMissingError)) throw error;
      }
    }
  }

  function synchronize(charts: Promise<unknown> = Promise.resolve()) {
    // `pass` may stop before it waits for the charts.
    charts.catch(() => {});
    if (running) {
      again = charts;
      return running;
    }
    running = (async () => {
      try {
        let next: Promise<unknown> | null = charts;
        while (next) {
          again = null;
          await pass(next);
          next = again;
        }
      } finally {
        running = null;
      }
    })();
    return running;
  }

  return {
    index: () => index,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    synchronize,
    download: async (chartId) => {
      const remote = index.get(chartId);
      return remote ? download(remote) : null;
    },
  };
}

export const chartAudioSync = createChartAudioSync(
  rocksmithLibrary,
  chartAudioCloud,
);
