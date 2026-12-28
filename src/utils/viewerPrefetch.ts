/**
 * 責務: ビューアー用データ（ページメタ / モーメント注釈 / ComicInfo / ページ属性 / 差分グループ）の先行フェッチキャッシュ
 * 利用元: ContentsReadPage（prefetch）/ usePageMetas / useVideoMomentAnnotations / useComicInfo /
 *         usePageAttributes（take）/ useDiffGroups（take）
 * 依存: api.getContentPageMetas / api.getMomentAnnotations / api.getContentComicInfo /
 *       api.getPageAttributes / api.getDiffGroups
 * 注意: contentId は URL から即時に確定するため、コンテンツ詳細の取得完了を待たずに
 *       並行フェッチを開始できる。take は consume-once（取り出したエントリは削除）。
 *       未 take のまま reject しても unhandled rejection にならないよう、
 *       保存する元 Promise とは別参照に no-op catch を付与している。
 *       コンテンツ種別が確定する前に投げるため、対象外の種別（例: 動画・音声に page-metas /
 *       comic-info / diff-groups）でも1回は発行され、take されないまま Map に残る割り切り。
 */
import { api, type MomentAnnotation } from '../services/api';

type PageMetasResult = Awaited<ReturnType<typeof api.getContentPageMetas>>;
type ComicInfoResult = Awaited<ReturnType<typeof api.getContentComicInfo>>;
type PageAttributesResult = Awaited<ReturnType<typeof api.getPageAttributes>>;
type DiffGroupsResult = Awaited<ReturnType<typeof api.getDiffGroups>>;

const pageMetasCache = new Map<number, Promise<PageMetasResult>>();
const momentAnnotationsCache = new Map<number, Promise<MomentAnnotation[]>>();
const comicInfoCache = new Map<number, Promise<ComicInfoResult>>();
const pageAttributesCache = new Map<number, Promise<PageAttributesResult>>();
const diffGroupsCache = new Map<number, Promise<DiffGroupsResult>>();

/** ビューアー表示に必要な API を先行フェッチしてキャッシュする（保留中の再呼び出しは無視） */
export function prefetchViewerData(contentId: number): void {
  if (!pageMetasCache.has(contentId)) {
    const p = api.getContentPageMetas(contentId);
    p.catch(() => {}); // unhandled rejection 抑止（元 Promise はそのまま保存）
    pageMetasCache.set(contentId, p);
  }
  if (!momentAnnotationsCache.has(contentId)) {
    const p = api.getMomentAnnotations(contentId);
    p.catch(() => {}); // unhandled rejection 抑止（元 Promise はそのまま保存）
    momentAnnotationsCache.set(contentId, p);
  }
  if (!comicInfoCache.has(contentId)) {
    // ページメタと並列に投げる（片方は DB のみ・こちらは zip I/O なので直列にしない）
    const p = api.getContentComicInfo(contentId);
    p.catch(() => {}); // unhandled rejection 抑止（元 Promise はそのまま保存）
    comicInfoCache.set(contentId, p);
  }
  if (!pageAttributesCache.has(contentId)) {
    const p = api.getPageAttributes(contentId);
    p.catch(() => {}); // unhandled rejection 抑止（元 Promise はそのまま保存）
    pageAttributesCache.set(contentId, p);
  }
  if (!diffGroupsCache.has(contentId)) {
    const p = api.getDiffGroups(contentId);
    p.catch(() => {}); // unhandled rejection 抑止（元 Promise はそのまま保存）
    diffGroupsCache.set(contentId, p);
  }
}

/** 先行フェッチ済みのページ属性 Promise を取り出す（consume-once、なければ null） */
export function takePageAttributes(contentId: number): Promise<PageAttributesResult> | null {
  const p = pageAttributesCache.get(contentId) ?? null;
  pageAttributesCache.delete(contentId);
  return p;
}

/** 先行フェッチ済みのページメタ Promise を取り出す（consume-once、なければ null） */
export function takePageMetas(contentId: number): Promise<PageMetasResult> | null {
  const p = pageMetasCache.get(contentId) ?? null;
  pageMetasCache.delete(contentId);
  return p;
}

/** 先行フェッチ済みのモーメント注釈 Promise を取り出す（consume-once、なければ null） */
export function takeMomentAnnotations(contentId: number): Promise<MomentAnnotation[]> | null {
  const p = momentAnnotationsCache.get(contentId) ?? null;
  momentAnnotationsCache.delete(contentId);
  return p;
}

/** 先行フェッチ済みの ComicInfo Promise を取り出す（consume-once、なければ null） */
export function takeComicInfo(contentId: number): Promise<ComicInfoResult> | null {
  const p = comicInfoCache.get(contentId) ?? null;
  comicInfoCache.delete(contentId);
  return p;
}

/** 先行フェッチ済みの差分グループ Promise を取り出す（consume-once、なければ null） */
export function takeDiffGroups(contentId: number): Promise<DiffGroupsResult> | null {
  const p = diffGroupsCache.get(contentId) ?? null;
  diffGroupsCache.delete(contentId);
  return p;
}
