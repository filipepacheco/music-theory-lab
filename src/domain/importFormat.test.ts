import { describe, expect, it } from 'vitest';
import { importFormat } from '@/domain/importFormat';

describe('import filename dispatch', () => {
  it.each([
    ['song.SNG', 'sng'],
    ['song.GP', 'gp'],
    ['song.PSARC', 'rocksmith'],
    ['song.mid', 'midi'],
    ['song.MIDI', 'midi'],
    ['song.RB3CON', 'rb3con'],
    ['song_rb3con', 'rb3con'],
    ['song.con', 'rb3con'],
    ['song.gp.zip', null],
    ['song.mp3', null],
    ['gp', null],
  ])('routes %s before reading bytes', (name, format) => {
    expect(importFormat(name)).toBe(format);
  });
});
