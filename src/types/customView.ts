// Re-export the custom view type from the server-side Zod schema (single source of truth).
// schema.ts has no Node-side imports, so type-only import is safe across the
// frontend tsconfig boundary (same arrangement as src/types/contentsView.ts).
export type { CustomView } from '../../server/helpers/appSettings/schema';
