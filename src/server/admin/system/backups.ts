import fs from "node:fs";
import path from "node:path";
import { getBackupsDir, listBackups, type BackupInfo } from "@/server/jobs/backups";
import { getLatestSystemJobRun } from "./job-runs";

export const BACKUP_JOB_NAME = "nightly-backup";

export type DiskUsage = {
  freeBytes: number;
  usedBytes: number;
  totalBytes: number;
};

export type BackupOverview = {
  lastRun: {
    startedAt: Date;
    finishedAt: Date | null;
    status: string;
    message: string;
  } | null;
  lastBackup: BackupInfo | null;
  recentBackups: BackupInfo[];
  disk: DiskUsage | null;
};

function nearestExistingDir(target: string): string | null {
  let current = path.resolve(target);
  for (let depth = 0; depth < 32; depth += 1) {
    try {
      if (fs.statSync(current).isDirectory()) return current;
    } catch {
      // keep walking up
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

/** Disk free space for the backup volume via statfs on the nearest existing directory. */
export function getDiskUsage(targetDir: string): DiskUsage | null {
  const dir = nearestExistingDir(targetDir);
  if (!dir) return null;
  try {
    const stats = fs.statfsSync(dir);
    const blockSize = Number(stats.bsize);
    const totalBytes = Number(stats.blocks) * blockSize;
    const freeBytes = Number(stats.bavail) * blockSize;
    if (!Number.isFinite(totalBytes) || !Number.isFinite(freeBytes) || totalBytes <= 0) {
      return null;
    }
    return {
      freeBytes: Math.max(0, freeBytes),
      usedBytes: Math.max(0, totalBytes - freeBytes),
      totalBytes,
    };
  } catch {
    return null;
  }
}

/** Last backup job run, newest backup folder and free disk space. Never reads database contents. */
export async function getBackupOverview(): Promise<BackupOverview> {
  const run = getLatestSystemJobRun(BACKUP_JOB_NAME);
  let backups: BackupInfo[] = [];
  try {
    backups = await listBackups(5);
  } catch {
    backups = [];
  }
  const lastBackup = backups[0] ?? null;
  return {
    lastRun: run
      ? {
          startedAt: run.startedAt,
          finishedAt: run.finishedAt,
          status: run.status,
          message: run.messageRedacted,
        }
      : null,
    lastBackup,
    recentBackups: backups,
    disk: getDiskUsage(getBackupsDir()),
  };
}
