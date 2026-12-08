import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowRight, CalendarDays, CalendarHeart, ChevronDown, Clock3, Download, Flower2, Heart, LockKeyhole, Plus, Scissors, Settings2, Sparkles, WalletCards, X } from 'lucide-react';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/playfair-display/500.css';
import '@fontsource/playfair-display/600.css';
import '@fontsource/playfair-display/700.css';
import { migrateToDirect, openDirect, persist, restoreDirect, shareBackup, type Appointment, type Expense, type Payment, type PaymentMethod, type Procedure, type StudioData, type Unlocked } from './storage';
import { conflict, dateKey, fromAmount, id, methods, money, totals } from './domain';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { checkUpdate, installUpdate, recoverUpdate, startUpdateDownload, updateDownloadStatus, type DownloadStatus } from './updates';
import './style.css';
import './app.css';

type Page = 'agenda' | 'procedures' | 'finance' | 'settings';
type Modal = { kind: 'appointment'; item?: Appointment; time?: string } | { kind: 'procedure'; item?: Procedure } | { kind: 'payment'; appointment: Appointment } | { kind: 'expense' } | null;
const longDate = (date: Date) => new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
const firstUpper = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const emptyAppointment = (date: string, time = '09:00'): Appointment => ({ id: id(), date, time, client: '', contact: '', procedureId: '', procedureName: '', value: 0, notes: '', cancelled: false });
const asDate = (value: string) => { const [year, month, day] = value.split('-').map(Number); return new Date(year, month - 1, day); };
const message = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir a operação.';

function Gate({ onUnlock }: { onUnlock: (session: Unlocked) => void }) {
  const [mode, setMode] = useState<'loading' | 'migrate' | 'error'>('loading');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { openDirect().then(value => { if (value) onUnlock(value); else setMode('migrate'); }).catch(failure => { setError(message(failure)); setMode('error'); }); }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try { onUnlock(await migrateToDirect(password)); }
    catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }
  return <div className="gate-shell"><div className="gate-card card"><img src="/studio-helmer-logo.png" alt="Studio Helmer" className="gate-logo" /><div className="section-kicker">STUDIO HELMER</div><h1>{mode === 'migrate' ? 'Atualizar sua agenda' : 'Preparando sua agenda'}<span>.</span></h1>
    {mode === 'loading' ? <p className="inline-note">Aguarde um instante…</p> : mode === 'error' ? <p role="alert" className="error-box">{error}</p> : <form onSubmit={submit} className="form-stack"><p className="gate-intro">Para manter seus dados, informe a senha antiga apenas desta vez. Depois, a agenda abrirá diretamente.</p><label>Senha antiga<input type="password" value={password} onChange={event => setPassword(event.target.value)} required autoComplete="current-password" /></label>{error && <p role="alert" className="error-box">{error}</p>}<button className="primary full" type="submit" disabled={busy}>{busy ? 'Aguarde…' : 'Abrir minha agenda'}</button></form>}
  </div></div>;
}

