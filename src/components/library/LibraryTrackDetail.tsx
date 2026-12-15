import { useEffect, useMemo, useState } from 'react';
import Button from '@/components/shared/Button';
import RecordingChart from '@/components/library/RecordingChart';
import {
  createLibraryAnnotation,
  type LibraryAnnotationDocument,
  type LibraryAnnotationEditResult,
} from '@/domain/libraryAnnotation';
import {
  useLibraryAudioSource,
  type AudioAttachmentStatus,
} from '@/hooks/useLibraryAudioSource';
import { savedLibrary } from '@/services/savedLibrary';
import {
  buildChordChartBars,
  fetchTrackAnalyses,
  formatDuration,
  groupBarsBySection,
  sectionBoundaryBars,
  sectionIndexAtSeconds,
  type BeatAnalysisJson,
  type ChordAnalysisJson,
  type ChordChartBar,
  type KeyAnalysisJson,
  type LibraryIndexEntry,
  type SectionAnalysisJson,
} from './libraryData';
import LibraryPlayer from './LibraryPlayer';
import LibraryRejectedBoundaryReview from '@/components/library/LibraryRejectedBoundaryReview';
import LibrarySectionEditor from '@/components/library/LibrarySectionEditor';
import LibrarySectionStatus from '@/components/library/LibrarySectionStatus';
import {
  rejectedBoundarySuggestions,
  type RejectedBoundarySuggestion,
} from '@/domain/rejectedBoundarySuggestions';
import { useLibraryAudio } from './useLibraryAudio';

interface Props {
  track: LibraryIndexEntry;
}

interface DetailData {
  chord: ChordAnalysisJson;
  beat: BeatAnalysisJson;
  key: KeyAnalysisJson;
  section: SectionAnalysisJson | null;
}

const NO_SECTIONS: never[] = [];

