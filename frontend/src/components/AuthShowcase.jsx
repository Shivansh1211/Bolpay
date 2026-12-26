import { ArrowUpRight, Check, Layers3, Radio } from 'lucide-react';

export default function AuthShowcase({ language }) {
  const hi = language === 'hi';
  return <aside className="auth-showcase" aria-label={hi ? 'बोलपे परिचय' : 'About BolPay'}>
    <div className="showcase-grid" aria-hidden="true" />
    <div className="showcase-content">
      <div className="showcase-kicker"><span className="status-dot" />{hi ? 'स्टॉल संचालन' : 'Stall operations'}</div>
      <h1>{hi ? 'हर भुगतान का सही ऑर्डर से मिलान।' : 'Every payment, matched to an order.'}</h1>
      <p>{hi ? 'टोकन, आइटम और भुगतान एक ही जगह देखें।' : 'Keep tokens, items and verified payments together in one clear queue.'}</p>
      <div className="showcase-preview" aria-hidden="true">
        <div className="preview-top"><span><Layers3 size={17} /> BolPay</span><span className="preview-live"><Radio size={13} /> Live</span></div>
        <div className="preview-ticket"><div><small>Token</small><strong>A-024</strong></div><span><Check size={15} /> Paid</span></div>
        <div className="preview-bottom"><span>Order queue</span><ArrowUpRight size={17} /></div>
      </div>
    </div>
  </aside>;
}
