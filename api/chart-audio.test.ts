import { beforeEach, expect, it, vi } from 'vitest';
import type { Client } from '@libsql/client';

const state = vi.hoisted(() => ({ client: null as Client | null }));
vi.mock('@libsql/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@libsql/client')>();
  return {
    ...actual,
    createClient: () => {
      state.client = actual.createClient({ url: 'file::memory:' });
      return state.client;
    },
  };
});

const id = 'a'.repeat(64);
const first = '2026-12-01T10:00:00.000Z';
const second = '2026-12-02T10:00:00.000Z';
let handler: (typeof import('./chart-audio'))['default'];

async function request(method: string, query: object = {}, body?: unknown) {
  const result = { status: 0, body: undefined as unknown };
  const response = {
    setHeader: () => response,
    status(code: number) {
      result.status = code;
      return response;
    },
    json(value: unknown) {
      result.body = value;
      return response;
    },
    send(value: unknown) {
      result.body = value;
      return response;
    },
  };
  await handler({ method, query, body } as never, response as never);
  return result;
}

const meta = (updatedAt: string, size: number) => ({
  chartId: id,
  updatedAt,
  fileName: 'song.mp3',
  mimeType: 'audio/mpeg',
  origin: 'rb3con',
  size,
});
const put = (version: string, chunk: number, text: string) =>
  request(
    'PUT',
    { chart_id: id, version, chunk: String(chunk) },
    Buffer.from(text),
  );
const get = (version: string) =>
  request('GET', { chart_id: id, version, chunk: '0' });
const setChart = (chart: string | null) =>
  state.client!.execute({
    sql: `INSERT OR REPLACE INTO bass_charts (id, device_id, chart, updated_at)
      VALUES (?, 'd', ?, ?)`,
    args: [id, chart, first],
  });

beforeEach(async () => {
  vi.resetModules();
  handler = (await import('./chart-audio')).default;
  expect((await request('GET')).body).toEqual([]);
  await setChart('{}');
});

it('lists a recording only after all of its bytes arrived', async () => {
  expect((await put(first, 0, 'abc')).status).toBe(200);
  expect((await request('POST', {}, meta(first, 5))).status).toBe(409);
  expect((await request('GET')).body).toEqual([]);

  expect((await request('POST', {}, meta(first, 3))).status).toBe(200);
  expect((await request('GET')).body).toEqual([meta(first, 3)]);
  expect(String((await get(first)).body)).toBe('abc');
});

it('replaces a recording by a later one, and never by an earlier one', async () => {
  await put(second, 0, 'new');
  await request('POST', {}, meta(second, 3));
  await put(first, 0, 'old!');
  await request('POST', {}, meta(first, 4));

  expect((await request('GET')).body).toEqual([meta(second, 3)]);
  expect((await get(first)).status).toBe(404);
  expect(String((await get(second)).body)).toBe('new');
});

it('drops the recording of a deleted chart and takes no other', async () => {
  await put(first, 0, 'abc');
  await request('POST', {}, meta(first, 3));
  await setChart(null);

  expect((await request('GET')).body).toEqual([]);
  expect((await get(first)).status).toBe(404);
  expect((await put(second, 0, 'abc')).status).toBe(409);
});

it('refuses invalid keys and chunks that are too large', async () => {
  expect((await put('yesterday', 0, 'abc')).status).toBe(400);
  expect((await put(first, 64, 'abc')).status).toBe(400);
  expect((await put(first, 0, 'x'.repeat(1024 * 1024 + 1))).status).toBe(413);
  expect((await request('POST', {}, { chartId: id })).status).toBe(400);
  expect((await request('POST', {}, '{')).status).toBe(400);
});
