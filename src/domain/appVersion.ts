export interface AppVersion {
  /** Full commit hash, or empty when the build had no git data. */
  commit: string;
  committedAt: string;
  preview: boolean;
}

/** The commit and the day, for a place with little room. */
export function shortAppVersion(
  { commit, committedAt, preview }: AppVersion,
  timeZone?: string,
): string {
  const date = new Date(committedAt);
  return [
    commit ? commit.slice(0, 7) : 'versão local',
    Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleDateString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          timeZone,
        }),
    preview ? 'prévia' : '',
  ]
    .filter(Boolean)
    .join(' · ');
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
