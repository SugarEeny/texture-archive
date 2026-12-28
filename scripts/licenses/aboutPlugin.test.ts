// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build, createServer, type ViteDevServer } from 'vite';
import { LICENSES_PATH, type LicenseIndex } from '../../src/types/licenses';
import { aboutPlugin } from './aboutPlugin';

const REPO = path.resolve(import.meta.dirname, '../..');
let root: string;
let server: ViteDevServer;
let origin: string;

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-about-'));
  fs.writeFileSync(path.join(root, 'index.html'), '<script type="module" src="/main.js"></script>');
  fs.writeFileSync(
    path.join(root, 'main.js'),
    'console.log(import.meta.env.VITE_APP_VERSION, import.meta.env.VITE_APP_COMMIT)'
  );
  const env = { APP_VERSION: 'v9.8.7', APP_COMMIT: 'fedcba9876543210' };
  const config = {
    root,
    configFile: false as const,
    logLevel: 'silent' as const,
    plugins: [aboutPlugin({ root: REPO, env })]
  };
  await build(config);
  server = await createServer({ ...config, server: { port: 0, host: '127.0.0.1' } });
  await server.listen();
  origin = server.resolvedUrls!.local[0].replace(/\/$/, '');
});
afterAll(async () => {
  await server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('aboutPlugin', () => {
  it('ビルドに一覧と全文を出し、版を埋め込む', () => {
    const dir = path.join(root, 'dist', LICENSES_PATH);
    const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')) as LicenseIndex;
    expect(fs.readFileSync(path.join(dir, `${index.appTextId}.txt`), 'utf8')).toContain(
      'GNU AFFERO GENERAL PUBLIC LICENSE'
    );
    expect(index.packages.some((p) => p.name === 'react' && p.textId !== null)).toBe(true);
    const js = fs
      .readdirSync(path.join(root, 'dist/assets'))
      .filter((f) => f.endsWith('.js'))
      .map((f) => fs.readFileSync(path.join(root, 'dist/assets', f), 'utf8'))
      .join('');
    expect(js).toContain('v9.8.7');
    expect(js).toContain('fedcba98');
  });

  it('開発サーバーでも同じ URL で返し、無いファイルは 404 にする', async () => {
    const res = await fetch(`${origin}${LICENSES_PATH}/index.json`);
    expect(res.headers.get('content-type')).toContain('application/json');
    const index = (await res.json()) as LicenseIndex;
    const text = await fetch(`${origin}${LICENSES_PATH}/${index.appTextId}.txt`);
    expect(text.headers.get('content-type')).toContain('text/plain; charset=utf-8');
    expect(await text.text()).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
    expect((await fetch(`${origin}${LICENSES_PATH}/nai.txt`)).status).toBe(404);
  });
});
