import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { createProfile, hasProfile, persist, restore, unlock } from '../src/storage';

Object.assign(globalThis, { window: globalThis });

test('protege a agenda, valida senha e restaura uma cópia criptografada', async () => {
  assert.equal(await hasProfile(), false);
  const first = await createProfile('Profissional de teste', 'senha-teste-123');
  assert.equal(await hasProfile(), true);
  const next = await persist(first, { ...first.data, procedures: [{ id: 'service', name: 'Tratamento privado', price: 12345, active: true }] });
  const raw = await Filesystem.readFile({ path: 'agenda-0.json', directory: Directory.Data, encoding: Encoding.UTF8 });
  assert.equal(typeof raw.data, 'string');
  assert.ok(!String(raw.data).includes('Tratamento privado'));
  assert.ok(!String(raw.data).includes('Profissional de teste'));
  await assert.rejects(() => unlock('senha-incorreta'));
  assert.equal((await unlock('senha-teste-123')).data.procedures[0].price, 12345);
  const backup = JSON.stringify(next.envelope);
  await assert.rejects(() => restore(backup, 'senha-teste-123'));
  await Filesystem.deleteFile({ path: 'agenda-0.json', directory: Directory.Data });
  await Filesystem.deleteFile({ path: 'agenda-1.json', directory: Directory.Data });
  await assert.rejects(() => restore(backup, 'senha-incorreta'));
  assert.equal(await hasProfile(), false);
  const restored = await restore(backup, 'senha-teste-123');
  assert.equal(restored.data.name, 'Profissional de teste');
  assert.equal(restored.data.procedures[0].name, 'Tratamento privado');
  await Filesystem.deleteFile({ path: 'agenda-0.json', directory: Directory.Data });
  const second = await createProfile('Outra profissional', 'outra-senha-456');
  assert.deepEqual(second.data.procedures, []);
  await assert.rejects(() => unlock('senha-teste-123'));
  assert.equal((await unlock('outra-senha-456')).data.name, 'Outra profissional');
});
