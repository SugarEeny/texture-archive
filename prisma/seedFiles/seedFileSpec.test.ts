import { describe, expect, it } from 'vitest';
import {
  buildDbOnlyRows,
  buildDocumentSpec,
  buildSeedFileSpec,
  buildVariantSpec,
  cacheKey,
  pageName,
  type SeedFileSpec
} from './seedFileSpec';

function get(title: string, contentTypeId: string, fileCount?: number): SeedFileSpec {
  const spec = buildSeedFileSpec({ title, contentTypeId, fileCount });
  if (!spec) throw new Error('spec が null');
  return spec;
}

describe('buildSeedFileSpec', () => {
  it('同じ入力なら同じ仕様とキーになる', () => {
    const a = get('癒しのASMR音声パック', 'voice', 5);
    const b = get('癒しのASMR音声パック', 'voice', 5);
    expect(a).toEqual(b);
    expect(cacheKey(a)).toBe(cacheKey(b));
  });

  it('題名が違えばキーも違う', () => {
    expect(cacheKey(get('A', 'manga', 10))).not.toBe(cacheKey(get('B', 'manga', 10)));
  });

  it('fileCount が無い・対象外の種別は null', () => {
    expect(buildSeedFileSpec({ title: 'x', contentTypeId: 'manga' })).toBeNull();
    expect(buildSeedFileSpec({ title: 'x', contentTypeId: 'novel', fileCount: 3 })).toBeNull();
  });

  it('manga / cg は pages で、ページ数は fileCount どおり', () => {
    const spec = get('漫画', 'manga', 28);
    expect(spec).toMatchObject({ kind: 'pages', format: 'manga', pages: 28 });
    expect(get('CG', 'cg', 5)).toMatchObject({ kind: 'pages', format: 'cg' });
  });

  it('ページ名を ja の localeCompare で並べても numeric で並べても同じ順になる', () => {
    const names = Array.from({ length: 999 }, (_, i) => pageName(i));
    const shuffled = [...names].reverse();
    const ja = [...shuffled].sort((a, b) => a.localeCompare(b, 'ja'));
    const numeric = [...shuffled].sort((a, b) => a.localeCompare(b, 'ja', { numeric: true }));
    expect(ja).toEqual(names);
    expect(numeric).toEqual(names);
    expect(pageName(0)).toBe('p001.jpg');
  });

  it('image は 1 ファイル 1 ページで 0 埋め 3 桁の png', () => {
    const spec = get('ドット絵素材集 ファンタジー', 'image', 50);
    if (spec.kind !== 'images') throw new Error('images ではない');
    expect(spec.files).toHaveLength(50);
    expect(spec.files[0]).toEqual({ name: '001.png', type: 'png' });
    expect(spec.files[49].name).toBe('050.png');
    expect(spec.files.every((f) => f.type === 'png')).toBe(true);
  });

  it('ゲームUI素材パックは psd 3 枚、開発日誌まとめ Vol.1 は clip 1 枚を混ぜる', () => {
    const ui = get('ゲームUI素材パック', 'image', 30);
    const log = get('開発日誌まとめ Vol.1', 'image', 20);
    if (ui.kind !== 'images' || log.kind !== 'images') throw new Error('images ではない');
    expect(ui.files.filter((f) => f.type === 'psd')).toHaveLength(3);
    expect(log.files.filter((f) => f.type === 'clip')).toHaveLength(1);
    for (const f of [...ui.files, ...log.files]) expect(f.name.endsWith(`.${f.type}`)).toBe(true);
  });

  it('voice は 1〜4 分、audio は 40 秒〜2 分 30 秒', () => {
    const voice = get('耳かきASMR ～妹のお世話～', 'voice', 6);
    const audio = get('BGMパック：RPG冒険編 Vol.1', 'audio', 15);
    if (voice.kind !== 'audio' || audio.kind !== 'audio') throw new Error('audio ではない');
    expect(voice.tracks).toHaveLength(6);
    for (const t of voice.tracks) expect(t.durationMs).toBeGreaterThanOrEqual(60_000);
    for (const t of voice.tracks) expect(t.durationMs).toBeLessThanOrEqual(240_000);
    for (const t of audio.tracks) expect(t.durationMs).toBeGreaterThanOrEqual(40_000);
    for (const t of audio.tracks) expect(t.durationMs).toBeLessThanOrEqual(150_000);
    expect(voice.tracks[0]).toMatchObject({ name: 'track01.mp3', track: 1 });
  });

  it('癒しのASMR音声パックの track01 は 60 分（しおり位置より長い）', () => {
    const spec = get('癒しのASMR音声パック', 'voice', 5);
    if (spec.kind !== 'audio') throw new Error('audio ではない');
    expect(spec.tracks[0].durationMs).toBe(3_600_000);
    expect(spec.tracks[0].durationMs).toBeGreaterThanOrEqual(90_000);
    expect(spec.tracks[1].durationMs).toBeLessThanOrEqual(240_000);
  });

  it('video は 15〜60 秒、サイバーパンク短編映画だけ 10 分、dualAudio は 1 本だけ', () => {
    const cyber = get('サイバーパンク短編映画', 'video', 1);
    const ova = get('魔法少女アニメ OVA Vol.1', 'video', 2);
    const cook = get('料理チュートリアル動画 全20回', 'video', 20);
    if (cyber.kind !== 'video' || ova.kind !== 'video' || cook.kind !== 'video') {
      throw new Error('video ではない');
    }
    expect(cyber.files).toHaveLength(1);
    expect(cyber.files[0].durationMs).toBe(600_000);
    for (const f of cook.files) {
      expect(f.durationMs).toBeGreaterThanOrEqual(15_000);
      expect(f.durationMs).toBeLessThanOrEqual(60_000);
    }
    const dual = [cyber, ova, cook].flatMap((s) => s.files).filter((f) => f.dualAudio);
    expect(dual).toHaveLength(1);
    expect(ova.files[0].dualAudio).toBe(true);
  });

  it('files は zip（0.5〜3MB）を fileCount 個作り、複数なら連番で名前を分ける', () => {
    const one = get('ゲーム/タイトル:体験版', 'files');
    if (one.kind !== 'rawZip') throw new Error('rawZip ではない');
    expect(one.zips).toHaveLength(1);
    expect(one.zips[0].sizeBytes).toBeGreaterThanOrEqual(512 * 1024);
    expect(one.zips[0].sizeBytes).toBeLessThanOrEqual(3 * 1024 * 1024);
    expect(buildDbOnlyRows(one)[0].fileName).toBe('ゲーム_タイトル_体験版.zip');

    const two = get('ツール', 'files', 2);
    if (two.kind !== 'rawZip') throw new Error('rawZip ではない');
    expect(buildDbOnlyRows(two).map((r) => r.fileName)).toEqual(['ツール_01.zip', 'ツール_02.zip']);
  });

  it('image の確認用作品は BMP のページを混ぜる', () => {
    const spec = get('BMP形式ページ確認用 画像集', 'image', 6);
    if (spec.kind !== 'images') throw new Error('images ではない');
    expect(spec.files.map((f) => f.name.split('.')[1])).toEqual([
      'png',
      'bmp',
      'png',
      'bmp',
      'png',
      'png'
    ]);
  });
});

