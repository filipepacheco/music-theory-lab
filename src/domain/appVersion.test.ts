import { expect, it } from 'vitest';
import { formatAppVersion, shortAppVersion } from '@/domain/appVersion';

const version = {
  commit: 'e2986f82e81ca44853011e45835795ce75e2aa82',
  committedAt: '2026-12-23T19:06:00Z',
  preview: false,
};

it('shows the short commit and its date', () => {
  expect(formatAppVersion(version, 'America/Sao_Paulo')).toBe(
    'Versão e2986f8 · 23/12/2026, 16:06',
  );
});

it('shortens the version for the header', () => {
  expect(shortAppVersion(version, 'America/Sao_Paulo')).toBe('e2986f8 · 23/12');
});

it('marks a preview, and a build with no git data', () => {
  expect(formatAppVersion({ ...version, preview: true }, 'UTC')).toMatch(
    / · prévia$/,
  );
  expect(
    formatAppVersion({ commit: '', committedAt: '', preview: false }),
  ).toBe('Versão local');
});
