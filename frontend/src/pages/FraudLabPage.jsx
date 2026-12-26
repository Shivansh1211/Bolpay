import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowLeft } from 'lucide-react';
import api from '../services/api';
import { useTranslation } from '../i18n';

export default function FraudLabPage() {
  const { t } = useTranslation();
  const [board, setBoard] = useState(null);
  const [code, setCode] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/api/vendor/board').then(r => setBoard(r.data)).catch(() => setBoard({ labEnabled: false })); }, []);
  const run = async scenario => {
    setBusy(true); setResult(null);
    try {
      const response = await api.post(`/api/vendor/fraud-lab/${scenario}`, { orderCode: code });
      setResult({ http: response.status, body: response.data });
    } catch (error) {
      setResult({ http: error.response?.status || 0, body: error.response?.data || { error: 'Connection failed' } });
    } finally { setBusy(false); }
  };
  if (!board) return <main role="status">{t('loading')}</main>;
  return <main className="app-shell min-h-screen"><div className="tool-layout py-8">
    <Link className="secondary-action" to="/vendor/dashboard"><ArrowLeft size={17} />{t('vendorBoard')}</Link>
    <div className="tool-heading"><span className="panel-icon"><ShieldCheck size={22} /></span>
      <div><p className="eyebrow">{t('tools')}</p><h1>{t('fraudLab')}</h1></div></div>
    {!board.labEnabled ? <p role="alert">{t('labUnavailable')}</p> : <section className="panel space-y-4">
      <p>{t('labNotice')}</p>
      <label className="field-label">{t('labOrder')}
        <select className="field-input w-full" value={code} onChange={e => setCode(e.target.value)}>
          <option value="">{t('labSelect')}</option>
          {(board.allOrders || []).map(o => <option key={o.id} value={o.orderCode}>{o.token} · {o.status} · ₹{o.amount}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-3">
        {Object.entries({ fake: 'labFake', forged: 'labForged', duplicate: 'labDuplicate',
          wrong_amount: 'labWrong', late: 'labLate', 'second-serve': 'labServe' }).map(([key, label]) =>
          <button key={key} disabled={!code || busy} className="secondary-action" onClick={() => run(key)}>{t(label)}</button>)}
      </div>
      {result && <div role="status" className="border p-3"><strong>HTTP {result.http}</strong>
        {result.body?.displayClaim && <p className="text-xl">Simulated display: {result.body.displayClaim}</p>}
        <pre className="overflow-auto whitespace-pre-wrap">{JSON.stringify(result.body, null, 2)}</pre>
      </div>}
    </section>}
  </div></main>;
}
