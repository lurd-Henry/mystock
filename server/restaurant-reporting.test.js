import test from 'node:test';
import assert from 'node:assert/strict';
import { convertMeasure, recipeConsumption, reportDate, summarizeReport, reportCsv } from './restaurant-reporting.js';

test('recipe quantities convert to stock units and combine repeated ingredients', () => {
  const result = recipeConsumption(10, [
    { stockId: 'rice', name: 'Rice', quantityPerServing: 250, unit: 'g', stockUnit: 'kg' },
    { stockId: 'chicken', name: 'Chicken', quantityPerServing: 200, unit: 'g', stockUnit: 'kg' },
    { stockId: 'oil', name: 'Oil', quantityPerServing: 30, unit: 'ml', stockUnit: 'litres' }
  ]);
  assert.deepEqual(result.map(r => r.quantity), [2.5, 2, 0.3]);
  assert.throws(() => convertMeasure(1, 'kg', 'litres'));
});
test('report dates follow the restaurant timezone', () => {
  assert.equal(reportDate('2026-12-17T23:30:00Z', 'Africa/Lagos'), '2026-12-18');
});
test('reports retain historical prices and separate spoilage from consumption', () => {
  const report = summarizeReport({
    start: '2026-12-17', end: '2026-12-17', timezone: 'Africa/Lagos',
    sales: [
      { foodId: 'rice', name: 'Rice', quantity: 2, unitPriceKobo: 150000, occurredAt: '2026-12-17T10:00:00Z' },
      { foodId: 'rice', name: 'Rice', quantity: 1, unitPriceKobo: 170000, occurredAt: '2026-12-17T11:00:00Z' }
    ],
    movements: [
      { stockId: 'rice', name: 'Rice', unit: 'kg', before: 10, after: 8, type: 'consumed', occurredAt: '2026-12-17T10:00:00Z' },
      { stockId: 'rice', name: 'Rice', unit: 'kg', before: 8, after: 7, type: 'spoilage', occurredAt: '2026-12-17T11:00:00Z' }
    ]
  });
  assert.equal(report.meals, 3);
  assert.equal(report.revenueKobo, 470000);
  assert.equal(report.food.length, 2);
  assert.equal(report.stock[0].consumed, 2);
  assert.equal(report.stock[0].spoilage, 1);
  assert.equal(report.stock[0].closing, 7);
  assert.match(reportCsv(report), /Revenue \(NGN\)/);
});
