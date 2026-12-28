import { toMatchKey } from './matchKey';

type Rec = Record<string, unknown>;

interface MatchKeyColumn {
  /** 元の列（title / name / nameReading） */
  source: string;
  /** 照合キーの列 */
  key: string;
}

interface MatchKeySpec {
  /** 元の列と照合キーの組。1 モデルで複数持てる */
  columns: MatchKeyColumn[];
  /** 入れ子で別名を作るリレーション名 */
  aliasRelation?: string;
  /** 別名モデル名 */
  aliasModel?: string;
}

/** 照合キーを持つ 10 モデル（Publisher だけ列が 2 つ）。別名モデルは単独でも定義する */
const SPECS: Record<string, MatchKeySpec> = {
  Content: { columns: [{ source: 'title', key: 'titleKey' }] },
  Creator: {
    columns: [{ source: 'name', key: 'nameKey' }],
    aliasRelation: 'aliases',
    aliasModel: 'CreatorAlias'
  },
  CreatorAlias: { columns: [{ source: 'name', key: 'nameKey' }] },
  Publisher: {
    columns: [
      { source: 'name', key: 'nameKey' },
      { source: 'nameReading', key: 'nameReadingKey' }
    ],
    aliasRelation: 'aliases',
    aliasModel: 'PublisherAlias'
  },
  PublisherAlias: { columns: [{ source: 'name', key: 'nameKey' }] },
  Series: {
    columns: [{ source: 'title', key: 'titleKey' }],
    aliasRelation: 'aliases',
    aliasModel: 'SeriesAlias'
  },
  SeriesAlias: { columns: [{ source: 'name', key: 'nameKey' }] },
  Tag: {
    columns: [{ source: 'title', key: 'titleKey' }],
    aliasRelation: 'aliases',
    aliasModel: 'TagAlias'
  },
  TagAlias: { columns: [{ source: 'name', key: 'nameKey' }] },
  Platform: { columns: [{ source: 'name', key: 'nameKey' }] }
};

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 元の列の値（`{ set: x }` も可）。文字列でも null でもなければ undefined（= キーを足さない） */
function sourceValue(v: unknown): string | null | undefined {
  if (typeof v === 'string' || v === null) return v;
  if (isRec(v) && (typeof v.set === 'string' || v.set === null)) return v.set;
  return undefined;
}

function mapOneOrMany(v: unknown, fn: (row: Rec) => Rec): unknown {
  if (Array.isArray(v)) return v.map((r) => (isRec(r) ? fn(r) : r));
  return isRec(v) ? fn(v) : v;
}

/** data 1 件にキーを補い、入れ子の別名も処理する。元の列が無ければ足さない */
function fillData(spec: MatchKeySpec, data: Rec): Rec {
  const out: Rec = { ...data };
  for (const { source, key } of spec.columns) {
    const src = sourceValue(data[source]);
    if (src !== undefined) out[key] = src === null ? null : toMatchKey(src);
  }
  const rel = spec.aliasRelation;
  const aliasSpec = spec.aliasModel ? SPECS[spec.aliasModel] : undefined;
  if (rel && aliasSpec && isRec(data[rel])) {
    const nested: Rec = { ...(data[rel] as Rec) };
    const fillAlias = (row: Rec) => fillData(aliasSpec, row);
    if ('create' in nested) nested.create = mapOneOrMany(nested.create, fillAlias);
    if (isRec(nested.createMany)) {
      nested.createMany = {
        ...nested.createMany,
        data: mapOneOrMany(nested.createMany.data, fillAlias)
      };
    }
    out[rel] = nested;
  }
  return out;
}

const DATA_OPS = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn'
]);

/**
 * 書き込み系の args に照合キーを補った新しい args を返す（元の args は書き換えない）。
 * 対象外のモデル・操作は同じ参照をそのまま返す。
 */
export function fillMatchKeys<T>(model: string, operation: string, args: T): T {
  const spec = SPECS[model];
  if (!spec || !isRec(args)) return args;
  const fill = (d: Rec) => fillData(spec, d);
  if (DATA_OPS.has(operation)) {
    return { ...args, data: mapOneOrMany(args.data, fill) } as T;
  }
  if (operation === 'upsert') {
    return {
      ...args,
      create: mapOneOrMany(args.create, fill),
      update: mapOneOrMany(args.update, fill)
    } as T;
  }
  return args;
}
