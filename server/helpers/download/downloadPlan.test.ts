import { describe, it, expect } from 'vitest';
import type { AccessScope } from '../contentScope';
import { buildDownloadFileName, buildDownloadPlan, type DownloadPlanContent } from './downloadPlan';
import { parseSelection } from './downloadSelection';

const adminScope: AccessScope = {
  userId: 'u1',
  isAdmin: true,
  allowedMaturityIds: null,
  allowUnrated: true
};

const restrictedScope: AccessScope = {
  userId: 'u2',
  isAdmin: false,
  allowedMaturityIds: ['all'],
  allowUnrated: false
};

function content(over: Partial<DownloadPlanContent> = {}): DownloadPlanContent {
  return {
    id: 1,
    title: '作品タイトル',
    label: null,
    path: 'contents/purchase/9/1',
    deletedAt: null,
    maturityRatingId: null,
    parentContentId: null,
    contentPurchase: { publisher: { name: 'サークル名' } },
    contentFiles: [{ fileIndex: 0, fileName: 'content.cbz' }],
    ...over
  };
}

describe('buildDownloadPlan', () => {
  it('root 作品の全ファイルを [作家名] タイトル/ 配下に並べる', () => {
    const root = content({
      contentFiles: [
        { fileIndex: 0, fileName: '01.mp3' },
        { fileIndex: 1, fileName: '02.mp3' }
      ]
    });

    const plan = buildDownloadPlan(root, [], parseSelection(undefined, 1), adminScope);

    expect(plan.rootName).toBe('[サークル名] 作品タイトル');
    expect(plan.files).toEqual([
      {
        contentId: 1,
        fileIndex: 0,
        fileName: '01.mp3',
        contentPath: 'contents/purchase/9/1',
        zipName: '[サークル名] 作品タイトル/01.mp3',
        isSoleFile: false
      },
      {
        contentId: 1,
        fileIndex: 1,
        fileName: '02.mp3',
        contentPath: 'contents/purchase/9/1',
        zipName: '[サークル名] 作品タイトル/02.mp3',
        isSoleFile: false
      }
    ]);
  });

  it('バリアントのファイルはラベル名のサブディレクトリに入れる', () => {
    const root = content();
    const variant = content({
      id: 2,
      label: 'PDF版',
      parentContentId: 1,
      path: 'contents/purchase/9/2',
      contentPurchase: null,
      contentFiles: [{ fileIndex: 0, fileName: '本編.pdf' }]
    });

    const plan = buildDownloadPlan(root, [variant], parseSelection('1:*|2:*', 1), adminScope);

    expect(plan.files.map((f) => f.zipName)).toEqual([
      '[サークル名] 作品タイトル/content.cbz',
      '[サークル名] 作品タイトル/PDF版/本編.pdf'
    ]);
  });

  it('バリアントだけを選ぶこともできる', () => {
    const root = content();
    const variant = content({
      id: 2,
      label: 'PDF版',
      parentContentId: 1,
      path: 'contents/purchase/9/2',
      contentPurchase: null,
      contentFiles: [{ fileIndex: 0, fileName: '本編.pdf' }]
    });

    const plan = buildDownloadPlan(root, [variant], parseSelection('2:*', 1), adminScope);

    expect(plan.files).toHaveLength(1);
    expect(plan.files[0].contentPath).toBe('contents/purchase/9/2');
  });

  it('指定した添字のファイルだけを選ぶ', () => {
    const root = content({
      contentFiles: [
        { fileIndex: 0, fileName: '01.mp3' },
        { fileIndex: 1, fileName: '02.mp3' },
        { fileIndex: 2, fileName: '03.mp3' }
      ]
    });

    const plan = buildDownloadPlan(root, [], parseSelection('1:0,2', 1), adminScope);

    expect(plan.files.map((f) => f.fileName)).toEqual(['01.mp3', '03.mp3']);
  });

  it('ゴミ箱の作品は 404 にする', () => {
    const root = content({ deletedAt: new Date() });

    expect(() => buildDownloadPlan(root, [], parseSelection(undefined, 1), adminScope)).toThrow(
      expect.objectContaining({ status: 404 })
    );
  });

  it('ゴミ箱のバリアントを選んだら 404 にする', () => {
    const root = content();
    const variant = content({ id: 2, parentContentId: 1, label: 'PDF版', deletedAt: new Date() });

    expect(() => buildDownloadPlan(root, [variant], parseSelection('2:*', 1), adminScope)).toThrow(
      expect.objectContaining({ status: 404 })
    );
  });

  it('root の子でない作品を選んだら 404 にする', () => {
    const root = content();
    const other = content({ id: 999, parentContentId: 888 });

    expect(() => buildDownloadPlan(root, [other], parseSelection('999:*', 1), adminScope)).toThrow(
      expect.objectContaining({ status: 404 })
    );
  });

  it('視聴制限で見えないバリアントを選んだら 404 にする', () => {
    // /api/contents/:id の単品ガードは root しか見ないので、ここが最後の砦になる
    const root = content({ maturityRatingId: 'all' });
    const variant = content({
      id: 2,
      parentContentId: 1,
      label: 'R18版',
      maturityRatingId: 'r18'
    });

    expect(() =>
      buildDownloadPlan(root, [variant], parseSelection('2:*', 1), restrictedScope)
    ).toThrow(expect.objectContaining({ status: 404 }));
  });

  it('視聴制限内のバリアントは通す', () => {
    const root = content({ maturityRatingId: 'all' });
    const variant = content({
      id: 2,
      parentContentId: 1,
      label: '差分',
      maturityRatingId: 'all',
      contentFiles: [{ fileIndex: 0, fileName: 'x.png' }]
    });

    const plan = buildDownloadPlan(root, [variant], parseSelection('2:*', 1), restrictedScope);

    expect(plan.files).toHaveLength(1);
  });

  it('存在しない添字を指定したら 404 にする', () => {
    const root = content();

    expect(() => buildDownloadPlan(root, [], parseSelection('1:5', 1), adminScope)).toThrow(
      expect.objectContaining({ status: 404 })
    );
  });

  it('未 finalize（path が null）なら 404 にする', () => {
    const root = content({ path: null });

    expect(() => buildDownloadPlan(root, [], parseSelection(undefined, 1), adminScope)).toThrow(
      expect.objectContaining({ status: 404 })
    );
  });

  it('対象ファイルが1件も無ければ 404 にする', () => {
    const root = content({ contentFiles: [] });

    expect(() => buildDownloadPlan(root, [], parseSelection(undefined, 1), adminScope)).toThrow(
      expect.objectContaining({ status: 404 })
    );
  });

  it('ラベルにパス区切りがあっても zip 内でディレクトリを掘らない', () => {
    const root = content();
    const variant = content({
      id: 2,
      parentContentId: 1,
      label: '../../etc',
      contentFiles: [{ fileIndex: 0, fileName: 'x.png' }]
    });

    const plan = buildDownloadPlan(root, [variant], parseSelection('2:*', 1), adminScope);

    expect(plan.files[0].zipName).toBe('[サークル名] 作品タイトル/etc/x.png');
  });

  it('ラベルが空のバリアントは作品IDで代替する', () => {
    const root = content();
    const variant = content({
      id: 2,
      parentContentId: 1,
      label: null,
      contentFiles: [{ fileIndex: 0, fileName: 'x.png' }]
    });

    const plan = buildDownloadPlan(root, [variant], parseSelection('2:*', 1), adminScope);

    expect(plan.files[0].zipName).toBe('[サークル名] 作品タイトル/content-2/x.png');
  });
});

