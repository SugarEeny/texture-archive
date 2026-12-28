-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_dashboards" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'layout-dashboard',
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "cols" INTEGER NOT NULL DEFAULT 24,
    "fit_mode" TEXT NOT NULL DEFAULT 'scroll',
    "row_height" INTEGER NOT NULL DEFAULT 40,
    "rows" INTEGER NOT NULL DEFAULT 16,
    "allow_overlap" BOOLEAN NOT NULL DEFAULT false,
    "body" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "dashboards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_dashboards" ("body", "cols", "created_at", "fit_mode", "icon", "id", "is_public", "name", "row_height", "rows", "sort_order", "updated_at", "user_id") SELECT "body", "cols", "created_at", "fit_mode", "icon", "id", "is_public", "name", "row_height", "rows", "sort_order", "updated_at", "user_id" FROM "dashboards";
DROP TABLE "dashboards";
ALTER TABLE "new_dashboards" RENAME TO "dashboards";
CREATE INDEX "dashboards_user_id_sort_order_idx" ON "dashboards"("user_id", "sort_order");
CREATE INDEX "dashboards_is_public_idx" ON "dashboards"("is_public");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

