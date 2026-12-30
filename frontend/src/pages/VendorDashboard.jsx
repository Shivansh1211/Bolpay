import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LayoutGrid, UtensilsCrossed, Banknote, BarChart3, Activity, History, QrCode,
  ShieldCheck, Volume2, LogOut, Radio, BellRing, Clock3, Search, Store, CheckCheck,
  ArrowUpRight } from 'lucide-react';
import { useAuth } from '../contexts/useAuth';
import { connectWebSocket, disconnectWebSocket } from '../services/websocket';
import api, { vendorAPI } from '../services/api';
import { LanguageSelect, useTranslation } from '../i18n';
import { enableSound, queueAnnouncement } from '../services/announcement';
import SalesInsights from '../components/SalesInsights';
import { formatRupees } from '../services/salesAnalytics';

function OrderDetails({ order, t }) {
  const statusKey = { PAID: 'paid', CASH: 'cashOrder', PENDING: 'waiting',
    EXPIRED: 'expired', LATE_PAID: 'latePayment' }[order.status];
  return <article className="order-detail">
    <div className="order-detail-heading"><strong>{t('token')} {order.token}</strong>
      <strong>{formatRupees(Number(order.amount) || 0)}</strong></div>
    <p>{(order.items || []).join(' · ') || t('customAmount')}</p>
    <p className="muted-copy">{statusKey ? t(statusKey) : order.status} · {t('orderId')} {order.orderCode}</p>
    {order.salesAt && !Number.isNaN(new Date(order.salesAt).getTime()) &&
      <p className="muted-copy">{new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
      }).format(new Date(order.salesAt))} IST</p>}
  </article>;
}

