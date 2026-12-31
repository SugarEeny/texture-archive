-- CreateTable
CREATE TABLE "folder_import_scans" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "root_path" TEXT NOT NULL,
    "content_type_id" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "platform_id" INTEGER,
    "unit" TEXT NOT NULL,
    "fallback_rating_id" TEXT,
    "status" TEXT NOT NULL,
    "error_message" TEXT,
    "file_count" INTEGER NOT NULL DEFAULT 0,
    "total_bytes" BIGINT NOT NULL DEFAULT 0,
    "ignored_file_count" INTEGER NOT NULL DEFAULT 0,
    "loose_file_count" INTEGER NOT NULL DEFAULT 0,
    "scanned_at" DATETIME,
    "matched_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "folder_import_items" (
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
    CONSTRAINT "folder_import_items_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "folder_import_runs" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "folder_import_items_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "folder_import_runs" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "delete_source" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL,
    "error_message" TEXT,
    "backup_name" TEXT,
    "started_by_user_id" TEXT,
    "started_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" DATETIME,
    CONSTRAINT "folder_import_runs_started_by_user_id_fkey" FOREIGN KEY ("started_by_user_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "folder_import_scans_root_path_key" ON "folder_import_scans"("root_path");

-- CreateIndex
CREATE INDEX "folder_import_items_scan_id_match_kind_source_path_idx" ON "folder_import_items"("scan_id", "match_kind", "source_path");

-- CreateIndex
CREATE INDEX "folder_import_items_run_id_state_idx" ON "folder_import_items"("run_id", "state");

-- CreateIndex
CREATE INDEX "folder_import_items_content_id_idx" ON "folder_import_items"("content_id");

-- CreateIndex
CREATE UNIQUE INDEX "folder_import_items_scan_id_source_path_unit_key_key" ON "folder_import_items"("scan_id", "source_path", "unit_key");

-- CreateIndex
CREATE INDEX "folder_import_runs_started_by_user_id_idx" ON "folder_import_runs"("started_by_user_id");

