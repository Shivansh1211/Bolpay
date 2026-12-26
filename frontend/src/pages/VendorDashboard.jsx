import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { connectWebSocket, disconnectWebSocket } from '../services/websocket';
import api, { vendorAPI } from '../services/api';
import { LanguageSelect, useTranslation } from '../i18n';

function announce(order, language) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  const items = (order.items || []).join(', ');
  const message = language === 'hi'
    ? `टोकन ${order.token}। ${items}। ${order.amount} रुपये मिले।`
    : `Token ${order.token}. ${items}. ₹${order.amount} received.`;
  const speech = new SpeechSynthesisUtterance(message);
  speech.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
  speech.rate = 0.94;
  speech.pitch = 1.04;
  window.speechSynthesis.speak(speech);
}

function ServeCard({ order, language, t, refresh }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const serve = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.post(`/api/vendor/orders/${order.orderCode}/serve`, { pickupCode: code });
      await refresh();
    } catch { setError(t('serveError')); await refresh(); }
    finally { setBusy(false); }
  };
  return <article className="panel paid-order-card mb-4" data-testid={`paid-order-${order.id}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <strong className="order-token text-4xl">{order.token}</strong>
      <strong className="amount-value">₹{order.amount}</strong>
    </div>
    <span className="order-state order-state--paid">{t('paid')}</span>
    <p className="my-2 text-xl font-bold">{(order.items || []).join(' · ') || t('customAmount')}</p>
    <p className="mb-3">{t('pickupCode')}: <strong className="text-xl">{order.pickupCode || '—'}</strong></p>
    <div className="flex flex-wrap gap-3">
      <button type="button" className="secondary-action" onClick={() => announce(order, language)}>{t('replay')}</button>
    </div>
    <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={serve}>
      {order.pickupCode && <label className="flex-1">{t('customerCode')}
        <input className="field-input mt-1 w-full" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
          required value={code} onChange={e => setCode(e.target.value)} />
      </label>}
      <button className="primary-action" disabled={busy}>{t('serve')}</button>
    </form>
    {error && <p role="alert">{error}</p>}
  </article>;
}

function MenuEditor({ t }) {
  const [menu, setMenu] = useState(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    vendorAPI.getProfile().then(({ data }) => {
      try { setMenu(JSON.parse(data.menuItems || '[]')); } catch { setMenu([]); }
    }).catch(() => setMessage(t('paymentError')));
  }, [t]);
  const update = (index, field, value) => setMenu(old => old.map((item, i) => i === index ? { ...item, [field]: value } : item));
  const save = async () => {
    try {
      await api.put('/api/vendor/menu', menu.map(item => ({ ...item, price: Number(item.price) })));
      setMessage(t('saved'));
    } catch { setMessage(t('paymentError')); }
  };
  return <section className="panel my-4">
    <h2 className="section-heading">{t('menu')}</h2>
    {menu?.map((item, index) => <div key={item.id} className="mb-3 flex flex-wrap items-end gap-3 border-b pb-3">
      <label className="flex-1">{t('itemName')}<input className="field-input w-full" value={item.name}
        onChange={e => update(index, 'name', e.target.value)} /></label>
      <label>{t('amount')} ₹<input className="field-input w-28" type="number" min="1" step="0.01" value={item.price}
        onChange={e => update(index, 'price', e.target.value)} /></label>
      <label className="flex min-h-12 items-center gap-2"><input type="checkbox" checked={item.soldOut}
        onChange={e => update(index, 'soldOut', e.target.checked)} />{t('soldOut')}</label>
      <button className="secondary-action" onClick={() => setMenu(old => old.filter((_, i) => i !== index))}>{t('remove')}</button>
    </div>)}
    <div className="flex flex-wrap gap-3">
      <button className="secondary-action" onClick={() => setMenu(old => [...(old || []),
        { id: Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join(''), name: '', price: 1, soldOut: false }])}>{t('addItem')}</button>
      <button className="primary-action" disabled={!menu} onClick={save}>{t('save')}</button>
    </div>
    <p role="status">{message}</p>
  </section>;
}

function CashForm({ user, t, refresh }) {
  const [amount, setAmount] = useState('');
  const [items, setItems] = useState('');
  const [message, setMessage] = useState('');
  const submit = async event => {
    event.preventDefault();
    try {
      await api.post('/api/vendor/cash-orders', { vendorSlug: user.slug, amount: Number(amount),
        customAmount: true, items: items.split('\n').map(s => s.trim()).filter(Boolean) });
      setAmount(''); setItems(''); setMessage(t('saved')); await refresh();
    } catch { setMessage(t('paymentError')); }
  };
  return <form className="panel my-4 space-y-3" onSubmit={submit}>
    <h2 className="section-heading">{t('cashOrder')}</h2>
    <p>{t('cashNotice')}</p>
    <label>{t('customAmount')}<input className="field-input w-full" type="number" min="1" step="0.01"
      required value={amount} onChange={e => setAmount(e.target.value)} /></label>
    <label>{t('orderItems')}<textarea className="w-full border p-3" value={items} onChange={e => setItems(e.target.value)} /></label>
    <button className="primary-action">{t('recordCash')}</button><p role="status">{message}</p>
  </form>;
}

export default function VendorDashboard() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  const { language, setLanguage, t } = useTranslation();
  const [board, setBoard] = useState(null);
  const [live, setLive] = useState(false);
  const [failed, setFailed] = useState(false);
  const [voice, setVoice] = useState(() => localStorage.getItem('voiceAnnouncements') === 'true');
  const [view, setView] = useState('board');
  const [activity, setActivity] = useState(null);
  const [query, setQuery] = useState('');
  const [quick, setQuick] = useState(null);
  const seen = useRef(null);
  const preferences = useRef({ voice, language });
  preferences.current = { voice, language };
  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get('/api/vendor/board');
      const current = new Set((data.serviceQueue || []).map(o => o.orderCode));
      if (seen.current && preferences.current.voice) {
        (data.serviceQueue || []).filter(o => !seen.current.has(o.orderCode))
          .forEach(o => announce(o, preferences.current.language));
      }
      seen.current = current;
      setBoard(data); setFailed(false);
    } catch { setFailed(true); }
  }, []);
  useEffect(() => {
    if (!loading && !user?.id) navigate('/login', { replace: true });
    if (!user?.id) return undefined;
    seen.current = null;
    refresh();
    connectWebSocket(refresh, user.id, localStorage.getItem('token'), setLive);
    const timer = setInterval(refresh, 10000);
    return () => { clearInterval(timer); disconnectWebSocket(); };
  }, [user?.id, loading, navigate, refresh]);
  const check = async event => {
    event.preventDefault();
    try { setQuick((await api.get(`/api/vendor/orders/check/${encodeURIComponent(query.trim())}`)).data); }
    catch { setQuick({ found: false }); }
  };
  if (loading || !user) return <main role="status">{t('loading')}</main>;
  return <div className="app-shell min-h-screen">
    <header className="app-header"><div className="app-header-inner flex flex-wrap gap-2">
      <div className="flex items-center gap-3"><img src="/brand/bolpay-mark.svg" alt="" className="brand-mark" />
        <div><h1 className="text-xl font-bold">BolPay</h1><p>{user.businessName}</p></div></div>
      <div className="flex flex-wrap items-center gap-2">
        <LanguageSelect language={language} setLanguage={setLanguage} />
        <button className="secondary-action" aria-pressed={voice} onClick={() => {
          localStorage.setItem('voiceAnnouncements', String(!voice)); setVoice(!voice);
        }}>{t('voiceShort')} {voice ? t('on') : t('off')}</button>
        <button className="secondary-action" onClick={() => { logout(); navigate('/login'); }}>{t('logout')}</button>
      </div>
    </div></header>
    <main className="page-width py-6">
      {(!live || failed) && <p role="status" className="mb-4 border-2 border-brand p-3">{t('offline')}</p>}
      <nav className="mb-5 flex flex-wrap gap-2" aria-label={t('vendorBoard')}>
        {['board', 'menu', 'cashOrder', 'summary', 'activity', 'history'].map(tab => <button key={tab}
          className={view === tab ? 'primary-action' : 'secondary-action'} onClick={() => {
            setView(tab);
            if (tab === 'activity') api.get('/api/vendor/activity').then(r => setActivity(r.data)).catch(() => setActivity(null));
          }}>{t(tab)}</button>)}
        <Link className="secondary-action" to="/vendor/qr">{t('printQr')}</Link>
        {board?.labEnabled && <Link className="secondary-action" to="/vendor/fraud-lab">{t('fraudLab')}</Link>}
      </nav>
      {view === 'board' && <>
        <section aria-labelledby="serve-title"><h2 id="serve-title" className="section-heading">{t('serveNow')}</h2>
          {!board?.serviceQueue?.length && <p className="mb-5">{t('noRecentPayments')}</p>}
          {(board?.serviceQueue || []).map(order => <ServeCard key={order.id} {...{ order, language, t, refresh }} />)}
        </section>
        {!!board?.allOrders?.some(o => o.status === 'LATE_PAID') && <section className="panel mb-4 border-l-8 border-brand">
          <h2 className="section-heading">{t('latePayment')}</h2>
          {board.allOrders.filter(o => o.status === 'LATE_PAID').map(o => <p key={o.id} data-testid={`all-order-${o.id}`}>{o.token} · ₹{o.amount} · {t('latePayment')}</p>)}
        </section>}
        <section className="panel mb-4"><h2 className="section-heading">{t('waiting')}</h2>
          {(board?.waitingOrders || []).map(o => <p className="queue-waiting border-b py-3" key={o.id} data-testid={`pending-order-${o.id}`}>
            <strong>{o.token}</strong> · {(o.items || []).join(', ')} · ₹{o.amount} · {t('waiting')}</p>)}
          {!board?.waitingOrders?.length && <p>{t('noActivePayments')}</p>}
        </section>
        <section className="panel mb-4"><h2 className="section-heading">{t('servedToday')}</h2>
          {(board?.allOrders || []).filter(o => o.servedAt && o.status === 'PAID'
            && o.tokenDate === new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
            .map(o => <p key={o.id}>{o.token} · ₹{o.amount} · {t('served')}</p>)}
        </section>
        <section className="panel"><form onSubmit={check} className="flex flex-wrap items-end gap-3">
          <label className="flex-1">{t('enterToken')}<input className="field-input w-full" value={query} onChange={e => setQuery(e.target.value)} required /></label>
          <button className="secondary-action">{t('check')}</button>
        </form>{quick && <p data-testid="quick-check-result" role="status">{quick.found
          ? `${quick.token || ''} · ${t('orderId')}: ${quick.orderCode} · ₹${quick.amount} · ${quick.status}` : t('notFound')}</p>}</section>
      </>}
      {view === 'menu' && <MenuEditor t={t} />}
      {view === 'cashOrder' && <CashForm {...{ user, t, refresh }} />}
      {view === 'summary' && <section className="panel"><h2 className="section-heading">{t('summary')}</h2>
        <p>{t('verifiedPayments')}: {board?.daySummary?.verifiedCount || 0} · ₹{board?.daySummary?.verifiedAmount || 0}</p>
        <p>{t('cashOrder')}: {board?.daySummary?.cashCount || 0} · ₹{board?.daySummary?.cashAmount || 0}</p>
      </section>}
      {view === 'activity' && <section className="panel"><h2 className="section-heading">{t('activity')}</h2>
        <p>{t('recentScans')}: <span data-testid="scan-count">{activity?.scansLast10Minutes ?? '—'}</span></p></section>}
      {view === 'history' && <section className="panel"><h2 className="section-heading">{t('history')}</h2>
        {(board?.allOrders || []).map(o => <p key={o.id} className={`history-order history-order--${o.status.toLowerCase()}`} data-testid={`all-order-${o.id}`}>
          {o.token} · ₹{o.amount} · {o.status === 'EXPIRED' ? t('expired') : o.status === 'LATE_PAID' ? t('latePayment') : o.status}</p>)}
      </section>}
    </main>
  </div>;
}
