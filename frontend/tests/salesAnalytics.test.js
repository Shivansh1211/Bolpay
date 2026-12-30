import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSalesAnalytics, salesDateParts } from '../src/services/salesAnalytics.js';

test('sales use India day and hour, including midnight rollover', () => {
  assert.deepEqual(salesDateParts('2026-12-29T19:00:00Z'), { day: '2026-12-30', hour: 0 });
  assert.equal(salesDateParts('invalid'), null);
});

test('counts paid and cash sales, peak hour, products and daily totals', () => {
  const orders = [
    { status: 'PAID', amount: '80', salesAt: '2026-12-30T05:00:00Z', items: ['2 × Tea'] },
    { status: 'PAID', amount: 40, salesAt: '2026-12-30T05:20:00Z', items: ['1 × Tea'] },
    { status: 'CASH', amount: 50, salesAt: '2026-12-30T06:00:00Z', customAmount: true },
    { status: 'LATE_PAID', amount: 900, salesAt: '2026-12-30T05:00:00Z' },
    { status: 'PENDING', amount: 500 },
    { status: 'PAID', amount: 20, salesAt: '2026-12-29T05:00:00Z' },
  ];
  const result = buildSalesAnalytics(orders, '2026-12-30');
  assert.equal(result.revenue, 170);
  assert.equal(result.digital, 120);
  assert.equal(result.cash, 50);
  assert.equal(result.count, 3);
  assert.equal(result.peakHour, 10);
  assert.deepEqual(result.products, [{ name: 'Tea', quantity: 3 }]);
  assert.deepEqual(result.days.map(d => d.revenue), [170, 20]);
});
