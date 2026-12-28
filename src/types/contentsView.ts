// Re-export contents view types from the server-side Zod schema (single source of truth).
// schema.ts has no Node-side imports, so type-only import is safe across the
// frontend tsconfig boundary (same arrangement as src/types/viewer.ts).
export type {
  ContentsViewSettings,
  ContentsViewTileSettings
} from '../../server/helpers/appSettings/schema';
