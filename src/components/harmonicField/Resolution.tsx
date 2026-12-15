import { useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { useSynth } from '@/hooks/useSynth';
import Button from '@/components/shared/Button';
import { approachRoot } from '@/domain/voiceLeading';

export default function Resolution() {
  const field = useAppStore((s) => s.harmonicField);
  const selected = useAppStore((s) => s.selectedChordIndex);
  const playing = useAppStore((s) => s.playingProgression);
  const select = useAppStore((s) => s.selectChord);
  const { playChord, playNote } = useSynth();
  const [open, setOpen] = useState(false);
  const [previous, setPrevious] = useState(4);
  const index = selected === null ? 4 : selected === 0 ? previous : selected;
  const from = field[index];
  const home = field[0];
  const line = approachRoot(from, home);
  if (!line || playing) return null;
  const { start, target, targetName, targetOctave } = line;
  const steps = Math.abs(start.distance);
  return (
    <div className="border-t border-border-default pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-ui">
          Cante a resolução ·{' '}
          <strong>
            {from.chordName} → {home.chordName}
          </strong>
        </span>
        <Button aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Fechar treino' : 'Praticar'}
        </Button>
      </div>
      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-ui text-text-secondary" aria-live="polite">
            Ouça {start.name} e cante até {targetName}.{' '}
            {start.distance > 0 ? 'Suba' : 'Desça'} {steps}{' '}
            {steps === 1 ? 'semitom' : 'semitons'}. Confira a nota e depois ouça
            a troca dos acordes.
          </p>
          <div className="flex gap-2 flex-wrap">
            <Button onClick={() => playNote(start.note, 3, '4n')}>
              Ouvir {start.name}
            </Button>
            <Button onClick={() => playNote(target, targetOctave, '4n')}>
              Conferir {targetName}
            </Button>
            <Button
              onClick={() => {
                select(index);
                playChord(from.notes);
              }}
            >
              {from.chordName}
            </Button>
            <Button
              onClick={() => {
                setPrevious(index);
                select(0);
                playChord(home.notes);
              }}
            >
              {home.chordName}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