describe('buildDownloadFileName', () => {
  const root = content({
    contentFiles: [
      { fileIndex: 0, fileName: '01.mp3' },
      { fileIndex: 1, fileName: '02.mp3' },
      { fileIndex: 2, fileName: '03.mp3' }
    ]
  });
  const soleFileRoot = content();
  const variant = (files: { fileIndex: number; fileName: string }[]) =>
    content({ id: 2, parentContentId: 1, label: 'PDF版', contentFiles: files });

  it('複数ファイルなら zip 名にする', () => {
    const plan = buildDownloadPlan(root, [], parseSelection(undefined, 1), adminScope);

    expect(buildDownloadFileName(plan)).toBe('[サークル名] 作品タイトル.zip');
  });

  it('作品唯一のファイルなら作品名に拡張子だけ引き継ぐ', () => {
    const plan = buildDownloadPlan(soleFileRoot, [], parseSelection(undefined, 1), adminScope);

    expect(buildDownloadFileName(plan)).toBe('[サークル名] 作品タイトル.cbz');
  });

  it('複数ファイル作品の1本なら原本名を後ろに残す', () => {
    const plan = buildDownloadPlan(root, [], parseSelection('1:2', 1), adminScope);

    expect(buildDownloadFileName(plan)).toBe('[サークル名] 作品タイトル - 03.mp3');
  });

  it('バリアント唯一のファイルならラベルを後ろに付ける', () => {
    const v = variant([{ fileIndex: 0, fileName: '本編.pdf' }]);
    const plan = buildDownloadPlan(soleFileRoot, [v], parseSelection('2:*', 1), adminScope);

    expect(buildDownloadFileName(plan)).toBe('[サークル名] 作品タイトル - PDF版.pdf');
  });

  it('バリアントの複数ファイルのうち1本ならラベルと原本名の両方を残す', () => {
    const v = variant([
      { fileIndex: 0, fileName: '01.png' },
      { fileIndex: 1, fileName: '02.png' }
    ]);
    const plan = buildDownloadPlan(soleFileRoot, [v], parseSelection('2:1', 1), adminScope);

    expect(buildDownloadFileName(plan)).toBe('[サークル名] 作品タイトル - PDF版 - 02.png');
  });
});

