// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import sharp from 'sharp';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  saveCollectedThumbnail,
  validateCollectedThumbnail,
  removeCollectedThumbnailFile,
  MAX_COLLECTED_THUMBNAIL_BYTES,
  MAX_PROFILE_IMAGE_BYTES,
  INBOX_THUMBNAIL_DIR
} from './collectedThumbnail';
import { HttpError } from '../HttpError';

/**
 * ディスクへの実書き込みが仕様の中身（拡張子・上書き・旧ファイル削除）なので、
 * モックせず一時ディレクトリで実 I/O を行う（`storage/cbzArchiver.test.ts` と同じ流儀）。
 */
let dataDir: string;

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-collected-thumb-'));
});

afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** テスト用画像はコードで生成する（バイナリのフィクスチャをリポジトリに置かない） */
async function makeImage(format: 'png' | 'webp' | 'jpeg' | 'gif'): Promise<Buffer> {
  const base = sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 120, b: 200 } }
  });
  if (format === 'png') return base.png().toBuffer();
  if (format === 'webp') return base.webp().toBuffer();
  if (format === 'jpeg') return base.jpeg().toBuffer();
  return base.gif().toBuffer();
}

async function makeBase64(format: 'png' | 'webp' | 'jpeg' | 'gif'): Promise<string> {
  return (await makeImage(format)).toString('base64');
}

/** 保存されたディレクトリの中身（ファイル名の配列） */
function listSaved(): string[] {
  const dir = path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'));
  return fs.readdirSync(dir).sort();
}

/**
 * 検証 → 保存を1回で呼ぶ。**route と同じ順序**（検証は DB へ書く前に済ませる契約）。
 * 分けてあるのは、壊れた画像で 400 を返しながら採録行だけ残る事故を防ぐため。
 */
// async にしてあるのは、検証が**同期で** throw するため。素の関数だと呼び出し側へ
// 例外がそのまま飛び、`.rejects` で受けられない
const saveFrom = async (dataDir: string, platformId: number, externalId: string, base64: string) =>
  saveCollectedThumbnail(dataDir, platformId, externalId, validateCollectedThumbnail(base64));

describe('saveCollectedThumbnail の保存', () => {
  it('png / jpeg / webp / gif をそれぞれの拡張子で保存する', async () => {
    const formats = ['png', 'jpeg', 'webp', 'gif'] as const;
    for (const format of formats) {
      const rel = await saveFrom(dataDir, 1, `item-${format}`, await makeBase64(format));
      expect(rel.startsWith(`${INBOX_THUMBNAIL_DIR}/`)).toBe(true);
      expect(path.extname(rel)).toBe(`.${format}`);
      expect(fs.existsSync(path.join(dataDir, rel))).toBe(true);
    }
  });

  it('保存したバイト列がそのまま書き込まれる（再エンコードしない）', async () => {
    const buf = await makeImage('png');
    const rel = await saveFrom(dataDir, 1, 'item-1', buf.toString('base64'));
    expect(fs.readFileSync(path.join(dataDir, rel)).equals(buf)).toBe(true);
  });

  it('ディレクトリが無くても自動で作られる', async () => {
    // dataDir 自体がまだ存在しないケース（`.inbox/thumbnails` まで一気に掘る必要がある）
    const fresh = path.join(dataDir, 'not-created-yet');
    expect(fs.existsSync(fresh)).toBe(false);

    const rel = await saveFrom(fresh, 1, 'item-1', await makeBase64('png'));
    expect(fs.existsSync(path.join(fresh, rel))).toBe(true);
  });

  it('data URL のプレフィックス付きでも受け付ける', async () => {
    const b64 = await makeBase64('png');
    const rel = await saveFrom(dataDir, 1, 'item-1', `data:image/png;base64,${b64}`);
    expect(path.extname(rel)).toBe('.png');
    expect(fs.readFileSync(path.join(dataDir, rel)).length).toBeGreaterThan(0);
  });
});

describe('saveCollectedThumbnail のパス決定', () => {
  it('同じ (platformId, externalId) は同じパスになる', async () => {
    const first = await saveFrom(dataDir, 3, 'ITEM/001', await makeBase64('png'));
    const second = await saveFrom(dataDir, 3, 'ITEM/001', await makeBase64('png'));
    expect(second).toBe(first);
    // 上書きなのでファイルは1つのまま
    expect(listSaved()).toHaveLength(1);
  });

  it('externalId が違えば違うパスになる', async () => {
    const a = await saveFrom(dataDir, 3, 'item-a', await makeBase64('png'));
    const b = await saveFrom(dataDir, 3, 'item-b', await makeBase64('png'));
    expect(b).not.toBe(a);
    expect(listSaved()).toHaveLength(2);
  });

  it('platformId が違えば違うパスになる', async () => {
    const a = await saveFrom(dataDir, 3, 'item-a', await makeBase64('png'));
    const b = await saveFrom(dataDir, 4, 'item-a', await makeBase64('png'));
    expect(b).not.toBe(a);
  });

  it('externalId にファイル名で使えない文字が入っていても保存できる', async () => {
    const rel = await saveFrom(dataDir, 1, '../../etc/passwd:*?', await makeBase64('png'));
    // ハッシュ化されるので data 直下から出ない
    expect(rel).toMatch(new RegExp(`^${INBOX_THUMBNAIL_DIR}/[0-9a-f]{32}\\.png$`));
    expect(fs.existsSync(path.join(dataDir, rel))).toBe(true);
  });
});

