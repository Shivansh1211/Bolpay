import { useState } from 'react';
import { buildSalesAnalytics, formatRupees, salesDateParts } from '../services/salesAnalytics';

const hourLabel = hour => `${String(hour).padStart(2, '0')}:00`;

export default function SalesInsights({ orders, history = false, t }) {
  const today = salesDateParts(new Date())?.day;
  const [selectedDay, setSelectedDay] = useState(today);
  const all = buildSalesAnalytics(orders, selectedDay);
  const max = Math.max(1, ...all.hours);
  const dates = [...new Set([today, ...all.days.map(d => d.day)])].sort().reverse();
  return <div className="insights-layout">
    <section className="panel">
      <div className="insights-heading"><div><h2 className="section-heading">{t('salesInsights')}</h2>
        <p className="muted-copy">{t('salesZone')}</p></div>
        {history && <label>{t('salesDay')} <select className="field-input" value={selectedDay}
          onChange={e => setSelectedDay(e.target.value)}>{dates.map(day => <option key={day}>{day}</option>)}</select></label>}
      </div>
      <div className="sales-metrics">
        <div><span>{t('recordedSales')}</span><strong>{formatRupees(all.revenue)}</strong></div>
        <div><span>{t('salesOrders')}</span><strong>{all.count}</strong></div>
        <div><span>{t('averageOrder')}</span><strong>{formatRupees(all.count ? all.revenue / all.count : 0)}</strong></div>
        <div><span>{t('peakHour')}</span><strong>{all.peakHour === null ? '—' : hourLabel(all.peakHour)}</strong></div>
      </div>
      <div className="sales-breakdown"><span>{t('verifiedPayments')} {formatRupees(all.digital)}</span>
        <span>{t('cashOrder')} {formatRupees(all.cash)}</span></div>
    </section>
    <section className="panel">
      <h2 className="section-heading">{t('hourlyOrders')}</h2>
      <p className="muted-copy">{t('hourlyHint')}</p>
      <div className="sales-chart" role="img" aria-label={all.hours.map((n, h) => `${hourLabel(h)}: ${n}`).join(', ')}>
        {all.hours.map((n, h) => <div className="sales-bar-slot" key={h} title={`${hourLabel(h)} · ${n}`}>
          <div className="sales-bar" style={{ height: `${n / max * 100}%` }} />
        </div>)}
      </div>
      <div className="chart-labels"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>
      <details className="mt-3"><summary>{t('hourlyDetails')}</summary>
        <ul className="hour-details">{all.hours.map((n, h) => <li key={h}>{hourLabel(h)} · {n}</li>)}</ul>
      </details>
    </section>
    <section className="panel"><h2 className="section-heading">{t('topProducts')}</h2>
      {all.products.length ? <ol className="insights-list">{all.products.slice(0, 10).map(p =>
        <li key={p.name}><span>{p.name}</span><strong>{p.quantity}</strong></li>)}</ol> : <p className="muted-copy">{t('noProductSales')}</p>}
    </section>
    {history && <section className="panel"><h2 className="section-heading">{t('dailyEarnings')}</h2>
      <p className="muted-copy">{t('grossSalesNote')}</p>
      {all.days.length ? <ul className="insights-list">{all.days.map(d => <li key={d.day}>
        <span>{d.day} · {d.count} {t('salesOrders')}</span><strong>{formatRupees(d.revenue)}</strong></li>)}</ul>
        : <p className="muted-copy">{t('noSales')}</p>}
    </section>}
  </div>;
}
