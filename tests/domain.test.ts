import test from 'node:test';
import assert from 'node:assert/strict';
import { conflict, fromAmount, totals } from '../src/domain';
import type { Appointment, StudioData } from '../src/storage';

const appointment: Appointment = { id: 'one', date: '2026-12-07', time: '10:00', client: 'Cliente', contact: '', procedureId: 'service', procedureName: 'Corte', value: 10000, notes: '', cancelled: false };

test('identifica conflitos de horário e ignora cancelados ou o próprio atendimento', () => {
  assert.equal(conflict([appointment], { ...appointment, id: 'two' }), true);
  assert.equal(conflict([appointment], appointment), false);
  assert.equal(conflict([{ ...appointment, cancelled: true }], { ...appointment, id: 'two' }), false);
  assert.equal(conflict([appointment], { ...appointment, id: 'two', time: '10:30' }), false);
});

test('calcula entradas e gastos por dia e forma, sem contar agendamentos', () => {
  const data: StudioData = { version: 1, name: 'Teste', procedures: [], appointments: [appointment], payments: [], expenses: [], dailyNotes: {} };
  assert.equal(totals(data, appointment.date).received, 0);
  data.payments = [{ id: 'p1', appointmentId: 'one', date: appointment.date, method: 'Pix', value: 10000, notes: '' }, { id: 'p2', appointmentId: 'one', date: '2026-12-08', method: 'Dinheiro', value: 5000, notes: '' }];
  data.expenses = [{ id: 'e1', date: appointment.date, method: 'Pix', value: 1250, notes: '' }];
  const result = totals(data, appointment.date);
  assert.equal(result.received, 10000);
  assert.equal(result.spent, 1250);
  assert.equal(result.balance, 8750);
  assert.deepEqual(result.methods.find(item => item.method === 'Pix'), { method: 'Pix', received: 10000, spent: 1250, balance: 8750 });
  assert.equal(fromAmount('12,50'), 1250);
});
