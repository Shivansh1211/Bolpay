import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

test('Hindi library contains each digit and amount as a nonempty MP3', () => {
  const manifest = JSON.parse(readFileSync(new URL('../src/services/announcementClips.json', import.meta.url)));
  const expected = ['token.mp3', 'token-quick.mp3', 'thanks.mp3',
    ...Array.from({ length: 10 }, (_, i) => `digit-${i}.mp3`),
    ...Array.from({ length: 10 }, (_, i) => `digit-quick-${i}.mp3`),
    ...Array.from({ length: 10 }, (_, i) => `digit-final-${i}.mp3`),
    ...Array.from({ length: 999 }, (_, i) => `amount-${i + 1}.mp3`)];
  assert.deepEqual([...manifest].sort(), expected.sort());
  for (const name of manifest) {
    assert.ok(statSync(new URL(`../public/audio/hi/${name}`, import.meta.url)).size > 100, name);
  }
});
