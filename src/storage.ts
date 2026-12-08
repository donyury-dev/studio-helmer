import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Capacitor } from '@capacitor/core';

export type PaymentMethod = 'Dinheiro' | 'Cartão' | 'Pix';
export type Procedure = { id: string; name: string; price: number; active: boolean };
export type Appointment = { id: string; date: string; time: string; client: string; contact: string; procedureId: string; procedureName: string; value: number; notes: string; cancelled: boolean };
export type Payment = { id: string; appointmentId: string; date: string; method: PaymentMethod; value: number; notes: string };
export type Expense = { id: string; date: string; method: PaymentMethod; value: number; notes: string };
export type StudioData = { version: 1; name: string; procedures: Procedure[]; appointments: Appointment[]; payments: Payment[]; expenses: Expense[]; dailyNotes: Record<string, string> };
type Envelope = { format: 'studio-helmer'; version: 1; revision: number; salt: string; iv: string; ciphertext: string };
export type Unlocked = { data: StudioData; key: CryptoKey; envelope: Envelope };

const paths = ['agenda-0.json', 'agenda-1.json'];
const deviceKeyPath = 'agenda-device-key';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const bytesToBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
const base64ToBytes = (value: string) => Uint8Array.from(atob(value), character => character.charCodeAt(0));

function parseEnvelope(text: string): Envelope {
  const envelope = JSON.parse(text) as Envelope;
  if (envelope.format !== 'studio-helmer' || envelope.version !== 1 || !Number.isSafeInteger(envelope.revision) || envelope.revision < 1 || typeof envelope.salt !== 'string' || typeof envelope.iv !== 'string' || typeof envelope.ciphertext !== 'string' || base64ToBytes(envelope.salt).length !== 16 || base64ToBytes(envelope.iv).length !== 12 || base64ToBytes(envelope.ciphertext).length < 16) throw new Error('Cópia inválida ou incompatível.');
  return envelope;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function decrypt(envelope: Envelope, password: string): Promise<Unlocked> {
  const key = await derive(password, base64ToBytes(envelope.salt));
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(envelope.iv) }, key, base64ToBytes(envelope.ciphertext));
  const data = JSON.parse(decoder.decode(plaintext)) as StudioData;
  if (data.version !== 1 || typeof data.name !== 'string' || !Array.isArray(data.procedures) || !Array.isArray(data.appointments) || !Array.isArray(data.payments) || !Array.isArray(data.expenses) || !data.dailyNotes || typeof data.dailyNotes !== 'object') throw new Error('Dados incompatíveis.');
  return { data, key, envelope };
}

async function encrypt(data: StudioData, key: CryptoKey, salt: string, revision: number): Promise<Envelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(data)));
  return { format: 'studio-helmer', version: 1, revision, salt, iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ciphertext)) };
}

async function readSlots(): Promise<Envelope[]> {
  const results = await Promise.all(paths.map(async path => {
    try {
      const result = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 });
      if (typeof result.data !== 'string') throw new Error('Formato de arquivo inesperado.');
      return parseEnvelope(result.data);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/not exist|does not exist|no such file|not found/i.test(message)) return null;
      throw new Error('Não foi possível ler seus dados com segurança. Não desinstale o aplicativo.');
    }
  }));
  return results.filter((value): value is Envelope => value !== null).sort((left, right) => right.revision - left.revision);
}

async function write(envelope: Envelope): Promise<void> {
  await Filesystem.writeFile({ path: paths[envelope.revision % 2], directory: Directory.Data, data: JSON.stringify(envelope), encoding: Encoding.UTF8 });
}