describe('saveCollectedThumbnail の再投函', () => {
  it('形式が変わったとき古いファイルが残らない', async () => {
    const jpegPath = await saveFrom(dataDir, 1, 'item-1', await makeBase64('jpeg'));
    expect(listSaved()).toEqual([path.basename(jpegPath)]);

    const webpPath = await saveFrom(dataDir, 1, 'item-1', await makeBase64('webp'));
    expect(path.extname(webpPath)).toBe('.webp');
    // 拡張子違いの古いファイル（.jpeg）が残っていると配信側が古い方を拾う
    expect(listSaved()).toEqual([path.basename(webpPath)]);
    expect(fs.existsSync(path.join(dataDir, jpegPath))).toBe(false);
  });

  it('別の作品のファイルは消さない', async () => {
    const other = await saveFrom(dataDir, 1, 'item-other', await makeBase64('jpeg'));
    await saveFrom(dataDir, 1, 'item-1', await makeBase64('jpeg'));
    await saveFrom(dataDir, 1, 'item-1', await makeBase64('png'));

    expect(fs.existsSync(path.join(dataDir, other))).toBe(true);
    expect(listSaved()).toHaveLength(2);
  });
});

describe('saveCollectedThumbnail の拒否', () => {
  it('デコード後 1MB を超えたら拒否する', async () => {
    const tooBig = Buffer.alloc(MAX_COLLECTED_THUMBNAIL_BYTES + 1).toString('base64');
    await expect(saveFrom(dataDir, 1, 'item-1', tooBig)).rejects.toThrow(HttpError);
  });

  it('1MB ちょうどは受け付ける（境界）', async () => {
    // 上限判定はデコード前の長さ計算で行うため、境界で1バイトずれていないことを見る
    const png = await makeImage('png');
    const padded = Buffer.concat([png, Buffer.alloc(MAX_COLLECTED_THUMBNAIL_BYTES - png.length)]);
    const rel = await saveFrom(dataDir, 1, 'item-1', padded.toString('base64'));
    expect(fs.statSync(path.join(dataDir, rel)).size).toBe(MAX_COLLECTED_THUMBNAIL_BYTES);
  });

  it('base64 として不正なら拒否する', async () => {
    // Buffer.from は不正文字を黙って読み飛ばすので、素通ししていないことを確かめる
    await expect(saveFrom(dataDir, 1, 'item-1', 'これは base64 ではない')).rejects.toThrow(
      HttpError
    );
    await expect(saveFrom(dataDir, 1, 'item-1', 'iVBORw0KGgo')).rejects.toThrow(HttpError);
    await expect(saveFrom(dataDir, 1, 'item-1', 'iVBO*w0KGgo=')).rejects.toThrow(HttpError);
  });

  it('サイズ0なら拒否する', async () => {
    await expect(saveFrom(dataDir, 1, 'item-1', '')).rejects.toThrow(HttpError);
    await expect(saveFrom(dataDir, 1, 'item-1', 'data:image/png;base64,')).rejects.toThrow(
      HttpError
    );
  });

  it('画像でないバイト列は拒否する（拡張子や Content-Type を信用しない）', async () => {
    const text = Buffer.from('これはテキストです', 'utf8').toString('base64');
    await expect(saveFrom(dataDir, 1, 'item-1', text)).rejects.toThrow(HttpError);

    // ZIP（PK\x03\x04）: data URL が png を名乗っていても中身で弾く
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]).toString('base64');
    await expect(saveFrom(dataDir, 1, 'item-1', `data:image/png;base64,${zip}`)).rejects.toThrow(
      HttpError
    );
  });

  it('SVG は拒否する（スクリプトを持ち得るため受けない）', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8').toString(
      'base64'
    );
    await expect(saveFrom(dataDir, 1, 'item-1', svg)).rejects.toThrow(HttpError);
  });

  it('拒否した投函はファイルを作らない', async () => {
    await expect(saveFrom(dataDir, 1, 'item-1', 'not-base64!!')).rejects.toThrow(HttpError);
    expect(fs.existsSync(path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/')))).toBe(false);
  });
});