export default function LibraryTrackDetail({ track }: Props) {
  const [data, setData] = useState<DetailData | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [annotation, setAnnotation] =
    useState<LibraryAnnotationDocument | null>(null);
  const [annotationError, setAnnotationError] = useState<string | null>(null);
  const [showRejectedSuggestions, setShowRejectedSuggestions] = useState(false);
  const { audioSource, attachmentStatus, attachAudio } =
    useLibraryAudioSource(track);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError(false);
    setShowRejectedSuggestions(false);
    fetchTrackAnalyses(track, controller.signal)
      .then((analysis) => {
        if (!controller.signal.aborted) setData(analysis);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [track, attempt]);

  const audioUrl = audioSource.status === 'ready' ? audioSource.url : null;

  const audio = useLibraryAudio(audioUrl ?? null, track.title);

  const bars = useMemo(() => {
    if (!data) return [];
    return buildChordChartBars(
      data.chord,
      data.beat,
      track.duration_seconds,
      data.key,
    );
  }, [data, track.duration_seconds]);

  const sections = data?.section?.sections ?? NO_SECTIONS;

  const editableSections = useMemo(
    () => annotationSections(annotation, bars),
    [annotation, bars],
  );

  const sectionGroups = useMemo(
    () => groupBarsBySection(bars, editableSections),
    [bars, editableSections],
  );

  const rejectedSuggestions = useMemo(
    () =>
      rejectedBoundarySuggestions(
        data?.section?.stage_kind === 'section.mcfee_ellis_laplacian'
          ? data.section
          : null,
        bars,
        data?.beat.beats.map((beat) => beat.time_seconds) ?? [],
      ),
    [bars, data?.beat.beats, data?.section],
  );

  const starts = useMemo(() => bars.map((b) => b.startSeconds), [bars]);
  const beats = useMemo(
    () => data?.beat.beats.map((b) => b.time_seconds),
    [data],
  );

  const activeSectionIndex = useMemo(
    () =>
      audio.playing
        ? sectionIndexAtSeconds(editableSections, audio.currentSeconds)
        : -1,
    [audio.playing, audio.currentSeconds, editableSections],
  );

  useEffect(() => {
    if (!data || bars.length === 0) return;
    let cancelled = false;
    setAnnotation(null);
    setAnnotationError(null);
    const loadAnnotation = async () => {
      try {
        await savedLibrary.synchronize();
        const saved = await savedLibrary.libraryAnnotations.get(
          track.source_sha256,
          bars.length,
        );
        if (cancelled) return;
        const initial =
          saved ??
          createLibraryAnnotation(
            track.source_sha256,
            bars.length,
            sectionBoundaryBars(bars, sections),
          );
        setAnnotation(initial);
        if (!saved) await savedLibrary.libraryAnnotations.save(initial);
      } catch {
        if (!cancelled) {
          setAnnotationError('Falha ao carregar as seções salvas desta faixa.');
        }
      }
    };
    void loadAnnotation();
    window.addEventListener('focus', loadAnnotation);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', loadAnnotation);
    };
  }, [bars, data, sections, track.source_sha256]);

  const editAnnotation = (result: LibraryAnnotationEditResult) => {
    if (result.error) {
      setAnnotationError(result.error);
      return;
    }
    setAnnotation(result.document);
    setAnnotationError(null);
    savedLibrary.libraryAnnotations.save(result.document).catch(() => {
      setAnnotationError('Falha ao salvar esta edição localmente.');
    });
  };

  const adoptSuggestion = async (suggestion: RejectedBoundarySuggestion) => {
    if (!annotation) return;
    const result = await savedLibrary.libraryAnnotations.adoptRejectedBoundary(
      annotation,
      suggestion,
    );
    if (result.error) {
      setAnnotationError(result.error);
      return;
    }
    setAnnotation(result.document);
    setAnnotationError(null);
    setShowRejectedSuggestions(false);
  };

  return (
    <section
      className={`flex min-w-0 flex-col gap-4 ${audio.ready ? 'pb-20' : ''}`}
    >
      <header>
        <h3 className="font-heading text-base text-text-primary">
          {track.title}
        </h3>
        <p className="text-sm text-text-secondary">{track.artist}</p>
      </header>

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat
          label="Tom"
          value={`${track.detected_key.tonic_name} ${
            track.detected_key.mode === 'minor' ? 'menor' : 'maior'
          }`}
        />
        <Stat
          label="Andamento"
          value={`${Math.round(track.detected_tempo_bpm)} bpm`}
        />
        <Stat label="Duração" value={formatDuration(track.duration_seconds)} />
        <Stat label="Compassos" value={String(track.downbeat_count)} />
      </dl>

      {audioUrl && (
        <LibraryPlayer
          floating
          key={track.source_sha256}
          practiceKey={track.source_sha256}
          starts={starts}
          beats={beats}
          bpm={track.detected_tempo_bpm}
          audio={audio}
          title={track.title}
        />
      )}

      <LocalAudioAttachment
        fileName={
          audioSource.status === 'ready' ? audioSource.localFileName : null
        }
        status={attachmentStatus}
        onSelect={attachAudio}
      />

      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          <p className="text-meta text-danger">
            Não foi possível carregar a cifra. Verifique sua conexão e tente de
            novo.
          </p>
          <Button className="min-h-11" onClick={() => setAttempt((n) => n + 1)}>
            Recarregar cifra
          </Button>
        </div>
      )}

      {!data && !error && (
        <p className="text-sm text-text-muted">Carregando cifra…</p>
      )}

      {data && (
        <div className="flex flex-col gap-5">
          <RecordingChart
            bars={bars}
            groups={sectionGroups}
            starts={starts}
            segments={data.chord.segments}
            audio={audio}
          />

          {annotation && (
            <div className="flex flex-col gap-2">
              <h4 className="font-heading text-sm text-text-secondary">
                Seções da faixa
              </h4>
              <LibrarySectionStatus analysis={data.section} />
              {rejectedSuggestions.length > 0 ? (
                <LibraryRejectedBoundaryReview
                  document={annotation}
                  bars={bars}
                  activeSectionIndex={activeSectionIndex}
                  suggestions={rejectedSuggestions}
                  visible={showRejectedSuggestions}
                  onVisibleChange={setShowRejectedSuggestions}
                  onEdit={editAnnotation}
                  onAdopt={adoptSuggestion}
                />
              ) : (
                <LibrarySectionEditor
                  document={annotation}
                  bars={bars}
                  activeSectionIndex={activeSectionIndex}
                  onEdit={editAnnotation}
                />
              )}
              <p className="text-small text-text-muted">
                Renomeie no cabeçalho, clique em um compasso para dividir ou use
                a fronteira para mover um compasso e unir seções. A ordem
                original da gravação não muda.
              </p>
              {annotationError && (
                <p className="text-small text-danger">{annotationError}</p>
              )}
            </div>
          )}

          {annotationError && !annotation && (
            <p className="text-small text-danger">{annotationError}</p>
          )}
        </div>
      )}
    </section>
  );
}

