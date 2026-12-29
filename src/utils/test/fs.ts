import { existsSync, renameSync, rmSync } from "fs";

// TODO this is not good because if a test is interupted, and the real data is
// still in the temp path, re-running it will delete the real data, and the
// temp file will contain the previous test's data

/**
 * Backup a path by renaming it to `${path}-temp`.
 * If a backup already exists, it will be deleted first.
 */
export function backupPath(path: string): void {
	const backupPath = path + "-temp";

	if (existsSync(backupPath)) rmSync(backupPath, { recursive: true });
	if (existsSync(path)) renameSync(path, backupPath);
}

/**
 * Restore a previously backed-up path.
 * If the original exists, it will be deleted before restoring.
 */
export function restorePath(path: string): void {
	const backupPath = path + "-temp";

	if (existsSync(path)) rmSync(path, { recursive: true });
	if (existsSync(backupPath)) renameSync(backupPath, path);
}
