import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('the service worker precaches every code file', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const dir of ['src', 'src/tabs']) {
    for (const f of readdirSync(new URL(`../${dir}/`, import.meta.url))) {
      if (f.endsWith('.js')) assert.ok(sw.includes(`"${dir}/${f}"`), `${dir}/${f} missing from SHELL`);
    }
  }
});
