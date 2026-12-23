import { mapFourLaneDrums } from './fourLaneDrums';
import { DRUM_CHANNEL, midiToDrumChart } from '@/domain/midiDrumChart';
import { partChartId, sha256Hex } from '@/services/chartId';
import { gameMidiSections } from '@/services/midi/gameMidiSections';
import { parseMidi, type MidiTrack } from '@/services/midi/midiFile';

const DIFFICULTIES = [96, 84, 72, 60];
// Kick, red, yellow cymbal, blue tom, orange cymbal, green tom.
const DRUM_PITCHES = [36, 38, 42, 45, 49, 41];
const STEM_NAME = /^(?:song|guitar|rhythm|bass|vocals|drums(?:_[1-4])?)\.ogg$/i;

export class GuitarHeroImportError extends Error {}

export function guitarHeroImportErrorMessage(error: unknown): string {
  return error instanceof GuitarHeroImportError
    ? error.message
    : 'Não foi possível importar os arquivos do Guitar Hero.';
}

export async function importGuitarHero(files: File[], now = new Date()) {
  const midiFile = files.find(({ name }) => name.toLowerCase() === 'notes.mid');
  const iniFile = files.find(({ name }) => name.toLowerCase() === 'song.ini');
  if (!midiFile || !iniFile) {
    throw new GuitarHeroImportError('Selecione notes.mid e song.ini juntos.');
  }
  const ini = readSongIni(await iniFile.text());
  if (!/^(true|1)$/i.test(ini.get('five_lane_drums') ?? '')) {
    throw new GuitarHeroImportError(
      'O song.ini precisa indicar uma bateria de cinco pistas.',
    );
  }
  const bytes = new Uint8Array(await midiFile.arrayBuffer());
  const { midi, dynamics } = readGameMidi(bytes, true);
  const chart = midiToDrumChart({
    id: await partChartId(await sha256Hex(bytes), 'drums'),
    source: 'midi',
    sourceFileName: midiFile.name,
    importedAt: now.toISOString(),
    metadata: {
      title: ini.get('name') || 'Guitar Hero',
      artist: ini.get('artist') ?? '',
      album: ini.get('album') ?? '',
      year: Number(ini.get('year')) || null,
    },
    midi,
    dynamicOf: dynamics ? drumDynamic : undefined,
  });
  if (!chart) throw new Error('empty drums');

  const stems = files.filter(({ name }) => STEM_NAME.test(name));
  if (!stems.length) return { charts: [chart], audio: null };
  if (Number(ini.get('delay') ?? 0) !== 0) {
    throw new GuitarHeroImportError(
      'Este song.ini tem ajuste de sincronização. Importe só a bateria e vincule uma gravação já sincronizada.',
    );
  }
  const { mixStems } = await import('./mixStems');
  const blob = await mixStems(stems).catch(() => {
    throw new GuitarHeroImportError(
      'Não foi possível preparar as faixas Ogg neste navegador.',
    );
  });
  return {
    charts: [chart],
    audio: { blob, fileName: `${chart.title}.wav`, origin: 'local' as const },
  };
}

function readSongIni(data: string): Map<string, string> {
  const values = new Map<string, string>();
  let song = false;
  for (const line of data.split(/\r?\n/)) {
    const section = /^\s*\[([^\]]+)\]/.exec(line);
    if (section) song = section[1].toLowerCase() === 'song';
    if (!song) continue;
    const field = /^\s*([\w_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (field) values.set(field[1].toLowerCase(), field[2]);
  }
  return values;
}

export function drumDynamic({ velocity }: { velocity: number }) {
  return velocity === 127 ? 'accent' : velocity === 1 ? 'ghost' : 'normal';
}

export function readGameMidi(bytes: Uint8Array, fiveLane: boolean) {
  const tracks = new Map<string, MidiTrack>();
  const midi = parseMidi(bytes, (track) => tracks.set(track.name, track));
  const drumTrack = tracks.get('PART DRUMS') ?? tracks.get('PART DRUM');
  const notes = drumTrack?.notes ?? [];
  const base = DIFFICULTIES.find((pitch) =>
    notes.some(
      (note) =>
        note.pitch >= pitch &&
        note.pitch < pitch + (fiveLane ? DRUM_PITCHES.length : 5),
    ),
  );
  if (base === undefined) {
    throw new GuitarHeroImportError(
      'O notes.mid não tem uma trilha de bateria compatível.',
    );
  }
  const drumNotes = new Set(notes);
  midi.notes = !fiveLane
    ? mapFourLaneDrums(notes, base)
    : midi.notes.flatMap((note) => {
        if (!drumNotes.has(note)) return [];
        const pitch = DRUM_PITCHES[note.pitch - base];
        return pitch === undefined
          ? []
          : [{ ...note, channel: DRUM_CHANNEL, pitch }];
      });
  const events = tracks.get('EVENTS');
  const sections = events ? gameMidiSections(events) : [];
  if (sections.length) midi.markers = sections;

  const dynamics = drumTrack?.textEvents.some(({ text }) =>
    /^\[?enable_chart_dynamics\]?$/i.test(text),
  );
  return { midi, dynamics };
}
