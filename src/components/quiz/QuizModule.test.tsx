// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import QuizModule from '@/components/quiz/QuizModule';

const synth = vi.hoisted(() => ({ playNote: vi.fn(), playChord: vi.fn() }));
vi.mock('@/hooks/useSynth', () => ({ useSynth: () => synth }));

afterEach(cleanup);

it('turns choices into listening controls only after committing an answer', () => {
  render(<QuizModule />);
  const click = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }));
  click('Tipo de Acorde');
  click('Começar');
  const options = within(
    screen.getByRole('group', { name: 'Opções de resposta' }),
  );
  expect(screen.getByRole('status').textContent).toBe('');
  expect(synth.playChord).toHaveBeenCalledTimes(1);
  fireEvent.click(options.getAllByRole('button')[0]);
  expect(screen.getByRole('status').textContent).toContain('Resposta');
  const feedback = screen.getByRole('status').textContent;
  const examples = options.getAllByRole('button', { name: /^Ouvir / });
  expect(examples).toHaveLength(4);
  for (const example of examples) fireEvent.click(example);
  expect(synth.playChord).toHaveBeenCalledTimes(5);
  expect(screen.getByRole('status').textContent).toBe(feedback);
  click('Próxima pergunta');
  expect(screen.getByRole('status').textContent).toBe('');
});
