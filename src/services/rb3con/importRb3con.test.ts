import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { expect, it } from 'vitest';
import { parseChart } from '@/domain/bassChartRecord';
import { importRb3con, rb3conImportErrorMessage } from './importRb3con';

const fixture = process.env.RB3CON_TEST_FILE;

it.skipIf(!fixture)('imports a real Rock Band 3 CON package', async () => {
  const file = new File([await readFile(fixture!)], basename(fixture!));
  const { charts, audio } = await importRb3con(file);
  expect(audio).toBeNull();
  expect(charts).toHaveLength(1);
  const [chart] = charts;
  expect(chart.sourceFileName).toBe(file.name);
  expect(chart.hits.length).toBeGreaterThan(0);
  expect(parseChart(chart)).not.toBeNull();
  if (file.name === 'stonesstartmeup_rb3con') {
    expect(chart.title).toBe('Start Me Up');
    expect(chart.artist).toBe('The Rolling Stones');
    expect(chart.hits.length).toBeGreaterThan(500);
    expect(chart.sections.map(({ name }) => name)).toEqual(
      expect.arrayContaining([
        'Intro',
        'Chorus 1',
        'Verse 1',
        'Outro',
      ]),
    );
  }
});

it('rejects an unrelated file renamed to .rb3con', async () => {
  const file = new File(['MThd'], 'song.rb3con');
  await expect(importRb3con(file)).rejects.toThrow('not-con');
});

it('reports a localized error for a malformed package', async () => {
  const file = new File(['CON '], 'song.rb3con');
  const error = await importRb3con(file).catch((reason: unknown) => reason);
  expect(rb3conImportErrorMessage(error)).toContain('Rock Band 3');
});

it('reads the drum track and ignores five-button bass gems on the same channel', async () => {
  const text = (value: string) => [...new TextEncoder().encode(value)];
  const track = (name: string, events: number[]) => {
    const body = [
      0,
      0xff,
      3,
      name.length,
      ...text(name),
      ...events,
      0,
      0xff,
      0x2f,
      0,
    ];
    return [...text('MTrk'), 0, 0, 0, body.length, ...body];
  };
  const midi = Uint8Array.from([
    ...text('MThd'),
    0,
    0,
    0,
    6,
    0,
    1,
    0,
    2,
    0,
    96,
    ...track('PART BASS', [0, 0x90, 97, 100, 48, 0x80, 97, 0]),
    ...track(
      'PART DRUMS',
      [
        0, 0x90, 110, 100, 0, 0x90, 98, 100, 48, 0x80, 98, 0, 0, 0x80, 110, 0,
        0, 0x90, 98, 100, 48, 0x80, 98, 0,
      ],
    ),
  ]);
  const bytes = new Uint8Array(0x5000);
  const view = new DataView(bytes.buffer);
  bytes.set(text('CON '));
  view.setUint32(0x340, 0x2000);
  bytes[0x379] = 0x24;
  bytes[0x37b] = 1;
  view.setUint16(0x37c, 1, true);
  view.setUint32(0x395, 2);
  bytes.set(text('songs'), 0x3000);
  bytes[0x3028] = 0x85;
  view.setUint16(0x3032, 0xffff);
  bytes.set(text('test.mid'), 0x3040);
  bytes[0x3068] = 0x48;
  bytes[0x306f] = 1;
  view.setUint32(0x3074, midi.length);
  bytes.set(midi, 0x4000);

  const {
    charts: [chart],
  } = await importRb3con(new File([bytes], 'test.rb3con'));
  expect(chart.hits.map((hit) => hit.piece)).toEqual(['tomAgudo', 'chimbal']);
  expect(chart.hits.map((hit) => hit.time)).toEqual([0, 0.25]);
});
