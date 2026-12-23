import { execFileSync } from 'node:child_process';
import type { AppVersion } from '../src/domain/appVersion';

function git(...args: string[]): string {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

/**
 * The commit of this build. It holds no build time: two builds of one commit
 * must stay equal, or the offline worker downloads the whole app again.
 */
export function buildVersion(env: NodeJS.ProcessEnv = process.env): AppVersion {
  return {
    commit: env.VERCEL_GIT_COMMIT_SHA || git('rev-parse', 'HEAD'),
    committedAt: git('log', '-1', '--format=%cI'),
    preview: env.VERCEL_ENV === 'preview',
  };
}
