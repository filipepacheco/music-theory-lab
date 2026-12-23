import { formatAppVersion, shortAppVersion } from '@/domain/appVersion';

const REPOSITORY = 'https://github.com/filipepacheco/music-theory-lab';

export default function VersionLink() {
  const { commit } = __APP_VERSION__;
  const text = shortAppVersion(__APP_VERSION__);
  if (!commit) {
    return <p className="text-micro text-text-muted">{text}</p>;
  }
  const label = `${formatAppVersion(__APP_VERSION__)}. Ver no GitHub`;
  return (
    <a
      href={`${REPOSITORY}/commit/${commit}`}
      target="_blank"
      rel="noreferrer"
      title={label}
      aria-label={label}
      className="block w-fit text-micro text-text-muted hover:text-text-primary hover:underline"
    >
      {text}
    </a>
  );
}
