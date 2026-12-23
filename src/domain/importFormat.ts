export type ImportFormat = 'gp' | 'rocksmith' | 'midi' | 'rb3con' | 'sng';

export function importFormat(name: string): ImportFormat | null {
  const extension = /\.([^.]+)$/.exec(name)?.[1].toLowerCase();
  if (extension === 'rb3con' || extension === 'con' || /_rb3con$/i.test(name)) {
    return 'rb3con';
  }
  if (extension === 'sng') return 'sng';
  if (extension === 'gp') return 'gp';
  if (extension === 'psarc') return 'rocksmith';
  if (extension === 'mid' || extension === 'midi') return 'midi';
  return null;
}
