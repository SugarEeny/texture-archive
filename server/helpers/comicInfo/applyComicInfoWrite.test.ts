// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { createHash } from 'crypto';
import { ZipArchive } from 'archiver';
import { createTestDb } from '../../test/createTestApp';
import { applyComicInfoWrite, _lockForTest, _unlockForTest } from './applyComicInfoWrite';
import { countCbzImagePages } from '../cbzReader';
import { readComicInfoExisting, resetComicInfoCacheForTest } from './comicInfoReader';
import { MDC_NOTES_SIGNATURE } from './comicInfoVocabulary';

const db = createTestDb('test153.db');
const CONTENT_REL_PATH = 'contents/test-comic';

let dataDir: string;

async function ensureMasters() {
  for (const [id, name] of [
    ['manga', '漫画'],
    ['cg', 'CG集'],
    ['video', '動画']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
}

beforeEach(async () => {
  resetComicInfoCacheForTest();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-apply-comicinfo-'));

  await db.contentPageAttribute.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await ensureMasters();
});

afterEach(() => {
  if (fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
});

function sha256File(p: string): string {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

async function buildCbz(
  destPath: string,
  entries: { name: string; buffer: Buffer }[]
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    const archive = new ZipArchive({ zlib: { level: 0 } });
    out.on('close', () => resolve());
    archive.on('error', reject);
    archive.pipe(out);
    for (const e of entries) archive.append(e.buffer, { name: e.name });
    archive.finalize();
  });
}

/** dataDir 配下にコンテンツ用の cbz を配置し、その絶対パスを返す */
async function placeCbz(xml: string | null, imageCount: number): Promise<string> {
  const dir = path.join(dataDir, CONTENT_REL_PATH);
  fs.mkdirSync(dir, { recursive: true });
  const entries = Array.from({ length: imageCount }, (_, i) => ({
    name: `${String(i + 1).padStart(3, '0')}.jpg`,
    buffer: Buffer.from(`image-${i}`)
  }));
  if (xml !== null) entries.unshift({ name: 'ComicInfo.xml', buffer: Buffer.from(xml, 'utf8') });
  const cbzPath = path.join(dir, '1.cbz');
  await buildCbz(cbzPath, entries);
  return cbzPath;
}

type ContentFileInput = { fileIndex: number; fileName: string | null; length: number | null };

async function createContent(overrides: {
  contentTypeId?: string;
  path?: string | null;
  files?: ContentFileInput[];
}) {
  const content = await db.content.create({
    data: {
      title: 'テスト漫画',
      contentTypeId: overrides.contentTypeId ?? 'manga',
      path: 'path' in overrides ? (overrides.path ?? null) : CONTENT_REL_PATH,
      contentFiles: {
        create: overrides.files ?? [{ fileIndex: 0, fileName: '1.cbz', length: 3 }]
      }
    }
  });
  return content;
}

const foreignXml = (pages: number) =>
  `<ComicInfo><PageCount>${pages}</PageCount><Pages>${Array.from(
    { length: pages },
    (_, i) => `<Page Image="${i}"/>`
  ).join('')}</Pages><Notes>ComicRack で編集</Notes></ComicInfo>`;

const mdcXml = (pages: number) =>
  `<ComicInfo><PageCount>${pages}</PageCount><Pages>${Array.from(
    { length: pages },
    (_, i) => `<Page Image="${i}"/>`
  ).join('')}</Pages><Notes>${MDC_NOTES_SIGNATURE}</Notes></ComicInfo>`;

describe('applyComicInfoWrite — written', () => {
  it('既存 ComicInfo が無ければ written（cbz 更新・ページ数不変・mdc 署名・DB 記録）', async () => {
    const content = await createContent({});
    const cbzPath = await placeCbz(null, 3);

    const result = await applyComicInfoWrite(db, content.id, dataDir);

    expect(result.ok).toBe(true);
    if (!result.ok || result.status !== 'written') throw new Error('unreachable');
    expect(result.existingBefore).toBe('none');
    expect(result.writtenHash).toMatch(/^[0-9a-f]{64}$/);

    expect(await countCbzImagePages(cbzPath)).toBe(3);
    expect(await readComicInfoExisting(cbzPath)).toBe('mdc');

    const updated = await db.content.findUnique({ where: { id: content.id } });
    expect(updated?.comicInfoWrittenHash).toBe(result.writtenHash);
    expect(updated?.comicInfoWrittenAt).not.toBeNull();

    const file = await db.contentFile.findUnique({
      where: { contentId_fileIndex: { contentId: content.id, fileIndex: 0 } }
    });
    const actualSize = fs.statSync(cbzPath).size;
    expect(Number(file?.fileSize)).toBe(actualSize);
    expect(result.fileSize).toBe(actualSize);
  });

  it('mdc 製の既存 ComicInfo は上書き指定なしで written', async () => {
    const content = await createContent({});
    await placeCbz(mdcXml(3), 3);

    const result = await applyComicInfoWrite(db, content.id, dataDir);

    expect(result.ok && result.status === 'written').toBe(true);
    if (!result.ok || result.status !== 'written') throw new Error('unreachable');
    expect(result.existingBefore).toBe('mdc');
  });

  it('overwriteForeign:true なら他ツール製でも written', async () => {
    const content = await createContent({});
    await placeCbz(foreignXml(3), 3);

    const result = await applyComicInfoWrite(db, content.id, dataDir, { overwriteForeign: true });

    expect(result.ok && result.status === 'written').toBe(true);
    if (!result.ok || result.status !== 'written') throw new Error('unreachable');
    expect(result.existingBefore).toBe('foreign');
  });

  it('2 回書くと同じハッシュ（決定性）', async () => {
    const content = await createContent({});
    await placeCbz(null, 3);

    const first = await applyComicInfoWrite(db, content.id, dataDir);
    const second = await applyComicInfoWrite(db, content.id, dataDir);

    if (!first.ok || first.status !== 'written') throw new Error('unreachable');
    if (!second.ok || second.status !== 'written') throw new Error('unreachable');
    expect(second.writtenHash).toBe(first.writtenHash);
  });

  it('DB を変える（章題を足す）と再 build のハッシュが変わる', async () => {
    const content = await createContent({});
    await placeCbz(null, 3);

    const first = await applyComicInfoWrite(db, content.id, dataDir);
    if (!first.ok || first.status !== 'written') throw new Error('unreachable');

    await db.contentPageAttribute.create({
      data: { contentId: content.id, fileIndex: 0, entryIndex: 0, bookmark: '第1話' }
    });

    const second = await applyComicInfoWrite(db, content.id, dataDir);
    if (!second.ok || second.status !== 'written') throw new Error('unreachable');
    expect(second.writtenHash).not.toBe(first.writtenHash);
  });
});

describe('applyComicInfoWrite — skipped-foreign', () => {
  it('他ツール製は既定で skipped-foreign（mtime・サイズが不変）', async () => {
    const content = await createContent({});
    const cbzPath = await placeCbz(foreignXml(3), 3);
    const statBefore = fs.statSync(cbzPath);

    const result = await applyComicInfoWrite(db, content.id, dataDir);

    expect(result).toEqual({ ok: true, status: 'skipped-foreign' });
    const statAfter = fs.statSync(cbzPath);
    expect(statAfter.mtimeMs).toBe(statBefore.mtimeMs);
    expect(statAfter.size).toBe(statBefore.size);
  });
});

describe('applyComicInfoWrite — skipped-up-to-date（一括用）', () => {
  it('書き込み済みで内容が同じなら skipIfUpToDate で作り直さない（mtime・サイズが不変）', async () => {
    const content = await createContent({});
    const cbzPath = await placeCbz(null, 3);
    const first = await applyComicInfoWrite(db, content.id, dataDir);
    if (!first.ok || first.status !== 'written') throw new Error('unreachable');
    const statBefore = fs.statSync(cbzPath);

    const second = await applyComicInfoWrite(db, content.id, dataDir, { skipIfUpToDate: true });

    expect(second).toEqual({ ok: true, status: 'skipped-up-to-date' });
    const statAfter = fs.statSync(cbzPath);
    expect(statAfter.mtimeMs).toBe(statBefore.mtimeMs);
    expect(statAfter.size).toBe(statBefore.size);
  });

  it('DB を変えると skipIfUpToDate でも written になる', async () => {
    const content = await createContent({});
    await placeCbz(null, 3);
    const first = await applyComicInfoWrite(db, content.id, dataDir);
    if (!first.ok || first.status !== 'written') throw new Error('unreachable');

    await db.contentPageAttribute.create({
      data: { contentId: content.id, fileIndex: 0, entryIndex: 0, bookmark: '第1話' }
    });

    const second = await applyComicInfoWrite(db, content.id, dataDir, { skipIfUpToDate: true });
    if (!second.ok || second.status !== 'written') throw new Error('unreachable');
    expect(second.writtenHash).not.toBe(first.writtenHash);
  });

  // 「記録はあるが cbz 側に ComicInfo が無い」（差し替え等）を永久に残さないため、
  // ハッシュ一致だけでは飛ばさず cbz 側が mdc 製であることも条件にする
  it('記録したハッシュが同じでも cbz 側に mdc 製の ComicInfo が無ければ written', async () => {
    const content = await createContent({});
    await placeCbz(null, 3);
    const first = await applyComicInfoWrite(db, content.id, dataDir);
    if (!first.ok || first.status !== 'written') throw new Error('unreachable');
    await placeCbz(null, 3); // ComicInfo の無い cbz に差し替える（DB の記録は残る）

    const second = await applyComicInfoWrite(db, content.id, dataDir, { skipIfUpToDate: true });
    expect(second.ok && second.status === 'written').toBe(true);
  });
});

describe('applyComicInfoWrite — 対象外・不整合', () => {
  it('対象外の種別（video）は unsupported', async () => {
    const content = await createContent({
      contentTypeId: 'video',
      files: [{ fileIndex: 0, fileName: '1.mp4', length: 1 }]
    });

    const result = await applyComicInfoWrite(db, content.id, dataDir);
    expect(result).toEqual({ ok: false, reason: 'unsupported' });
  });

  it('複数ファイルは multi-file', async () => {
    const content = await createContent({
      files: [
        { fileIndex: 0, fileName: '1.cbz', length: 3 },
        { fileIndex: 1, fileName: '2.cbz', length: 3 }
      ]
    });

    const result = await applyComicInfoWrite(db, content.id, dataDir);
    expect(result).toEqual({ ok: false, reason: 'multi-file' });
  });

  it('0 ページは no-pages', async () => {
    const content = await createContent({
      files: [{ fileIndex: 0, fileName: '1.cbz', length: 0 }]
    });

    const result = await applyComicInfoWrite(db, content.id, dataDir);
    expect(result).toEqual({ ok: false, reason: 'no-pages' });
  });

  it('DB のページ数と実体の画像枚数が違えば page-count-mismatch（cbz は不変）', async () => {
    // DB 側（ContentFile.length）は 3 ページ扱いだが、実体は 5 枚
    const content = await createContent({});
    const cbzPath = await placeCbz(null, 5);
    const before = sha256File(cbzPath);

    const result = await applyComicInfoWrite(db, content.id, dataDir);

    expect(result).toEqual({ ok: false, reason: 'page-count-mismatch' });
    expect(sha256File(cbzPath)).toBe(before);
  });

  it('無い id は not-found', async () => {
    const result = await applyComicInfoWrite(db, 999999, dataDir);
    expect(result).toEqual({ ok: false, reason: 'not-found' });
  });

  it('.staging/<id> にファイルがあれば processing', async () => {
    const content = await createContent({});
    await placeCbz(null, 3);
    const stagingDir = path.join(dataDir, '.staging', String(content.id));
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'part'), 'x');

    const result = await applyComicInfoWrite(db, content.id, dataDir);
    expect(result).toEqual({ ok: false, reason: 'processing' });
  });
});

