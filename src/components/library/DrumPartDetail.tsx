import { useCallback, useEffect, useMemo } from 'react';
import DrumGridBar, {
  DRUM_BAR_CHROME,
  DRUM_BEAT_WIDTH,
  DRUM_CHAR_WIDTH,
  DRUM_LABEL_GAP,
  DRUM_LABEL_WIDTH,
  DrumRowLabels,
} from '@/components/library/DrumGridBar';
import DrumStaffBar, {
  drumStaffBeatWidth,
  drumStaffLead,
} from '@/components/library/DrumStaffBar';
import SongDetailFrame, {
  songStats,
  type LineStart,
} from '@/components/library/SongDetailFrame';
import { useLibraryAudio } from '@/components/library/useLibraryAudio';
import { useSongCursor } from '@/components/library/useSongCursor';
import { GrooveChart } from '@/components/structure/GrooveChart';
import type { DrumChart } from '@/domain/drumChart';
import {
  drumBarDrawing,
  drumBarSpoken,
  drumGridLanes,
  drumGridMarksByBar,
  drumGridRows,
  type DrumGridMark,
} from '@/domain/drumGrid';
import { drumNotation } from '@/domain/drumNotation';
import { useDrumSamplePlayback } from '@/hooks/useDrumSamplePlayback';
import {
  grooveChartInput,
  sectionFillBars,
  sectionGroove,
} from '@/domain/drumSectionGroove';
import { useRocksmithAudio } from '@/hooks/useRocksmithAudio';
import { recordingUnplayable } from '@/components/library/recordingUnplayable';
import type { SongPartsPlayback } from '@/hooks/useSongPartsPlayback';

interface Props {
  chart: DrumChart;
  settingsKey?: unknown;
  onRemove: () => void;
  parts?: SongPartsPlayback;
}

const NO_MARKS: DrumGridMark[] = [];
const noSectionLayout = () => null;

const LEGEND: [symbol: string, meaning: string][] = [
  ['●', 'tambor: bumbo, caixa ou surdo'],
  ['▲', 'tom 1 (agudo)'],
  ['▼', 'tom 2 (médio)'],
  ['x', 'chimbal fechado'],
  ['o', 'chimbal aberto'],
  ['✱', 'prato de ataque'],
  ['◇', 'prato de condução'],
  ['(x)', 'nota fantasma'],
  ['>', 'acento, sobre o símbolo em negrito'],
];