export async function hasProfile(): Promise<boolean> { return (await readSlots()).length > 0; }
export async function createProfile(name: string, password: string): Promise<Unlocked> {
  if (await hasProfile()) throw new Error('Já existe uma agenda neste aparelho.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await derive(password, salt);
  const data: StudioData = { version: 1, name: name.trim(), procedures: [], appointments: [], payments: [], expenses: [], dailyNotes: {} };
  const envelope = await encrypt(data, key, bytesToBase64(salt), 1);
  await write(envelope);
  return { data, key, envelope };
}
export async function unlock(password: string): Promise<Unlocked> {
  const envelopes = await readSlots();
  if (!envelopes.length) throw new Error('Agenda não encontrada.');
  try { return await decrypt(envelopes[0], password); } catch { throw new Error('Senha incorreta ou dados inválidos.'); }
}
export async function persist(session: Unlocked, data: StudioData): Promise<Unlocked> {
  const envelope = await encrypt(data, session.key, session.envelope.salt, session.envelope.revision + 1);
  await write(envelope);
  return { data, key: session.key, envelope };
}
export async function restore(text: string, password: string): Promise<Unlocked> {
  if (await hasProfile()) throw new Error('A restauração só está disponível em uma instalação sem agenda.');
  const envelope = parseEnvelope(text);
  let session: Unlocked;
  try { session = await decrypt(envelope, password); } catch { throw new Error('Senha incorreta ou cópia inválida.'); }
  await write(envelope);
  return session;
}
async function readDeviceKey(): Promise<string | null> {
  try {
    const result = await Filesystem.readFile({ path: deviceKeyPath, directory: Directory.Data, encoding: Encoding.UTF8 });
    if (typeof result.data !== 'string' || base64ToBytes(result.data).length !== 32) throw new Error('Chave inválida.');
    return result.data;
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (/not exist|does not exist|no such file|not found/i.test(text)) return null;
    throw new Error('Não foi possível ler a chave deste aparelho. Não desinstale o aplicativo.');
  }
}

async function saveDeviceKey(): Promise<string> {
  const key = bytesToBase64(crypto.getRandomValues(new Uint8Array(32)));
  await Filesystem.writeFile({ path: deviceKeyPath, directory: Directory.Data, data: key, encoding: Encoding.UTF8 });
  return key;
}

export async function openDirect(): Promise<Unlocked | null> {
  if (!await hasProfile()) return await createProfile('Profissional', await saveDeviceKey());
  const key = await readDeviceKey();
  if (!key) return null;
  try { return await unlock(key); } catch { return null; }
}

export async function migrateToDirect(password: string): Promise<Unlocked> {
  const current = await unlock(password);
  const deviceKey = await saveDeviceKey();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await derive(deviceKey, salt);
  const envelope = await encrypt(current.data, key, bytesToBase64(salt), current.envelope.revision + 1);
  await write(envelope);
  return { data: current.data, key, envelope };
}

export async function restoreDirect(text: string, password: string, current: Unlocked): Promise<Unlocked> {
  const envelope = parseEnvelope(text);
  let restored: Unlocked;
  try { restored = await decrypt(envelope, password); } catch { throw new Error('Senha incorreta ou cópia inválida.'); }
  return persist(current, restored.data);
}

export async function createBackup(session: Unlocked, password: string): Promise<string> {
  if (password.length < 8) throw new Error('A senha da cópia deve ter pelo menos 8 caracteres.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await derive(password, salt);
  const envelope = await encrypt(session.data, key, bytesToBase64(salt), 1);
  return JSON.stringify(envelope);
}

export async function shareBackup(session: Unlocked, password: string): Promise<void> {
  const content = await createBackup(session, password);
  const name = `studio-helmer-backup-${new Date().toISOString().slice(0, 10)}.json`;
  if (!Capacitor.isNativePlatform()) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    return;
  }
  const file = await Filesystem.writeFile({ path: name, directory: Directory.Cache, data: content, encoding: Encoding.UTF8 });
  await Share.share({ title: 'Cópia de segurança Studio Helmer', text: 'Cópia protegida pela senha escolhida para este arquivo.', url: file.uri, dialogTitle: 'Enviar cópia de segurança' });
}
