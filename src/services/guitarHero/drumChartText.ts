import { DRUM_CHANNEL } from '@/domain/midiDrumChart';
import type { MidiFile } from '@/services/midi/midiFile';
import { SngError } from './sngPackage';

const difficulties = ['expertdrums', 'harddrums', 'mediumdrums', 'easydrums'];
const pads = [36, 38, 48, 45, 41];
const cymbals = [36, 38, 42, 51, 49];
const fiveLanePads = [36, 38, 42, 45, 49, 41];

function invalid(): never {
  throw new SngError('O notes.chart tem dados de tempo inválidos.');
}

export function readDrumChart(text: string, fiveLane: boolean) {
  const midi: MidiFile = {
    ticksPerQuarter: 0,
    tempos: [],
    timeSignatures: [],
    markers: [],
    notes: [],
    programs: {},
    endTick: 0,
  };
  const tracks = new Map<string, Map<number, Set<number>>>();
  let section = '';
  let offset = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('[')) {
      section = line.slice(1, -1).toLowerCase();
      continue;
    }
    if (section === 'song') {
      const field = /^(Resolution|Offset)\s*=\s*(.*)$/i.exec(line);
      if (field?.[1].toLowerCase() === 'resolution')
        midi.ticksPerQuarter = Number(field[2]);
      else if (field) offset = Number(field[2]);
      continue;
    }
    const event = /^(\d+)\s*=\s*(\w+)\s+(.+)$/.exec(line);
    if (!event) continue;
    const tick = Number(event[1]);
    const [, , kind, value] = event;
    midi.endTick = Math.max(midi.endTick, tick);
    if (section === 'synctrack') {
      if (kind === 'B') {
        const bpm = Number(value) / 1000;
        if (!(bpm > 0 && bpm <= 10000)) invalid();
        midi.tempos.push({ tick, microsPerQuarter: 60_000_000 / bpm });
      }
      if (kind === 'TS') {
        const [numerator, power = 2] = value.split(/\s+/).map(Number);
        if (
          !Number.isInteger(numerator) ||
          numerator < 1 ||
          numerator > 64 ||
          !Number.isInteger(power) ||
          power < 0 ||
          power > 6
        )
          invalid();
        midi.timeSignatures.push({ tick, numerator, denominator: 2 ** power });
      }
    } else if (section === 'events' && kind === 'E') {
      const label = /^"section\s+(.+)"$/i.exec(value);
      if (label) midi.markers.push({ tick, text: label[1] });
    } else if (difficulties.includes(section) && kind === 'N') {
      const lane = Number(value.split(/\s+/)[0]);
      if (!tracks.has(section)) tracks.set(section, new Map());
      const track = tracks.get(section)!;
      if (!track.has(tick)) track.set(tick, new Set());
      track.get(tick)!.add(lane);
    }
  }
  const resolution = midi.ticksPerQuarter;
  if (
    !Number.isSafeInteger(resolution) ||
    resolution < 1 ||
    !midi.tempos.length ||
    midi.endTick / resolution > 50000
  )
    invalid();
  const track = difficulties.map((d) => tracks.get(d)).find((t) => t?.size);
  if (!track) throw new SngError('Este .sng não tem uma trilha de bateria.');
  const layout =
    fiveLane || Array.from(track.values()).some((lanes) => lanes.has(5))
      ? fiveLanePads
      : pads;
  for (const [startTick, lanes] of track) {
    // Modifiers can occur before or after the hit at the same tick.
    layout.forEach((pad, lane) => {
      if (!lanes.has(lane) && !(lane === 0 && lanes.has(32))) return;
      const pitch =
        layout === pads && lanes.has(64 + lane) ? cymbals[lane] : pad;
      const velocity =
        lane && lanes.has(33 + lane)
          ? 127
          : lane && lanes.has(39 + lane)
            ? 1
            : 100;
      midi.notes.push({
        channel: DRUM_CHANNEL,
        pitch,
        velocity,
        startTick,
        endTick: startTick + 1,
        bent: false,
      });
      midi.endTick = Math.max(midi.endTick, startTick + 1);
    });
  }
  midi.notes.sort((a, b) => a.startTick - b.startTick);
  midi.tempos.sort((a, b) => a.tick - b.tick);
  midi.timeSignatures.sort((a, b) => a.tick - b.tick);
  midi.markers.sort((a, b) => a.tick - b.tick);
  return { midi, dynamics: true, offset };
}
