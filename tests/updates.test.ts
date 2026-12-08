import test from 'node:test';
import assert from 'node:assert/strict';
import { selectUpdate } from '../src/updates';

const repo = 'donyury-dev/studio-helmer';
const release = (version: string, url = `https://github.com/${repo}/releases/download/${version}/studio-helmer.apk`) => ({ tag_name: version, assets: [{ name: 'studio-helmer.apk', browser_download_url: url }] });

test('identifica somente versões mais recentes e retorna o APK oficial', () => {
  assert.deepEqual(selectUpdate('1.0.3', release('v1.0.4'), repo), { version: 'v1.0.4', url: `https://github.com/${repo}/releases/download/v1.0.4/studio-helmer.apk` });
  assert.equal(selectUpdate('1.0.3', release('v1.0.3'), repo), null);
  assert.equal(selectUpdate('1.1.0', release('v1.0.9'), repo), null);
  assert.ok(selectUpdate('1.9.9', release('v2.0.0'), repo));
});

test('recusa versões e links inválidos ou de outros sites', () => {
  assert.throws(() => selectUpdate('1.0.3', release('v1.0.4', 'https://example.com/studio-helmer.apk'), repo));
  assert.throws(() => selectUpdate('1.0.3', { tag_name: 'v1.0.4', assets: [{ name: 'outro.apk', browser_download_url: 'https://example.com/outro.apk' }] }, repo));
  assert.throws(() => selectUpdate('1.0.3', release('v1.0.4-beta'), repo));
  assert.throws(() => selectUpdate('versão inválida', release('v1.0.4'), repo));
});
