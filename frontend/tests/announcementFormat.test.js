import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announcementText, clipNames } from '../src/services/announcementFormat.js';

test('speaks token digits twice without item names', () => {
  assert.equal(announcementText({ token: '4721', amount: 40, items: ['Chai'] }),
    'टोकन चार, सात, दो, एक। टोकन चार, सात, दो, एक। 40 रुपये मिले।');
});

test('selects sequential clips and falls back for unsupported amounts', () => {
  assert.deepEqual(clipNames({ token: '4721', amount: 40 }),
    ['token.wav', 'digit-4.wav', 'digit-7.wav', 'digit-2.wav', 'digit-1.wav',
      'digit-4.wav', 'digit-7.wav', 'digit-2.wav', 'digit-1.wav', 'amount-40.wav']);
  assert.deepEqual(clipNames({ token: '4721', amount: 40.5 }), []);
  assert.deepEqual(clipNames({ token: 'T0001', amount: 40 }), []);
});
