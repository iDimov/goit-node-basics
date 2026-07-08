import { EventEmitter } from 'events';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { pipeline } from 'stream/promises';
import { collectFiles } from './utils.js';

const LARGE_FILE_THRESHOLD = 10 * 1024 * 1024;

export const categories = {
  Documents: ['.pdf', '.docx', '.doc', '.txt', '.md', '.xlsx', '.pptx'],
  Images: ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.bmp'],
  Archives: ['.zip', '.rar', '.tar', '.gz', '.7z'],
  Code: ['.js', '.py', '.java', '.cpp', '.html', '.css', '.json'],
  Videos: ['.mp4', '.avi', '.mkv', '.mov', '.webm'],
  Other: []
};

function detectCategory(filePath) {
  const extension = path.extname(filePath).toLowerCase();

  for (const [category, extensions] of Object.entries(categories)) {
    if (extensions.includes(extension)) {
      return category;
    }
  }

  return 'Other';
}

async function exists(filePath) {
  try {
    await fsp.access(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function createUniquePath(targetDirectory, fileName) {
  const parsed = path.parse(fileName);
  let candidate = path.join(targetDirectory, fileName);
  let index = 1;

  while (await exists(candidate)) {
    candidate = path.join(targetDirectory, `${parsed.name}(${index})${parsed.ext}`);
    index += 1;
  }

  return candidate;
}

async function copyFile(sourcePath, targetPath, size) {
  if (size >= LARGE_FILE_THRESHOLD) {
    await pipeline(
      fs.createReadStream(sourcePath),
      fs.createWriteStream(targetPath)
    );
    return 'stream';
  }

  await fsp.copyFile(sourcePath, targetPath);
  return 'copyFile';
}

export class Organizer extends EventEmitter {
  async organize(sourceDirectory, outputDirectory) {
    const source = path.resolve(sourceDirectory);
    const output = path.resolve(outputDirectory);

    this.emit('organize-start', { source, output });

    const files = await collectFiles(source);
    const summary = Object.keys(categories).reduce((acc, category) => {
      acc[category] = { count: 0, totalSize: 0, directory: path.join(output, category) };
      return acc;
    }, {});

    for (const category of Object.keys(categories)) {
      const directory = path.join(output, category);
      await fsp.mkdir(directory, { recursive: true });
      this.emit('folder-created', { category, directory });
    }

    let copied = 0;
    let totalSize = 0;

    for (const file of files) {
      const category = detectCategory(file.path);
      const targetDirectory = path.join(output, category);
      const targetPath = await createUniquePath(targetDirectory, path.basename(file.path));

      this.emit('copy-start', {
        file,
        category,
        targetPath,
        copied,
        total: files.length
      });

      try {
        const method = await copyFile(file.path, targetPath, file.size);
        copied += 1;
        totalSize += file.size;
        summary[category].count += 1;
        summary[category].totalSize += file.size;

        this.emit('copy-complete', {
          file,
          category,
          targetPath,
          method,
          copied,
          total: files.length
        });
      } catch (error) {
        error.targetPath = file.path;
        this.emit('copy-error', { file, category, targetPath, error });
      }
    }

    const result = {
      source,
      output,
      totalFiles: files.length,
      copied,
      totalSize,
      summary
    };

    this.emit('organize-complete', result);
    return result;
  }
}
