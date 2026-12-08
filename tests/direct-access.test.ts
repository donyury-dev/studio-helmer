import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { createBackup, createProfile, migrateToDirect, openDirect, persist, restoreDirect, unlock } from '../src/storage';

Object.assign(globalThis, { window: globalThis });

test('migra agendas antigas e abre diretamente sem perder dados', async () => {
  const original = await createProfile('Profissional de teste', 'senha-antiga-123');
  const updated = await persist(original, { ...original.data, procedures: [{ id: 'service', name: 'Tratamento privado', price: 12345, active: true }] });
  const legacyBackup = JSON.stringify(updated.envelope);
  assert.equal(await openDirect(), null);
  await assert.rejects(() => migrateToDirect('senha-incorreta'));
  assert.equal((await unlock('senha-antiga-123')).data.procedures[0].price, 12345);
  const migrated = await migrateToDirect('senha-antiga-123');
  assert.equal(migrated.data.procedures[0].name, 'Tratamento privado');
  assert.equal((await openDirect())?.data.procedures[0].price, 12345);
  const changed = await persist(migrated, { ...migrated.data, procedures: [] });
  await assert.rejects(() => restoreDirect(legacyBackup, 'senha-incorreta', changed));
  assert.deepEqual((await openDirect())?.data.procedures, []);
  const restored = await restoreDirect(legacyBackup, 'senha-antiga-123', changed);
  assert.equal(restored.data.procedures[0].name, 'Tratamento privado');
  assert.equal((await openDirect())?.data.procedures[0].price, 12345);
  const backup = await createBackup(restored, 'senha-copia-123');
  assert.ok(!backup.includes('Tratamento privado'));
  await assert.rejects(() => restoreDirect(backup, 'senha-incorreta', restored));
  assert.equal((await restoreDirect(backup, 'senha-copia-123', restored)).data.name, 'Profissional de teste');
  await Filesystem.deleteFile({ path: 'agenda-0.json', directory: Directory.Data });
  await Filesystem.deleteFile({ path: 'agenda-1.json', directory: Directory.Data });
  const fresh = await openDirect();
  assert.equal(fresh?.data.name, 'Profissional');
  assert.deepEqual((await openDirect())?.data.procedures, []);
});
