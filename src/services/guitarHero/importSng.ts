import { midiToDrumChart } from '@/domain/midiDrumChart';
import { partChartId, sha256Hex } from '@/services/chartId';
import { readDrumChart } from './drumChartText';
import {
  drumDynamic,
  GuitarHeroImportError,
  readGameMidi,
} from './importGuitarHero';
import { readSng, SngError } from './sngPackage';

export function sngImportErrorMessage(error: unknown) {
  return error instanceof SngError || error instanceof GuitarHeroImportError
    ? error.message
    : 'Não foi possível ler o pacote Clone Hero (.sng).';
}

export async function importSng(file: File, now = new Date()) {
  const { metadata, files } = await readSng(file);
  const mid = files.get('notes.mid');
  const read = mid ?? files.get('notes.chart');
  if (!read)
    throw new SngError('O .sng precisa conter notes.chart ou notes.mid.');
  const bytes = await read();
  const fiveLane = /^(true|1)$/i.test(metadata.get('five_lane_drums') ?? '');
  const { midi, dynamics, offset } = mid
    ? { ...readGameMidi(bytes, fiveLane), offset: 0 }
    : readDrumChart(new TextDecoder().decode(bytes), fiveLane);
  const chart = midiToDrumChart({
    id: await partChartId(await sha256Hex(bytes), 'drums'),
    sourceFileName: file.name,
    source: 'midi',
    importedAt: now.toISOString(),
    metadata: {
      title: metadata.get('name') || file.name.replace(/\.sng$/i, ''),
      artist: metadata.get('artist') ?? '',
      album: metadata.get('album') ?? '',
      year: Number(metadata.get('year')) || null,
    },
    midi,
    dynamicOf: dynamics ? drumDynamic : undefined,
  });
  if (!chart)
    throw new SngError('Este .sng não tem uma trilha de bateria compatível.');
  const audio =
    offset === 0 && Number(metadata.get('delay') ?? 0) === 0
      ? await recording(files, chart.title).catch(() => null)
      : null;
  return { charts: [chart], audio };
}

async function recording(
  files: Awaited<ReturnType<typeof readSng>>['files'],
  title: string,
) {
  const stems: File[] = [];
  for (const [name, read] of files) {
    const match =
      /^(?:song|guitar|bass|rhythm|keys|vocals(?:_[12])?|drums(?:_[1-4])?)\.(ogg|opus|mp3|wav)$/i.exec(
        name,
      );
    if (!match) continue;
    const type =
      match[1] === 'opus'
        ? 'audio/ogg; codecs=opus'
        : match[1] === 'mp3'
          ? 'audio/mpeg'
          : 'audio/' + match[1];
    stems.push(new File([await read()], name, { type }));
  }
  if (!stems.length) return null;
  if (stems.length === 1)
    return {
      blob: stems[0],
      fileName: title + '.' + stems[0].name.split('.').pop(),
      origin: 'local' as const,
    };
  const { mixStems } = await import('./mixStems');
  return {
    blob: await mixStems(stems),
    fileName: title + '.wav',
    origin: 'local' as const,
  };
}
