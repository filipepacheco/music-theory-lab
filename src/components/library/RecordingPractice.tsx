import { confirmDialog } from '@/services/confirm';
import { useEffect, useState } from 'react';
import Button from '@/components/shared/Button';
import {
  measureAt,
  measureLoop,
  nearest,
  shiftLoop,
  validLoop,
  type PracticeLoop,
} from '@/domain/practiceLoop';
import type { LibraryAudio } from './useLibraryAudio';

export interface PracticeGrid {
  practiceKey?: string;
  starts?: number[];
  beats?: number[];
  bpm?: number;
}

type Bookmark = { name: string; loop: PracticeLoop; rate: number };

function readBookmarks(key: string, duration: number): Bookmark[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter(
          (p) =>
            p &&
            typeof p.name === 'string' &&
            validLoop(p.loop, duration) &&
            typeof p.rate === 'number' &&
            p.rate >= 0.5 &&
            p.rate <= 1,
        )
      : [];
  } catch {
    return [];
  }
}

export default function RecordingPractice({
  audio,
  practiceKey,
  starts = [],
  beats = [],
  bpm,
}: PracticeGrid & { audio: LibraryAudio }) {
  const { duration, currentSeconds: time, practice } = audio;
  const { rate, loop, pass, setLoop, setRate } = practice!;
  const key = 'music-theory-lab:practice:v1:' + practiceKey;
  const [saved, setSaved] = useState(() => readBookmarks(key, duration));
  const [failure, setFailure] = useState(false);
  const [name, setName] = useState('');
  const [snap, setSnap] = useState('free');
  const [mark, setMark] = useState<number | null>(null);
  const index = Math.max(0, measureAt(starts, time));
  const speed = Math.round(rate * 100);
  const points = snap === 'bar' ? starts : snap === 'beat' ? beats : [];
  const align = (t: number) =>
    points.length ? nearest(t, [0, ...points, duration]) : t;
  const store = (items: Bookmark[]) => {
    try {
      localStorage.setItem(key, JSON.stringify(items));
      setSaved(items);
      setFailure(false);
    } catch {
      setFailure(true);
    }
  };
  useEffect(() => {
    if (!loop || !practiceKey) return;

    try {
      const items = readBookmarks(key, duration).filter((p) => p.name);
      const next = [{ name: '', loop, rate }, ...items];
      localStorage.setItem(key, JSON.stringify(next));
      setSaved(next);
    } catch {
      setFailure(true);
    }
  }, [key, loop, rate, duration, practiceKey]);
  const start = (next: PracticeLoop | null) => {
    if (!next) return;
    setMark(null);
    setLoop(next);
    audio.seek(next.start);
    if (!audio.playing) void audio.play();
  };
  const change = (side: 'start' | 'end', value: number) => {
    if (!loop) return;
    const next = { ...loop, [side]: align(value) };
    if (validLoop(next, duration)) setLoop(next);
  };
  const back = loop && shiftLoop(loop, starts, -1, duration);
  const forward = loop && shiftLoop(loop, starts, 1, duration);
  const a = loop?.start ?? mark;
  const b = align(time);
  const draft = a !== null ? { start: a, end: b, repeats: 0 } : null;
  const restore = (item: Bookmark) => {
    setRate(item.rate);
    start(item.loop);
  };
  const row = 'flex flex-wrap items-center gap-1.5';
  return (
    <div className="grid gap-3 border-t border-border-default pt-3 text-xs text-text-secondary tabular-nums [&_button]:min-h-11 [&_button]:min-w-11">
      <div className={row}>
        {starts.length > 0 && (
          <>
            <span className="mr-1">Repetir do compasso {index + 1}</span>
            {[1, 2, 4, 8, 16].map((count) => {
              const next = measureLoop(
                starts,
                index,
                count,
                duration,
                loop?.repeats,
              );
              return (
                <Button
                  key={count}
                  disabled={!next || count > starts.length - index}
                  aria-label={
                    count === 1
                      ? 'Repetir 1 compasso'
                      : 'Repetir ' + count + ' compassos'
                  }
                  onClick={() => start(next && { ...loop, ...next })}
                >
                  {count}
                </Button>
              );
            })}
          </>
        )}
        <Button
          onClick={() => (loop ? change('start', time) : setMark(align(time)))}
          disabled={loop ? b > loop.end - 0.2 : b > duration - 0.2}
        >
          Marcar A
        </Button>
        <Button
          disabled={!draft || !validLoop(draft, duration)}
          onClick={() => (loop ? change('end', time) : start(draft))}
        >
          Marcar B
        </Button>
        {a !== null && !loop && (
          <Button onClick={() => setMark(null)}>A · {a.toFixed(2)} s ×</Button>
        )}
        {loop && (
          <Button
            pressed
            onClick={() => {
              setMark(null);
              setLoop(null);
            }}
          >
            Sair do loop
          </Button>
        )}
      </div>
      {loop && (
        <div className="grid gap-2 bg-bg-tertiary p-3 border-l-2 border-live">
          <div className={row}>
            <span className="font-heading text-text-primary mr-1">
              Volta {pass} / {loop.repeats || '∞'}
            </span>
            <Button disabled={!back} onClick={() => start(back)}>
              ← Trecho
            </Button>
            <Button onClick={() => start(loop)}>Recomeçar</Button>
            <Button disabled={!forward} onClick={() => start(forward)}>
              Trecho →
            </Button>
            <label>
              Voltas{' '}
              <select
                className="bg-bg-card h-11 px-2"
                value={loop.repeats}
                onChange={(e) =>
                  setLoop({ ...loop, repeats: Number(e.target.value) })
                }
              >
                {[0, 2, 3, 4, 8, 16].map((n) => (
                  <option key={n} value={n}>
                    {n || '∞'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Ajuste{' '}
              <select
                className="bg-bg-card h-11 px-2"
                value={snap}
                onChange={(e) => setSnap(e.target.value)}
              >
                <option value="free">Livre</option>
                {!!beats.length && <option value="beat">Pulso</option>}
                {!!starts.length && <option value="bar">Compasso</option>}
              </select>
            </label>
          </div>
          <div className={row}>
            <Button
              pressed={!!loop.alternate}
              onClick={() => setLoop({ ...loop, alternate: !loop.alternate })}
            >
              Alternar som e silêncio
            </Button>
            <Button
              pressed={!!loop.accelerate}
              onClick={() => setLoop({ ...loop, accelerate: !loop.accelerate })}
            >
              +5% a cada 2 voltas
            </Button>
            {loop.alternate && (
              <span role="status">
                {pass % 2 === 0
                  ? 'Sua vez · gravação em silêncio'
                  : 'Ouça a gravação'}
              </span>
            )}
          </div>
          {(['start', 'end'] as const).map((side, i) => (
            <label key={side} className="flex gap-2 items-center">
              <span className="w-24 font-heading">
                {i ? 'B' : 'A'} · {loop[side].toFixed(2)} s
              </span>
              <input
                aria-label={i ? 'Fim do trecho' : 'Início do trecho'}
                className="min-w-0 flex-1 h-11 accent-live"
                type="range"
                min={0}
                max={duration}
                step=".01"
                value={loop[side]}
                onKeyDown={(e) => {
                  if (!points.length) return;
                  const forward = ['ArrowUp', 'ArrowRight'].includes(e.key);
                  if (!forward && !['ArrowDown', 'ArrowLeft'].includes(e.key))
                    return;
                  e.preventDefault();
                  const edges = [0, ...points, duration];
                  const next = forward
                    ? edges.find((t) => t > loop[side])
                    : edges.reverse().find((t) => t < loop[side]);
                  if (next !== undefined) change(side, next);
                }}
                onChange={(e) => change(side, Number(e.target.value))}
              />
            </label>
          ))}
          {practiceKey && (
            <div className={row}>
              <input
                className="bg-bg-card min-w-0 px-3 h-11"
                maxLength={64}
                placeholder="Nome do trecho"
                aria-label="Nome do trecho"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Button
                disabled={
                  !name.trim() || saved.some((p) => p.name === name.trim())
                }
                onClick={() => {
                  store([
                    ...readBookmarks(key, duration),
                    { name: name.trim(), loop, rate },
                  ]);
                  setName('');
                }}
              >
                Salvar neste navegador
              </Button>
            </div>
          )}
        </div>
      )}
      <div className={row}>
        <span className="font-heading text-text-primary">
          {speed}%{' '}
          {bpm
            ? '· ≈ ' +
              Math.round(bpm * rate) +
              ' de ' +
              Math.round(bpm) +
              ' bpm'
            : ''}
        </span>
        <input
          aria-label="Velocidade da gravação em porcentagem"
          type="range"
          className="min-w-24 flex-1 h-11 accent-text-primary"
          min={50}
          max={100}
          value={speed}
          onChange={(e) => setRate(Number(e.target.value) / 100)}
        />
        {[50, 60, 70, 80, 90, 100].map((n) => (
          <Button
            key={n}
            pressed={speed === n}
            onClick={() => setRate(n / 100)}
          >
            {n === 100 ? 'Original' : n + '%'}
          </Button>
        ))}
      </div>
      {practiceKey && saved.length > 0 && (
        <div className={row}>
          {saved
            .filter((item) => item.name || !loop)
            .map((item) => (
              <div className="flex max-w-full" key={item.name}>
                <Button
                  className="max-w-full truncate"
                  onClick={() => restore(item)}
                >
                  {item.name || 'Retomar último trecho'}
                </Button>
                {item.name && (
                  <Button
                    aria-label={'Excluir ' + item.name}
                    onClick={async () => {
                      if (
                        !(await confirmDialog({
                          title: `Excluir o trecho “${item.name}”?`,
                          confirmLabel: 'Excluir',
                          danger: true,
                        }))
                      )
                        return;
                      store(
                        readBookmarks(key, duration).filter(
                          (p) => p.name !== item.name,
                        ),
                      );
                    }}
                  >
                    ×
                  </Button>
                )}
              </div>
            ))}
        </div>
      )}
      {failure && (
        <p role="alert">Não foi possível salvar o trecho neste navegador.</p>
      )}
    </div>
  );
}
