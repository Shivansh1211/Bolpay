export const SALES_ZONE = 'Asia/Kolkata';
const salesClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: SALES_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', hourCycle: 'h23',
});

export function salesDateParts(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(salesClock.formatToParts(date).map(p => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

export function buildSalesAnalytics(orders = [], day) {
  const days = new Map();
  const hours = Array.from({ length: 24 }, () => 0);
  const products = new Map();
  let revenue = 0, count = 0, digital = 0, cash = 0;
  for (const order of orders) {
    if (!['PAID', 'CASH'].includes(order.status)) continue;
    const time = salesDateParts(order.salesAt);
    const amount = Number(order.amount);
    if (!time || !Number.isFinite(amount) || amount <= 0) continue;
    const total = days.get(time.day) || { day: time.day, revenue: 0, count: 0 };
    total.revenue += amount;
    total.count++;
    days.set(time.day, total);
    if (time.day !== day) continue;
    revenue += amount;
    count++;
    if (order.status === 'CASH') cash += amount;
    else digital += amount;
    hours[time.hour]++;
    if (!order.customAmount) for (const item of order.items || []) {
      const match = /^(\d+) × (.+)$/.exec(item);
      if (match) products.set(match[2], (products.get(match[2]) || 0) + Number(match[1]));
    }
  }
  const peak = Math.max(...hours);
  return {
    revenue, count, digital, cash, hours, peakHour: peak ? hours.indexOf(peak) : null,
    products: [...products].map(([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)),
    days: [...days.values()].sort((a, b) => b.day.localeCompare(a.day)),
  };
}

export const formatRupees = amount => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 2,
}).format(amount);
