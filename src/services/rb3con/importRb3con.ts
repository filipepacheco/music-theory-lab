import { mapFourLaneDrums } from '@/services/guitarHero/fourLaneDrums';
import type { DrumChart } from '@/domain/drumChart';
import { midiToDrumChart } from '@/domain/midiDrumChart';
import { partChartId, sha256Hex } from '@/services/chartId';
import { gameMidiSections } from '@/services/midi/gameMidiSections';
import { metadataFromFileName } from '@/services/midi/importMidi';
import { parseMidi, type MidiNote } from '@/services/midi/midiFile';
import { moggPlaybackAudio } from './moggAudio';
import { readConPackage } from './stfs';

const DIFFICULTIES = [96, 84, 72, 60];
class Rb3conImportError extends Error {}

export function rb3conImportErrorMessage(error: unknown): string {
  return error instanceof Rb3conImportError
    ? error.message
    : 'Não foi possível ler o pacote Rock Band 3 (.rb3con).';
}

export async function importRb3con(
  file: Blob & { name: string },
  now = new Date(),
): Promise<{
  charts: DrumChart[];
  audio: { blob: Blob; fileName: string; origin: 'rb3con' } | null;
}> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const archive = readConPackage(bytes);
  const midis = archive.files.filter((entry) => entry.name.endsWith('.mid'));
  if (midis.length !== 1) {
    throw new Rb3conImportError(
      'O pacote Rock Band 3 precisa conter um único arquivo MIDI de música.',
    );
  }

  let drums: MidiNote[] = [];
  const sections: { tick: number; text: string }[] = [];
  const midi = parseMidi(archive.read(midis[0]), (track) => {
    if (track.name === 'PART DRUMS') drums = track.notes;
    sections.push(...gameMidiSections(track));
  });
  const difficulty = DIFFICULTIES.find((base) =>
    drums.some(({ pitch }) => pitch >= base && pitch <= base + 4),
  );
  if (difficulty === undefined) {
    throw new Rb3conImportError(
      'Este pacote Rock Band 3 não tem uma trilha de bateria compatível.',
    );
  }

  midi.notes = mapFourLaneDrums(drums, difficulty);
  if (sections.length) midi.markers = sections;
  const dta = archive.files.find((entry) => entry.name === 'songs.dta');
  const metadata = metadataFromFileName(
    file.name.replace(/(?:[._]rb3con|\.con)$/i, ''),
  );
  const data = dta ? new TextDecoder('latin1').decode(archive.read(dta)) : '';
  if (data) {
    metadata.title = stringField(data, 'name') ?? metadata.title;
    metadata.artist = stringField(data, 'artist') ?? '';
    metadata.album = stringField(data, 'album_name') ?? '';
    const year = /\(\s*'?year_released'?\s+(\d{4})\s*\)/.exec(data);
    metadata.year = year ? Number(year[1]) : null;
  }

  const chart = midiToDrumChart({
    id: await partChartId(await sha256Hex(bytes), 'drums'),
    sourceFileName: file.name,
    source: 'midi',
    importedAt: now.toISOString(),
    metadata,
    midi,
  });
  if (!chart) throw new Error('empty drums');
  const moggName = midis[0].name.replace(/\.mid$/, '.mogg');
  const mogg = archive.files.find(
    (entry) => entry.parent === midis[0].parent && entry.name === moggName,
  );
  let blob: Blob | null = null;
  if (mogg) {
    try {
      blob = await moggPlaybackAudio(archive.read(mogg), data);
    } catch {
      // A missing or unreadable recording should not prevent chart practice.
    }
  }
  return {
    charts: [chart],
    audio: blob
      ? { blob, fileName: `${chart.title}.wav`, origin: 'rb3con' }
      : null,
  };
}

function stringField(data: string, field: string): string | undefined {
  const match = new RegExp(
    `\\(\\s*'?${field}'?\\s+"((?:[^"\\\\]|\\\\.)*)"\\s*\\)`,
  ).exec(data);
  return match?.[1].replace(/\\(["\\])/g, '$1');
}
