// @vitest-environment node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  readArticleBodyFile,
  resetArticleLocksForTest,
  withArticleLock,
  writeArticleBodyFile
} from './articleBodyFile';

let root: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'article-body-'));
  resetArticleLocksForTest();
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

function deferred<T = void>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise<void>((r) => setImmediate(r));

describe('readArticleBodyFile', () => {
  it('無いと null', async () => {
    expect(await readArticleBodyFile(path.join(root, 'none.md'))).toBeNull();
  });

  it('改行・日本語・空文字を往復できる', async () => {
    const p = path.join(root, 'a.md');
    for (const body of ['# 見出し\r\n\n本文  \n\n', '', '\n']) {
      await writeArticleBodyFile(p, body);
      expect(await readArticleBodyFile(p)).toBe(body);
    }
  });

  it('ENOENT 以外は投げる', async () => {
    await expect(readArticleBodyFile(root)).rejects.toThrow();
  });
});

describe('writeArticleBodyFile', () => {
  it('フォルダを作る', async () => {
    const p = path.join(root, 'x', 'y', 'article.md');
    await writeArticleBodyFile(p, 'hi');
    expect(await fs.readFile(p, 'utf8')).toBe('hi');
  });

  it('上書き後に一時ファイルが残らない', async () => {
    const p = path.join(root, 'article.md');
    await writeArticleBodyFile(p, 'one');
    await writeArticleBodyFile(p, 'two');
    expect(await fs.readFile(p, 'utf8')).toBe('two');
    expect(await fs.readdir(root)).toEqual(['article.md']);
  });

  it('rename の失敗で投げ、元が無傷で一時ファイルも残らない', async () => {
    const target = path.join(root, 'article.md');
    await fs.mkdir(target);
    await fs.writeFile(path.join(target, 'keep.txt'), 'keep');
    await expect(writeArticleBodyFile(target, 'new')).rejects.toThrow();
    expect(await fs.readFile(path.join(target, 'keep.txt'), 'utf8')).toBe('keep');
    expect(await fs.readdir(root)).toEqual(['article.md']);
  });
});

describe('withArticleLock', () => {
  it('同じ id は順番待ちで重ならない', async () => {
    const gate = deferred();
    const log: string[] = [];
    const first = withArticleLock(1, async () => {
      log.push('first:start');
      await gate.promise;
      log.push('first:end');
    });
    const second = withArticleLock(1, async () => {
      log.push('second:start');
    });
    await flush();
    expect(log).toEqual(['first:start']);
    gate.resolve();
    await Promise.all([first, second]);
    expect(log).toEqual(['first:start', 'first:end', 'second:start']);
  });

  it('別 id は重なる', async () => {
    const gate = deferred();
    const started: number[] = [];
    const a = withArticleLock(1, async () => {
      started.push(1);
      await gate.promise;
    });
    const b = withArticleLock(2, async () => {
      started.push(2);
      await gate.promise;
    });
    await flush();
    expect(started).toEqual([1, 2]);
    gate.resolve();
    await Promise.all([a, b]);
  });

  it('失敗は呼び出し元へ返り、後続は動く', async () => {
    const gate = deferred();
    const first = withArticleLock(1, async () => {
      await gate.promise;
      throw new Error('boom');
    });
    const second = withArticleLock(1, async () => 'ok');
    const firstResult = expect(first).rejects.toThrow('boom');
    gate.resolve();
    await firstResult;
    expect(await second).toBe('ok');
  });

  it('値を返す', async () => {
    expect(await withArticleLock(9, async () => 42)).toBe(42);
  });
});
