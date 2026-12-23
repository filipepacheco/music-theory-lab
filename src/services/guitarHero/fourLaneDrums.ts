import type { MidiNote } from '@/services/midi/midiFile';
import { DRUM_CHANNEL } from '@/domain/midiDrumChart';

const DRUM_PITCHES = [36, 38, 42, 51, 49];
const TOM_PITCHES = [48, 45, 41];

export function mapFourLaneDrums(notes: MidiNote[], base: number): MidiNote[] {
  const tomMarkers = [110, 111, 112].map((pitch) =>
    notes
      .filter((note) => note.pitch === pitch)
      .sort((a, b) => a.startTick - b.startTick),
  );
  const positions = [0, 0, 0];
  return notes
    .filter(({ pitch }) => pitch >= base && pitch <= base + 4)
    .sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch)
    .map((note) => {
      const lane = note.pitch - base;
      let pitch = DRUM_PITCHES[lane];
      if (lane >= 2) {
        const index = lane - 2;
        const markers = tomMarkers[index];
        while (markers[positions[index]]?.endTick <= note.startTick) {
          positions[index]++;
        }
        if (markers[positions[index]]?.startTick <= note.startTick) {
          pitch = TOM_PITCHES[index];
        }
      }
      return { ...note, channel: DRUM_CHANNEL, pitch };
    });
}