describe('buildDownloadPlan — 元の名前（originalName）', () => {
  const named = (files: { fileIndex: number; fileName: string; originalName?: string | null }[]) =>
    content({ contentFiles: files });
  const zipNames = (root: DownloadPlanContent, items?: string) =>
    buildDownloadPlan(root, [], parseSelection(items, 1), adminScope).files.map((f) => f.zipName);

  it('zip の中は元の名前（無い行は今どおり保存名）。実体を指す fileName は保存名のまま', () => {
    const root = named([
      { fileIndex: 0, fileName: '0001.mp3', originalName: 'intro.mp3' },
      { fileIndex: 1, fileName: '0002.mp3', originalName: null }
    ]);
    const plan = buildDownloadPlan(root, [], parseSelection(undefined, 1), adminScope);
    expect(plan.files.map((f) => [f.fileName, f.zipName])).toEqual([
      ['0001.mp3', '[サークル名] 作品タイトル/intro.mp3'],
      ['0002.mp3', '[サークル名] 作品タイトル/0002.mp3']
    ]);
  });

  it('同じディレクトリ内で名前が重なったら拡張子の前に (2)・(3) を付ける', () => {
    const root = named([
      { fileIndex: 0, fileName: '0001.mp3', originalName: 'a.mp3' },
      { fileIndex: 1, fileName: '0002.mp3', originalName: 'a.mp3' },
      { fileIndex: 2, fileName: '0003.mp3', originalName: 'A.mp3' }
    ]);
    expect(zipNames(root)).toEqual([
      '[サークル名] 作品タイトル/a.mp3',
      '[サークル名] 作品タイトル/a (2).mp3',
      '[サークル名] 作品タイトル/A (3).mp3'
    ]);
  });

  it('別のディレクトリ（バリアント）なら同じ名前でも重ならない', () => {
    const root = named([{ fileIndex: 0, fileName: '0001.mp3', originalName: 'a.mp3' }]);
    const v = content({
      id: 2,
      parentContentId: 1,
      label: '特典',
      contentFiles: [{ fileIndex: 0, fileName: '0001.mp3', originalName: 'a.mp3' }]
    });
    const plan = buildDownloadPlan(root, [v], parseSelection('1:*|2:*', 1), adminScope);
    expect(plan.files.map((f) => f.zipName)).toEqual([
      '[サークル名] 作品タイトル/a.mp3',
      '[サークル名] 作品タイトル/特典/a.mp3'
    ]);
  });

  it('危険文字・パス区切りを除去する（../ でディレクトリを抜けない）', () => {
    const root = named([
      { fileIndex: 0, fileName: '0001.mp3', originalName: '../../etc/pa:ss*wd?.mp3' }
    ]);
    expect(zipNames(root)).toEqual(['[サークル名] 作品タイトル/etcpasswd.mp3']);
  });

  it('均した結果に拡張子が無ければ、ディスクのファイルの拡張子を足す', () => {
    const root = named([{ fileIndex: 0, fileName: '0001.wav', originalName: 'トラック1' }]);
    expect(zipNames(root)).toEqual(['[サークル名] 作品タイトル/トラック1.wav']);
  });

  it('均すと空になる名前は保存名に倒す', () => {
    const root = named([{ fileIndex: 0, fileName: '0001.mp3', originalName: '???' }]);
    expect(zipNames(root)).toEqual(['[サークル名] 作品タイトル/0001.mp3']);
  });

  it('非 sole の単品は「作品名 - 元の名前」、sole の単品は今どおり拡張子だけ', () => {
    const many = named([
      { fileIndex: 0, fileName: '0001.mp3', originalName: 'intro.mp3' },
      { fileIndex: 1, fileName: '0002.mp3', originalName: 'verse.mp3' }
    ]);
    const plan = buildDownloadPlan(many, [], parseSelection('1:1', 1), adminScope);
    expect(buildDownloadFileName(plan)).toBe('[サークル名] 作品タイトル - verse.mp3');

    const sole = named([{ fileIndex: 0, fileName: '0001.mp3', originalName: 'intro.mp3' }]);
    const solePlan = buildDownloadPlan(sole, [], parseSelection(undefined, 1), adminScope);
    expect(buildDownloadFileName(solePlan)).toBe('[サークル名] 作品タイトル.mp3');
  });
});
