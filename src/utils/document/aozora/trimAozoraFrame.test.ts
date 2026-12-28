// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { trimAozoraFrame } from './trimAozoraFrame';

const RULE = '-------------------------------------------------------';

describe('trimAozoraFrame', () => {
  it('冒頭のハイフン行ペアに挟まれた記号説明ブロックを除去する', () => {
    const text = [
      'テスト作品',
      '青空　太郎',
      '',
      RULE,
      '【テキスト中に現れる記号について】',
      '',
      '《》：ルビ',
      '（例）大変《たいへん》',
      RULE,
      '',
      '本文一行目',
      '本文二行目'
    ].join('\n');
    expect(trimAozoraFrame(text)).toBe(
      ['テスト作品', '青空　太郎', '', '', '本文一行目', '本文二行目'].join('\n')
    );
  });

  it('末尾の奥付（底本：で始まる行以降）と直前の空行を除去する', () => {
    const text = [
      '本文一行目',
      '本文二行目',
      '',
      '',
      '底本：「テスト全集　第一巻」テスト書房',
      '　　　1990（平成2）年発行',
      '入力：誰か'
    ].join('\n');
    expect(trimAozoraFrame(text)).toBe('本文一行目\n本文二行目');
  });

  it('記号説明と奥付の両方があれば両方除去する', () => {
    const text = [
      'タイトル',
      '',
      RULE,
      '【テキスト中に現れる記号について】',
      RULE,
      '',
      '本文',
      '',
      '底本：「全集」書房'
    ].join('\n');
    expect(trimAozoraFrame(text)).toBe('タイトル\n\n\n本文');
  });

  it('どちらも無ければそのまま返す', () => {
    const text = 'タイトル\n\n本文一行目\n本文二行目';
    expect(trimAozoraFrame(text)).toBe(text);
  });

  it('ハイフン行が1本だけなら除去しない', () => {
    const text = `タイトル\n${RULE}\n本文`;
    expect(trimAozoraFrame(text)).toBe(text);
  });
});
