interface QuizOptionsProps {
  options: string[];
  selectedAnswer: string | null;
  correctAnswer: string;
  showingResult: boolean;
  onSelect: (option: string) => void;
}

export default function QuizOptions({
  options,
  selectedAnswer,
  correctAnswer,
  showingResult,
  onSelect,
}: QuizOptionsProps) {
  return (
    <div
      className="grid grid-cols-1 sm:grid-cols-2 gap-2"
      role="group"
      aria-label="Opções de resposta"
    >
      {options.map((option) => {
        const isRight = showingResult && option === correctAnswer;
        const isWrong = showingResult && option === selectedAnswer && !isRight;

        let style =
          'border-border-default bg-bg-card hover:border-border-strong hover:bg-bg-tertiary';
        let mark = showingResult ? '▶' : '( )';
        if (isRight) {
          style = 'border-success text-success';
          mark = '(\u2713)';
        } else if (isWrong) {
          style = 'border-danger text-danger';
          mark = '(x)';
        } else if (showingResult) {
          style = 'border-border-default hover:bg-bg-tertiary';
        }

        return (
          <button
            key={option}
            onClick={() => onSelect(option)}
            aria-label={
              showingResult
                ? `Ouvir ${option}${isRight ? ', resposta correta' : isWrong ? ', sua escolha' : ''}`
                : option
            }
            className={`flex items-center gap-2 px-3 min-h-11 py-3 border text-left text-ui cursor-pointer ${style}`}
          >
            <span
              aria-hidden="true"
              className={isRight || isWrong ? '' : 'text-text-muted'}
            >
              {mark}
            </span>
            {option}
          </button>
        );
      })}
    </div>
  );
}
