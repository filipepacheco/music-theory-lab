import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { parseChart } from '@/domain/bassChartRecord';
import { importGuitarHero } from './importGuitarHero';

const fixture = process.env.GUITAR_HERO_TEST_DIR;

it.skipIf(!fixture)(
  'imports the five-lane chart from an extracted song',
  async () => {
    const files = await Promise.all(
      ['notes.mid', 'song.ini'].map(
        async (name) => new File([await readFile(join(fixture!, name))], name),
      ),
    );
    const {
      charts: [chart],
      audio,
    } = await importGuitarHero(files);
    expect(chart.title).toBe('Santeria');
    expect(chart.artist).toBe('Sublime');
    expect(chart.year).toBe(1997);
    expect(chart.sections.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['Intro', 'Verse 1', 'Chorus 1', 'Solo']),
    );
    expect(chart.hits.length).toBeGreaterThan(500);
    expect(new Set(chart.hits.map((hit) => hit.piece))).toEqual(
      new Set([
        'bumbo',
        'caixa',
        'chimbal',
        'tomMedio',
        'pratoAtaque',
        'surdo',
      ]),
    );
    expect(parseChart(chart)).not.toBeNull();
    expect(audio).toBeNull();
  },
);

it('requires song.ini to determine drum layout', async () => {
  await expect(importGuitarHero([new File([], 'notes.mid')])).rejects.toThrow(
    'Selecione notes.mid e song.ini juntos.',
  );
});

it('rejects other chart layouts', async () => {
  await expect(
    importGuitarHero([
      new File([], 'notes.mid'),
      new File(['[song]\nfive_lane_drums = False'], 'song.ini'),
    ]),
  ).rejects.toThrow('bateria de cinco pistas');
});
