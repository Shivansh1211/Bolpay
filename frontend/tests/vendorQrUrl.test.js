import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildVendorQrUrl } from '../src/services/vendorQrUrl.js';

test('QR links use the current deployment origin and a single route separator', () => {
  assert.equal(buildVendorQrUrl('https://bolpay-phi.vercel.app/', 'chai-stall'),
    'https://bolpay-phi.vercel.app/v/chai-stall');
  assert.equal(buildVendorQrUrl('http://localhost:5173', 'chai-stall'),
    'http://localhost:5173/v/chai-stall');
});

test('QR links encode the vendor slug as one path segment', () => {
  assert.equal(buildVendorQrUrl('https://example.com', 'chai/stall'),
    'https://example.com/v/chai%2Fstall');
});