export default function DrumPartDetail({
  chart,
  settingsKey,
  onRemove,
  parts,
}: Props) {
  const { audioState, attach, saveError, downloadError, savedOnline } =
    useRocksmithAudio(chart.id);
  const audioUrl = audioState.status === 'ready' ? audioState.url : null;
  const recording = useLibraryAudio(audioUrl);
  const recordingBroken = recordingUnplayable(audioState, recording);
  const synthOnly = audioState.status === 'missing' || recordingBroken;
  const together = synthOnly && !!parts?.active;
  const samples = useDrumSamplePlayback(chart, synthOnly && !together);
  const audio =
    together && parts ? parts.audio : synthOnly ? samples : recording;
  const reportRecording = parts?.reportRecording;
  const recordingLinked = audioState.status !== 'missing' && !recordingBroken;
  const recordingKnown = audioState.status !== 'loading';
  useEffect(() => {
    if (recordingKnown) reportRecording?.(chart.id, recordingLinked);
  }, [reportRecording, chart.id, recordingLinked, recordingKnown]);
  const hasPlayer = audioUrl !== null || synthOnly;
  const cursor = useSongCursor(chart, audio, hasPlayer);
  const { activeBar, seek } = cursor;

  const rows = useMemo(() => drumGridRows(chart.hits), [chart]);
  const marks = useMemo(() => drumGridMarksByBar(chart), [chart]);
  const filledBars = useMemo(
    () => new Set(chart.hits.map((hit) => hit.bar)),
    [chart],
  );
  const fillBars = useMemo(
    () =>
      new Set(
        chart.sections.flatMap((section) =>
          sectionFillBars(chart, marks, section),
        ),
      ),
    [chart, marks],
  );
  const grooves = useMemo(
    () =>
      chart.sections.map((section) => {
        const groove = sectionGroove(chart, marks, section);
        return groove ? grooveChartInput(chart, marks, groove) : null;
      }),
    [chart, marks],
  );
  const barLanes = useCallback(
    (barIndex: number) =>
      drumGridLanes(marks[barIndex] ?? NO_MARKS, rows, DRUM_CHAR_WIDTH),
    [marks, rows],
  );
  const barDrawing = useMemo(
    () => drumBarDrawing(chart, marks),
    [chart, marks],
  );
  const pdfBar = useMemo(() => {
    const notation = drumNotation(chart);
    return (
      barIndex: number,
      { sectionStart, newMeter }: { sectionStart: boolean; newMeter: boolean },
    ) => {
      const signs = { clef: sectionStart, meter: newMeter };
      const bar = notation[barIndex];
      return {
        minBeatWidth: drumStaffBeatWidth(bar),
        leadUnits: drumStaffLead(signs),
        draw: (beatWidth: number) => (
          <DrumStaffBar notation={bar} beatWidth={beatWidth} {...signs} />
        ),
      };
    };
  }, [chart]);
  const lineStart = useMemo(
    (): LineStart<null> => ({
      width: DRUM_LABEL_WIDTH,
      render: () => <DrumRowLabels rows={rows} />,
    }),
    [rows],
  );

  return (
    <SongDetailFrame
      chart={chart}
      chartId={chart.id}
      settingsKey={settingsKey}
      onRemove={onRemove}
      sourceNote={`Bateria importada de ${chart.sourceFileName}`}
      stats={[
        ...songStats(chart),
        { label: 'Toques', value: String(chart.hits.length) },
      ]}
      audio={audio}
      hasPlayer={hasPlayer}
      partMutes={
        together && parts
          ? { mutes: parts.mutes, onToggle: parts.toggleMute }
          : undefined
      }
      recording={{
        state: audioState,
        saveError,
        downloadError,
        savedOnline,
        onAttach: attach,
        failed: recording.failed === true,
        fallbackNote: 'a bateria toca com as amostras do app',
        missingNote:
          'Nenhuma gravação vinculada: a bateria toca com as amostras do app. Vincule a gravação para ouvir a original.',
      }}
      cursor={cursor}
      chartHeading="Grade da bateria por seção"
      filledBars={filledBars}
      baseBeatWidth={DRUM_BEAT_WIDTH}
      barChrome={DRUM_BAR_CHROME}
      labelGap={DRUM_LABEL_GAP}
      barLanes={barLanes}
      barDrawing={barDrawing}
      sectionLayout={noSectionLayout}
      sectionPanels={(index) => {
        const groove = grooves[index];
        return groove ? (
          <div data-section-groove className="flex flex-col gap-0.5">
            <span className="text-small text-text-muted">Groove da seção</span>
            <GrooveChart groove={groove} color="var(--color-accent)" />
          </div>
        ) : null;
      }}
      renderBar={(barIndex, layout) => (
        <DrumGridBar
          beatWidth={layout.beatWidth}
          repeatOf={layout.repeatOf}
          bar={chart.bars[barIndex]}
          rows={rows}
          marks={marks[barIndex] ?? NO_MARKS}
          fill={fillBars.has(barIndex)}
          playhead={layout.print ? null : cursor.playhead(barIndex)}
          onSeek={layout.print ? null : seek}
        />
      )}
      lineStart={lineStart}
      pdfBarHeader={0}
      pdfBar={pdfBar}
      legend="Pratos = Pratos de ataque e de condução; Tons = Tons agudo e médio; Pedal = Pedal do chimbal; Outros = Outras peças. Virada: este compasso foge do groove da seção. Cada linha é uma peça, dos pratos (em cima) ao pedal do chimbal (embaixo). A linha cheia marca o tempo e a pontilhada o meio tempo. ● = tambor, ▲ = tom 1, ▼ = tom 2, x = chimbal fechado, o = chimbal aberto, ✱ = ataque, ◇ = condução, (x) = nota fantasma, > = acento."
      dock={{
        label: 'Bateria',
        showLabel: 'Mostrar legenda',
        hideLabel: 'Recolher legenda',
        title:
          activeBar >= 0
            ? `Compasso ${activeBar + 1}`
            : hasPlayer
              ? 'Toque a música ou clique num compasso'
              : 'Carregando a gravação',
        status:
          activeBar >= 0
            ? drumBarSpoken(marks[activeBar] ?? NO_MARKS, rows)
            : 'Cada linha da grade é uma peça da bateria',
        actions: null,
        panel: (
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-small text-text-muted">
            {LEGEND.map(([symbol, meaning]) => (
              <div key={symbol} className="flex items-baseline gap-1.5">
                <dt className="font-heading text-text-primary">{symbol}</dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        ),
      }}
    />
  );
}
