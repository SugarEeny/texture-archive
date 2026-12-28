/**
 * 取り込みの封筒に足す画像（サムネイル・プランのバナー・プロフィールのアイコンとカバー・
 * パブリッシャーのアイコン）を、鍵から決定的に作って合成する。
 *
 * 形式は保存側（`validateCollectedThumbnail`）が受ける png / jpeg / webp / gif で、デコード後 1MB 以内。
 * 寸法は小さめにして seed の時間を延ばさない。付ける / 付けないは鍵の表で決め、乱数は使わない。
 */
import sharp from 'sharp';
import { createRandom, randomInt } from '../seedFiles/seedRandom';
import type { SeedCollectedItem } from './collectedItemBuilder';
import type { CreatorProfileEnvelopeInput, SeedCreatorEnvelopes } from './creatorEnvelopes';
import type { PublisherProfileEnvelopeInput } from './publisherEnvelopes';

const FONT = "'Hiragino Sans', sans-serif";

export const IMAGE_SIZES = {
  thumbnail: { width: 300, height: 400 },
  planBanner: { width: 640, height: 200 },
  icon: { width: 200, height: 200 },
  cover: { width: 960, height: 320 }
} as const;

type Size = { width: number; height: number };

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function hsl(random: () => number, light: [number, number]): string {
  return `hsl(${randomInt(random, 0, 359)}, ${randomInt(random, 40, 75)}%, ${randomInt(random, light[0], light[1])}%)`;
}

/** 鍵から決まる絵（グラデーション背景 + 円 + ラベル）。同じ入力なら同じバイト列 */
export async function renderSeedImage(
  seed: string,
  size: Size,
  label: string,
  format: 'png' | 'jpeg' = 'png'
): Promise<Buffer> {
  const random = createRandom(seed);
  const { width, height } = size;
  const unit = Math.min(width, height);
  let shapes = '';
  for (let i = 0; i < 14; i++) {
    const cx = randomInt(random, 0, width);
    const cy = randomInt(random, 0, height);
    const r = randomInt(random, Math.round(unit * 0.08), Math.round(unit * 0.3));
    shapes += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${hsl(random, [20, 90])}" fill-opacity="0.85"/>`;
  }
  const fontSize = Math.max(14, Math.round(unit * 0.12));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hsl(random, [15, 40])}"/><stop offset="1" stop-color="${hsl(random, [55, 80])}"/></linearGradient></defs>
<rect width="100%" height="100%" fill="url(#g)"/>${shapes}
<rect x="0" y="${height - fontSize * 2}" width="${width}" height="${fontSize * 2}" fill="#000" fill-opacity="0.4"/>
<text x="${width / 2}" y="${height - fontSize * 0.7}" font-family="${FONT}" font-size="${fontSize}" font-weight="700" fill="#fff" text-anchor="middle">${escapeXml(Array.from(label).slice(0, 14).join(''))}</text></svg>`;
  const pipeline = sharp(Buffer.from(svg));
  return format === 'jpeg' ? pipeline.jpeg({ quality: 80 }).toBuffer() : pipeline.png().toBuffer();
}

const b64 = (buf: Buffer): string => buf.toString('base64');

// ─── 付ける / 付けない ─────────────────────────────────────────

/** サムネイルを付けない採録の鍵。壊れた採録・記事・再投函の 2 回目も含む（無しの再投函で絵が残る確認用） */
const NO_THUMBNAIL = new Set([
  'サンプルストアB/SI-0003',
  'サンプルストアC/SI-0006',
  'サンプルストアB/SI-0014',
  'サンプルサブスクB/SUB-0002'
]);
/** 2 回目の投函でも付ける鍵（kept で捨てられ、絵が差し替わらないことを見るため） */
const THUMBNAIL_ON_SECOND = new Set(['サンプルストアB/SI-0010']);

function wantsThumbnail(item: SeedCollectedItem, isSecond: boolean): boolean {
  if (item.scenarios.includes('broken')) return false;
  if (isSecond) return THUMBNAIL_ON_SECOND.has(item.key);
  return !NO_THUMBNAIL.has(item.key);
}

/** 採録にサムネイル（base64）を足す。2 回目の投函は表にある鍵だけ */
export async function withCollectedImages(
  items: SeedCollectedItem[]
): Promise<SeedCollectedItem[]> {
  const seen = new Set<string>();
  return Promise.all(
    items.map(async (item) => {
      const isSecond = seen.has(item.key);
      seen.add(item.key);
      if (!wantsThumbnail(item, isSecond)) return item;
      const title = item.envelope.payload.title ?? item.envelope.externalId;
      const png = await renderSeedImage(
        `thumb:${item.key}`,
        IMAGE_SIZES.thumbnail,
        title,
        item.envelope.externalId.endsWith('1') ? 'jpeg' : 'png'
      );
      return { ...item, envelope: { ...item.envelope, thumbnail: b64(png) } };
    })
  );
}

/** プロフィールのアイコンを付けない支払先・カバーを付ける支払先 */
const NO_ICON = new Set(['u-2002']);
const WITH_COVER = new Set(['u-1001', 'u-1002', 'u-2001']);

async function withProfileImages(
  p: CreatorProfileEnvelopeInput
): Promise<CreatorProfileEnvelopeInput> {
  const c = p.creator;
  const key = `${p.platform}/${c.externalId}`;
  const [icon, cover] = await Promise.all([
    NO_ICON.has(c.externalId)
      ? undefined
      : renderSeedImage(`icon:${key}`, IMAGE_SIZES.icon, c.name),
    WITH_COVER.has(c.externalId)
      ? renderSeedImage(`cover:${key}`, IMAGE_SIZES.cover, c.name, 'jpeg')
      : undefined
  ]);
  return {
    ...p,
    creator: { ...c, ...(icon ? { icon: b64(icon) } : {}), ...(cover ? { cover: b64(cover) } : {}) }
  };
}

/** バナーを付けるプラン（externalId 末尾の番号が偶数）。無料プラン（1）と 3 番は無し */
const hasBanner = (planExternalId: string): boolean =>
  Number(planExternalId.split('-').pop()) % 2 === 0;

/** プランのバナーとプロフィールのアイコン・カバーを足す */
export async function withCreatorImages(env: SeedCreatorEnvelopes): Promise<SeedCreatorEnvelopes> {
  const plans = await Promise.all(
    env.plans.map(async (envelope) => ({
      ...envelope,
      plans: await Promise.all(
        envelope.plans.map(async (plan) =>
          hasBanner(plan.externalId)
            ? {
                ...plan,
                image: b64(
                  await renderSeedImage(
                    `plan:${plan.externalId}`,
                    IMAGE_SIZES.planBanner,
                    plan.name
                  )
                )
              }
            : plan
        )
      )
    }))
  );
  return { ...env, plans, profiles: await Promise.all(env.profiles.map(withProfileImages)) };
}

/** アイコンを付けないパブリッシャー */
const NO_PUBLISHER_ICON = new Set(['pb-002', 'pb-201']);

export async function withPublisherImages(
  envs: PublisherProfileEnvelopeInput[]
): Promise<PublisherProfileEnvelopeInput[]> {
  return Promise.all(
    envs.map(async (e) =>
      NO_PUBLISHER_ICON.has(e.publisher.externalId)
        ? e
        : {
            ...e,
            publisher: {
              ...e.publisher,
              icon: b64(
                await renderSeedImage(
                  `pub:${e.platform}/${e.publisher.externalId}`,
                  IMAGE_SIZES.icon,
                  e.publisher.name
                )
              )
            }
          }
    )
  );
}
