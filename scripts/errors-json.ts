import { globSync, readFileSync, writeFileSync } from 'node:fs';

// `vibejs explain <code>` prints the section of the code in docs/errors.md.
const files = globSync('src/**/*.ts', { exclude: ['**/*.test.ts'] });
const source = files.map((file) => readFileSync(file, 'utf8')).join('\n');
const codes = [...new Set(source.match(/VIBEAUTH_[A-Z_]+/g))];
const page = readFileSync('docs/errors.md', 'utf8');
const url = 'https://github.com/vibejs/vibeauth/blob/main/docs/errors.md';
const entries = codes.map((code) => {
  const section = new RegExp(`^## \`${code}\`\n\n(.+)\n\n((?:- .+\n)+)`, 'm').exec(page);
  if (section === null) throw new Error(`docs/errors.md does not say how to fix ${code}.`);
  const [, message, list] = section;
  const fixes = list.trimEnd().replaceAll(/^- /gm, '').split('\n');
  const docs = `${url}#${code.toLowerCase()}`;
  return [code, { title: message.split('. ')[0], message, fixes, docs }];
});
writeFileSync('dist/errors.json', JSON.stringify(Object.fromEntries(entries), null, 2));
