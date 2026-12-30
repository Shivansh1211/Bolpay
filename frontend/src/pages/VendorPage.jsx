import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Store, UtensilsCrossed, ShieldCheck } from 'lucide-react';
import { vendorAPI, orderAPI, publicAPI } from '../services/api';
import Button from '../components/Button';
import Input from '../components/Input';
import { LanguageSelect, useTranslation } from '../i18n';

const StateIcon = ({ state }) => {
  if (state === 'paid') return <span aria-hidden="true">✓</span>;
  if (state === 'expired') return <span aria-hidden="true">×</span>;
  if (state === 'late') return <span aria-hidden="true">!</span>;
  return <span aria-hidden="true">◷</span>;
};

const VendorPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { language, setLanguage, t } = useTranslation();
  const [vendor, setVendor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [amount, setAmount] = useState('');
  const [items, setItems] = useState('');
  const [quantities, setQuantities] = useState({});
  const [custom, setCustom] = useState(false);
  const [order, setOrder] = useState(null);
  const [creating, setCreating] = useState(false);
  const [orderStatus, setOrderStatus] = useState(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const menuItems = vendor?.menu || [];
  const selectedCount = menuItems.reduce((sum, item) => sum + (quantities[item.id] || 0), 0);
  const selectedTotal = menuItems.reduce((sum, item) => sum + Number(item.price) * (quantities[item.id] || 0), 0);

  useEffect(() => {
    const fetchVendor = async () => {
      try {
        const response = await vendorAPI.getBySlug(slug);
        setVendor(response.data);
      } catch {
        setError('vendor');
      } finally {
        setLoading(false);
      }
    };

    let deviceId = localStorage.getItem('bolpay_device_id');
    if (!deviceId) {
      deviceId = `dev_${Math.random().toString(36).substring(2, 15)}`;
      localStorage.setItem('bolpay_device_id', deviceId);
    }

    const trackScan = async () => {
      try {
        await publicAPI.recordScan(slug, deviceId);
      } catch {
        // Scan metrics are best-effort and must not block payment.
      }
    };

    fetchVendor();
    trackScan();
  }, [slug]);

  useEffect(() => {
    if (!order) return undefined;

    const pollStatus = async () => {
      try {
        const { data } = await orderAPI.getStatus(order.orderCode);
        setOrderStatus(data);
        if (data.expiresAt) {
          setTimeLeft(Math.max(0, Math.floor((new Date(data.expiresAt) - Date.now()) / 1000)));
        }
        return Boolean(data.servedAt) || ['EXPIRED', 'LATE_PAID'].includes(data.status);
      } catch {
        return false;
      }
    };

    let interval;
    pollStatus().then((paid) => {
      if (!paid) {
        interval = setInterval(async () => {
          if (await pollStatus()) clearInterval(interval);
        }, 2000);
      }
    });
    const countdown = setInterval(() => setTimeLeft((value) => Math.max(0, value - 1)), 1000);

    return () => {
      clearInterval(interval);
      clearInterval(countdown);
    };
  }, [order]);

  const handleCreateOrder = async (event) => {
    event.preventDefault();
    const menuOrder = !custom && (vendor?.menu || []).length > 0;
    const selected = Object.fromEntries(Object.entries(quantities).filter(([, count]) => count > 0));
    if (creating || (menuOrder ? !Object.keys(selected).length : !amount)) return;

    setError('');
    setCreating(true);
    try {
      const deviceId = localStorage.getItem('bolpay_device_id');
      const response = await orderAPI.create({ vendorSlug: slug, deviceId,
        ...(menuOrder ? { menuQuantities: selected } : { amount: parseFloat(amount), customAmount: true,
          items: items.split('\n').map(item => item.trim()).filter(Boolean) }) });
      sessionStorage.setItem(`bolpay_pickup_${response.data.orderCode}`, response.data.customerKey);
      setOrder(response.data);
      setTimeLeft(Math.max(0, Math.floor((new Date(response.data.expiresAt) - Date.now()) / 1000)));
      window.setTimeout(() => openCheckout(response.data), 500);
    } catch {
      setError('payment');
    } finally {
      setCreating(false);
    }
  };

  const openCheckout = (checkoutOrder = order) => {
    if (!checkoutOrder?.paymentSessionId) return;
    const localDemoHost = ['localhost', '127.0.0.1', 'frontend'].includes(window.location.hostname);
    const publicMockUrl = import.meta.env.VITE_MOCK_URL || (localDemoHost ? window.location.origin : '');
    if (!publicMockUrl) {
      setError('checkoutUnavailable');
      return;
    }
    window.open(`${publicMockUrl.replace(/\/$/, '')}/checkout/${checkoutOrder.paymentSessionId}`, '_blank', 'noopener');
  };

  if (loading) {
    return <div className="app-shell flex min-h-screen items-center justify-center"><p role="status">{t('loading')}</p></div>;
  }

  if (error === 'vendor' || !vendor) {
    return <div className="app-shell flex min-h-screen items-center justify-center"><p role="alert">{t('vendorNotFound')}</p></div>;
  }

  const state = orderStatus?.status === 'PAID' ? 'paid'
    : orderStatus?.status === 'EXPIRED' ? 'expired'
      : orderStatus?.status === 'LATE_PAID' ? 'late' : 'waiting';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="flex items-center gap-3">
            <img src="/brand/bolpay-logo.svg?v=2" alt="" aria-hidden="true" className="h-11 w-auto" />
            <h1 className="sr-only">BolPay</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-small sm:inline">{t('securePayment')}</span>
            <LanguageSelect language={language} setLanguage={setLanguage} />
          </div>
        </div>
      </header>

      <main className="customer-width py-8">
        {!order ? (
          <section className="panel customer-panel" aria-labelledby="payment-title">
            <div className="customer-shop-heading"><span className="shop-avatar"><Store size={23} /></span>
              <div><p className="eyebrow">{t('pay')}</p><h1 id="payment-title">{vendor.businessName}</h1></div></div>
            {vendor.description && <p className="page-intro">{vendor.description}</p>}

            <form onSubmit={handleCreateOrder}>
              {(vendor.menu || []).length > 0 && (
                <fieldset className="mb-4">
                  <legend className="menu-legend"><UtensilsCrossed size={18} />{t('customerMenu')}</legend>
                  {!custom && vendor.menu.map(item => (
                    <div key={item.id} className="menu-item">
                      <div><strong>{item.name}</strong><p>₹{item.price} {item.soldOut && ' · ' + t('soldOut')}</p>
                        {!!quantities[item.id] && <p>{t('subtotal')} ₹{(Number(item.price) * quantities[item.id]).toFixed(2)}</p>}</div>
                      <div className="quantity-control">
                        <button type="button" disabled={item.soldOut || !quantities[item.id]}
                          aria-label={t('removeQuantity', { item: item.name })} onClick={() => setQuantities(q => ({ ...q, [item.id]: Math.max(0, (q[item.id] || 0) - 1) }))}>−</button>
                        <span aria-live="polite" className="quantity-value">{quantities[item.id] || 0}</span>
                        <button type="button" disabled={item.soldOut || (quantities[item.id] || 0) >= 20}
                          aria-label={t('addQuantity', { item: item.name })} onClick={() => setQuantities(q => ({ ...q, [item.id]: Math.min(20, (q[item.id] || 0) + 1) }))}>+</button>
                      </div>
                    </div>
                  ))}
                  <label className="flex items-center gap-3 py-3"><input type="checkbox" checked={custom}
                    onChange={e => setCustom(e.target.checked)} />{t('customAmount')}</label>
                </fieldset>
              )}
              {!custom && menuItems.length > 0 && <div className="cart-total" aria-live="polite">
                <span>{t('selectedItems', { count: selectedCount })}</span>
                <strong>₹{selectedTotal.toFixed(2)}</strong>
              </div>}
              {(custom || (vendor.menu || []).length === 0) && <>
              <p className="field-label">{t('customAmount')}</p>
              <div className="mb-3">
                <Input
                  id="amount"
                  label={t('enterAmount')}
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  prefix="₹"
                  placeholder="0"
                  inputMode="decimal"
                  autoFocus
                  className="amount-value pl-12"
                />
              </div>
              <label className="field-label" htmlFor="order-items">{t('orderItems')}</label>
              <textarea id="order-items" className="mb-3 w-full border p-3" maxLength={3000}
                value={items} onChange={event => setItems(event.target.value)} />
              </>}
              {(custom || !(vendor.menu || []).length) && <p className="mb-5 text-small text-text-secondary">{t('saveAmount')}</p>}
              {error === 'payment' && <p role="alert" className="mb-4 rounded-sm border-l-4 border-status-expired px-3 py-2">{t('paymentError')}</p>}
              <Button type="submit" variant="primary" size="lg"
                disabled={creating || (!custom && menuItems.length > 0 && !selectedCount)} loading={creating} className="w-full">
                {creating ? t('creatingOrder') : t('payNow')}
              </Button>
              <p className="secure-note"><ShieldCheck size={16} />{t('securePayment')}</p>
            </form>
          </section>
        ) : (
          <section className="panel" aria-labelledby="order-state-title">
            <p className="field-label">{t('paymentStatus')}</p>
            <div className={`live-state live-state--${state}`} role="status" aria-live="polite">
              <span className="live-state-icon"><StateIcon state={state} /></span>
              <h1 id="order-state-title" className="m-0 text-inherit">
                {state === 'paid' ? t('paymentVerified')
                  : state === 'expired' ? t('expiredTitle')
                    : state === 'late' ? t('latePayment') : t('waitingForPayment')}
              </h1>
            </div>

            {state === 'late' && (
              <div className="mb-5 border-l-4 border-brand px-3 py-2">
                <strong>{t('notConfirmedYet')}</strong>
                <p className="mt-1">{t('waitOrAsk')}</p>
              </div>
            )}
            {orderStatus?.pickupCode && state === 'paid' && (
              <p className="my-4 border p-4" role="status">{t('pickupCode')}: <strong className="text-2xl">{orderStatus.pickupCode}</strong></p>
            )}
            {orderStatus?.servedAt && <p role="status" className="my-4 font-bold">{t('served')}</p>}

            <span className="field-label">{t('amount')}</span>
            <p className="amount-value mb-5">₹{order.amount}</p>
            <span className="field-label">{state === 'paid' ? t('customerToken') : t('token')}</span>
            <p className="token-value">{order.token}</p>
            {state === 'paid' && <p className="mb-4 text-small font-semibold">{t('tellVendorToken')}</p>}

            {state === 'paid' ? (
              <div className="border-t border-gray-300 pt-4"><p className="text-small font-semibold">{t('showOrderId')}</p><dl className="grid grid-cols-2 gap-4 mt-3">
                <div><dt className="field-label">{t('verifiedAt')}</dt><dd>{orderStatus?.paidAt ? new Date(orderStatus.paidAt).toLocaleTimeString() : '—'}</dd></div>
                <div><dt className="field-label">{t('orderId')}</dt><dd className="break-all font-bold" data-testid="customer-order-id">{order.orderCode}</dd></div>
              </dl></div>
            ) : state === 'expired' ? (
              <p className="border-t border-gray-300 pt-4">{t('askNewToken')}</p>
            ) : (
              <div className="border-t border-gray-300 pt-4">
                <span className="field-label">{t('payBefore')}</span>
                <strong>{timeLeft > 0 ? `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}` : t('paymentWindowExpired')}</strong>
                <p className="mt-4 text-small text-text-secondary">{t('pageUpdates')}</p>
              </div>
            )}

            {state === 'waiting' && (
              <Button variant="primary" size="lg" onClick={() => openCheckout()} className="mt-6 w-full">
                {t('openUpiApp')}
              </Button>
            )}
            <button type="button" className="secondary-action mt-3 w-full" onClick={() => navigate(`/o/${order.orderCode}`)}>
              {t('checkStatus')}
            </button>
          </section>
        )}
      </main>
    </div>
  );
};

export default VendorPage;
