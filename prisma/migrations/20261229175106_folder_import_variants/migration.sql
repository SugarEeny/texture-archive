-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_folder_import_items" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "scan_id" INTEGER NOT NULL,
    "source_path" TEXT NOT NULL,
    "unit_key" TEXT NOT NULL DEFAULT '',
    "search_text" TEXT NOT NULL,
    "file_count" INTEGER NOT NULL,
    "total_bytes" BIGINT NOT NULL,
    "manifest_hash" TEXT NOT NULL,
    "parsed_title" TEXT,
    "external_id" TEXT,
    "parsed" TEXT NOT NULL,
    "match_kind" TEXT NOT NULL,
    "review_reason" TEXT,
    "candidates" TEXT NOT NULL DEFAULT '[]',
    "target_content_id" INTEGER,
    "target_collected_id" INTEGER,
    "lead_id" INTEGER,
    "role" TEXT,
    "variant_label" TEXT,
    "decision" TEXT NOT NULL DEFAULT 'none',
    "decided_by_user" BOOLEAN NOT NULL DEFAULT false,
    "new_title" TEXT,
    "new_owner" TEXT,
    "run_id" INTEGER,
    "state" TEXT NOT NULL DEFAULT 'idle',
    "content_id" INTEGER,
    "provisional" TEXT,
    "error_message" TEXT,
    "finished_at" DATETIME,
    "source_deleted_at" DATETIME,
    CONSTRAINT "folder_import_items_scan_id_fkey" FOREIGN KEY ("scan_id") REFERENCES "folder_import_scans" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "folder_import_items_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "folder_import_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "folder_import_items_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "folder_import_runs" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "folder_import_items_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_folder_import_items" ("candidates", "content_id", "decided_by_user", "decision", "error_message", "external_id", "file_count", "finished_at", "id", "manifest_hash", "match_kind", "new_owner", "new_title", "parsed", "parsed_title", "provisional", "review_reason", "run_id", "scan_id", "search_text", "source_deleted_at", "source_path", "state", "target_collected_id", "target_content_id", "total_bytes", "unit_key") SELECT "candidates", "content_id", "decided_by_user", "decision", "error_message", "external_id", "file_count", "finished_at", "id", "manifest_hash", "match_kind", "new_owner", "new_title", "parsed", "parsed_title", "provisional", "review_reason", "run_id", "scan_id", "search_text", "source_deleted_at", "source_path", "state", "target_collected_id", "target_content_id", "total_bytes", "unit_key" FROM "folder_import_items";
DROP TABLE "folder_import_items";
ALTER TABLE "new_folder_import_items" RENAME TO "folder_import_items";
CREATE INDEX "folder_import_items_scan_id_match_kind_source_path_idx" ON "folder_import_items"("scan_id", "match_kind", "source_path");
CREATE INDEX "folder_import_items_run_id_state_idx" ON "folder_import_items"("run_id", "state");
CREATE INDEX "folder_import_items_content_id_idx" ON "folder_import_items"("content_id");
CREATE INDEX "folder_import_items_lead_id_idx" ON "folder_import_items"("lead_id");
CREATE UNIQUE INDEX "folder_import_items_scan_id_source_path_unit_key_key" ON "folder_import_items"("scan_id", "source_path", "unit_key");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

