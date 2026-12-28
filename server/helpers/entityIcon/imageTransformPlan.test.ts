// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { planImageTransform, type PlanImageFormat } from './imageTransformPlan';
import type { ImageImportTargetSettings } from '../appSettings/imageImportSchema';

const settings = (
  resize: { enabled: boolean; maxSize?: number },
  webp: { enabled: boolean; quality?: number }
): ImageImportTargetSettings => ({
  resize: { enabled: resize.enabled, maxSize: resize.maxSize ?? 512 },
  webp: { enabled: webp.enabled, quality: webp.quality ?? 80 }
});

const OFF = settings({ enabled: false }, { enabled: false });
const RESIZE = settings({ enabled: true }, { enabled: false });
const WEBP = settings({ enabled: false }, { enabled: true, quality: 70 });
const BOTH = settings({ enabled: true }, { enabled: true, quality: 70 });

type Row = [
  string,
  ImageImportTargetSettings,
  { format: PlanImageFormat; width: number; height: number },
  ReturnType<typeof planImageTransform>
];

const rows: Row[] = [
  ['全 OFF は巨大でも keep', OFF, { format: 'png', width: 9000, height: 9000 }, { kind: 'keep' }],
  [
    '長辺が上限ちょうどは keep',
    RESIZE,
    { format: 'png', width: 512, height: 100 },
    { kind: 'keep' }
  ],
  [
    '上限 + 1 は縮小',
    RESIZE,
    { format: 'png', width: 513, height: 100 },
    { kind: 'transform', maxSize: 512, outFormat: 'png', quality: null, keepIfLarger: false }
  ],
  [
    '縦長は高さで判定する',
    RESIZE,
    { format: 'jpeg', width: 100, height: 600 },
    { kind: 'transform', maxSize: 512, outFormat: 'jpeg', quality: null, keepIfLarger: false }
  ],
  [
    'webp 入力は縮小しない限り keep（WebP 化 ON でも）',
    BOTH,
    { format: 'webp', width: 100, height: 100 },
    { kind: 'keep' }
  ],
  [
    'webp 入力の縮小は webp のまま品質 Q',
    BOTH,
    { format: 'webp', width: 1000, height: 100 },
    { kind: 'transform', maxSize: 512, outFormat: 'webp', quality: 70, keepIfLarger: false }
  ],
  [
    'webp 入力の縮小（WebP 化 OFF）は品質指定なし',
    RESIZE,
    { format: 'webp', width: 1000, height: 100 },
    { kind: 'transform', maxSize: 512, outFormat: 'webp', quality: null, keepIfLarger: false }
  ],
  [
    'gif の縮小は gif のまま',
    RESIZE,
    { format: 'gif', width: 1000, height: 100 },
    { kind: 'transform', maxSize: 512, outFormat: 'gif', quality: null, keepIfLarger: false }
  ],
  [
    '縮小 + WebP 化',
    BOTH,
    { format: 'png', width: 1000, height: 100 },
    { kind: 'transform', maxSize: 512, outFormat: 'webp', quality: 70, keepIfLarger: false }
  ],
  [
    '縮小しない WebP 化は keepIfLarger',
    WEBP,
    { format: 'png', width: 100, height: 100 },
    { kind: 'transform', maxSize: null, outFormat: 'webp', quality: 70, keepIfLarger: true }
  ],
  [
    '縮小 ON でも上限以内なら WebP 化だけで keepIfLarger',
    BOTH,
    { format: 'gif', width: 512, height: 512 },
    { kind: 'transform', maxSize: null, outFormat: 'webp', quality: 70, keepIfLarger: true }
  ],
  ['SVG は常に keep', BOTH, { format: 'svg', width: 9000, height: 9000 }, { kind: 'keep' }]
];

describe('planImageTransform', () => {
  it.each(rows)('%s', (_name, s, input, expected) => {
    expect(planImageTransform(s, input)).toEqual(expected);
  });
});