function ModalView({ modal, date, data, close, save, busy }: { modal: NonNullable<Modal>; date: string; data: StudioData; close: () => void; save: (data: StudioData) => Promise<boolean>; busy: boolean }) {
  const [appointment, setAppointment] = useState<Appointment>(() => modal.kind === 'appointment' ? modal.item || emptyAppointment(date, modal.time) : emptyAppointment(date));
  const [procedure, setProcedure] = useState<Procedure>(() => modal.kind === 'procedure' ? modal.item || { id: id(), name: '', price: 0, active: true } : { id: id(), name: '', price: 0, active: true });
  const [amount, setAmount] = useState(() => modal.kind === 'appointment' ? (modal.item ? (modal.item.value / 100).toFixed(2) : '') : modal.kind === 'procedure' ? (modal.item ? (modal.item.price / 100).toFixed(2) : '') : modal.kind === 'payment' ? (modal.appointment.value / 100).toFixed(2) : '');
  const [method, setMethod] = useState<PaymentMethod>('Pix');
  const [entryDate, setEntryDate] = useState(date);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [confirmConflict, setConfirmConflict] = useState(false);
  const [conflictKey, setConflictKey] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    const value = fromAmount(amount);
    if (!Number.isSafeInteger(value) || value < 0 || value > 100000000) { setError('Informe um valor válido.'); return; }
    let next = data;
    if (modal.kind === 'appointment') {
      if (!appointment.client.trim() || !appointment.procedureName.trim()) { setError('Informe a cliente e o procedimento.'); return; }
      const item = { ...appointment, value, client: appointment.client.trim() };
      const key = `${item.date}:${item.time}`;
      if (conflict(data.appointments, item) && (!confirmConflict || conflictKey !== key)) { setConflictKey(key); setConfirmConflict(true); setError('Já existe um atendimento neste horário. Toque novamente em Salvar para manter os dois.'); return; }
      next = { ...data, appointments: [...data.appointments.filter(record => record.id !== item.id), item] };
    } else if (modal.kind === 'procedure') {
      if (!procedure.name.trim()) { setError('Informe o nome do procedimento.'); return; }
      next = { ...data, procedures: [...data.procedures.filter(record => record.id !== procedure.id), { ...procedure, name: procedure.name.trim(), price: value }] };
    } else if (modal.kind === 'payment') {
      if (value <= 0) { setError('O pagamento deve ser maior que zero.'); return; }
      const item: Payment = { id: id(), appointmentId: modal.appointment.id, date: entryDate, method, value, notes };
      next = { ...data, payments: [...data.payments, item] };
    } else {
      if (value <= 0) { setError('O gasto deve ser maior que zero.'); return; }
      const item: Expense = { id: id(), date: entryDate, method, value, notes };
      next = { ...data, expenses: [...data.expenses, item] };
    }
    if (await save(next)) close();
  }
  const title = modal.kind === 'appointment' ? modal.item ? 'Editar atendimento' : 'Novo atendimento' : modal.kind === 'procedure' ? modal.item ? 'Editar procedimento' : 'Novo procedimento' : modal.kind === 'payment' ? 'Registrar pagamento' : 'Registrar gasto';
  return <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget && !busy) close(); }}><section className="modal card" role="dialog" aria-modal="true" aria-label={title}><div className="modal-heading"><div><div className="section-kicker">STUDIO HELMER</div><h2>{title}</h2></div><button className="icon-button" onClick={close} aria-label="Fechar" disabled={busy}><X size={19} /></button></div><form className="form-stack" onSubmit={submit}>
    {modal.kind === 'appointment' && <><div className="form-pair"><label>Data<input type="date" required value={appointment.date} onChange={event => setAppointment({ ...appointment, date: event.target.value })} /></label><label>Horário<input type="time" required value={appointment.time} onChange={event => setAppointment({ ...appointment, time: event.target.value })} /></label></div><label>Nome da cliente<input required maxLength={100} value={appointment.client} onChange={event => setAppointment({ ...appointment, client: event.target.value })} /></label><label>Contato<input type="tel" maxLength={60} value={appointment.contact} onChange={event => setAppointment({ ...appointment, contact: event.target.value })} /></label><label>Procedimento<select value={appointment.procedureId} onChange={event => { const selected = data.procedures.find(item => item.id === event.target.value); setAppointment({ ...appointment, procedureId: selected?.id || '', procedureName: selected?.name || '' }); setAmount(selected ? (selected.price / 100).toFixed(2) : ''); }}><option value="">Selecione um procedimento</option>{data.procedures.filter(item => item.active || item.id === appointment.procedureId).map(item => <option key={item.id} value={item.id}>{item.name}{!item.active ? ' (inativo)' : ''}</option>)}</select></label>{!appointment.procedureId && <p className="inline-note">Cadastre um procedimento na aba Serviços antes de agendar.</p>}<label>Observações<textarea rows={3} maxLength={2000} value={appointment.notes} onChange={event => setAppointment({ ...appointment, notes: event.target.value })} /></label></>}
    {modal.kind === 'procedure' && <label>Nome do procedimento<input required maxLength={100} value={procedure.name} onChange={event => setProcedure({ ...procedure, name: event.target.value })} placeholder="Ex.: Corte feminino" /></label>}
    {(modal.kind === 'payment' || modal.kind === 'expense') && <><div className="form-pair"><label>Data<input type="date" required value={entryDate} onChange={event => setEntryDate(event.target.value)} /></label><label>Forma<select value={method} onChange={event => setMethod(event.target.value as PaymentMethod)}>{methods.map(item => <option key={item}>{item}</option>)}</select></label></div><label>Observações<textarea rows={2} maxLength={1000} value={notes} onChange={event => setNotes(event.target.value)} /></label></>}
    <label>Valor (R$)<input type="number" min="0" max="1000000" step="0.01" required inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0,00" /></label>
    {error && <p role="alert" className="error-box">{error}</p>}<button className="primary full" type="submit" disabled={busy}>{busy ? 'Salvando…' : confirmConflict && modal.kind === 'appointment' ? 'Salvar mesmo assim' : 'Salvar'}</button>
  </form></section></div>;
}

