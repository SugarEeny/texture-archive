-- DropIndex
DROP INDEX "collected_file_sets_collected_id_state_key";

-- AlterTable
ALTER TABLE "collected_file_sets" ADD COLUMN "names" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "collected_file_sets_collected_id_kind_state_key" ON "collected_file_sets"("collected_id", "kind", "state");

