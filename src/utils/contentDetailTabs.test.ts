import { describe, it, expect } from 'vitest';
import {
  buildDetailTabs,
  resolveActiveDetailTab,
  DEFAULT_DETAIL_TAB,
  type DetailTabSource
} from './contentDetailTabs';

function source(over: Partial<DetailTabSource> = {}): DetailTabSource {
  return {
    files: [],
    bookmarks: [],
    fileSource: null,
    childVariants: [],
    seriesId: null,
    relatedSeries: [],
    relations: [],
    nextWork: null,
    ...over
  } as DetailTabSource;
}

const file = (fileIndex: number) =>
  ({ fileIndex, fileName: `p${fileIndex}.jpg`, length: null, fileSize: null }) as never;
const bookmark = (id: number) => ({ id }) as never;
const variant = (id: number) => ({ id }) as never;
const sibling = (id: number) => ({ id }) as never;

describe('buildDetailTabs: タブの出し分け', () => {
  it('情報・しおり・ファイルは 0 件でも常に出す', () => {
    const tabs = buildDetailTabs(source());
    expect(tabs.map((t) => t.id)).toEqual(['info', 'bookmarks', 'files']);
  });

  it('タブの並びはリファレンス（情報→しおり→バリアント→ファイル→シリーズ）', () => {
    const tabs = buildDetailTabs(
      source({
        bookmarks: [bookmark(1)],
        childVariants: [variant(1)],
        files: [file(0)],
        seriesId: 3,
        relatedSeries: [sibling(2)]
      })
    );
    expect(tabs.map((t) => t.id)).toEqual(['info', 'bookmarks', 'variants', 'files', 'series']);
  });

  // 71作品の実データではバリアント有 2 / シリーズ所属 27 / しおり有 2。
  // 常に6タブ並べると典型的な作品は 3/6 が空になる
  it('記事の子もバリアントとして数えてタブに出す（バリアントが記事だけでも出る）', () => {
    const articleChild = { id: 9, contentTypeId: 'article' } as never;
    const tabs = buildDetailTabs(source({ childVariants: [variant(1), articleChild] }));
    expect(tabs.find((t) => t.id === 'variants')?.count).toBe(2);
    const only = buildDetailTabs(source({ childVariants: [articleChild] }));
    expect(only.map((t) => t.id)).toContain('variants');
  });

  it('バリアントを持たない作品ではバリアントタブが出ない', () => {
    const tabs = buildDetailTabs(source());
    expect(tabs.map((t) => t.id)).not.toContain('variants');
  });

  it('シリーズに属していても、他に持っている巻が無ければシリーズタブは出ない', () => {
    const tabs = buildDetailTabs(source({ seriesId: 3, relatedSeries: [] }));
    expect(tabs.map((t) => t.id)).not.toContain('series');
  });

  it('シリーズに属していなければ、兄弟がいてもシリーズタブは出ない', () => {
    const tabs = buildDetailTabs(source({ seriesId: null, relatedSeries: [sibling(2)] }));
    expect(tabs.map((t) => t.id)).not.toContain('series');
  });

  it('記事の専用タブは無い（記事は作品としてバリアントタブに並ぶ）', () => {
    const articleChild = { id: 9, contentTypeId: 'article' } as never;
    const tabs = buildDetailTabs(source({ childVariants: [articleChild] }));
    expect(tabs.map((t) => t.id)).not.toContain('articles');
  });

  // 空でもビューアーで付けるという次の一手を示せる。他の 0 件タブと違って空振りではない
  it('しおりは 0 件でも出す', () => {
    const tabs = buildDetailTabs(source());
    expect(tabs.find((t) => t.id === 'bookmarks')?.count).toBe(0);
  });

  it('件数は情報タブにだけ付かない', () => {
    const tabs = buildDetailTabs(source({ files: [file(0), file(1)], bookmarks: [bookmark(1)] }));
    expect(tabs.find((t) => t.id === 'info')?.count).toBeNull();
    expect(tabs.find((t) => t.id === 'files')?.count).toBe(2);
    expect(tabs.find((t) => t.id === 'bookmarks')?.count).toBe(1);
  });

  // 重複整理で実体を別作品へ寄せた場合、files は自分のものではない
  it('実体を借りている作品（fileSource あり）はファイル数を出さない', () => {
    const tabs = buildDetailTabs(
      source({ files: [file(0)], fileSource: { id: 9, title: '貸し元' } })
    );
    expect(tabs.find((t) => t.id === 'files')?.count).toBeNull();
  });
});

describe('buildDetailTabs: 関連タブ', () => {
  const relation = (id: number) => ({ id }) as never;

  it('関連付けがあればブックマークの後・ファイルの前に件数つきで出す', () => {
    const tabs = buildDetailTabs(source({ relations: [relation(1), relation(2)] }));
    expect(tabs.map((t) => t.id)).toEqual(['info', 'bookmarks', 'relations', 'files']);
    expect(tabs.find((t) => t.id === 'relations')).toMatchObject({ label: '関連', count: 2 });
  });

  it('バリアント・シリーズがあるときはバリアントの後ろに入れる', () => {
    const tabs = buildDetailTabs(
      source({
        relations: [relation(1)],
        childVariants: [variant(1)],
        seriesId: 3,
        relatedSeries: [sibling(2)]
      })
    );
    expect(tabs.map((t) => t.id)).toEqual([
      'info',
      'bookmarks',
      'variants',
      'relations',
      'files',
      'series'
    ]);
  });

  it('「続きの作品」に出している 1 件は数えず、残りが無ければタブを出さない', () => {
    const nextWork = { source: 'relation', relation: relation(1) } as never;
    const one = buildDetailTabs(source({ relations: [relation(1)], nextWork }));
    expect(one.map((t) => t.id)).not.toContain('relations');
    const two = buildDetailTabs(source({ relations: [relation(1), relation(2)], nextWork }));
    expect(two.find((t) => t.id === 'relations')?.count).toBe(1);
  });
});

describe('resolveActiveDetailTab: 消えたタブの落とし先', () => {
  it('一覧にあるタブはそのまま返す', () => {
    const tabs = buildDetailTabs(source({ childVariants: [variant(1)] }));
    expect(resolveActiveDetailTab(tabs, 'variants')).toBe('variants');
  });

  it('一覧から消えたタブは既定タブへ落とす', () => {
    const tabs = buildDetailTabs(source());
    expect(resolveActiveDetailTab(tabs, 'variants')).toBe(DEFAULT_DETAIL_TAB);
  });

  it('未知の値でも既定タブへ落ちる（URL 直打ちなどで壊れない）', () => {
    const tabs = buildDetailTabs(source());
    expect(resolveActiveDetailTab(tabs, 'nope')).toBe(DEFAULT_DETAIL_TAB);
  });

  // 基本情報が左レールから情報タブへ移ったので、既定で開いていないと素性が見えない
  it('既定タブは「情報」', () => {
    expect(DEFAULT_DETAIL_TAB).toBe('info');
  });
});
