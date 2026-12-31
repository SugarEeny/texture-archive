// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { readAppSettings, writeAppSettings } from './store';
import { migrateToV14 } from './migrations';
import { defaultAppSettings } from './defaults';
import { defaultTextViewerSurface, defaultStatsSettings, viewerSettingsSchema } from './schema';
import type { AppSettings } from './schema';

const tmpDirs: string[] = [];
function makeTmpDataDir(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-appsettings-'));
  tmpDirs.push(d);
  return d;
}

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

/**
 * viewer は v15 で appSettings から外れた（ユーザー個人の設定へ移動）。
 * ファイル → マイグレーション → viewer 形状の検証は readAppSettings では行えないため、
 * 生 JSON を v14 までの連鎖に通し、zod で既定補完してから確認する。
 * これは runUserSettingsBootstrap が移送時に通す経路と同じ。
 */
function readLegacyViewer(dir: string) {
  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  const migrated = migrateToV14(raw) as { viewer?: unknown } | null;
  return viewerSettingsSchema.parse(migrated?.viewer);
}

describe('readAppSettings', () => {
  it('ファイル無しのとき defaultAppSettings を返す', async () => {
    const dir = makeTmpDataDir();
    const result = await readAppSettings(dir);
    expect(result).toEqual(defaultAppSettings);
  });

  it('ファイル無しのとき settings.json を作成しない', async () => {
    const dir = makeTmpDataDir();
    await readAppSettings(dir);
    expect(fs.existsSync(path.join(dir, 'settings.json'))).toBe(false);
  });
});