describe('applyComicInfoWrite — ロック', () => {
  it('ロック済みなら busy（状態を直接作って確認する）', async () => {
    const content = await createContent({});
    await placeCbz(null, 3);

    _lockForTest(content.id);
    try {
      const result = await applyComicInfoWrite(db, content.id, dataDir);
      expect(result).toEqual({ ok: false, reason: 'busy' });
    } finally {
      _unlockForTest(content.id);
    }
  });
});

describe('applyComicInfoWrite — 失敗時の副作用ゼロ', () => {
  it('書き込み失敗（ディレクトリが読取専用）でも src は不変・tmp は残らず・DB 未記録', async () => {
    const content = await createContent({});
    const cbzPath = await placeCbz(null, 3);
    const before = sha256File(cbzPath);
    const dir = path.dirname(cbzPath);

    fs.chmodSync(dir, 0o555);
    let result;
    try {
      result = await applyComicInfoWrite(db, content.id, dataDir);
    } finally {
      fs.chmodSync(dir, 0o755);
    }

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.reason).toBe('write-failed');
    expect(result.message).toContain('元の cbz は変更されていません');

    expect(sha256File(cbzPath)).toBe(before);
    const leftoverTmp = fs.readdirSync(dir).filter((f) => f.includes('.mdc-tmp-'));
    expect(leftoverTmp).toEqual([]);

    const updated = await db.content.findUnique({ where: { id: content.id } });
    expect(updated?.comicInfoWrittenHash).toBeNull();
  });
});
