/**
 * 責務: 作品一覧の表示設定を localStorage へ読み書きする（この端末での表示は常にローカル保存）
 * 利用元: src/utils/contentsViewStore.ts のみ
 * 依存: safeLocalStorage
 * 注意: 保存値は外部要因（手動編集・旧形式）で壊れうるため、読み出し時に必ず形を検証して
 *       通らなければ null（未設定）へ落とす。ストア側はキャッシュ値を持つので、
 *       loadLocalView() を毎回呼ばないこと。
 *       旧キー（contentsGrid 時代の ta:contents:cardGrid）が残っている端末向けに、
 *       新キー未設定時だけ 1 回読み替えて新キーへ移送し、旧キーは削除する。
 *       保存値は「サーバー既定 / 端末上書き」の二択があった当時の `{ enabled, value }` 形式
 *       （ドロワーの保存ボタン方式を廃止した設計変更 2026-08 以前）が残っている端末もあるため、
 *       その形式も読み替える（enabled の値に関わらず value を採用する。以後の編集はすべて
 *       端末ローカルになるため、当時の ON/OFF は意味を持たない）。
 */
import { safeGetItem, safeSetItem, safeRemoveItem } from './safeLocalStorage';
import { DEFAULT_CONTENTS_VIEW } from './contentsView';
import type { ContentsViewSettings, ContentsViewTileSettings } from '../types/contentsView';

const LS_KEY = 'ta:contents:view';
const LEGACY_LS_KEY = 'ta:contents:cardGrid';

export function loadLocalView(): ContentsViewSettings | null {
  const raw = safeGetItem(LS_KEY);
  if (raw) {
    try {
      return parseStored(JSON.parse(raw));
    } catch {
      return null;
    }
  }
  return loadAndMigrateLegacyView();
}

/** 旧キーが残っていれば新キーへ 1 回だけ移送する。壊れていても再解釈を繰り返させないため旧キーは必ず消す */
function loadAndMigrateLegacyView(): ContentsViewSettings | null {
  const legacyRaw = safeGetItem(LEGACY_LS_KEY);
  if (!legacyRaw) return null;
  safeRemoveItem(LEGACY_LS_KEY);
  let migrated: ContentsViewSettings | null;
  try {
    migrated = parseStored(JSON.parse(legacyRaw));
  } catch {
    migrated = null;
  }
  if (migrated) saveLocalView(migrated);
  return migrated;
}

export function saveLocalView(value: ContentsViewSettings): void {
  safeSetItem(LS_KEY, JSON.stringify(value));
}

/** 新形式（フラットな ContentsViewSettings）をまず試し、通らなければ旧形式 `{ enabled, value }` として読む */
function parseStored(parsed: unknown): ContentsViewSettings | null {
  if (typeof parsed !== 'object' || parsed === null) return null;
  const o = parsed as Record<string, unknown>;
  const direct = parseView(o);
  if (direct) return direct;
  if (typeof o['value'] === 'object' && o['value'] !== null) {
    return parseView(o['value']);
  }
  return null;
}

function parseView(raw: unknown): ContentsViewSettings | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const cols = o['columns'] as Record<string, unknown> | undefined;
  const width = o['width'] as Record<string, unknown> | undefined;
  if ((o['mode'] !== 'columns' && o['mode'] !== 'width') || !cols || !width) return null;
  const sp = intInRange(cols['sp'], 1, 10);
  const tb = intInRange(cols['tb'], 1, 10);
  const pc = intInRange(cols['pc'], 1, 10);
  const px = intInRange(width['px'], 120, 800);
  if (sp === null || tb === null || pc === null || px === null) return null;
  if (width['basis'] !== 'min' && width['basis'] !== 'max') return null;
  // viewMode は Phase 2 で追加したキー。それ以前に保存された端末上書きには存在しないため、
  // 欠損（undefined）は card として補完する。値はあるが不正（'grid' 等）なら他フィールドと
  // 同様に全体を棄却する
  const viewMode = parseViewMode(o['viewMode']);
  if (viewMode === null) return null;
  // thumbnailFit も同様に後から追加したキー。欠損は cover として補完し、不正値は全体を棄却する
  const thumbnailFit = parseThumbnailFit(o['thumbnailFit']);
  if (thumbnailFit === null) return null;
  // thumbnailPosition も同様に後から追加したキー。欠損は center として補完し、不正値は全体を棄却する
  const thumbnailPosition = parseThumbnailPosition(o['thumbnailPosition']);
  if (thumbnailPosition === null) return null;
  // tile も同様に後から追加したキー（タイル表示）。欠損は出荷時既定で補完し、不正値は全体を棄却する
  const tile = parseTile(o['tile']);
  if (tile === null) return null;
  return {
    viewMode,
    thumbnailFit,
    thumbnailPosition,
    mode: o['mode'],
    columns: { sp, tb, pc },
    width: { basis: width['basis'], px },
    tile
  };
}

function parseViewMode(v: unknown): 'card' | 'list' | 'compact' | 'tile' | null {
  if (v === undefined) return 'card';
  return v === 'card' || v === 'list' || v === 'compact' || v === 'tile' ? v : null;
}

function parseThumbnailFit(v: unknown): 'cover' | 'contain' | null {
  if (v === undefined) return 'cover';
  return v === 'cover' || v === 'contain' ? v : null;
}

function parseThumbnailPosition(v: unknown): 'center' | 'top' | null {
  if (v === undefined) return 'center';
  return v === 'center' || v === 'top' ? v : null;
}

function parseTile(raw: unknown): ContentsViewTileSettings | null {
  if (raw === undefined) return { ...DEFAULT_CONTENTS_VIEW.tile };
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const cols = o['columns'] as Record<string, unknown> | undefined;
  const width = o['width'] as Record<string, unknown> | undefined;
  if ((o['mode'] !== 'columns' && o['mode'] !== 'width') || !cols || !width) return null;
  const sp = intInRange(cols['sp'], 1, 16);
  const tb = intInRange(cols['tb'], 1, 16);
  const pc = intInRange(cols['pc'], 1, 16);
  const px = intInRange(width['px'], 80, 400);
  if (sp === null || tb === null || pc === null || px === null) return null;
  if (width['basis'] !== 'min' && width['basis'] !== 'max') return null;
  const gapPx = intInRange(o['gapPx'], 0, 32);
  if (gapPx === null) return null;
  if (
    o['radius'] !== 'none' &&
    o['radius'] !== 'sm' &&
    o['radius'] !== 'md' &&
    o['radius'] !== 'lg'
  ) {
    return null;
  }
  if (typeof o['showTitle'] !== 'boolean' || typeof o['showBadge'] !== 'boolean') return null;
  return {
    mode: o['mode'],
    columns: { sp, tb, pc },
    width: { basis: width['basis'], px },
    gapPx,
    radius: o['radius'],
    showTitle: o['showTitle'],
    showBadge: o['showBadge']
  };
}

function intInRange(v: unknown, min: number, max: number): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;
}
