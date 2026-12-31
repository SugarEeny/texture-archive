interface NamedTag {
  name: string;
  primaryParentTitle?: string | null;
}

const cache = new WeakMap<readonly Pick<NamedTag, 'name'>[], ReadonlySet<string>>();

/** 2 つ以上のタグが持つ名前（親が違えば同じ名前のタグを作れる）。一覧ごとに 1 回だけ数える */
export function sharedTagNames(tags: readonly Pick<NamedTag, 'name'>[]): ReadonlySet<string> {
  const cached = cache.get(tags);
  if (cached) return cached;
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const { name } of tags) {
    if (seen.has(name)) shared.add(name);
    else seen.add(name);
  }
  cache.set(tags, shared);
  return shared;
}

/** タグの表示名。同名のタグがほかにあるときだけ「タグ名 (親タグ名)」にして見分ける */
export function formatTagName(
  { name, primaryParentTitle }: NamedTag,
  shared: ReadonlySet<string>
): string {
  return primaryParentTitle && shared.has(name) ? `${name} (${primaryParentTitle})` : name;
}
