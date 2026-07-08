import { EventEmitter } from 'events';
import path from 'path';
import { collectFiles, getDaysOld } from './utils.js';

function getExtension(filePath) {
  return path.extname(filePath).toLowerCase() || '(no extension)';
}

export class Scanner extends EventEmitter {
  async scan(directory) {
    const root = path.resolve(directory);

    this.emit('scan-start', { directory: root });

    const files = await collectFiles(root);
    const statistics = {
      directory: root,
      totalFiles: 0,
      totalSize: 0,
      byType: new Map(),
      age: {
        last7Days: 0,
        last30Days: 0,
        olderThan90Days: 0
      },
      largestFiles: [],
      oldestFile: null
    };

    for (const file of files) {
      statistics.totalFiles += 1;
      statistics.totalSize += file.size;

      const extension = getExtension(file.path);
      const currentType = statistics.byType.get(extension) || { count: 0, totalSize: 0 };
      currentType.count += 1;
      currentType.totalSize += file.size;
      statistics.byType.set(extension, currentType);

      const daysOld = getDaysOld(file.mtime);
      if (daysOld <= 7) statistics.age.last7Days += 1;
      if (daysOld <= 30) statistics.age.last30Days += 1;
      if (daysOld > 90) statistics.age.olderThan90Days += 1;

      if (!statistics.oldestFile || file.mtime < statistics.oldestFile.mtime) {
        statistics.oldestFile = { ...file, daysOld };
      }

      statistics.largestFiles.push({ ...file, daysOld });
      statistics.largestFiles.sort((a, b) => b.size - a.size);
      statistics.largestFiles = statistics.largestFiles.slice(0, 3);

      this.emit('file-found', {
        file,
        processed: statistics.totalFiles,
        total: files.length
      });
    }

    this.emit('scan-complete', statistics);
    return statistics;
  }
}
