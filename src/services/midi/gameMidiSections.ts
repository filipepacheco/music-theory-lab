import type { MidiFile, MidiTrack } from './midiFile';

export function gameMidiSections(track: MidiTrack): MidiFile['markers'] {
  if (track.name !== 'EVENTS') return [];
  return track.textEvents.flatMap(({ tick, text }) => {
    const match = /^\[(?:section\s+|prc[ _])(.+)\]$/i.exec(text);
    if (!match) return [];
    const label = match[1].replace(/_/g, ' ').trim();
    if (!label) return [];
    return [{ tick, text: label[0].toUpperCase() + label.slice(1) }];
  });
}
