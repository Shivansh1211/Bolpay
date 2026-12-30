import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announcementText, clipNames } from '../src/services/announcementFormat.js';

test('speaks the token once, followed by the amount and thanks', () => {
  assert.equal(announcementText({ token: '4721', amount: 40, items: ['Chai'] }),
    'टोकन चार सात दो एक से 40 रुपये मिले। धन्यवाद।');
});

test('selects sequential clips and falls back for unsupported amounts', () => {
  assert.deepEqual(clipNames({ token: '4721', amount: 40 }),
    ['token-quick.mp3', 'digit-quick-4.mp3', 'digit-quick-7.mp3', 'digit-quick-2.mp3',
      'digit-final-1.mp3', 'amount-40.mp3', 'thanks.mp3']);
  assert.deepEqual(clipNames({ token: '0010', amount: 800 }),
    ['token-quick.mp3', 'digit-quick-0.mp3', 'digit-quick-0.mp3', 'digit-quick-1.mp3',
      'digit-final-0.mp3', 'amount-800.mp3', 'thanks.mp3']);
  assert.deepEqual(clipNames({ token: '4721', amount: 40.5 }), []);
  assert.deepEqual(clipNames({ token: 'T0001', amount: 40 }), []);
});
