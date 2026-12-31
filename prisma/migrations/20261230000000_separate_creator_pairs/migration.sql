-- CreateTable
CREATE TABLE "separate_creator_pairs" (
    "low_id" INTEGER NOT NULL,
    "high_id" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("low_id", "high_id"),
    CONSTRAINT "separate_creator_pairs_low_id_fkey" FOREIGN KEY ("low_id") REFERENCES "creators" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "separate_creator_pairs_high_id_fkey" FOREIGN KEY ("high_id") REFERENCES "creators" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "separate_creator_pairs_high_id_idx" ON "separate_creator_pairs"("high_id");

