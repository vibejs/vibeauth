import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

// Type-checks the quick starts next to stand-ins for the files that they import.
const folder = 'examples/basic/.docs';
const files: Record<string, string> = {
  'App.vibe': '<template><p>App</p></template>\n',
  'app.module.ts': 'export class AppModule {}\n',
  'auth.ts': "import { betterAuth } from 'better-auth';\nexport const auth = betterAuth({});\n",
  'tsconfig.json': JSON.stringify({ extends: '../tsconfig.json', include: ['*'] }),
};
for (const page of ['README.md', 'docs/getting-started.md']) {
  const examples = [...readFileSync(page, 'utf8').matchAll(/```ts\n([\s\S]*?)```/g)];
  if (examples.length === 0) throw new Error(`${page} has no example to check.`);
  for (const [i, [, code = '']] of examples.entries())
    files[`${page.replaceAll(/\W+/g, '-')}-${i}.ts`] = code;
}
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder);
for (const [name, text] of Object.entries(files)) writeFileSync(`${folder}/${name}`, text);
execFileSync('pnpm', ['exec', 'tsc', '-b', '.docs', '--runExternalCode'], {
  cwd: 'examples/basic',
  stdio: 'inherit',
});
