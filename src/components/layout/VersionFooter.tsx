import { formatAppVersion } from '@/domain/appVersion';

const REPOSITORY = 'https://github.com/filipepacheco/music-theory-lab';

export default function VersionFooter() {
  const text = formatAppVersion(__APP_VERSION__);
  return (
    <footer className="px-4 sm:px-6 lg:px-8 pb-4 text-small text-text-muted">
      {__APP_VERSION__.commit ? (
        <a
          href={`${REPOSITORY}/commit/${__APP_VERSION__.commit}`}
          target="_blank"
          rel="noreferrer"
          title="Ver esta versão no GitHub"
          className="hover:text-text-primary hover:underline"
        >
          {text}
        </a>
      ) : (
        text
      )}
    </footer>
  );
}
