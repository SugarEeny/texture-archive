export function formatTagName(name: string, primaryParentTitle?: string | null): string {
  return primaryParentTitle ? `${name} (${primaryParentTitle})` : name;
}