function App() {
  const [session, setSession] = useState<Unlocked | null>(null);
  const sessionRef = useRef<Unlocked | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState<Page>('agenda');
  const [date, setDate] = useState(() => new Date());
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [expandedAppointment, setExpandedAppointment] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [update, setUpdate] = useState<Awaited<ReturnType<typeof checkUpdate>>>(null);
  const [download, setDownload] = useState<DownloadStatus>({ status: 'missing' });
  const [updateError, setUpdateError] = useState('');
  const checkingUpdate = useRef(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [backupPassword, setBackupPassword] = useState('');
  const [backupConfirmation, setBackupConfirmation] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [backupFile, setBackupFile] = useState<File | null>(null);
  async function refreshUpdate(manual = false) {
    if (checkingUpdate.current) return;
    checkingUpdate.current = true;
    try {
      const found = await checkUpdate();
      setUpdateError('');
      setUpdate(found);
      if (found) {
        setDownload(await startUpdateDownload(found));
        if (manual) setNotice(`Nova versão ${found.version} disponível.`);
      } else if (manual) setNotice('Você já está usando a versão mais recente.');
    } catch (failure) {
      setUpdateError(message(failure));
      if (manual) setError(message(failure));
    } finally {
      checkingUpdate.current = false;
    }
  }
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return;
    void recoverUpdate().then(saved => { if (saved) { setUpdate(saved.update); setDownload(saved.download); } }).catch(failure => setUpdateError(message(failure))).finally(() => { void refreshUpdate(); });
    const onOnline = () => { void refreshUpdate(); };
    window.addEventListener('online', onOnline);
    const listener = NativeApp.addListener('appStateChange', state => { if (state.isActive) void refreshUpdate(); });
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refreshUpdate(); }, 15 * 60 * 1000);
    return () => { window.removeEventListener('online', onOnline); window.clearInterval(timer); void listener.then(handle => handle.remove()); };
  }, []);
  useEffect(() => {
    if (!update || download.status !== 'downloading') return;
    const timer = window.setInterval(() => { void updateDownloadStatus().then(setDownload).catch(failure => setUpdateError(message(failure))); }, 3000);
    return () => window.clearInterval(timer);
  }, [update, download.status]);
  const selectedDate = dateKey(date);
  useEffect(() => { sessionRef.current = session; }, [session]);
  useEffect(() => { setNoteDraft(session?.data.dailyNotes[selectedDate] || ''); }, [selectedDate, session?.data.dailyNotes]);
  async function save(data: StudioData): Promise<boolean> {
    if (!sessionRef.current || busyRef.current) return false;
    busyRef.current = true; setBusy(true); setError('');
    try { const next = await persist(sessionRef.current, data); sessionRef.current = next; setSession(next); return true; }
    catch (failure) { setError(`Não foi possível salvar. ${message(failure)}`); return false; }
    finally { busyRef.current = false; setBusy(false); }
  }
  if (!session) return <Gate onUnlock={value => { sessionRef.current = value; setSession(value); }} />;
  const data = session.data;
  const appointments = data.appointments.filter(item => item.date === selectedDate).sort((left, right) => left.time.localeCompare(right.time));
  const times = Array.from(new Set([...Array.from({ length: 29 }, (_, index) => `${String(7 + Math.floor(index / 2)).padStart(2, '0')}:${index % 2 ? '30' : '00'}`), ...appointments.map(item => item.time)])).sort();
  const weekday = firstUpper(new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(date));
  const moveDay = (days: number) => setDate(current => new Date(current.getFullYear(), current.getMonth(), current.getDate() + days));
  const navItems = [{ key: 'agenda' as Page, label: 'Agenda', icon: CalendarDays }, { key: 'procedures' as Page, label: 'Serviços', icon: Scissors }, { key: 'finance' as Page, label: 'Financeiro', icon: WalletCards }, { key: 'settings' as Page, label: 'Ajustes', icon: Settings2 }];
  const dateBar = <div className="date-bar"><div className="date-title"><div className="date-icon"><CalendarDays size={19} /></div><div><strong>{weekday}</strong><span>{longDate(date)}</span></div></div><div className="date-actions"><button onClick={() => setDate(new Date())} className="today">Hoje</button><button aria-label="Dia anterior" onClick={() => moveDay(-1)}><ArrowLeft size={16} /></button><button aria-label="Próximo dia" onClick={() => moveDay(1)}><ArrowRight size={16} /></button><button className="choose-date" aria-label="Escolher data" onClick={() => setDatePickerOpen(!datePickerOpen)}><CalendarDays size={16} /><ChevronDown size={14} /></button></div>{datePickerOpen && <div className="picker"><label htmlFor="date-picker">Escolha uma data</label><input id="date-picker" type="date" value={selectedDate} onChange={event => { if (event.target.value) setDate(asDate(event.target.value)); setDatePickerOpen(false); }} /></div>}</div>;
  return <div className="app"><aside className="sidebar"><div className="brand"><img src="/studio-helmer-logo.png" alt="Studio Helmer" /></div><div className="sidebar-line" /><div className="nav-label">SEU ESPAÇO</div><nav className="nav">{navItems.map(({ key, label, icon: Icon }) => <button key={key} onClick={() => setPage(key)} className={`nav-item ${page === key ? 'active' : ''}`}><Icon size={19} /><span>{key === 'agenda' ? 'Minha agenda' : label}</span>{page === key && <span className="active-dot" />}</button>)}</nav><div className="sidebar-bottom"><div className="sidebar-quote"><Flower2 size={22} /><span>Um espaço feito para<br /><strong>cuidar de quem cuida.</strong></span></div></div></aside>
    <div className="workspace"><header className="topbar"><div className="mobile-brand"><img src="/studio-helmer-logo.png" alt="Studio Helmer" /></div><div className="top-welcome"><Sparkles size={15} /><span>Um dia de cada vez, com carinho.</span></div><div className="top-right"><span className="preview-pill"><span /> SOMENTE NESTE APARELHO</span><div className="avatar"><Heart size={17} /></div></div></header><main className="main">
    {error && <div role="alert" className="error-box global-error">{error}<button onClick={() => setError('')}>Fechar</button></div>}{notice && <div role="status" className="preview-notice">{notice}<button className="text-button" onClick={() => setNotice('')}>Fechar</button></div>}{update && <div role="status" className="preview-notice"><span>Nova versão {update.version}: {download.status === 'downloading' ? 'baixando automaticamente…' : download.status === 'ready' ? 'download concluído.' : download.status === 'failed' ? 'não foi possível baixar.' : 'aguardando download.'}</span>{download.status === 'ready' ? <button className="text-button" onClick={() => { void installUpdate().then(result => { if (result.permissionRequired) setNotice('Permita a instalação nesta tela e volte ao aplicativo para tocar em Instalar atualização.'); }).catch(failure => setError(message(failure))); }}>Instalar atualização</button> : download.status !== 'downloading' && <button className="text-button" onClick={() => { void startUpdateDownload(update, true).then(setDownload).catch(failure => setError(message(failure))); }}>Tentar baixar novamente</button>}</div>}
    <div className="heading-row"><div><div className="eyebrow"><span /> SEU ESPAÇO</div><h1>{page === 'agenda' ? `Olá, ${data.name}` : page === 'procedures' ? 'Seus procedimentos' : page === 'finance' ? 'Seu financeiro' : 'Sua agenda, segura'}<span>.</span></h1><p className="intro">{page === 'agenda' ? 'Uma agenda para organizar seus atendimentos com leveza.' : page === 'procedures' ? 'Cuide da sua lista de serviços e preços.' : page === 'finance' ? 'Acompanhe as entradas e os gastos do dia.' : 'Seus dados pertencem a você e ficam neste aparelho.'}</p></div>{page !== 'settings' && <button className="primary" onClick={() => setModal(page === 'agenda' ? { kind: 'appointment' } : page === 'procedures' ? { kind: 'procedure' } : { kind: 'expense' })}><Plus size={19} /> {page === 'agenda' ? 'Novo atendimento' : page === 'procedures' ? 'Novo procedimento' : 'Novo gasto'}</button>}</div>
    {page === 'agenda' && <section className="agenda card"><div className="agenda-top"><div><div className="section-kicker">SUA PROGRAMAÇÃO</div><h2>Agendamento <span>✦</span></h2><p>Sua agenda do dia, como na folha de papel.</p></div><div className="calendar-mark"><CalendarHeart size={22} /></div></div>{dateBar}<p className="sheet-hint">Toque em um horário vazio para agendar ou em um atendimento para ver as opções. <span>Deslize para o lado para ver a folha completa.</span></p><div className="sheet-scroll" role="region" aria-label="Agenda do dia" tabIndex={0}><div className="sheet-table"><div className="sheet-header"><span>Horário</span><span>Cliente / Contato</span><span>Procedimento</span><span>Valor</span><span title="Dinheiro">Din.</span><span title="Cartão">Cart.</span><span>Pix</span></div>{times.map(time => {
      const items = appointments.filter(item => item.time === time);
      if (!items.length) return <button className="sheet-empty sheet-row" key={time} onClick={() => setModal({ kind: 'appointment', time })} aria-label={`Adicionar atendimento às ${time}`}><span className="sheet-time">{time}</span><span /><span /><span /><span /><span /><span /></button>;
      return items.map(item => <div key={item.id}><button className={`sheet-row sheet-filled ${item.cancelled ? 'cancelled' : ''}`} onClick={() => setExpandedAppointment(expandedAppointment === item.id ? null : item.id)} aria-expanded={expandedAppointment === item.id}><span className="sheet-time">{item.time}</span><span className="sheet-client"><strong>{item.client}</strong>{item.contact && <small>{item.contact}</small>}{item.cancelled && <small>Cancelado</small>}</span><span>{item.procedureName}</span><span>{money(item.value)}</span>{methods.map((method, index) => <span className="sheet-payment" key={method} title={`${method}: ${data.payments.some(payment => payment.appointmentId === item.id && payment.method === method) ? 'pagamento registrado' : 'sem pagamento'}`}><i className={`sheet-dot sheet-dot-${index} ${data.payments.some(payment => payment.appointmentId === item.id && payment.method === method) ? 'paid' : ''}`} /><span className="sr-only">{method}: {data.payments.some(payment => payment.appointmentId === item.id && payment.method === method) ? 'pago' : 'não registrado'}</span></span>)}</button>{expandedAppointment === item.id && <div className="sheet-details">{item.notes && <p><strong>Observações:</strong> {item.notes}</p>}<div className="row-actions"><button onClick={() => setModal({ kind: 'appointment', item })}>Editar / remarcar</button>{!item.cancelled && <><button onClick={() => setModal({ kind: 'payment', appointment: item })}>Registrar pagamento</button><button onClick={() => { if (window.confirm('Cancelar este atendimento? Os pagamentos já registrados serão mantidos.')) void save({ ...data, appointments: data.appointments.map(record => record.id === item.id ? { ...record, cancelled: true } : record) }); }}>Cancelar</button></>}<button onClick={() => setModal({ kind: 'appointment', time })}>Adicionar neste horário</button></div></div>}</div>);
    })}</div></div><div className="agenda-foot"><span><Clock3 size={15} /> Horários a cada 30 minutos</span><span>{selectedDate === dateKey(new Date()) ? 'HOJE' : 'DATA SELECIONADA'}</span></div><div className="sheet-bottom"><SheetBalance data={data} date={selectedDate} /><section className="sheet-notes"><h2>Observações</h2><textarea aria-label="Observações do dia" className="daily-notes" placeholder="Escreva aqui…" value={noteDraft} onChange={event => setNoteDraft(event.target.value)} onBlur={() => { if (noteDraft !== (data.dailyNotes[selectedDate] || '')) void save({ ...data, dailyNotes: { ...data.dailyNotes, [selectedDate]: noteDraft } }); }} /><div className="sheet-total"><span>SALDO TOTAL DO DIA</span><strong>{money(totals(data, selectedDate).balance)}</strong></div></section></div></section>}
    {page === 'procedures' && <section className="list-card card"><div className="section-kicker">SEUS SERVIÇOS</div><h2>Procedimentos e preços</h2><p className="inline-note">Alterar um preço não muda os atendimentos já salvos.</p>{!data.procedures.length && <div className="empty-state"><Scissors size={28} /><strong>Comece pelos seus procedimentos</strong><span>Cadastre os serviços para usá-los nos atendimentos.</span></div>}{data.procedures.map(item => <div className="list-row" key={item.id}><div><strong>{item.name}</strong><span>{money(item.price)}{!item.active && ' · Inativo'}</span></div><div className="row-actions"><button onClick={() => setModal({ kind: 'procedure', item })}>Editar</button><button onClick={() => void save({ ...data, procedures: data.procedures.map(record => record.id === item.id ? { ...record, active: !record.active } : record) })}>{item.active ? 'Desativar' : 'Reativar'}</button></div></div>)}</section>}
    {page === 'finance' && <div className="content-grid"><section className="list-card card"><div className="section-kicker">MOVIMENTAÇÃO</div><h2>Seu dia em detalhes</h2><p className="inline-note">Só pagamentos registrados entram no saldo.</p>{dateBar}{data.payments.filter(item => item.date === selectedDate).map(item => <div className="list-row" key={item.id}><div><strong>Entrada · {item.method}</strong><span>{data.appointments.find(record => record.id === item.appointmentId)?.client || 'Atendimento'}{item.notes ? ` · ${item.notes}` : ''}</span></div><div className="row-actions"><b className="positive">{money(item.value)}</b><button onClick={() => { if (window.confirm('Excluir este pagamento?')) void save({ ...data, payments: data.payments.filter(record => record.id !== item.id) }); }}>Excluir</button></div></div>)}{data.expenses.filter(item => item.date === selectedDate).map(item => <div className="list-row" key={item.id}><div><strong>Gasto · {item.method}</strong><span>{item.notes || 'Sem observações'}</span></div><div className="row-actions"><b className="negative">− {money(item.value)}</b><button onClick={() => { if (window.confirm('Excluir este gasto?')) void save({ ...data, expenses: data.expenses.filter(record => record.id !== item.id) }); }}>Excluir</button></div></div>)}{!data.payments.some(item => item.date === selectedDate) && !data.expenses.some(item => item.date === selectedDate) && <div className="empty-state"><WalletCards size={28} /><strong>Nenhuma movimentação ainda</strong><span>Registre pagamentos nos atendimentos e gastos nesta tela.</span></div>}</section><Balance data={data} date={selectedDate} /></div>}
    {page === 'settings' && <section className="list-card card settings-card"><div className="section-kicker">SEUS DADOS</div><h2>Cópia de segurança</h2><p>Crie uma senha para proteger a cópia enviada por e-mail. Essa senha não será usada para abrir o aplicativo.</p><form className="form-stack" onSubmit={event => { event.preventDefault(); if (backupPassword !== backupConfirmation) { setError('As senhas da cópia não coincidem.'); return; } setError(''); void shareBackup(session, backupPassword).then(() => { setBackupPassword(''); setBackupConfirmation(''); }).catch(failure => setError(message(failure))); }}><label>Senha para esta cópia<input type="password" minLength={8} required value={backupPassword} onChange={event => setBackupPassword(event.target.value)} autoComplete="new-password" placeholder="No mínimo 8 caracteres" /></label><label>Confirme a senha da cópia<input type="password" minLength={8} required value={backupConfirmation} onChange={event => setBackupConfirmation(event.target.value)} autoComplete="new-password" /></label><button className="primary" disabled={busy} type="submit"><Download size={18} /> Criar e enviar cópia</button></form><p className="security-note"><LockKeyhole size={16} /> Guarde a senha da cópia: ela será necessária para restaurá-la. A cópia não é automática.</p><div className="settings-divider" /><h2>Restaurar cópia</h2><p>Restaurar substitui os dados atuais deste aparelho. A cópia pode ter sido criada em uma versão anterior do aplicativo.</p><form className="form-stack" onSubmit={event => { event.preventDefault(); if (!backupFile || busyRef.current || !window.confirm('Restaurar esta cópia substituirá os dados atuais. Deseja continuar?')) return; if (backupFile.size > 20 * 1024 * 1024) { setError('O arquivo é grande demais.'); return; } busyRef.current = true; setBusy(true); setError(''); void backupFile.text().then(text => restoreDirect(text, restorePassword, session)).then(value => { sessionRef.current = value; setSession(value); setRestorePassword(''); setBackupFile(null); setNotice('Cópia restaurada com sucesso.'); }).catch(failure => setError(message(failure))).finally(() => { busyRef.current = false; setBusy(false); }); }}><label>Arquivo da cópia<input type="file" accept=".json,application/json" required onChange={event => setBackupFile(event.target.files?.[0] || null)} /></label><label>Senha usada na cópia<input type="password" required value={restorePassword} onChange={event => setRestorePassword(event.target.value)} autoComplete="current-password" /></label><button className="secondary" type="submit" disabled={busy}>Restaurar cópia</button></form><div className="settings-divider" /><h2>Atualizações</h2><p>Com internet, o aplicativo procura e baixa novas versões ao abrir ou voltar à tela. A instalação precisará de confirmação no Android.</p>{updateError && <p className="inline-note">Última verificação: {updateError}</p>}<button className="secondary" onClick={() => { void refreshUpdate(true); }}><Download size={16} /> Verificar atualizações</button></section>}
    <footer><span>STUDIO HELMER <b>✦</b> FEITO COM CARINHO</span><span>Sua rotina, mais leve.</span></footer></main></div><nav className="mobile-nav" aria-label="Menu para celular">{navItems.map(({ key, label, icon: Icon }) => <button key={key} onClick={() => setPage(key)} className={page === key ? 'selected' : ''}><Icon size={20} />{label}</button>)}</nav>{modal && <ModalView modal={modal} date={selectedDate} data={data} close={() => setModal(null)} save={save} busy={busy} />}</div>;
}

