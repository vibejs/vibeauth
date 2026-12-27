import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('docs/errors.md says how to fix each error', () => {
  const codes = readFileSync('src/shared/errors.ts', 'utf8').match(/VIBEAUTH_[A-Z_]+/g);
  const page = readFileSync('docs/errors.md', 'utf8');
  expect(page.match(/(?<=^## `)\w+(?=`\n\n.+\n\n- )/gm)).toEqual(codes);
});