describe('writeAppSettings + readAppSettings', () => {
  it('ラウンドトリップ: 書いた値を読み返せる', async () => {
    const dir = makeTmpDataDir();
    const custom: AppSettings = {
      version: 15,
      video: { preferredCodec: 'hevc' },
      contentsView: {
        viewMode: 'list',
        mode: 'width',
        columns: { sp: 2, tb: 3, pc: 4 },
        width: { basis: 'max', px: 400 },
        thumbnailFit: 'contain',
        thumbnailPosition: 'top',
        tile: {
          mode: 'width',
          columns: { sp: 3, tb: 4, pc: 6 },
          width: { basis: 'max', px: 200 },
          gapPx: 12,
          radius: 'lg',
          showTitle: false,
          showBadge: false
        }
      },
      completionLists: [],
      stats: { ...defaultStatsSettings, dayBoundaryHour: 0, tzOffsetMinutes: 0 },
      duplicates: { fingerprintOnUpload: { image: true, video: false, audio: true } },
      uploads: {
        maxFileBytes: 10 * 1024 * 1024 * 1024,
        diskReserveBytes: 2 * 1024 * 1024 * 1024,
        inboxFilesTotalBytes: 100 * 1024 * 1024 * 1024,
        inboxMainKindOrder: ['audio', 'images', 'video', 'text', 'other'],
        inboxVariantContentTypes: { images: 'manga', audio: 'audio' },
        taskHistoryRetentionDays: 30
      },
      imageImport: {
        icon: { resize: { enabled: true, maxSize: 256 }, webp: { enabled: false, quality: 80 } },
        banner: { resize: { enabled: false, maxSize: 1600 }, webp: { enabled: true, quality: 70 } }
      }
    };
    await writeAppSettings(dir, custom);
    expect(await readAppSettings(dir)).toEqual(custom);
  });

  // キー追加だけなので version は 15 のまま。既存の settings.json（stats 無し）を
  // 読んでも parse に失敗せず、既定値で補完されることを固定する
  it('stats 無しの既存 v15 ファイルを読むと stats が既定値で補完される', async () => {
    const dir = makeTmpDataDir();
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({
        version: 15,
        video: { preferredCodec: 'h264' },
        contentsView: { ...defaultAppSettings.contentsView },
        completionLists: []
      }),
      'utf8'
    );
    const result = await readAppSettings(dir);
    expect(result.version).toBe(15);
    expect(result.stats).toEqual(defaultStatsSettings);
    // 設定全体が既定へリセットされていないこと（completionLists は空のまま）
    expect(result.completionLists).toEqual([]);
  });

  // duplicates（指紋計算の ON/OFF）も stats と同じ .default() 付きのキー追加。
  // 既に保存済みの settings.json を弾くと recover() で .bak 送り + 全体リセットになる
  it('duplicates 無しの既存 v15 ファイルを読むと指紋計算が全種別 ON で補完される', async () => {
    const dir = makeTmpDataDir();
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({
        version: 15,
        video: { preferredCodec: 'h264' },
        contentsView: { ...defaultAppSettings.contentsView },
        completionLists: [],
        stats: { ...defaultStatsSettings }
      }),
      'utf8'
    );
    const result = await readAppSettings(dir);
    expect(result.version).toBe(15);
    expect(result.duplicates.fingerprintOnUpload).toEqual({
      image: true,
      video: true,
      audio: true
    });
    expect(result.completionLists).toEqual([]);
  });

  // 放置サブスクの判定日数（subscriptionIdleDays）も .default() 付きのキー追加なので
  // version は 15 のまま。**実際に保存済みの settings.json を壊さない**ことをここで固定する
  // （弾かれると recover() が走って .bak 送り + 設定全体が既定へリセットされる）
  it('subscriptionIdleDays 無しの既存 stats を読むと既定 90 で補完される', async () => {
    const dir = makeTmpDataDir();
    const { subscriptionIdleDays: _omit, ...legacyStats } = defaultStatsSettings;
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({
        version: 15,
        video: { preferredCodec: 'av1' },
        contentsView: { ...defaultAppSettings.contentsView },
        completionLists: [],
        stats: { ...legacyStats, dayBoundaryHour: 0 }
      }),
      'utf8'
    );
    const result = await readAppSettings(dir);

    expect(result.version).toBe(15);
    expect(result.stats.subscriptionIdleDays).toBe(90);
    // 保存済みの設定が既定へリセットされていないこと
    expect(result.stats.dayBoundaryHour).toBe(0);
    expect(result.video.preferredCodec).toBe('av1');
    expect(result.completionLists).toEqual([]);
    expect(fs.existsSync(path.join(dir, 'settings.json.bak'))).toBe(false);
  });

  // uploads（1ファイルの上限・ディスク予約）も .default() 付きのキー追加。
  // 既に保存済みの settings.json を弾くと recover() で .bak 送り + 全体リセットになる
  it('uploads 無しの既存 v15 ファイルを読むと既定値（50 GiB / 予約 1 GiB / 作品ファイル全体 64 GiB）で補完される', async () => {
    const dir = makeTmpDataDir();
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({
        version: 15,
        video: { preferredCodec: 'h264' },
        contentsView: { ...defaultAppSettings.contentsView },
        completionLists: [],
        stats: { ...defaultStatsSettings },
        duplicates: { fingerprintOnUpload: { image: true, video: true, audio: true } }
      }),
      'utf8'
    );
    const result = await readAppSettings(dir);
    expect(result.version).toBe(15);
    expect(result.uploads).toEqual({
      maxFileBytes: 50 * 1024 * 1024 * 1024,
      diskReserveBytes: 1024 * 1024 * 1024,
      inboxFilesTotalBytes: 64 * 1024 * 1024 * 1024,
      inboxMainKindOrder: ['images', 'video', 'audio', 'text', 'other'],
      inboxVariantContentTypes: { images: 'cg', audio: 'voice' },
      taskHistoryRetentionDays: 365
    });
    expect(result.completionLists).toEqual([]);
    expect(fs.existsSync(path.join(dir, 'settings.json.bak'))).toBe(false);
  });

  it('書き込み後に settings.json.tmp が残らない', async () => {
    const dir = makeTmpDataDir();
    await writeAppSettings(dir, defaultAppSettings);
    expect(fs.existsSync(path.join(dir, 'settings.json.tmp'))).toBe(false);
  });

  it('連続書き込み: 最後の値が正しく読める', async () => {
    const dir = makeTmpDataDir();
    await writeAppSettings(dir, defaultAppSettings);
    const updated: AppSettings = {
      ...defaultAppSettings,
      video: { preferredCodec: 'av1' }
    };
    await writeAppSettings(dir, updated);
    // video が更新されても completionLists は引き継ぐ
    expect(await readAppSettings(dir)).toEqual(updated);
  });

  it('不正値を渡すと throw する', async () => {
    const dir = makeTmpDataDir();
    await expect(
      writeAppSettings(dir, { version: 99 } as unknown as AppSettings)
    ).rejects.toThrow();
  });
});