describe('validateCollectedThumbnail は検証だけでディスクに触れない', () => {
  // route はこの性質に依存している。検証を DB 書き込みの後ろでやると、壊れた画像に
  // 400 を返しながら採録行だけが残る（上書きなら payload だけ新しい行になる）
  it('不正な入力で throw しても、保存先ディレクトリを作らない', () => {
    expect(() => validateCollectedThumbnail('not-base64!!')).toThrow(HttpError);
    expect(fs.existsSync(path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/')))).toBe(false);
  });

  it('正しい入力でも、保存するまではファイルを書かない', async () => {
    const ok = validateCollectedThumbnail(await makeBase64('png'));
    expect(ok.format).toBe('png');
    expect(ok.bytes.length).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/')))).toBe(false);
  });
});

describe('validateCollectedThumbnail の上限の引数（プロフィール画像）', () => {
  /** png の頭に 0 を足して、ちょうど n バイトの「png として通る」バイト列を作る */
  async function paddedPng(n: number): Promise<string> {
    const png = await makeImage('png');
    return Buffer.concat([png, Buffer.alloc(n - png.length)]).toString('base64');
  }

  it('プロフィール画像の上限はサムネイルより大きい（10 MiB）', () => {
    expect(MAX_PROFILE_IMAGE_BYTES).toBe(10 * 1024 * 1024);
    expect(MAX_PROFILE_IMAGE_BYTES).toBeGreaterThan(MAX_COLLECTED_THUMBNAIL_BYTES);
  });

  it('上限を渡すと、サムネイルの上限を超えても通る', async () => {
    const big = await paddedPng(MAX_COLLECTED_THUMBNAIL_BYTES + 1);
    expect(() => validateCollectedThumbnail(big)).toThrow(HttpError);
    expect(validateCollectedThumbnail(big, MAX_PROFILE_IMAGE_BYTES).format).toBe('png');
  });

  it('渡した上限ちょうどは通り、1 バイト超えると拒否し、文言に上限が出る', async () => {
    const exact = await paddedPng(MAX_PROFILE_IMAGE_BYTES);
    expect(validateCollectedThumbnail(exact, MAX_PROFILE_IMAGE_BYTES).bytes.length).toBe(
      MAX_PROFILE_IMAGE_BYTES
    );
    const over = await paddedPng(MAX_PROFILE_IMAGE_BYTES + 1);
    expect(() => validateCollectedThumbnail(over, MAX_PROFILE_IMAGE_BYTES)).toThrow(
      `${MAX_PROFILE_IMAGE_BYTES}バイト以内`
    );
  });
});

/**
 * 採録の削除（`collectedDelete.ts`）から呼ばれる、サムネイル実体の best-effort 削除。
 * DB には触れず、常に throw しないことが仕様の中心。
 */
describe('removeCollectedThumbnailFile', () => {
  it('保存したファイルを消す', async () => {
    const rel = await saveFrom(dataDir, 1, 'item-1', await makeBase64('png'));
    expect(fs.existsSync(path.join(dataDir, rel))).toBe(true);

    await removeCollectedThumbnailFile(dataDir, rel);

    expect(fs.existsSync(path.join(dataDir, rel))).toBe(false);
  });

  it('thumbnailPath が null なら何もしない（throw しない）', async () => {
    await expect(removeCollectedThumbnailFile(dataDir, null)).resolves.toBeUndefined();
  });

  it('既に無いファイルを指していても throw しない（ENOENT を握り潰す）', async () => {
    const rel = `${INBOX_THUMBNAIL_DIR}/does-not-exist.png`;
    await expect(removeCollectedThumbnailFile(dataDir, rel)).resolves.toBeUndefined();
  });

  it('保存先ディレクトリの外を指すパスでは何も消さない（他のファイルが残る）', async () => {
    // dataDir 直下（.inbox/thumbnails の外）に巻き添えにしてはいけないファイルを置く
    const outsidePath = path.join(dataDir, 'secret.txt');
    fs.writeFileSync(outsidePath, 'do-not-delete');

    await removeCollectedThumbnailFile(dataDir, '../secret.txt');
    await removeCollectedThumbnailFile(dataDir, 'secret.txt');

    expect(fs.existsSync(outsidePath)).toBe(true);
  });

  it('別の鍵のファイルを巻き添えにしない', async () => {
    const other = await saveFrom(dataDir, 1, 'item-other', await makeBase64('jpeg'));
    const target = await saveFrom(dataDir, 1, 'item-1', await makeBase64('png'));

    await removeCollectedThumbnailFile(dataDir, target);

    expect(fs.existsSync(path.join(dataDir, target))).toBe(false);
    expect(fs.existsSync(path.join(dataDir, other))).toBe(true);
  });
});