function Balance({ data, date }: { data: StudioData; date: string }) {
  const summary = totals(data, date);
  return <section className="balance card"><div className="side-card-heading"><div><div className="section-kicker">CUIDANDO DO SEU DIA</div><h2>Balanço do dia</h2></div><div className="balance-icon"><WalletCards size={19} /></div></div><p>Acompanhe o movimento dos seus atendimentos.</p><div className="balance-total"><span>SALDO TOTAL</span><strong>{money(summary.balance)}</strong><small>Entradas {money(summary.received)} · Gastos {money(summary.spent)}</small><Sparkles size={21} /></div><div className="balance-labels"><span>FORMA</span><span>ENTRADAS</span><span>GASTOS</span><span>SALDO</span></div>{summary.methods.map((item, index) => <div className="payment-row" key={item.method}><div><i className={`payment-dot dot-${index}`} />{item.method}</div><span>{money(item.received)}</span><span>{money(item.spent)}</span><span>{money(item.balance)}</span></div>)}<div className="balance-note">Somente pagamentos recebidos entram no balanço.</div></section>;
}

function SheetBalance({ data, date }: { data: StudioData; date: string }) {
  const summary = totals(data, date);
  return <section className="sheet-balance"><h2>Balanço do dia</h2><div className="sheet-balance-grid"><div className="sheet-balance-head"><span /><span>Entradas</span><span>Gastos</span><span>Saldo</span></div>{summary.methods.map((item, index) => <div className={`sheet-balance-row sheet-balance-${index}`} key={item.method}><strong>{item.method}</strong><span>{money(item.received)}</span><span>{money(item.spent)}</span><span>{money(item.balance)}</span></div>)}</div><p>Somente pagamentos registrados entram no balanço.</p></section>;
}

createRoot(document.getElementById('root')!).render(<App />);
