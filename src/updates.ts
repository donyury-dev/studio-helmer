import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';

const repository = (import.meta as ImportMeta & { env?: { VITE_UPDATES_REPOSITORY?: string } }).env?.VITE_UPDATES_REPOSITORY;
export type Update = { version: string; url: string };
export type DownloadStatus = { status: 'missing' | 'downloading' | 'ready' | 'failed'; version?: string };

const AndroidUpdate = registerPlugin<{
  start(options: Update & { retry?: boolean }): Promise<DownloadStatus>;
  status(): Promise<DownloadStatus>;
  install(): Promise<{ permissionRequired: boolean }>;
}>('AndroidUpdate');

function parts(value: string): number[] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

function isNewer(latest: number[], current: number[]): boolean {
  for (let index = 0; index < 3; index++) {
    if (latest[index] !== current[index]) return latest[index] > current[index];
  }
  return false;
}

export function selectUpdate(currentVersion: string, release: unknown, repo: string): Update | null {
  const current = parts(currentVersion);
  if (!current) throw new Error('Não foi possível verificar a versão instalada.');
  if (!release || typeof release !== 'object') throw new Error('A versão encontrada não possui um APK válido.');
  const data = release as { tag_name?: unknown; assets?: unknown };
  const latest = typeof data.tag_name === 'string' ? parts(data.tag_name) : null;
  if (!latest || typeof data.tag_name !== 'string' || !Array.isArray(data.assets)) throw new Error('A versão encontrada não possui um APK válido.');
  const expectedUrl = `https://github.com/${repo}/releases/download/${data.tag_name}/studio-helmer.apk`;
  const asset = data.assets.find(item => item && typeof item === 'object' && item.name === 'studio-helmer.apk' && item.browser_download_url === expectedUrl);
  if (!asset) throw new Error('A versão encontrada não possui um APK válido.');
  return isNewer(latest, current) ? { version: data.tag_name, url: expectedUrl } : null;
}

export async function checkUpdate(): Promise<Update | null> {
  if (Capacitor.getPlatform() !== 'android') throw new Error('A verificação está disponível somente no aplicativo Android.');
  if (!repository || !/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repository)) throw new Error('As atualizações não estão configuradas nesta versão.');
  const current = (await App.getInfo()).version;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, { signal: controller.signal, cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) throw new Error('Não foi possível verificar atualizações. Confira sua conexão e tente novamente.');
    return selectUpdate(current, await response.json(), repository);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('A versão encontrada')) throw error;
    throw new Error('Não foi possível verificar atualizações. Confira sua conexão e tente novamente.');
  } finally {
    clearTimeout(timeout);
  }
}

export async function recoverUpdate(): Promise<{ update: Update; download: DownloadStatus } | null> {
  if (Capacitor.getPlatform() !== 'android' || !repository) return null;
  const download = await AndroidUpdate.status();
  if (!download.version || download.status === 'missing') return null;
  const url = `https://github.com/${repository}/releases/download/${download.version}/studio-helmer.apk`;
  const update = selectUpdate((await App.getInfo()).version, { tag_name: download.version, assets: [{ name: 'studio-helmer.apk', browser_download_url: url }] }, repository);
  return update ? { update, download } : null;
}

export function startUpdateDownload(update: Update, retry = false): Promise<DownloadStatus> {
  return AndroidUpdate.start({ ...update, retry });
}

export function updateDownloadStatus(): Promise<DownloadStatus> {
  return AndroidUpdate.status();
}

export function installUpdate(): Promise<{ permissionRequired: boolean }> {
  return AndroidUpdate.install();
}
