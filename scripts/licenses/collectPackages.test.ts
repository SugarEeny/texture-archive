// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectPackages } from './collectPackages';

let root: string;

/** node_modules の 1 パッケージと、npm が書く「実際に入れたもの」の一覧を作る */
function install(packages: Record<string, { json: object; files?: Record<string, string> }>) {
  const lock: Record<string, object> = {};
  for (const [dir, { json, files = {} }] of Object.entries(packages)) {
    const abs = path.join(root, dir);
    fs.mkdirSync(abs, { recursive: true });
    fs.writeFileSync(path.join(abs, 'package.json'), JSON.stringify(json));
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(abs, name)), { recursive: true });
      fs.writeFileSync(path.join(abs, name), text);
    }
    lock[dir] = {};
  }
  writeLock(lock);
}

function writeLock(packages: Record<string, object>) {
  fs.mkdirSync(path.join(root, 'node_modules'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'node_modules/.package-lock.json'),
    JSON.stringify({ packages })
  );
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-licenses-'));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('collectPackages', () => {
  it('名前・版・ライセンス・全文・配布元を集める', () => {
    install({
      'node_modules/react': {
        json: { name: 'react', version: '19.3.1', license: 'MIT' },
        files: { LICENSE: 'MIT License\n' }
      }
    });
    expect(collectPackages(root)).toEqual([
      {
        name: 'react',
        version: '19.3.1',
        license: 'MIT',
        url: 'https://www.npmjs.com/package/react/v/19.3.1',
        text: 'MIT License'
      }
    ]);
  });

  it('入れ子で何度も入っている同じ版は 1 件、違う版は別の件にする', () => {
    const pkg = (version: string) => ({ json: { name: 'tslib', version, license: '0BSD' } });
    install({
      'node_modules/tslib': pkg('2.0.0'),
      'node_modules/a/node_modules/tslib': pkg('2.0.0'),
      'node_modules/b/node_modules/tslib': pkg('1.0.0')
    });
    expect(collectPackages(root).map((p) => p.version)).toEqual(['1.0.0', '2.0.0']);
  });

  it('スコープの @ と大文字小文字によらず名前順に並べる', () => {
    install({
      'node_modules/zod': { json: { name: 'zod', version: '1.0.0', license: 'MIT' } },
      'node_modules/JSONStream': { json: { name: 'JSONStream', version: '1.0.0', license: 'MIT' } },
      'node_modules/@img/sharp': { json: { name: '@img/sharp', version: '1.0.0', license: 'MIT' } }
    });
    expect(collectPackages(root).map((p) => p.name)).toEqual(['@img/sharp', 'JSONStream', 'zod']);
  });

  it('古い書き方のライセンス表記を読み、書かれていなければ「不明」にする', () => {
    install({
      'node_modules/a': { json: { name: 'a', version: '1.0.0', license: { type: 'ISC' } } },
      'node_modules/b': {
        json: { name: 'b', version: '1.0.0', licenses: [{ type: 'MIT' }, { type: 'BSD' }] }
      },
      'node_modules/c': { json: { name: 'c', version: '1.0.0' } }
    });
    expect(collectPackages(root).map((p) => p.license)).toEqual(['ISC', 'MIT OR BSD', '不明']);
  });

  it('全文のファイルが複数あれば、ファイル名を見出しにして全部つなぐ', () => {
    install({
      'node_modules/rc': {
        json: { name: 'rc', version: '1.0.0', license: '(MIT OR Apache-2.0)' },
        files: {
          'LICENSE.MIT': 'MIT text',
          'LICENSE.APACHE2': 'Apache text',
          NOTICE: 'notice text'
        }
      }
    });
    expect(collectPackages(root)[0].text).toBe(
      '===== LICENSE.APACHE2 =====\n\nApache text\n\n===== LICENSE.MIT =====\n\nMIT text\n\n===== NOTICE =====\n\nnotice text'
    );
  });

  it('名前に license を含むコードは全文として扱わず、全文が無ければ null', () => {
    install({
      'node_modules/a': {
        json: { name: 'a', version: '1.0.0', license: 'MIT' },
        files: { 'license.js': 'module.exports = 1', 'license-map.json': '{}', LICENSE: '  \n' }
      }
    });
    expect(collectPackages(root)[0].text).toBeNull();
  });

  it('先頭の空行は落とすが、1 行目の字下げは残す（中央寄せの見出しが崩れるため）', () => {
    install({
      'node_modules/a': {
        json: { name: 'a', version: '1.0.0', license: 'Apache-2.0' },
        files: { LICENSE: '\n\n      Apache License\n   Version 2.0\n\n' }
      }
    });
    expect(collectPackages(root)[0].text).toBe('      Apache License\n   Version 2.0');
  });

  it('奥のフォルダに同梱された他者の部品のライセンスも、場所を見出しにして載せる', () => {
    install({
      'node_modules/vendor': {
        json: { name: 'vendor', version: '1.0.0', license: 'MIT' },
        files: {
          LICENSE: 'own text',
          'lib/d3-array/LICENSE': 'd3 text',
          'lib/d3-scale/LICENSE': 'd3 text',
          'lib/LICENSES.md.gz': 'binary',
          // 入れ子のパッケージは別の件になるので、ここには混ぜない
          'node_modules/other/LICENSE': 'other text'
        }
      }
    });
    expect(collectPackages(root)[0].text).toBe(
      '===== LICENSE =====\n\nown text\n\n===== lib/d3-array/LICENSE, lib/d3-scale/LICENSE =====\n\nd3 text'
    );
  });

  it('ライセンスの表記が無くても、全文が MIT のものと分かれば MIT にする', () => {
    const mit = 'Permission is hereby granted, free of charge, to any person obtaining a copy';
    install({
      'node_modules/a': {
        json: { name: 'a', version: '1.0.0' },
        files: { 'License.md': `MIT License\n\n${mit}` }
      },
      'node_modules/b': { json: { name: 'b', version: '1.0.0' }, files: { LICENSE: 'custom' } }
    });
    expect(collectPackages(root).map((p) => p.license)).toEqual(['MIT', '不明']);
  });

  it('全文のファイルが無ければ、README のライセンスの節を使う（名前だけの短い節は使わない）', () => {
    const body = `(The MIT License)\n\nCopyright (c) 2013 A\n\n${'x'.repeat(200)}`;
    install({
      'node_modules/a': {
        json: { name: 'a', version: '1.0.0', license: 'MIT' },
        files: { 'README.md': `# a\n\nLicense\n-------\n\n${body}\n` }
      },
      'node_modules/b': {
        json: { name: 'b', version: '1.0.0', license: 'MIT' },
        files: { 'README.md': `# b\n\n## License\n\n${body}\n\n### Extra\n\nmore\n\n## Other\n\nz` }
      },
      'node_modules/c': {
        json: { name: 'c', version: '1.0.0', license: 'MIT' },
        files: { 'README.md': '# c\n\n## License\n\nMIT\n' }
      }
    });
    expect(collectPackages(root).map((p) => p.text)).toEqual([
      body,
      `${body}\n\n### Extra\n\nmore`,
      null
    ]);
  });

  it('全文のファイルが無い GPL 系には、渡された標準の全文を添える', () => {
    install({
      'node_modules/a': { json: { name: 'a', version: '1.0.0', license: 'GPL-3.0' } },
      'node_modules/b': {
        json: { name: 'b', version: '1.0.0', license: 'GPL-3.0' },
        files: { LICENSE: 'own text' }
      }
    });
    const standard = (license: string) => `standard ${license}`;
    expect(collectPackages(root, standard).map((p) => p.text)).toEqual([
      'standard GPL-3.0',
      'own text'
    ]);
  });

  it('一覧にあっても実際に入っていないもの（他の OS 用）は載せない', () => {
    writeLock({ 'node_modules/@esbuild/aix-ppc64': { optional: true } });
    expect(collectPackages(root)).toEqual([]);
  });
});
