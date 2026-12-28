-- CreateTable
CREATE TABLE "collected_file_sets" (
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
    CONSTRAINT "collected_file_sets_collected_id_fkey" FOREIGN KEY ("collected_id") REFERENCES "collected_metadata" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "collected_file_sets_collected_id_state_key" ON "collected_file_sets"("collected_id", "state");