describe('後方互換性マイグレーション', () => {
  it('v1（imageGap なし）を読んだとき imageGap=0 で補完・v4 pc/sp として返す', async () => {
    const dir = makeTmpDataDir();
    const file = path.join(dir, 'settings.json');
    const legacy = {
      version: 1,
      viewer: {
        manga: { direction: 'rtl', layout: 'spread' },
        cg: { direction: 'ltr', layout: 'single' },
        image: { direction: 'ltr', layout: 'single' }
      }
    };
    fs.writeFileSync(file, JSON.stringify(legacy), 'utf8');
    const result = await readAppSettings(dir);
    const viewer = readLegacyViewer(dir);
    expect(result.version).toBe(15);
    expect(viewer.manga.pc.imageGap).toBe(0);
    expect(viewer.manga.sp.imageGap).toBe(0);
    expect(viewer.cg.pc.imageGap).toBe(0);
    expect(viewer.image.sp.imageGap).toBe(0);
  });

  it('v1（scrollMode なし）を読んだとき pageMode=paged で補完・v4 pc/sp として返す', async () => {
    const dir = makeTmpDataDir();
    const file = path.join(dir, 'settings.json');
    const legacy = {
      version: 1,
      viewer: {
        manga: { direction: 'rtl', layout: 'spread', imageGap: 0 },
        cg: { direction: 'ltr', layout: 'single', imageGap: 0 },
        image: { direction: 'ltr', layout: 'single', imageGap: 0 }
      }
    };
    fs.writeFileSync(file, JSON.stringify(legacy), 'utf8');
    const result = await readAppSettings(dir);
    const viewer = readLegacyViewer(dir);
    expect(result.version).toBe(15);
    expect(viewer.manga.pc.pageMode).toBe('paged');
    expect(viewer.manga.sp.pageMode).toBe('paged');
    expect(viewer.cg.pc.pageMode).toBe('paged');
    expect(viewer.image.sp.pageMode).toBe('paged');
  });

  it('v1 ファイルを読んだとき completionLists がデフォルトで補完される', async () => {
    const dir = makeTmpDataDir();
    const file = path.join(dir, 'settings.json');
    const legacy = {
      version: 1,
      viewer: {
        manga: { direction: 'rtl', layout: 'spread', imageGap: 0, scrollMode: 'paged' },
        cg: { direction: 'ltr', layout: 'single', imageGap: 0, scrollMode: 'paged' },
        image: { direction: 'ltr', layout: 'single', imageGap: 0, scrollMode: 'paged' }
      }
    };
    fs.writeFileSync(file, JSON.stringify(legacy), 'utf8');
    const result = await readAppSettings(dir);
    expect(result.version).toBe(15);
    expect(Array.isArray(result.completionLists)).toBe(true);
    expect(result.completionLists.length).toBeGreaterThan(0);
  });

  it('v1 manga.layout=spread → pc.layout=spread / sp.layout=single', async () => {
    const dir = makeTmpDataDir();
    const file = path.join(dir, 'settings.json');
    const legacy = {
      version: 1,
      viewer: {
        manga: { direction: 'rtl', layout: 'spread', imageGap: 0, scrollMode: 'paged' },
        cg: { direction: 'ltr', layout: 'single', imageGap: 0, scrollMode: 'paged' },
        image: { direction: 'ltr', layout: 'single', imageGap: 0, scrollMode: 'paged' }
      }
    };
    fs.writeFileSync(file, JSON.stringify(legacy), 'utf8');
    const viewer = readLegacyViewer(dir);
    expect(viewer.manga.pc.layout).toBe('spread');
    expect(viewer.manga.sp.layout).toBe('single');
  });

  it('v2 flat ファイルを v4 pc/sp に移行できる', async () => {
    const dir = makeTmpDataDir();
    const file = path.join(dir, 'settings.json');
    // 実際の data/settings.json に近い v2 の値
    const v2Data = {
      version: 2,
      viewer: {
        manga: { direction: 'rtl', layout: 'single', imageGap: 6, scrollMode: 'paged' },
        cg: { direction: 'ltr', layout: 'spread', imageGap: 5, scrollMode: 'paged' },
        image: { direction: 'rtl', layout: 'single', imageGap: 5, scrollMode: 'vertical' }
      },
      completionLists: []
    };
    fs.writeFileSync(file, JSON.stringify(v2Data), 'utf8');
    const result = await readAppSettings(dir);
    const viewer = readLegacyViewer(dir);
    expect(result.version).toBe(15);
    // manga: PC は見開きに上書き、SP は単ページ強制
    expect(viewer.manga.pc.layout).toBe('spread');
    expect(viewer.manga.sp.layout).toBe('single');
    // manga: direction/imageGap/pageMode は両 surface に保持
    expect(viewer.manga.pc.direction).toBe('rtl');
    expect(viewer.manga.pc.imageGap).toBe(6);
    expect(viewer.manga.sp.direction).toBe('rtl');
    expect(viewer.manga.sp.imageGap).toBe(6);
    expect(viewer.manga.pc.pageMode).toBe('paged');
    expect(viewer.manga.sp.pageMode).toBe('paged');
    // cg: PC は現状値保持（spread）、SP は単ページ強制
    expect(viewer.cg.pc.layout).toBe('spread');
    expect(viewer.cg.sp.layout).toBe('single');
    expect(viewer.cg.pc.imageGap).toBe(5);
    expect(viewer.cg.sp.imageGap).toBe(5);
    // image: scrollMode=vertical → direction=ttb, pageMode=scroll
    expect(viewer.image.pc.direction).toBe('ttb');
    expect(viewer.image.pc.pageMode).toBe('scroll');
    expect(viewer.image.sp.direction).toBe('ttb');
    expect(viewer.image.sp.pageMode).toBe('scroll');
    expect(viewer.image.sp.layout).toBe('single');
  });

  it('v3 ファイルを v4 に移行できる（pageMode・direction 変換）', async () => {
    const dir = makeTmpDataDir();
    const file = path.join(dir, 'settings.json');
    const v3Data = {
      version: 3,
      viewer: {
        manga: {
          pc: { direction: 'rtl', layout: 'spread', imageGap: 6, scrollMode: 'paged' },
          sp: { direction: 'rtl', layout: 'single', imageGap: 6, scrollMode: 'paged' }
        },
        cg: {
          pc: { direction: 'ltr', layout: 'spread', imageGap: 5, scrollMode: 'paged' },
          sp: { direction: 'ltr', layout: 'single', imageGap: 5, scrollMode: 'paged' }
        },
        image: {
          pc: { direction: 'rtl', layout: 'single', imageGap: 5, scrollMode: 'vertical' },
          sp: { direction: 'rtl', layout: 'single', imageGap: 5, scrollMode: 'vertical' }
        }
      },
      completionLists: []
    };
    fs.writeFileSync(file, JSON.stringify(v3Data), 'utf8');
    const result = await readAppSettings(dir);
    const viewer = readLegacyViewer(dir);
    expect(result.version).toBe(15);
    // manga/cg: scrollMode=paged → pageMode=paged, direction 保持
    expect(viewer.manga.pc.pageMode).toBe('paged');
    expect(viewer.manga.pc.direction).toBe('rtl');
    expect(viewer.cg.pc.pageMode).toBe('paged');
    // image: scrollMode=vertical → direction=ttb, pageMode=scroll
    expect(viewer.image.pc.direction).toBe('ttb');
    expect(viewer.image.pc.pageMode).toBe('scroll');
    expect(viewer.image.sp.direction).toBe('ttb');
    expect(viewer.image.sp.pageMode).toBe('scroll');
  });

  it('v3 ファイルを読んだとき .bak が生成されない（recover でなく移行成功）', async () => {
    const dir = makeTmpDataDir();
    const file = path.join(dir, 'settings.json');
    fs.writeFileSync(
      file,
      JSON.stringify({
        version: 3,
        viewer: {
          manga: {
            pc: { direction: 'rtl', layout: 'spread', imageGap: 0, scrollMode: 'paged' },
            sp: { direction: 'rtl', layout: 'single', imageGap: 0, scrollMode: 'paged' }
          },
          cg: {
            pc: { direction: 'ltr', layout: 'single', imageGap: 0, scrollMode: 'paged' },
            sp: { direction: 'ltr', layout: 'single', imageGap: 0, scrollMode: 'paged' }
          },
          image: {
            pc: { direction: 'ltr', layout: 'single', imageGap: 0, scrollMode: 'paged' },
            sp: { direction: 'ltr', layout: 'single', imageGap: 0, scrollMode: 'paged' }
          }
        },
        completionLists: []
      }),
      'utf8'
    );
    await readAppSettings(dir);
    expect(fs.existsSync(path.join(dir, 'settings.json.bak'))).toBe(false);
  });

  it('v2→v3→v4 移行後 .bak が生成されない（recover でなく移行成功）', async () => {
    const dir = makeTmpDataDir();
    const file = path.join(dir, 'settings.json');
    fs.writeFileSync(
      file,
      JSON.stringify({
        version: 2,
        viewer: {
          manga: { direction: 'rtl', layout: 'single', imageGap: 0, scrollMode: 'paged' },
          cg: { direction: 'ltr', layout: 'single', imageGap: 0, scrollMode: 'paged' },
          image: { direction: 'ltr', layout: 'single', imageGap: 0, scrollMode: 'paged' }
        },
        completionLists: []
      }),
      'utf8'
    );
    await readAppSettings(dir);
    expect(fs.existsSync(path.join(dir, 'settings.json.bak'))).toBe(false);
  });
});