function ServeCard({ order, t, refresh }) {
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
      <button type="button" className="secondary-action" onClick={() => queueAnnouncement(order)}><Volume2 size={16} />{t('replay')}</button>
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
  const [voice, setVoice] = useState(false);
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
          .forEach(o => queueAnnouncement(o));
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
  useEffect(() => {
    if (view !== 'activity') return undefined;
    let active = true;
    const refreshActivity = () => api.get('/api/vendor/activity')
      .then(r => { if (active) setActivity(r.data); })
      .catch(() => { if (active) setActivity(null); });
    refreshActivity();
    const timer = setInterval(refreshActivity, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [view]);
  if (loading || !user) return <main role="status">{t('loading')}</main>;
  const tabs = [
    ['board', LayoutGrid], ['menu', UtensilsCrossed], ['cashOrder', Banknote],
    ['summary', BarChart3], ['activity', Activity], ['history', History],
  ];
  const selectView = tab => {
    setView(tab);
  };
  const served = (board?.allOrders || []).filter(o => o.servedAt && o.status === 'PAID'
    && o.tokenDate === new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));

  return <div className="app-shell workspace-shell">
    <aside className="workspace-sidebar">
      <div className="workspace-brand"><img src="/brand/bolpay-mark.svg?v=2" alt="" className="brand-mark" />
        <div><h2>BolPay</h2><span>{t('shopWorkspace')}</span></div></div>
      <div className="sidebar-label">{t('operations')}</div>
      <nav className="workspace-nav" aria-label={t('vendorBoard')}>
        {tabs.map(([tab, Icon]) => <button key={tab} className={'nav-item' + (view === tab ? ' is-active' : '')}
          aria-current={view === tab ? 'page' : undefined} onClick={() => selectView(tab)}>
          <Icon size={19} aria-hidden="true" /><span>{t(tab)}</span></button>)}
      </nav>
      <div className="sidebar-tools"><div className="sidebar-label">{t('tools')}</div>
        <nav className="workspace-nav" aria-label={t('tools')}>
          <Link className="nav-item" to="/vendor/qr"><QrCode size={19} aria-hidden="true" /><span>{t('printQr')}</span><ArrowUpRight className="nav-arrow" size={15} /></Link>
          {board?.labEnabled && <Link className="nav-item" to="/vendor/fraud-lab"><ShieldCheck size={19} aria-hidden="true" /><span>{t('fraudLab')}</span><ArrowUpRight className="nav-arrow" size={15} /></Link>}
        </nav>
      </div>
      <div className="sidebar-account"><span className="shop-avatar"><Store size={20} /></span>
        <div className="min-w-0"><strong>{user.businessName}</strong><span>{t('vendorBoard')}</span></div>
        <button className="icon-button" aria-label={t('logout')} title={t('logout')} onClick={() => { logout(); navigate('/login'); }}><LogOut size={18} /></button>
      </div>
    </aside>
    <div className="workspace-content">
      <header className="workspace-topbar">
        <div className="workspace-breadcrumb"><span>{t('vendorBoard')}</span><span aria-hidden="true">/</span><strong>{t(view)}</strong></div>
        <div className="workspace-controls"><LanguageSelect language={language} setLanguage={setLanguage} />
          <button className="secondary-action voice-control" aria-pressed={voice} onClick={() => {
            if (!voice) enableSound();
            setVoice(!voice);
          }}><Volume2 size={17} />{voice ? t('soundOn') : t('soundEnable')}</button>
          <button className="icon-button mobile-logout" aria-label={t('logout')} onClick={() => { logout(); navigate('/login'); }}><LogOut size={18} /></button>
        </div>
      </header>
      <main className="workspace-main">
        <div className="workspace-heading"><div><p className="eyebrow">{user.businessName}</p>
          <h1>{view === 'board' ? t('liveBoard') : t(view)}</h1>
          {view === 'board' && <p className="page-intro">{t('boardIntro')}</p>}
          {view === 'menu' && <p className="page-intro">{t('menuIntro')}</p>}
          {view === 'summary' && <p className="page-intro">{t('summaryIntro')}</p>}
        </div>
        {view === 'board' && <span className={'connection-pill' + ((!live || failed) ? ' is-offline' : '')}>
          <span className="status-dot" />{live && !failed ? t('live') : t('waiting')}</span>}
        </div>
        {(!live || failed) && <p role="status" className="offline-notice">{t('offline')}</p>}
        {view === 'board' && <>
          <div className="board-layout">
            <section className="panel serve-panel" aria-labelledby="serve-title">
              <div className="panel-heading"><span className="panel-icon"><BellRing size={20} /></span>
                <div><h2 id="serve-title" className="section-heading">{t('serveNow')}</h2></div>
                <span className="count-badge">{board?.serviceQueue?.length || 0}</span></div>
              {!board?.serviceQueue?.length && <div className="empty-state">
                <span className="empty-icon"><Radio size={25} /></span><strong>{t('noRecentPayments')}</strong><p>{t('queueEmpty')}</p></div>}
              {(board?.serviceQueue || []).map(order => <ServeCard key={order.id} {...{ order, language, t, refresh }} />)}
            </section>
            <div className="board-side">
              <section className="panel"><div className="panel-heading"><span className="panel-icon amber"><Clock3 size={19} /></span>
                <h2 className="section-heading">{t('waiting')}</h2><span className="count-badge">{board?.waitingOrders?.length || 0}</span></div>
                {(board?.waitingOrders || []).map(o => <p className="queue-waiting border-b py-3" key={o.id} data-testid={'pending-order-' + o.id}>
                  <strong>{o.token}</strong> · {(o.items || []).join(', ')} · ₹{o.amount} · {t('waiting')}</p>)}
                {!board?.waitingOrders?.length && <p className="muted-copy">{t('waitingEmpty')}</p>}
              </section>
              <section className="panel"><div className="panel-heading"><span className="panel-icon"><CheckCheck size={19} /></span>
                <h2 className="section-heading">{t('servedToday')}</h2><span className="count-badge">{served.length}</span></div>
                {served.length ? served.map(o => <p key={o.id}>{o.token} · ₹{o.amount} · {t('served')}</p>)
                  : <p className="muted-copy">{t('servedEmpty')}</p>}
              </section>
            </div>
          </div>
          {!!board?.allOrders?.some(o => o.status === 'LATE_PAID') && <section className="panel late-panel">
            <h2 className="section-heading">{t('latePayment')}</h2>
            {board.allOrders.filter(o => o.status === 'LATE_PAID').map(o => <p key={o.id} data-testid={'all-order-' + o.id}>{o.token} · ₹{o.amount} · {t('latePayment')}</p>)}
          </section>}
          <section className="panel quick-panel"><div className="panel-heading"><span className="panel-icon"><Search size={19} /></span>
            <h2 className="section-heading">{t('quickCheck')}</h2></div>
            <form onSubmit={check} className="flex flex-wrap items-end gap-3">
              <label className="flex-1">{t('enterToken')}<input className="field-input w-full" value={query} onChange={e => setQuery(e.target.value)} required /></label>
              <button className="primary-action">{t('check')}</button>
            </form>{quick && <p data-testid="quick-check-result" role="status">{quick.found
              ? (quick.token || '') + ' · ' + t('orderId') + ': ' + quick.orderCode + ' · ₹' + quick.amount + ' · ' + quick.status : t('notFound')}</p>}
          </section>
        </>}
        {view === 'menu' && <MenuEditor t={t} />}
        {view === 'cashOrder' && <CashForm {...{ user, t, refresh }} />}
        {view === 'summary' && <SalesInsights orders={board?.allOrders || []} t={t} />}
        {view === 'activity' && <div className="insights-layout">
          <section className="panel"><h2 className="section-heading">{t('paymentActivity')}</h2>
            <p className="muted-copy">{t('payerReferenceNote')}</p>
            {(board?.allOrders || []).filter(o => ['PAID', 'CASH', 'LATE_PAID'].includes(o.status))
              .slice(0, 30).map(o => <OrderDetails key={o.id} order={o} t={t} />)}
            {!(board?.allOrders || []).some(o => ['PAID', 'CASH', 'LATE_PAID'].includes(o.status)) &&
              <p className="muted-copy">{t('noSales')}</p>}
          </section>
          <section className="panel"><p>{t('recentScans')}: <span data-testid="scan-count">{activity?.scansLast10Minutes ?? '—'}</span></p></section>
        </div>}
        {view === 'history' && <div className="insights-layout">
          <section className="panel"><h2 className="section-heading">{t('allOrders')}</h2>
            {(board?.allOrders || []).map(o => <div key={o.id} data-testid={'all-order-' + o.id}>
              <OrderDetails order={o} t={t} /></div>)}
          </section>
          <SalesInsights orders={board?.allOrders || []} history t={t} />
        </div>}
      </main>
    </div>
  </div>;
}
