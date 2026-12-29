import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterOrders, itemCount, NO_FILTERS, type MyOrder } from '@/lib/my-orders';

const NOW = Date.parse('2026-12-29T10:00:00Z');
const orders: MyOrder[] = [
  { order_number: 'A', order_status: 'DELIVERED', placed_at: '2026-01-10T10:00:00Z', total_amount: 3000, items: [{ product_name: 'Arsenal', quantity: 2 }] },
  { order_number: 'B', order_status: 'SHIPPED', placed_at: '2026-12-20T10:00:00Z', total_amount: 1000, items: [{ product_name: 'Liverpool' }] },
  { order_number: 'C', order_status: 'CANCELLED', placed_at: '2026-11-01T10:00:00Z', total_amount: 2000 },
];
const ids = (f: Partial<typeof NO_FILTERS>) => filterOrders(orders, { ...NO_FILTERS, ...f }, NOW).map((o) => o.order_number);

test('filters and sorts orders', () => {
  assert.deepEqual(ids({}), ['B', 'C', 'A']);
  assert.deepEqual(ids({ status: 'shipped' }), ['B']);
  assert.deepEqual(ids({ query: 'arsenal' }), ['A']);
  assert.deepEqual(ids({ period: '30' }), ['B']);
  assert.deepEqual(ids({ sort: 'high' }), ['A', 'C', 'B']);
  assert.equal(itemCount(orders[0]), 2);
});
