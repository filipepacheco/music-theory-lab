import { getPreferredRootName, ascendVoicing } from '@/utils/noteHelpers';
import QuizOptions from './QuizOptions';
import type { QuizQuestion } from '@/utils/quizGenerator';
import Button from '@/components/shared/Button';
import Callout from '@/components/shared/Callout';

function describeNotes(question: QuizQuestion, notes: number[]) {
  return ascendVoicing(notes, question.octave)
    .map(({ note, octave }) => getPreferredRootName(note) + octave)
    .join(question.sequential ? ' → ' : ' + ');
}

interface QuizCardProps {
  question: QuizQuestion;
  prompt: string;
  selectedAnswer: string | null;
  isCorrect: boolean | null;
  showingResult: boolean;
  tip: string | null;
  onAnswer: (option: string) => void;
  onNext: () => void;
  onReplay: () => void;
  onCompare: (option: string) => void;
  onFirstNote: () => void;
}

export default function QuizCard({
  question,
  prompt,
  selectedAnswer,
  isCorrect,
  showingResult,
  tip,
  onAnswer,
  onNext,
  onReplay,
  onCompare,
  onFirstNote,
}: QuizCardProps) {
  const chosenNotes = selectedAnswer && question.optionNotes?.[selectedAnswer];
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <p className="text-sm text-text-secondary">{prompt}</p>
        <div className="flex flex-wrap gap-2">
          {question.sequential && (
            <Button onClick={onFirstNote} className="min-h-11">
              Só a primeira nota
            </Button>
          )}
          <Button onClick={onReplay} className="min-h-11">
            Ouvir novamente
          </Button>
        </div>
      </div>

      <p className="text-ui text-text-secondary">
        {showingResult
          ? 'Toque nas opções para comparar os sons. A pontuação não muda.'
          : question.sequential
            ? 'Ouça só a primeira nota e cante a segunda de memória. Confira antes de responder.'
            : 'Cante a nota mais grave antes de escolher.'}
      </p>
      <QuizOptions
        options={question.options}
        selectedAnswer={selectedAnswer}
        correctAnswer={question.correctAnswer}
        showingResult={showingResult}
        onSelect={showingResult ? onCompare : onAnswer}
      />

      <div role="status" aria-atomic="true">
        {showingResult && (
          <div className="space-y-3">
            <Callout
              tone={isCorrect ? 'success' : 'danger'}
              title={
                isCorrect ? 'Correto!' : 'Compare sua escolha com a resposta.'
              }
              className="my-0"
            >
              {!isCorrect && chosenNotes && (
                <p>
                  Sua escolha · {selectedAnswer} ·{' '}
                  {describeNotes(question, chosenNotes)}
                </p>
              )}
              <p>
                Resposta · {question.correctAnswer} ·{' '}
                {describeNotes(question, question.notes)}
              </p>
              {tip && <p className="text-text-muted">{tip}</p>}
            </Callout>

            <Button variant="primary" onClick={onNext}>
              Próxima pergunta
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
