import { exists, move, remove, uniquePath } from "#kernel/fs";

/**
 * Backup a path by renaming it to `${path}-temp`.
 * If a backup already exists, it will be renamed.
 */
export async function backupPath(path: string): Promise<void> {
	const backupPath = path + "-temp";

	if (await exists(backupPath))
		await move(backupPath, await uniquePath(backupPath));
	if (await exists(path)) await move(path, backupPath);
}

/**
 * Restore a previously backed-up path.
 * If the original exists, it will be deleted before restoring.
 */
export async function restorePath(path: string): Promise<void> {
	const backupPath = path + "-temp";

	if (await exists(path)) await remove(path);
	if (await exists(backupPath)) await move(backupPath, path);
}
