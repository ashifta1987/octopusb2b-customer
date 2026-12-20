import test from 'node:test';
import assert from 'node:assert/strict';
import { cardTitle, minimumOrder } from '../src/lib/catalogue-copy.ts';
import { sectionFor } from '../src/components/shell/nav.ts';

test('catalogue copy preserves unknown products and units of sale', () => {
  assert.equal(cardTitle('Custom model 123'), 'Custom model 123');
  assert.equal(cardTitle('USB-A to USB-C Braided Charging Cable, 1m, Aluminium Shell'), 'Braided USB-A to USB-C cable, 1 m');
  assert.equal(minimumOrder(1, 'pcs'), 'Minimum order: 1 unit');
  assert.equal(minimumOrder(1000), 'Minimum order: 1,000 units');
  assert.equal(minimumOrder(30, 'kg'), 'Minimum order: 30 kg');
});
test('customer labels match the website services and distinguish requests from quotes', () => {
  for (const [href, name] of Object.entries({
    '/sourcing': 'Product sourcing', '/dropshipping': 'Dropshipping', '/turnkey': 'Business setup',
    '/pools': 'Group buying', '/brand/new': 'Build your brand', '/rfq': 'Quote requests',
    '/quotes': 'Quotes', '/verification': 'Account verification',
  })) assert.equal(sectionFor(href).label, name);
});
