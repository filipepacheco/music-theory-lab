import RecordingPractice, { type PracticeGrid } from './RecordingPractice';
import { usePlaybackShortcut } from '@/hooks/usePlaybackShortcut';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { playbackSession } from '@/services/playbackSession';
import Button from '@/components/shared/Button';
import { formatDuration } from './libraryData';
import type { LibraryAudio } from './useLibraryAudio';

interface Props extends PracticeGrid {
  audio: LibraryAudio;
  title?: string;
  floating?: boolean;
}

export default function LibraryPlayer({
  audio,
  title = 'Biblioteca',
  floating = false,
  ...grid
}: Props) {
  const transport = useRef<HTMLDivElement>(null);
  const [above, setAbove] = useState(false);
  useEffect(() => {
    if (
      !floating ||
      !transport.current ||
      typeof IntersectionObserver === 'undefined'
    )
      return;
    const observer = new IntersectionObserver(([entry]) => {
      setAbove(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(transport.current);
    return () => observer.disconnect();
  }, [floating]);
  const disabled = !audio.ready;
  const handleSeek = (event: ChangeEvent<HTMLInputElement>) => {
    audio.seek(Number(event.target.value));
  };
  const togglePlay = () => {
    if (audio.playing) audio.pause();
    else void audio.play();
  };

  usePlaybackShortcut(togglePlay, !disabled);
  const current = useRef(audio);
  current.current = audio;
  const id = useRef(Symbol('library-player'));
  useEffect(() => {
    if (audio.playing) playbackSession.start(id.current);
    else playbackSession.stop(id.current);
    const player = id.current;
    return () => playbackSession.stop(player);
  }, [audio.playing]);
  useEffect(() => {
    if (!audio.ready) return;
    return playbackSession.openLibrary({
      title,
      play: () => current.current.play(),
      pause: () => current.current.pause(),
    });
  }, [audio.ready, title]);

  return (
    <div className="border border-border-default bg-bg-card px-3 py-2 flex flex-col gap-3">
      {floating && above && audio.ready && (
        <div
          role="region"
          aria-label="Reprodução da gravação"
          className="recording-dock fixed inset-x-0 z-20 flex items-center justify-center gap-2 border-t border-border-strong bg-bg-secondary px-2 py-2"
        >
          <Button variant="primary" onClick={togglePlay}>
            {audio.playing ? 'Pausar' : 'Tocar'}
          </Button>
          <span className="text-meta tabular-nums">
            {formatDuration(audio.currentSeconds)} ·{' '}
            {Math.round((audio.practice?.rate ?? 1) * 100)}%
          </span>
          <Button
            onClick={() => {
              transport.current?.scrollIntoView({ block: 'center' });
              transport.current
                ?.querySelector('button')
                ?.focus({ preventScroll: true });
            }}
          >
            Controles
          </Button>
        </div>
      )}
      <div ref={transport} className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          onClick={togglePlay}
          disabled={disabled}
          aria-label={audio.playing ? 'Pausar' : 'Tocar'}
          className="w-24 justify-center"
        >
          {audio.playing ? 'Pausar' : 'Tocar'}
        </Button>
        <input
          type="range"
          min={0}
          max={audio.duration || 0}
          step={0.01}
          value={audio.currentSeconds}
          onChange={handleSeek}
          disabled={disabled}
          aria-label="Posição da faixa"
          className="min-w-24 flex-1 h-11 accent-text-primary"
        />
        <span className="text-small text-text-muted font-heading tabular-nums whitespace-nowrap">
          {formatDuration(audio.currentSeconds)} /{' '}
          {formatDuration(audio.duration)}
        </span>
      </div>
      {audio.error && (
        <p role="alert" className="text-danger text-sm">
          {audio.error}
        </p>
      )}
      {audio.practice && audio.ready && audio.duration > 0 && (
        <RecordingPractice key={grid.practiceKey} audio={audio} {...grid} />
      )}
    </div>
  );
}
