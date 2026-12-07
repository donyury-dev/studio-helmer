import type { Appointment, Expense, Payment, PaymentMethod, StudioData } from './storage';

export const methods: PaymentMethod[] = ['Dinheiro', 'Cartão', 'Pix'];
export const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
export const fromAmount = (amount: string) => Math.round(Number(amount.replace(',', '.')) * 100);
export const id = () => crypto.randomUUID();
export const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function conflict(appointments: Appointment[], appointment: Appointment): boolean {
  return !appointment.cancelled && appointments.some(item => !item.cancelled && item.id !== appointment.id && item.date === appointment.date && item.time === appointment.time);
}

export function totals(data: Pick<StudioData, 'payments' | 'expenses'>, date: string) {
  const payments = data.payments.filter(item => item.date === date);
  const expenses = data.expenses.filter(item => item.date === date);
  const sum = (items: (Payment | Expense)[], method?: PaymentMethod) => items.filter(item => !method || item.method === method).reduce((total, item) => total + item.value, 0);
  return { received: sum(payments), spent: sum(expenses), balance: sum(payments) - sum(expenses), methods: methods.map(method => ({ method, received: sum(payments, method), spent: sum(expenses, method), balance: sum(payments, method) - sum(expenses, method) })) };
}
