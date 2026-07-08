import { EventEmitter } from 'events';
import fs from 'fs/promises';
import path from 'path';
import { collectFiles, getDaysOld } from './utils.js';

export class Cleanup extends EventEmitter {
  async cleanup(directory, options = {}) {
    const root = path.resolve(directory);
    const olderThan = Number(options.olderThan);
    const confirm = Boolean(options.confirm);

    if (!Number.isFinite(olderThan) || olderThan < 0) {
      throw new Error('--older-than must be a non-negative number of days');
    }

    this.emit('cleanup-start', { directory: root, olderThan, confirm });

    const files = await collectFiles(root);
    const candidates = [];

    for (const file of files) {
      const daysOld = getDaysOld(file.mtime);

      if (daysOld > olderThan) {
        const candidate = { ...file, daysOld };
        candidates.push(candidate);
        this.emit('file-found', candidate);
      }
    }

    let deleted = 0;
    let freedSize = 0;

    if (confirm) {
      for (const file of candidates) {
        this.emit('delete-start', {
          file,
          deleted,
          total: candidates.length
        });

        try {
          await fs.unlink(file.path);
          deleted += 1;
          freedSize += file.size;

          this.emit('file-deleted', {
            file,
            deleted,
            total: candidates.length
          });
        } catch (error) {
          error.targetPath = file.path;
          this.emit('delete-error', { file, error });
        }
      }
    }

    const result = {
      directory: root,
      olderThan,
      confirm,
      candidates,
      deleted,
      totalSize: candidates.reduce((sum, file) => sum + file.size, 0),
      freedSize
    };

    this.emit('cleanup-complete', result);
    return result;
  }
}