describe('v5 → v6 マイグレーション（text ビューアー設定）', () => {
  const v5Data = {
    version: 5,
    video: { preferredCodec: 'h264' },
    viewer: {
      manga: {
        pc: { direction: 'rtl', layout: 'spread', imageGap: 0, pageMode: 'paged' },
        sp: { direction: 'rtl', layout: 'single', imageGap: 0, pageMode: 'paged' }
      },
      cg: {
        pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
        sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
      },
      image: {
        pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
        sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
      }
    },
    completionLists: []
  };

  it('v5 ファイル → 最新版に移行し text がデフォルト補完される', async () => {
    const dir = makeTmpDataDir();
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(v5Data), 'utf8');
    const result = await readAppSettings(dir);
    const viewer = readLegacyViewer(dir);
    expect(result.version).toBe(15);
    // 個別フィールドを手書きしない（フィールド追加のたびに壊れるため）
    expect(viewer.text.pc).toEqual(defaultTextViewerSurface);
    expect(viewer.text.sp).toEqual(viewer.text.pc);
    // 既存カテゴリは保持される
    expect(viewer.manga.pc.layout).toBe('spread');
  });

  it('v5 ファイルを読んだとき .bak が生成されない（recover でなく移行成功）', async () => {
    const dir = makeTmpDataDir();
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(v5Data), 'utf8');
    await readAppSettings(dir);
    expect(fs.existsSync(path.join(dir, 'settings.json.bak'))).toBe(false);
  });

  // v6 は情報帯が4隅（中央なし）で、旧既定が保存済み。v7 で中央を足し既定も変えたため、
  // .default() だけでは保存済みの旧値が残ってしまう → migration で 6 枠を新既定へ揃える。
  it('v6 ファイル（旧4隅が保存済み）→ v7 で情報表示スロットが新既定へ書き換わる', async () => {
    const dir = makeTmpDataDir();
    const v6Data = {
      ...v5Data,
      version: 6,
      viewer: {
        ...v5Data.viewer,
        text: {
          pc: {
            writingMode: 'vertical',
            fontFamily: 'gothic',
            fontSize: 20,
            lineHeight: 2.0,
            pageMargin: 32,
            theme: 'sepia',
            ruby: false,
            infoTopLeft: 'title',
            infoTopRight: 'clock',
            infoBottomLeft: 'chapter',
            infoBottomRight: 'page'
          },
          sp: {}
        }
      }
    };
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(v6Data), 'utf8');
    const result = await readAppSettings(dir);
    const viewer = readLegacyViewer(dir);

    expect(result.version).toBe(15);
    expect(fs.existsSync(path.join(dir, 'settings.json.bak'))).toBe(false);
    // 情報表示以外のユーザー設定は保持される
    expect(viewer.text.pc.fontSize).toBe(20);
    expect(viewer.text.pc.theme).toBe('sepia');
    expect(viewer.text.pc.writingMode).toBe('vertical');
    // 情報表示スロットは6枠とも新既定へ揃う（旧 title/clock/chapter/page は破棄）
    expect(viewer.text.pc.infoTopLeft).toBe('none');
    expect(viewer.text.pc.infoTopCenter).toBe('chapter');
    expect(viewer.text.pc.infoTopRight).toBe('none');
    expect(viewer.text.pc.infoBottomLeft).toBe('page');
    expect(viewer.text.pc.infoBottomCenter).toBe('none');
    expect(viewer.text.pc.infoBottomRight).toBe('clock');
    expect(viewer.text.sp.infoTopCenter).toBe('chapter');
  });

  // v7 は進捗表示キーが scrollProgressDisplay（スクロール専用）。v8 で全モード共通の
  // progressDisplay へ改名。.strict() なので旧キーが残ると parse で弾かれて全設定リセットになる
  it('v7 ファイル（旧 scrollProgressDisplay 保存済み）→ v8 で progressDisplay へ引き継がれる', async () => {
    const dir = makeTmpDataDir();
    const v7Surface = {
      ...defaultTextViewerSurface,
      scrollProgressDisplay: 'percent'
    } as Record<string, unknown>;
    delete v7Surface.progressDisplay;
    const v7Data = {
      ...v5Data,
      version: 7,
      viewer: { ...v5Data.viewer, text: { pc: v7Surface, sp: v7Surface } }
    };
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(v7Data), 'utf8');
    const result = await readAppSettings(dir);
    const viewer = readLegacyViewer(dir);

    expect(result.version).toBe(15);
    expect(fs.existsSync(path.join(dir, 'settings.json.bak'))).toBe(false);
    // 旧値（percent）が新キーへ引き継がれる（既定の page で上書きしない）
    expect(viewer.text.pc.progressDisplay).toBe('percent');
    expect(viewer.text.sp.progressDisplay).toBe('percent');
    // 旧キーは残らない（strict なので残っていれば parse に失敗して .bak 送りになる）
    expect('scrollProgressDisplay' in viewer.text.pc).toBe(false);
  });

  it('v7 ファイル（進捗表示キーが無い）→ v8 で既定のページ数になる', async () => {
    const dir = makeTmpDataDir();
    const surface = { ...defaultTextViewerSurface } as Record<string, unknown>;
    delete surface.progressDisplay;
    const v7Data = {
      ...v5Data,
      version: 7,
      viewer: { ...v5Data.viewer, text: { pc: surface, sp: surface } }
    };
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(v7Data), 'utf8');
    const viewer = readLegacyViewer(dir);
    expect(viewer.text.pc.progressDisplay).toBe('page');
  });
});

/**
 * 読み替えを migrate() にだけ入れると、スキーマを素通りする v15 のファイルでは呼ばれず
 * 実機では旧名が出続けた（b31586d4）。読み込みの入口で確かめる
 */
describe('readAppSettings: 読了リストの旧既定名', () => {
  it('v15 のまま正しく読める settings.json でも「同じ出版社」を「同じパブリッシャー」へ読み替える', async () => {
    const dir = makeTmpDataDir();
    const stored = {
      ...defaultAppSettings,
      completionLists: defaultAppSettings.completionLists.map((l) =>
        l.id === 'default-publisher' ? { ...l, name: '同じ出版社' } : l
      )
    };
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(stored));

    const result = await readAppSettings(dir);

    expect(result.completionLists.find((l) => l.id === 'default-publisher')?.name).toBe(
      '同じパブリッシャー'
    );
  });
});
