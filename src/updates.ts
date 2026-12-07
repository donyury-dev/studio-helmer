import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

const repository = (import.meta as ImportMeta & { env: { VITE_UPDATES_REPOSITORY?: string } }).env.VITE_UPDATES_REPOSITORY;
type Update = { version: string; url: string };

function parts(value: string): number[] | null {
  const match = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(value);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3] || 0)] : null;
}

export async function checkUpdate(): Promise<Update | null> {
  if (!Capacitor.isNativePlatform()) throw new Error('A verificação está disponível somente no aplicativo Android.');
  if (!repository || !/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repository)) throw new Error('As atualizações serão configuradas quando o aplicativo for publicado.');
  const current = parts((await App.getInfo()).version);
  if (!current) throw new Error('Não foi possível verificar a versão instalada.');
  const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, { signal: AbortSignal.timeout(10000), headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) throw new Error('Não foi possível verificar atualizações. Confira sua conexão e tente novamente.');
  const release = await response.json() as { tag_name?: unknown; html_url?: unknown; assets?: { name?: unknown }[] };
  const latest = typeof release.tag_name === 'string' ? parts(release.tag_name) : null;
  if (!latest || typeof release.html_url !== 'string' || !release.html_url.startsWith(`https://github.com/${repository}/releases/`) || !Array.isArray(release.assets) || !release.assets.some(asset => typeof asset.name === 'string' && asset.name.endsWith('.apk'))) throw new Error('A versão encontrada não possui um APK válido.');
  for (let index = 0; index < 3; index++) {
    if (latest[index] > current[index]) return { version: release.tag_name as string, url: release.html_url };
    if (latest[index] < current[index]) return null;
  }
  return null;
}

export async function openUpdate(update: Update): Promise<void> {
  await Browser.open({ url: update.url });
}
