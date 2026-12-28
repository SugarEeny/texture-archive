// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { validateSlotFiles } from '../finalizeValidation';

// validateSlotFiles の第1引数 slotDir は isArchiveFile 時のみ使われる（zip/cbz の中身チェック）。
// PDF は単体ファイルなのでパス不要なダミーを渡す。
const DUMMY_DIR = '/tmp/dummy-slot';

describe('validateSlotFiles - PDF', () => {
  it('漫画スロットに単一 .pdf は許可する', async () => {
    const err = await validateSlotFiles(DUMMY_DIR, ['doujinshi.pdf'], 'manga');
    expect(err).toBeNull();
  });

  it('CG集スロットに単一 .pdf は許可する', async () => {
    const err = await validateSlotFiles(DUMMY_DIR, ['artbook.pdf'], 'cg');
    expect(err).toBeNull();
  });

  it('画像スロットに単一 .pdf は許可する', async () => {
    const err = await validateSlotFiles(DUMMY_DIR, ['scan.pdf'], 'image');
    expect(err).toBeNull();
  });

  it('PDF と画像ファイルの混在はエラー', async () => {
    const err = await validateSlotFiles(DUMMY_DIR, ['book.pdf', 'cover.jpg'], 'manga');
    expect(err).not.toBeNull();
    expect(err).toContain('PDF');
  });

  it('複数 PDF はエラー', async () => {
    const err = await validateSlotFiles(DUMMY_DIR, ['vol1.pdf', 'vol2.pdf'], 'manga');
    expect(err).not.toBeNull();
  });

  it('PDF と ZIP の混在はエラー', async () => {
    const err = await validateSlotFiles(DUMMY_DIR, ['book.pdf', 'extra.zip'], 'manga');
    expect(err).not.toBeNull();
  });
});
