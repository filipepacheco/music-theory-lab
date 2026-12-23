export interface AppVersion {
  /** Full commit hash, or empty when the build had no git data. */
  commit: string;
  committedAt: string;
  preview: boolean;
}

export function formatAppVersion(
  { commit, committedAt, preview }: AppVersion,
  timeZone?: string,
): string {
  const date = new Date(committedAt);
  return [
    commit ? `Versão ${commit.slice(0, 7)}` : 'Versão local',
    Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleString('pt-BR', {
          dateStyle: 'short',
          timeStyle: 'short',
          timeZone,
        }),
    preview ? 'prévia' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