function LocalAudioAttachment({
  fileName,
  status,
  onSelect,
}: {
  fileName: string | null;
  status: AudioAttachmentStatus;
  onSelect: (file: File) => Promise<void>;
}) {
  const inputId = 'library-local-audio';
  const message = {
    idle: null,
    checking: 'Verificando o arquivo pelo SHA-256…',
    attached: 'Áudio local vinculado com sucesso.',
    mismatch:
      'Este arquivo não corresponde à análise. Escolha a gravação original desta faixa.',
    unreadable:
      'Não foi possível ler este arquivo. Confira o arquivo e tente novamente.',
    'storage-error':
      'Não foi possível salvar o áudio neste navegador. Verifique o espaço disponível e tente novamente.',
  }[status];
  const isError =
    status === 'mismatch' ||
    status === 'unreadable' ||
    status === 'storage-error';

  return (
    <div className="border border-border-default bg-bg-card px-3 py-2 flex flex-col items-start gap-2">
      <div>
        <p className="text-xs text-text-secondary">
          {fileName
            ? `Áudio local: ${fileName}`
            : 'Nenhum arquivo local vinculado a esta análise.'}
        </p>
        <p className="text-small text-text-muted">
          O arquivo permanece somente neste navegador e não é enviado para a
          nuvem.
        </p>
      </div>
      <label
        htmlFor={inputId}
        className="relative inline-flex items-center min-h-11 font-heading text-xs px-3 py-1.5 bg-bg-tertiary text-text-primary hover:bg-accent hover:text-on-accent cursor-pointer focus-within:outline"
      >
        {fileName ? 'Trocar arquivo local' : 'Vincular áudio original'}
        <input
          id={inputId}
          type="file"
          accept="audio/*"
          disabled={status === 'checking'}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void onSelect(file);
          }}
        />
      </label>
      {message && (
        <p
          role={isError ? 'alert' : 'status'}
          className={`text-small ${
            isError ? 'text-danger' : 'text-text-muted'
          }`}
        >
          {message}
        </p>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-bg-card border border-border-default px-3 py-2">
      <dt className="lh-label">{label}</dt>
      <dd className="font-heading text-sm text-text-primary mt-0.5">{value}</dd>
    </div>
  );
}

function annotationSections(
  annotation: LibraryAnnotationDocument | null,
  bars: ChordChartBar[],
): SectionAnalysisJson['sections'] {
  if (!annotation) return [];
  return annotation.sections.map((section) => ({
    start_seconds: bars[section.startBar]?.startSeconds ?? 0,
    end_seconds:
      bars[section.endBar - 1]?.endSeconds ??
      bars[bars.length - 1]?.endSeconds ??
      0,
    label: section.name,
  }));
}
