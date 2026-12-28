/** Platform.type の取りうる値（検証の表。型はここから導く） */
export const PLATFORM_TYPES = ['purchase', 'subscription', 'social_media'] as const;
export type PlatformType = (typeof PLATFORM_TYPES)[number];

export interface PlatformResponse {
  id: string;
  name: string;
  type: PlatformType;
  iconPath: string | null;
}

export function mapPlatformToResponse(platform: {
  id: number;
  name: string;
  type: string;
  iconPath?: string | null;
}): PlatformResponse {
  return {
    id: String(platform.id),
    name: platform.name,
    type: platform.type as PlatformType,
    iconPath: platform.iconPath ?? null
  };
}

export function filterPlatformsByType(
  platforms: PlatformResponse[],
  type: PlatformType
): PlatformResponse[] {
  return platforms.filter((p) => p.type === type);
}
