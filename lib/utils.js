import fs from 'fs/promises';
import path from 'path';

export function decorateFsError(error, targetPath) {
  error.targetPath = targetPath;
  return error;
}

export async function collectFiles(directory, files = []) {
  let entries;

  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    throw decorateFsError(error, directory);
  }

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);

    try {
      if (entry.isDirectory()) {
        await collectFiles(fullPath, files);
      } else if (entry.isFile()) {
        const stats = await fs.stat(fullPath);
        files.push({ path: fullPath, size: stats.size, mtime: stats.mtime });
      }
    } catch (error) {
      throw decorateFsError(error, fullPath);
    }
  }

  return files;
}

export function getDaysOld(date) {
  return Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
}
