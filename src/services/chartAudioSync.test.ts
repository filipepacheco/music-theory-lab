import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { fixtureChart } from '@/domain/bassChartFixture';
import type { CloudChartAudio } from '@/domain/chartAudio';
import {
  ChartMissingError,
  createChartAudioSync,
  type ChartAudioCloud,
} from '@/services/chartAudioSync';
import { createIndexedDbRocksmithLibrary } from '@/services/rocksmithLibrary';

const chart = {
  ...fixtureChart(1, [{ bar: 0, beat: 0, midi: 33 }]),
  id: 'a'.repeat(64),
};
const recording = (text: string) => ({
  chartId: chart.id,
  fileName: 'song.mp3',
  blob: new Blob([text], { type: 'audio/mpeg' }),
  origin: 'rb3con' as const,
});

function memoryCloud() {
  const saved = new Map<string, { audio: CloudChartAudio; blob: Blob }>();
  return {
    saved,
    list: vi.fn(async () => [...saved.values()].map(({ audio }) => audio)),
    upload: vi.fn(async (audio: CloudChartAudio, blob: Blob) => {
      saved.set(audio.chartId, { audio, blob });
    }),
    download: vi.fn(
      async (audio: CloudChartAudio) => saved.get(audio.chartId)!.blob,
    ),
  } satisfies ChartAudioCloud & { saved: unknown };
}

function device(cloud: ChartAudioCloud) {
  const factory = new IDBFactory();
  const library = createIndexedDbRocksmithLibrary(factory);
  return { factory, library, sync: createChartAudioSync(library, cloud) };
}

/** A recording that was linked before versions existed. */
async function putLegacy(factory: IDBFactory, text: string) {
  const database = await new Promise<IDBDatabase>((resolve) => {
    const open = factory.open('music-theory-lab-rocksmith');
    open.onsuccess = () => resolve(open.result);
  });
  await new Promise<void>((resolve) => {
    const transaction = database.transaction('audio', 'readwrite');
    transaction.objectStore('audio').put(recording(text));
    transaction.oncomplete = () => resolve();
  });
  database.close();
}

describe('recording sync', () => {
  it('gives an imported recording to another device when it asks', async () => {
    const cloud = memoryCloud();
    const a = device(cloud);
    const b = device(cloud);
    await a.library.save(chart, recording('music'));
    await a.sync.synchronize();
    await a.sync.synchronize();
    expect(cloud.upload).toHaveBeenCalledTimes(1);

    await b.library.save(chart, null);
    await b.sync.synchronize();
    expect(cloud.download).not.toHaveBeenCalled();
    const audio = await b.sync.download(chart.id);
    expect(await audio?.blob.text()).toBe('music');
    expect(await b.library.getAudio(chart.id)).toMatchObject({
      fileName: 'song.mp3',
      origin: 'rb3con',
    });

    await b.sync.synchronize();
    expect(cloud.upload).toHaveBeenCalledTimes(1);
  });

  it('sends a changed recording, and the other device takes it', async () => {
    const cloud = memoryCloud();
    const a = device(cloud);
    const b = device(cloud);
    await a.library.save(chart, recording('one'));
    await a.sync.synchronize();
    await b.library.save(chart, null);
    await b.sync.synchronize();
    await b.sync.download(chart.id);

    await b.library.saveAudio({ ...recording('two'), origin: 'local' });
    await b.sync.synchronize();
    await a.sync.synchronize();
    expect(await (await a.library.getAudio(chart.id))?.blob.text()).toBe('two');
  });

  it('sends a recording linked before this sync existed', async () => {
    const cloud = memoryCloud();
    const a = device(cloud);
    await a.library.save(chart, null);
    await putLegacy(a.factory, 'old');
    await a.sync.synchronize();
    expect(await cloud.saved.get(chart.id)?.blob.text()).toBe('old');
  });

  it('never replaces such a recording by that of another device', async () => {
    const cloud = memoryCloud();
    const a = device(cloud);
    const b = device(cloud);
    await a.library.save(chart, recording('theirs'));
    await a.sync.synchronize();
    await b.library.save(chart, null);
    await putLegacy(b.factory, 'mine');
    await b.sync.synchronize();
    expect(await (await b.library.getAudio(chart.id))?.blob.text()).toBe(
      'mine',
    );
  });

  it('waits for the charts, and sends nothing when they fail', async () => {
    const cloud = memoryCloud();
    const { library, sync } = device(cloud);
    await library.save(chart, recording('music'));
    await expect(
      sync.synchronize(Promise.reject(new Error('offline'))),
    ).rejects.toThrow('offline');
    expect(cloud.upload).not.toHaveBeenCalled();
    await sync.synchronize();
    expect(cloud.upload).toHaveBeenCalledTimes(1);
  });

  it('runs again for a recording saved during a pass', async () => {
    const cloud = memoryCloud();
    const { library, sync } = device(cloud);
    let release = () => {};
    const running = sync.synchronize(
      new Promise<void>((resolve) => (release = resolve)),
    );
    await library.save(chart, recording('music'));
    void sync.synchronize();
    release();
    await running;
    expect(cloud.saved.size).toBe(1);
  });

  it('ignores a recording whose chart the cloud does not have', async () => {
    const cloud = memoryCloud();
    const { library, sync } = device(cloud);
    await library.save(chart, recording('music'));
    cloud.upload.mockRejectedValue(new ChartMissingError());
    await expect(sync.synchronize()).resolves.toBeUndefined();
  });

  it('does not store a recording for a chart deleted meanwhile', async () => {
    const cloud = memoryCloud();
    const a = device(cloud);
    const b = device(cloud);
    await a.library.save(chart, recording('music'));
    await a.sync.synchronize();
    await b.sync.synchronize();
    await b.sync.download(chart.id);
    expect(await b.library.getAudio(chart.id)).toBeNull();
  });
});
