-- CreateTable
CREATE TABLE "upload_tasks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT,
    "username_snapshot" TEXT NOT NULL,
    "content_id" INTEGER,
    "title_snapshot" TEXT NOT NULL,
    "content_type_id" TEXT,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "error_code" TEXT,
    "file_count" INTEGER NOT NULL,
    "total_bytes" BIGINT NOT NULL,
    "slots_json" TEXT NOT NULL,
    "started_at" DATETIME NOT NULL,
    "heartbeat_at" DATETIME NOT NULL,
    "finished_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "upload_tasks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "upload_tasks_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "upload_tasks_user_id_finished_at_idx" ON "upload_tasks"("user_id", "finished_at");

-- CreateIndex
CREATE INDEX "upload_tasks_finished_at_idx" ON "upload_tasks"("finished_at");

-- CreateIndex
CREATE INDEX "upload_tasks_status_heartbeat_at_idx" ON "upload_tasks"("status", "heartbeat_at");

-- CreateIndex
CREATE INDEX "upload_tasks_content_id_idx" ON "upload_tasks"("content_id");

