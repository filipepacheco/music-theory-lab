import {
  memo,
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Button from '@/components/shared/Button';
import BassNeck from '@/components/instruments/BassNeck';
import { measureLoop, shiftToBar } from '@/domain/practiceLoop';
import { resolveLibraryChordAt } from '@/domain/libraryChordSync';
import { thirdNames } from '@/domain/circleOfFifths';
import { getNoteName } from '@/utils/noteHelpers';
import {
  barIndexAtSeconds,
  formatDuration,
  sectionColorVar,
  type ChordChartBar,
  type ChordSegment,
  type SectionGroup,
} from '@/components/library/libraryData';
import type { LibraryAudio } from '@/components/library/useLibraryAudio';

interface Props {
  audio: LibraryAudio;
  bars: ChordChartBar[];
  starts: number[];
  groups: SectionGroup[];
  segments: ChordSegment[];
}

const Neck = memo(BassNeck);

export default function RecordingChart({
  audio,
  bars,
  starts,
  groups,
  segments,
}: Props) {
  const [preview, setPreview] = useState(0);
  const [audition, setAudition] = useState(false);
  const [follow, setFollow] = useState(true);
  const [selecting, setSelecting] = useState(false);
  const [first, setFirst] = useState<number | null>(null);
  const [error, setError] = useState('');
  const region = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const practice = audio.ready ? audio.practice : undefined;
  const loop = practice?.loop;
  const index = audio.ready
    ? barIndexAtSeconds(bars, audio.currentSeconds)
    : preview;
  const bar = bars[index];
  const dominant = bar?.chords[0].raw;
  const segment = useMemo(
    () =>
      audio.ready
        ? segments.find(
            (s) =>
              audio.currentSeconds >= s.start_seconds &&
              audio.currentSeconds < s.end_seconds,
          )
        : dominant,
    [audio.ready, audio.currentSeconds, segments, dominant],
  );
  const chord = useMemo(
    () =>
      resolveLibraryChordAt(
        segment ? [segment] : [],
        segment?.start_seconds ?? NaN,
      ),
    [segment],
  );

  useEffect(() => {
    if (!practice) {
      setSelecting(false);
      setFirst(null);
    }
  }, [!!practice]);

  useEffect(() => {
    if (
      !follow ||
      !audio.playing ||
      selecting ||
      !region.current ||
      !current.current
    )
      return;
    const outer = region.current.getBoundingClientRect();
    const inner = current.current.getBoundingClientRect();
    if (inner.top < outer.top || inner.bottom > outer.bottom) {
      region.current.scrollTop +=
        inner.top - outer.top - (outer.height - inner.height) / 2;
    }
  }, [index, follow, audio.playing, selecting, groups]);

  const onBar = useRef<(i: number) => void>(() => {});
  useLayoutEffect(() => {
    onBar.current = select;
  });

  function select(i: number) {
    setError('');
    if (!audio.ready) {
      setPreview(i);
      return;
    }
    if (selecting && practice) {
      if (first === null) {
        setFirst(i);
        return;
      }
      const range = measureLoop(
        starts,
        Math.min(i, first),
        Math.abs(i - first) + 1,
        audio.duration,
        loop?.repeats,
      );
      if (!range) {
        setError(
          'Trecho curto demais ou fora da gravação. Selecione outro compasso.',
        );
        return;
      }
      practice.setLoop(range);
      audio.seek(range.start);
      setSelecting(false);
      setFirst(null);
      void audio.play();
      return;
    }
    const seconds = starts[i];
    if (loop && practice && (seconds < loop.start || seconds >= loop.end)) {
      practice.setLoop(shiftToBar(loop, starts, i, audio.duration));
    }
    audio.seek(seconds);
    if (audition && !audio.playing) void audio.play();
  }

  const groupsToRender = useMemo(
    () => (groups.length ? groups : [{ bars, section: null, colorIndex: 0 }]),
    [bars, groups],
  );
  const { playing, ready } = audio;
  const grid = useMemo(
    () =>
      groupsToRender.map((group, g) => (
        <div key={g}>
          {group.section && (
            <h5
              className="mb-1 pl-2 border-l-4 text-meta font-semibold"
              style={{ borderColor: sectionColorVar(group.colorIndex) }}
            >
              {group.section.label} ·{' '}
              {formatDuration(group.section.start_seconds)}
            </h5>
          )}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(5rem,1fr))] gap-1">
            {group.bars.map((b) => {
              const i = b.index;
              const active = i === index;
              const selected =
                first === i ||
                (loop &&
                  b.startSeconds < loop.end &&
                  b.endSeconds > loop.start);
              const { chord: label, romanNumeral } = b.chords[0];
              return (
                <button
                  type="button"
                  key={i}
                  ref={active ? current : null}
                  aria-current={active ? 'location' : undefined}
                  aria-label={`Compasso ${i + 1}, ${label}, ${formatDuration(b.startSeconds)}${selected ? ', selecionado' : ''}`}
                  className={`relative min-h-14 border px-2 py-1 text-left hover:bg-bg-tertiary ${active && playing ? 'border-live bg-live-tint' : active || selected ? 'border-accent bg-bg-tertiary' : 'border-border-default bg-bg-card'}`}
                  onClick={() => onBar.current(i)}
                >
                  <span className="flex justify-between text-small tabular-nums text-text-secondary">
                    <span>{i + 1}</span>
                    <span>{formatDuration(b.startSeconds)}</span>
                  </span>
                  <span className="flex justify-between items-baseline">
                    <strong className={active ? 'underline' : ''}>
                      {label}
                    </strong>
                    <span className="text-meta text-text-secondary">
                      {romanNumeral}
                    </span>
                  </span>
                  {selected && (
                    <span className="absolute top-0 left-0 right-0 h-1 bg-accent" />
                  )}
                  {active && ready && (
                    <span
                      className="absolute bottom-0 left-0 h-1 bg-live"
                      style={{
                        width: 'var(--bar-progress)',
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )),
    [groupsToRender, index, first, loop?.start, loop?.end, playing, ready],
  );
  useLayoutEffect(() => {
    if (bar && ready)
      current.current?.style.setProperty(
        '--bar-progress',
        `${(100 * (audio.currentSeconds - bar.startSeconds)) / (bar.endSeconds - bar.startSeconds)}%`,
      );
  }, [audio.currentSeconds, bar, ready, groups]);
  const root = chord.text?.replace(/m$/, '') ?? '';
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-heading text-ui mr-auto">Cifra por compasso</h4>
        {audio.ready && (
          <Button
            className="min-h-11"
            pressed={audition}
            onClick={() => setAudition(!audition)}
          >
            Tocar ao selecionar
          </Button>
        )}
        {audio.ready && (
          <Button
            className="min-h-11"
            pressed={follow}
            onClick={() => setFollow(!follow)}
          >
            Acompanhar
          </Button>
        )}
        {practice && (
          <Button
            className="min-h-11"
            pressed={selecting}
            onClick={() => {
              setSelecting(!selecting);
              setFirst(null);
              setError('');
            }}
          >
            {selecting ? 'Cancelar seleção' : 'Repetir compassos'}
          </Button>
        )}
      </div>
      <p role="status" className="text-meta text-text-secondary">
        {selecting
          ? first === null
            ? 'Toque no primeiro compasso do trecho.'
            : `Início em ${first + 1}. Toque no último compasso ou no mesmo para repetir só um.`
          : audio.ready
            ? loop
              ? 'Toque dentro do trecho para navegar ou fora para mover a repetição.'
              : 'Toque em um compasso para ir até ele.'
            : 'Toque em um compasso para ver as notas no baixo, mesmo sem áudio.'}
      </p>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div ref={region} className="max-h-64 overflow-y-auto p-1 space-y-3">
        {grid}
      </div>
      <p className="text-meta text-text-secondary">
        A cifra mostra o acorde predominante estimado em cada compasso. ? =
        incerto · N.C. = sem acorde detectado.
      </p>
      <div className="border border-border-default bg-bg-card p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-baseline gap-3">
          <h4 className="font-heading text-ui">
            {bar && `Compasso ${index + 1} · `}
            {chord.text ?? 'Nenhum acorde ativo'}
          </h4>
          {segment?.confidence != null && (
            <span className="text-meta text-text-secondary">
              Confiança da análise: {Math.round(segment.confidence * 100)}%
            </span>
          )}
        </div>
        {chord.rootPitchClass !== null && (
          <p className="mb-3 text-meta text-text-secondary">
            {chord.pitchClasses.map((pc, i) => (
              <span key={pc} className="inline-block mr-4">
                {
                  [
                    'Fundamental',
                    segment?.label === 'minor' ? 'Terça menor' : 'Terça maior',
                    'Quinta justa',
                  ][i]
                }{' '}
                <strong className="text-text-primary">
                  {i === 1
                    ? thirdNames(root)[
                        segment?.label === 'minor' ? 'minor' : 'major'
                      ]
                    : getNoteName(pc, root)}
                </strong>
              </span>
            ))}
          </p>
        )}
        <Neck highlight={chord} />
        <p className="mt-2 text-meta text-text-secondary">
          Toque a fundamental em âmbar e depois a terça. Ouça como ela define a
          cor maior ou menor.
        </p>
      </div>
    </section>
  );
}
