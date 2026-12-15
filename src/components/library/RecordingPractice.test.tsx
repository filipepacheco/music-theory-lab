// @vitest-environment happy-dom
import { afterEach, it, expect, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import RecordingPractice from './RecordingPractice';
import type { PracticeLoop } from '@/domain/practiceLoop';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function open(loop: PracticeLoop | null = null) {
  const practice = {
    rate: 0.7,
    loop,
    pass: 1,
    setLoop: vi.fn(),
    setRate: vi.fn(),
  };
  const audio = {
    practice,
    play: vi.fn(),
    seek: vi.fn(),
    pause: vi.fn(),
    currentSeconds: 1.04,
    playing: false,
    ready: true,
    duration: 13,
  };
  render(
    <RecordingPractice
      practiceKey="test"
      starts={[1, 3, 5, 7, 9.1, 11]}
      audio={audio}
    />,
  );
  return audio;
}
it('starts four bars in one tap and restores a named loop with its tempo after remount', () => {
  const audio = open();
  fireEvent.click(screen.getByRole('button', { name: 'Repetir 4 compassos' }));
  const loop = { start: 1, end: 9.1, repeats: 0 };
  expect(audio.practice.setLoop).toHaveBeenCalledWith(loop);
  expect(audio.seek).toHaveBeenCalledWith(1);
  expect(audio.play).toHaveBeenCalledOnce();
  cleanup();
  open(loop);
  fireEvent.change(screen.getByLabelText('Nome do trecho'), {
    target: { value: 'Pré-refrão' },
  });
  fireEvent.click(screen.getByText('Salvar neste navegador'));
  cleanup();
  const restored = open();
  expect(screen.getByText('Retomar último trecho')).toBeTruthy();
  fireEvent.click(screen.getByText('Pré-refrão'));
  expect(restored.practice.setLoop).toHaveBeenCalledWith(loop);
  expect(restored.practice.setRate).toHaveBeenCalledWith(0.7);
});
