import { memo } from 'react';
import type { HarmonicFunction } from '@/constants/harmonicFields';
import { HARMONIC_FUNCTION_LABELS } from '@/constants/explanations';
import { FUNCTION_COLORS } from '@/constants/functionColors';

interface ChordCardProps {
  romanNumeral: string;
  chordName: string;
  harmonicFunction: HarmonicFunction;
  noteNames: string[];
  intervals: number[];
  isSelected: boolean;
  onClick: () => void;
}

const ChordCard = memo(function ChordCard({
  romanNumeral,
  chordName,
  harmonicFunction,
  noteNames,
  isSelected,
  onClick,
}: ChordCardProps) {
  const functionColor = FUNCTION_COLORS[harmonicFunction];

  return (
    <button
      onClick={onClick}
      aria-label={`${romanNumeral} - ${chordName}, ${HARMONIC_FUNCTION_LABELS[harmonicFunction]}, ${noteNames.join(', ')}`}
      aria-pressed={isSelected}
      className={`flex flex-col items-center gap-1.5 sm:gap-2 py-3 px-2.5 sm:py-4 sm:px-1 bg-bg-card border cursor-pointer min-w-20 sm:min-w-[100px] shrink-0 sm:shrink sm:flex-1 active:translate-x-px active:translate-y-px ${
        isSelected
          ? ''
          : 'border-border-default hover:border-accent hover:shadow-lift'
      }`}
      style={
        isSelected
          ? {
              borderColor: functionColor,
              boxShadow: `4px 4px 0 0 ${functionColor}`,
            }
          : undefined
      }
    >
      <span className="text-ui font-semibold leading-none text-text-secondary">
        {romanNumeral}
      </span>

      <span className="text-prose font-semibold text-text-primary">
        {chordName}
      </span>

      <span className="text-small" style={{ color: functionColor }}>
        {HARMONIC_FUNCTION_LABELS[harmonicFunction]}
      </span>

      <div className="grid grid-cols-2 gap-1">
        {noteNames.map((n, i) => (
          <span
            key={i}
            className="text-meta text-text-primary px-1 py-0.5 bg-bg-tertiary border border-border-default"
          >
            {n}
          </span>
        ))}
      </div>
    </button>
  );
});

export default ChordCard;
