-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_collected_file_sets" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "collected_id" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "manifest" TEXT NOT NULL,
    "file_count" INTEGER NOT NULL,
    "total_bytes" BIGINT NOT NULL,
    "collected_at" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" DATETIME,
    "imported_at" DATETIME,
    "imported_content_id" INTEGER,
    CONSTRAINT "collected_file_sets_collected_id_fkey" FOREIGN KEY ("collected_id") REFERENCES "collected_metadata" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collected_file_sets_imported_content_id_fkey" FOREIGN KEY ("imported_content_id") REFERENCES "contents" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_collected_file_sets" ("collected_at", "collected_id", "completed_at", "created_at", "file_count", "id", "kind", "manifest", "state", "total_bytes") SELECT "collected_at", "collected_id", "completed_at", "created_at", "file_count", "id", "kind", "manifest", "state", "total_bytes" FROM "collected_file_sets";
DROP TABLE "collected_file_sets";
ALTER TABLE "new_collected_file_sets" RENAME TO "collected_file_sets";
CREATE INDEX "collected_file_sets_imported_content_id_idx" ON "collected_file_sets"("imported_content_id");
CREATE UNIQUE INDEX "collected_file_sets_collected_id_state_key" ON "collected_file_sets"("collected_id", "state");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