describe('buildVariantSpec / buildDocumentSpec', () => {
  it('バリアントは親のキーと印を持ち、親が変わればキーも変わる', () => {
    const p1 = get('親A', 'cg', 30);
    const p2 = get('親B', 'cg', 30);
    const v1 = buildVariantSpec(p1, { title: '差分', pages: 20 });
    const v2 = buildVariantSpec(p2, { title: '差分', pages: 20 });
    expect(v1).toMatchObject({
      kind: 'pages',
      format: 'cg',
      pages: 20,
      variantOf: { parentKey: cacheKey(p1), parentTitle: '親A', parentPages: 30, mark: '差分' }
    });
    expect(cacheKey(v1)).not.toBe(cacheKey(v2));
  });

  it('親が pages でなければ例外', () => {
    expect(() => buildVariantSpec(get('音', 'voice', 1), { title: 'x', pages: 1 })).toThrow();
  });

  it('document 仕様を作れる', () => {
    expect(buildDocumentSpec('小説', 'epub')).toEqual({
      kind: 'document',
      title: '小説',
      type: 'epub'
    });
  });
});

describe('buildDbOnlyRows', () => {
  it('pages は content.cbz 1 行で length = ページ数', () => {
    expect(buildDbOnlyRows(get('漫画', 'manga', 12))).toEqual([
      { fileIndex: 0, fileName: 'content.cbz', length: 12 }
    ]);
  });

  it('images は 1 ファイル 1 行', () => {
    const rows = buildDbOnlyRows(get('素材', 'image', 3));
    expect(rows.map((r) => r.fileName)).toEqual(['001.png', '002.png', '003.png']);
    expect(rows.map((r) => r.fileIndex)).toEqual([0, 1, 2]);
  });

  it('audio は mp3 で length = durationMs', () => {
    const spec = get('癒しのASMR音声パック', 'voice', 2);
    if (spec.kind !== 'audio') throw new Error();
    const rows = buildDbOnlyRows(spec);
    expect(rows[0]).toEqual({ fileIndex: 0, fileName: 'track01.mp3', length: 3_600_000 });
    expect(rows[1].length).toBe(spec.tracks[1].durationMs);
  });

  it('HEVC変換確認用 動画だけ hevc で mkv。ほかの動画には hevc を持たせない（キャッシュキーを変えない）', () => {
    const hevc = get('HEVC変換確認用 動画', 'video', 1);
    const cyber = get('サイバーパンク短編映画', 'video', 1);
    if (hevc.kind !== 'video' || cyber.kind !== 'video') throw new Error('video ではない');
    expect(hevc.files[0]).toMatchObject({ name: 'video01.mkv', hevc: true });
    expect('hevc' in cyber.files[0]).toBe(false);
    expect(buildDbOnlyRows(hevc)[0].fileName).toBe('video01.mkv');
  });

  it('1080p / 4K の確認用動画だけ height と 2 分の尺を持つ。ほかの動画には height を持たせない（キャッシュキーを変えない）', () => {
    const fhd = get('1080p確認用 動画', 'video', 1);
    const uhd = get('4K確認用 動画', 'video', 1);
    const cyber = get('サイバーパンク短編映画', 'video', 1);
    if (fhd.kind !== 'video' || uhd.kind !== 'video' || cyber.kind !== 'video') {
      throw new Error('video ではない');
    }
    expect(fhd.files[0]).toMatchObject({ name: 'video01.mp4', height: 1080, durationMs: 120_000 });
    expect(uhd.files[0]).toMatchObject({ name: 'video01.mp4', height: 2160, durationMs: 120_000 });
    expect('height' in cyber.files[0]).toBe(false);
  });

  it('video は mp4、document は拡張子つき', () => {
    const v = buildDbOnlyRows(get('サイバーパンク短編映画', 'video', 1));
    expect(v).toEqual([{ fileIndex: 0, fileName: 'video01.mp4', length: 600_000 }]);
    expect(buildDbOnlyRows(buildDocumentSpec('小説', 'txt'))[0].fileName).toBe('小説.txt');
  });
});
