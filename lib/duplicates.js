import { EventEmitter } from 'events';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { collectFiles } from './utils.js';

function calculateHash(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);

    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

export class DuplicateFinder extends EventEmitter {
  async find(directory) {
    const root = path.resolve(directory);

    this.emit('search-start', { directory: root });

    const files = await collectFiles(root);
    const byHash = new Map();
    let processed = 0;

    for (const file of files) {
      try {
        const hash = await calculateHash(file.path);
        const group = byHash.get(hash) || [];
        group.push({ ...file, hash });
        byHash.set(hash, group);
        processed += 1;

        this.emit('file-processed', {
          file,
          hash,
          processed,
          total: files.length
        });
      } catch (error) {
        error.targetPath = file.path;
        this.emit('file-error', { file, error });
      }
    }

    const duplicateGroups = [...byHash.entries()]
      .filter(([, group]) => group.length > 1)
      .map(([hash, group]) => {
        const size = group[0].size;

        return {
          hash,
          files: group,
          copies: group.length,
          size,
          wastedSpace: size * (group.length - 1)
        };
      });

    const totalWastedSpace = duplicateGroups.reduce((sum, group) => sum + group.wastedSpace, 0);
    const result = {
      directory: root,
      totalFiles: files.length,
      duplicateGroups,
      totalWastedSpace
    };

    this.emit('duplicates-found', result);
    return result;
  }
}
