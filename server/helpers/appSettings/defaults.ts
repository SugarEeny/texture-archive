import {
  defaultTextViewerSurface,
  defaultViewerImageCommon,
  defaultContentsView,
  defaultStatsSettings,
  defaultDuplicatesSettings,
  defaultUploadsSettings,
  type AppSettings,
  type CompletionList,
  type ViewerSettings
} from './schema';
import { createDefaultImageImportSettings } from './imageImportSchema';

// 読了画面に出荷時に表示するリスト定義
export const defaultCompletionLists: CompletionList[] = [
  {
    id: 'default-variants',
    name: '同じ作品のバリアント',
    relation: 'variants',
    enabled: true,
    hideIfEmpty: true,
    showWhen: [],
    limit: 20
  },
  {
    id: 'default-series',
    name: '同じシリーズ',
    relation: 'series',
    enabled: true,
    hideIfEmpty: true,
    showWhen: [],
    limit: 20
  },
  {
    id: 'default-publisher',
    name: '同じパブリッシャー',
    relation: 'publisher',
    enabled: true,
    hideIfEmpty: true,
    showWhen: [],
    limit: 20
  },
  {
    id: 'default-creator',
    name: '同じ著者',
    relation: 'creator',
    enabled: true,
    hideIfEmpty: true,
    // 買い切り（purchase）では「同じ出版社」を使うため著者リストは非表示
    showWhen: ['subscription', 'social_media'],
    limit: 20
  }
];

/**
 * ビューア設定の既定値。v15 で appSettings から外れ、ユーザー個人の設定
 * （UserSetting テーブル）の初期値として helpers/userSettings が使う。
 */
export const defaultViewerSettings: ViewerSettings = {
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
  },
  text: {
    pc: { ...defaultTextViewerSurface },
    sp: { ...defaultTextViewerSurface }
  },
  // 画像系(manga/cg/image)に共通で効く設定。pc/sp では分けない
  imageCommon: {
    interpolation: defaultViewerImageCommon.interpolation,
    interpolationRules: [],
    fitUpscale: defaultViewerImageCommon.fitUpscale
  }
};

export const defaultAppSettings: AppSettings = {
  version: 15,
  video: { preferredCodec: 'h264' },
  contentsView: { ...defaultContentsView },
  completionLists: defaultCompletionLists,
  stats: { ...defaultStatsSettings },
  // ネストまで複製する（トップレベルの spread だけだと fingerprintOnUpload の
  // オブジェクトを既定値と共有し、片方を書き換えるともう片方も変わる）
  duplicates: { fingerprintOnUpload: { ...defaultDuplicatesSettings.fingerprintOnUpload } },
  uploads: { ...defaultUploadsSettings },
  imageImport: createDefaultImageImportSettings()
};
