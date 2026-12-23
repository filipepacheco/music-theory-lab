import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Client } from '@libsql/client';
// Vercel emits ESM without Vite's aliases; use the emitted .js module path.
import {
  CHART_AUDIO_CHUNK_BYTES,
  CHART_AUDIO_MAX_BYTES,
  chartAudioChunks,
  isChartAudioId,
  isChartAudioVersion,
  parseCloudChartAudio,
} from '../src/domain/chartAudio.js';

const SCHEMA = [
  // The bass-charts route owns this table and adds its counter later.
  `CREATE TABLE IF NOT EXISTS bass_charts (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    chart TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS chart_audio (
    chart_id TEXT PRIMARY KEY,
    updated_at TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    origin TEXT NOT NULL,
    size INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS chart_audio_chunks (
    chart_id TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    position INTEGER NOT NULL,
    data BLOB NOT NULL,
    PRIMARY KEY (chart_id, updated_at, position)
  )`,
];

const LIVE_CHART = `EXISTS (SELECT 1 FROM bass_charts
  WHERE id = ? AND chart IS NOT NULL)`;

let ready: Promise<Client> | null = null;
function database(): Promise<Client> {
  ready ??= (async () => {
    const { createClient } = await import('@libsql/client');
    const turso = createClient({
      url: process.env.TURSO_DATABASE_URL!,
      authToken: process.env.TURSO_AUTH_TOKEN!,
    });
    await turso.batch(SCHEMA, 'write');
    return turso;
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

async function readBody(req: VercelRequest): Promise<Buffer> {
  const body: unknown = req.body;
  if (Buffer.isBuffer(body)) return body;
  if (typeof body === 'string') return Buffer.from(body);
  if (body) return Buffer.from(JSON.stringify(body));
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

/** Lists the recordings, and drops those whose chart was deleted. */
async function list(turso: Client) {
  const { rows } = await turso.execute(
    `SELECT a.*, c.id IS NOT NULL AND c.chart IS NULL AS removed
      FROM chart_audio a LEFT JOIN bass_charts c ON c.id = a.chart_id`,
  );
  if (rows.some((row) => Number(row.removed) === 1)) {
    const removed = `chart_id IN (SELECT id FROM bass_charts
      WHERE chart IS NULL)`;
    await turso.batch(
      [
        `DELETE FROM chart_audio WHERE ${removed}`,
        `DELETE FROM chart_audio_chunks WHERE ${removed}`,
      ],
      'write',
    );
  }
  return rows
    .filter((row) => Number(row.removed) !== 1)
    .map((row) => ({
      chartId: row.chart_id,
      updatedAt: row.updated_at,
      fileName: row.file_name,
      mimeType: row.mime_type,
      origin: row.origin,
      size: Number(row.size),
    }));
}

function chunkKey(query: VercelRequest['query']) {
  const { chart_id: id, version, chunk } = query;
  if (
    !isChartAudioId(id) ||
    !isChartAudioVersion(version) ||
    typeof chunk !== 'string' ||
    !/^\d{1,3}$/.test(chunk) ||
    Number(chunk) >= chartAudioChunks(CHART_AUDIO_MAX_BYTES)
  )
    return null;
  return { id, version, position: Number(chunk) };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { method } = req;
  if (method !== 'GET' && method !== 'PUT' && method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    if (method === 'GET' && req.query?.chart_id === undefined) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json(await list(await database()));
    }

    if (method === 'POST') {
      const audio = parseCloudChartAudio(
        JSON.parse((await readBody(req)).toString('utf8')),
      );
      if (!audio) return res.status(400).json({ error: 'invalid audio' });
      const turso = await database();
      const results = await turso.batch(
        [
          {
            // Readers see a recording only after all of its chunks arrived.
            sql: `INSERT INTO chart_audio
                (chart_id, updated_at, file_name, mime_type, origin, size)
              SELECT ?, ?, ?, ?, ?, ?
              WHERE ${LIVE_CHART} AND ? = (
                SELECT SUM(LENGTH(data)) FROM chart_audio_chunks
                WHERE chart_id = ? AND updated_at = ? AND position < ?)
              ON CONFLICT(chart_id) DO UPDATE SET
                updated_at = excluded.updated_at,
                file_name = excluded.file_name,
                mime_type = excluded.mime_type,
                origin = excluded.origin,
                size = excluded.size
              WHERE excluded.updated_at > chart_audio.updated_at`,
            args: [
              audio.chartId,
              audio.updatedAt,
              audio.fileName,
              audio.mimeType,
              audio.origin,
              audio.size,
              audio.chartId,
              audio.size,
              audio.chartId,
              audio.updatedAt,
              chartAudioChunks(audio.size),
            ],
          },
          {
            sql: `DELETE FROM chart_audio_chunks
              WHERE chart_id = ? AND updated_at <
                (SELECT updated_at FROM chart_audio WHERE chart_id = ?)`,
            args: [audio.chartId, audio.chartId],
          },
          {
            sql: 'SELECT updated_at FROM chart_audio WHERE chart_id = ?',
            args: [audio.chartId],
          },
        ],
        'write',
      );
      const current = results[2].rows[0]?.updated_at;
      if (current === undefined || String(current) < audio.updatedAt) {
        return res.status(409).json({ error: 'missing chart or chunks' });
      }
      return res.status(200).json({ ok: true });
    }

    const key = chunkKey(req.query ?? {});
    if (!key) return res.status(400).json({ error: 'invalid chunk' });

    if (method === 'PUT') {
      const data = await readBody(req);
      if (data.length === 0 || data.length > CHART_AUDIO_CHUNK_BYTES) {
        return res.status(413).json({ error: 'invalid chunk size' });
      }
      const turso = await database();
      const result = await turso.execute({
        sql: `INSERT INTO chart_audio_chunks
            (chart_id, updated_at, position, data)
          SELECT ?, ?, ?, ? WHERE ${LIVE_CHART}
          ON CONFLICT(chart_id, updated_at, position)
            DO UPDATE SET data = excluded.data`,
        args: [key.id, key.version, key.position, new Uint8Array(data), key.id],
      });
      if (result.rowsAffected === 0) {
        return res.status(409).json({ error: 'missing chart' });
      }
      return res.status(200).json({ ok: true });
    }

    const turso = await database();
    const { rows } = await turso.execute({
      sql: `SELECT data FROM chart_audio_chunks
        WHERE chart_id = ? AND updated_at = ? AND position = ?`,
      args: [key.id, key.version, key.position],
    });
    if (!rows[0]) return res.status(404).json({ error: 'not found' });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(Buffer.from(rows[0].data as ArrayBuffer));
  } catch (error) {
    if (error instanceof SyntaxError) {
      return res.status(400).json({ error: 'invalid JSON' });
    }
    console.error('chart audio API error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
