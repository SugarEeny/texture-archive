-- 表を作り直すと、ぶら下がる件（folder_import_items）を消すおそれがあるので、列を足すだけにする
ALTER TABLE "folder_import_scans" ADD COLUMN "compare_mode" TEXT NOT NULL DEFAULT 'quick';
