import { describe, it, expect } from 'vitest';
import {
  MAX_BASE_NAME_LENGTH,
  buildContentDisposition,
  buildDownloadBaseName,
  resolveAuthorLabel
} from './downloadName';

describe('buildDownloadBaseName', () => {
  it('作家名とタイトルを [作家名] タイトル の形にする', () => {
    expect(buildDownloadBaseName('サークル名', '作品タイトル', 1)).toBe(
      '[サークル名] 作品タイトル'
    );
  });

  it('作家名が空ならタイトルだけにする', () => {
    expect(buildDownloadBaseName('', '作品タイトル', 1)).toBe('作品タイトル');
  });

  it('作家名もタイトルも空なら作品IDで代替する', () => {
    expect(buildDownloadBaseName('', '', 42)).toBe('content-42');
  });

  it('ファイル名に使えない文字を落とす', () => {
    expect(buildDownloadBaseName('A/B\\C', 'D:E*F?G"H<I>J|K', 1)).toBe('[ABC] DEFGHIJK');
  });

  it('制御文字を落とす', () => {
    expect(buildDownloadBaseName('', 'a\x00b\x1fc\nd', 1)).toBe('abcd');
  });

  it('末尾のドットと空白を落とす', () => {
    // Windows は末尾にドット/空白のある名前を作れない
    expect(buildDownloadBaseName('', '作品タイトル... ', 1)).toBe('作品タイトル');
  });

  it('先頭のドットと空白を落とす', () => {
    // Unix で隠しファイルになるのを避ける
    expect(buildDownloadBaseName('', '  ..作品タイトル', 1)).toBe('作品タイトル');
  });

  it('タイトルが空でも作家名だけの名前が壊れない', () => {
    expect(buildDownloadBaseName('サークル名', '', 1)).toBe('[サークル名]');
  });

  it('落とした結果が空になったら作品IDで代替する', () => {
    expect(buildDownloadBaseName('', '///', 7)).toBe('content-7');
  });

  it('長すぎる名前を上限で切り詰める', () => {
    const name = buildDownloadBaseName('', 'あ'.repeat(500), 1);

    expect(name).toHaveLength(MAX_BASE_NAME_LENGTH);
  });

  it('切り詰めで末尾に空白が出たら落とす', () => {
    const name = buildDownloadBaseName('', `${'あ'.repeat(MAX_BASE_NAME_LENGTH - 1)} い`, 1);

    expect(name).toBe('あ'.repeat(MAX_BASE_NAME_LENGTH - 1));
  });

  it('NFD のタイトルを NFC に正規化する', () => {
    const nfc = 'がぞう'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc); // 前提の確認

    expect(buildDownloadBaseName('', nfd, 1)).toBe(nfc);
  });
});

describe('buildContentDisposition', () => {
  it('ASCII 名は filename と filename* の両方を出す', () => {
    expect(buildContentDisposition('title.cbz')).toBe(
      `attachment; filename="title.cbz"; filename*=UTF-8''title.cbz`
    );
  });

  it('日本語名は filename* にパーセントエンコードで載せる', () => {
    const header = buildContentDisposition('作品.cbz');

    expect(header).toContain(`filename*=UTF-8''${encodeURIComponent('作品.cbz')}`);
  });

  it('非 ASCII はヘッダに載せられないので filename= 側は ASCII に落とす', () => {
    // Node は非 ASCII のヘッダ値を TypeError で弾く
    const header = buildContentDisposition('作品.cbz');

    expect(/^[\x20-\x7e]*$/.test(header)).toBe(true);
  });

  it('ASCII が全て落ちる名前でも filename= が空にならない', () => {
    const header = buildContentDisposition('作品.cbz');

    expect(header).toContain('filename="download.cbz"');
  });

  it('引用符を含む名前でも filename= のクォートが壊れない', () => {
    // サニタイズ済みの名前が来る前提だが、ヘッダ生成側でも壊れないことを保証する
    const header = buildContentDisposition('a"b.zip');

    expect(header).toContain('filename="ab.zip"');
  });
});

describe('resolveAuthorLabel', () => {
  const purchase = { contentPurchase: { publisher: { name: 'サークルA' } } };
  const subscription = { contentSubscription: { author: { name: '作者B' } } };
  const socialMedia = { contentSocialMedia: { author: { name: '作者C' } } };

  it('購入作品は出版社/サークル名を使う', () => {
    expect(resolveAuthorLabel(purchase)).toBe('サークルA');
  });

  it('作者から買った購入作品は作者名を使う（サークルは持たない）', () => {
    expect(
      resolveAuthorLabel({ contentPurchase: { publisher: null, author: { name: '個人作者' } } })
    ).toBe('個人作者');
  });

  it('定期購読作品は作者名を使う', () => {
    expect(resolveAuthorLabel(subscription)).toBe('作者B');
  });

  it('SNS作品は作者名を使う', () => {
    expect(resolveAuthorLabel(socialMedia)).toBe('作者C');
  });

  it('SNS/定期購読が同時にあれば SNS を優先する', () => {
    // フロントの getAuthorLabel と同じ優先順位にそろえる
    expect(resolveAuthorLabel({ ...subscription, ...socialMedia })).toBe('作者C');
  });

  it('どれも無い（バリアント行）なら親から解決する', () => {
    expect(resolveAuthorLabel({}, purchase)).toBe('サークルA');
  });

  it('親も無ければ空文字を返す', () => {
    expect(resolveAuthorLabel({})).toBe('');
  });
});
