export const CHART_AUDIO_CHUNK_BYTES = 1024 * 1024;
export const CHART_AUDIO_MAX_BYTES = 64 * 1024 * 1024;

export const CHART_AUDIO_ORIGINS = ['psarc', 'rb3con', 'local'] as const;
export type ChartAudioOrigin = (typeof CHART_AUDIO_ORIGINS)[number];

/** A recording saved in the cloud. `updatedAt` is its version. */
export interface CloudChartAudio {
  chartId: string;
  updatedAt: string;
  fileName: string;
  mimeType: string;
  origin: ChartAudioOrigin;
  size: number;
}

export function isChartAudioId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

/** Versions compare as text, so only the `toISOString` form is valid. */
export function isChartAudioVersion(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

export function chartAudioChunks(size: number): number {
  return Math.ceil(size / CHART_AUDIO_CHUNK_BYTES);
}

export function parseCloudChartAudio(value: unknown): CloudChartAudio | null {
  if (typeof value !== 'object' || value === null) return null;
  const audio = value as Record<string, unknown>;
  if (
    !isChartAudioId(audio.chartId) ||
    !isChartAudioVersion(audio.updatedAt) ||
    typeof audio.fileName !== 'string' ||
    audio.fileName.length > 500 ||
    typeof audio.mimeType !== 'string' ||
    audio.mimeType.length > 100 ||
    !CHART_AUDIO_ORIGINS.includes(audio.origin as ChartAudioOrigin) ||
    !Number.isInteger(audio.size) ||
    (audio.size as number) <= 0 ||
    (audio.size as number) > CHART_AUDIO_MAX_BYTES
  )
    return null;
  return {
    chartId: audio.chartId,
    updatedAt: audio.updatedAt,
    fileName: audio.fileName,
    mimeType: audio.mimeType,
    origin: audio.origin as ChartAudioOrigin,
    size: audio.size as number,
  };
}
