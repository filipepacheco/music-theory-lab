import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { expect, it } from 'vitest';
import { parseChart } from '@/domain/bassChartRecord';
import { importSng } from './importSng';

const drums = process.env.SNG_DRUM_FIXTURE;
const guitar = process.env.SNG_GUITAR_FIXTURE;

it.skipIf(!drums)(
  'imports the Debugmod12 package with its recording',
  async () => {
    const file = new File([await readFile(drums!)], basename(drums!));
    const {
      charts: [chart],
      audio,
    } = await importSng(file);
    expect(chart).toMatchObject({
      title: 'Like A Stone',
      artist: 'Audioslave',
      year: 2002,
      sourceFileName: file.name,
    });
    expect(chart.hits).toHaveLength(1783);
    expect(chart.hits.filter((h) => h.dynamic === 'ghost')).toHaveLength(224);
    expect(chart.hits.filter((h) => h.dynamic === 'accent')).toHaveLength(16);
    expect(chart.hits.filter((h) => h.piece === 'chimbal')).toHaveLength(789);
    expect(parseChart(chart)).not.toBeNull();
    expect(audio?.blob.size).toBe(3036477);
    expect(await audio?.blob.slice(0, 64).text()).toContain('OpusHead');
  },
);
it.skipIf(!guitar)('rejects the guitar-only Tag_ package', async () => {
  const file = new File([await readFile(guitar!)], basename(guitar!));
  await expect(importSng(file)).rejects.toThrow(
    'não tem uma trilha de bateria',
  );
});

function packageFile(text: string) {
  const chart = Buffer.from(text);
  const header = Buffer.alloc(94);
  header.write('SNGPKG');
  header.writeUInt32LE(1, 6);
  header.writeUInt32LE(8, 26);
  header.writeUInt32LE(36, 42);
  header.writeUInt32LE(1, 50);
  header[58] = 11;
  header.write('notes.chart', 59);
  header.writeUInt32LE(chart.length, 70);
  header.writeUInt32LE(header.length, 78);
  const prefix = header;
  prefix.writeUInt32LE(chart.length, 86);
  for (let i = 0; i < chart.length; i++) chart[i] ^= i & 255;
  return new File([prefix, chart], 'test.sng');
}
const timing =
  '[Song]\nResolution = 192\n[SyncTrack]\n0 = TS 3\n0 = B 120000\n192 = B 60000\n';

it('uses the hardest drums, tempo changes and simultaneous modifiers', async () => {
  const {
    charts: [chart],
    audio,
  } = await importSng(
    packageFile(
      timing +
        '[Events]\n0 = E "section Intro"\n[EasyDrums]\n0 = N 0 0\n[HardDrums]\n384 = N 66 0\n384 = N 2 0\n384 = N 35 0',
    ),
  );
  expect(chart.hits).toMatchObject([
    { piece: 'chimbal', dynamic: 'accent', time: 1.5 },
  ]);
  expect(chart.sections[0].name).toBe('Intro');
  expect(audio).toBeNull();
});
it('rejects a package with no drums or truncated data', async () => {
  const file = packageFile(timing + '[ExpertSingle]\n0 = N 1 0');
  await expect(importSng(file)).rejects.toThrow(
    'não tem uma trilha de bateria',
  );
  await expect(
    importSng(new File([file.slice(0, -1)], file.name)),
  ).rejects.toThrow('inválido');
});
