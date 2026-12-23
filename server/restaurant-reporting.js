// Calculations for recorded sales and confirmed stock movements.
// Prices are stored in kobo and quantities in the units recorded at the time.
const units = {
  kg: ['mass', 1000], g: ['mass', 1],
  litres: ['volume', 1000], ml: ['volume', 1],
  pieces: ['count', 1], pack: ['pack', 1], crate: ['crate', 1],
  carton: ['carton', 1], bag: ['bag', 1], bottle: ['bottle', 1],
  box: ['box', 1], tray: ['tray', 1], set: ['set', 1], pair: ['pair', 1]
};
const round = n => Math.round(n * 1000) / 1000;
function nonnegative(value, label) {
  const n = Number(value);
  if (value == null || value === '' || !Number.isFinite(n) || n < 0)
    throw new Error('Invalid ' + label);
  return n;
}
export function convertMeasure(quantity, from, to) {
  const n = nonnegative(quantity, 'quantity');
  if (!units[from] || !units[to] || units[from][0] !== units[to][0])
    throw new Error('Incompatible measurement units');
  return round(n * units[from][1] / units[to][1]);
}
export function recipeConsumption(servings, recipe) {
  if (!Number.isSafeInteger(servings) || servings <= 0) throw new Error('Enter whole servings');
  const totals = new Map();
  for (const line of recipe) {
    const perServing = nonnegative(line.quantityPerServing, 'recipe quantity');
    const quantity = convertMeasure(perServing * servings, line.unit, line.stockUnit);
    const previous = totals.get(line.stockId);
    if (previous && previous.unit !== line.stockUnit) throw new Error('Inconsistent stock unit');
    totals.set(line.stockId, {
      stockId: line.stockId, name: line.name, category: line.category,
      unit: line.stockUnit, quantity: round((previous?.quantity || 0) + quantity)
    });
  }
  return [...totals.values()];
}
export function reportDate(timestamp, timezone) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) throw new Error('Invalid timestamp');
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const part = type => parts.find(p => p.type === type).value;
  return part('year') + '-' + part('month') + '-' + part('day');
}
export function summarizeReport({ sales = [], movements = [], start, end, timezone, foodId, stockId }) {
  const food = new Map(), days = new Map(), stock = new Map();
  let meals = 0, revenueKobo = 0;
  const within = date => date >= start && date <= end;
  for (const sale of sales) {
    const date = reportDate(sale.occurredAt, timezone);
    if (!within(date) || (foodId && sale.foodId !== foodId)) continue;
    const quantity = nonnegative(sale.quantity, 'sales quantity');
    const price = nonnegative(sale.unitPriceKobo, 'price');
    if (!Number.isSafeInteger(quantity) || !Number.isSafeInteger(price) ||
        !Number.isSafeInteger(quantity * price)) throw new Error('Invalid sales amount');
    const revenue = quantity * price;
    const key = JSON.stringify([sale.foodId, price]);
    const entry = food.get(key) || { foodId: sale.foodId, name: sale.name, unitPriceKobo: price, quantity: 0, revenueKobo: 0 };
    entry.quantity += quantity; entry.revenueKobo += revenue; food.set(key, entry);
    const daily = days.get(date) || { date, meals: 0, revenueKobo: 0 };
    daily.meals += quantity; daily.revenueKobo += revenue; days.set(date, daily);
    meals += quantity; revenueKobo += revenue;
  }
  // Movement balances must be supplied in chronological order for each stock item.
  for (const m of movements) {
    const date = reportDate(m.occurredAt, timezone);
    if (!within(date) || (stockId && m.stockId !== stockId) || (foodId && m.foodId !== foodId)) continue;
    const key = JSON.stringify([m.stockId, m.unit]);
    const before = nonnegative(m.before, 'opening balance'), after = nonnegative(m.after, 'closing balance');
    const entry = stock.get(key) || {
      stockId: m.stockId, name: m.name, category: m.category, unit: m.unit,
      opening: before, received: 0, consumed: 0, spoilage: 0, adjustment: 0, closing: before
    };
    const difference = round(after - before);
    if (m.type === 'received' && difference >= 0) entry.received = round(entry.received + difference);
    else if (m.type === 'consumed' && difference <= 0) entry.consumed = round(entry.consumed - difference);
    else if (m.type === 'spoilage' && difference <= 0) entry.spoilage = round(entry.spoilage - difference);
    else entry.adjustment = round(entry.adjustment + difference);
    entry.closing = after; stock.set(key, entry);
  }
  return {
    start, end, timezone, currency: 'NGN', meals, revenueKobo,
    food: [...food.values()].sort((a,b) => b.quantity - a.quantity),
    daily: [...days.values()].sort((a,b) => a.date.localeCompare(b.date)),
    stock: [...stock.values()]
  };
}
export function reportCsv(report) {
  const escape = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  const rows = [
    ['Report period', report.start, report.end], ['Currency', report.currency],
    ['Food item', 'Quantity sold', 'Unit price (NGN)', 'Revenue (NGN)'],
    ...report.food.map(f => [f.name, f.quantity, (f.unitPriceKobo / 100).toFixed(2), (f.revenueKobo / 100).toFixed(2)]),
    ['Total', report.meals, '', (report.revenueKobo / 100).toFixed(2)],
    [], ['Stock item', 'Category', 'Unit', 'Opening', 'Received', 'Consumed', 'Spoilage', 'Adjustment', 'Closing'],
    ...report.stock.map(s => [s.name, s.category, s.unit, s.opening, s.received, s.consumed, s.spoilage, s.adjustment, s.closing]),
    [], ['Date', 'Meals sold', 'Revenue (NGN)'],
    ...report.daily.map(d => [d.date, d.meals, (d.revenueKobo / 100).toFixed(2)])
  ];
  return '\uFEFF' + rows.map(row => row.map(escape).join(',')).join('\r\n');
}
