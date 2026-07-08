#!/usr/bin/env node

import path from 'path';
import { Scanner } from './lib/scanner.js';
import { DuplicateFinder } from './lib/duplicates.js';
import { Organizer, categories } from './lib/organizer.js';
import { Cleanup } from './lib/cleanup.js';

const [, , command, ...args] = process.argv;

function formatSize(bytes) {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function drawProgressBar(current, total, width = 20) {
  if (total === 0) return `${'░'.repeat(width)} 0/0`;

  const percentage = current / total;
  const filled = Math.round(percentage * width);
  const bar = '█'.repeat(filled) + '░'.repeat(width - filled);
  return `${bar} ${current}/${total}`;
}

function writeProgress(prefix, current, total) {
  process.stdout.write(`\r${prefix} ${drawProgressBar(current, total)}`);

  if (current === total) {
    process.stdout.write('\n');
  }
}

function printDivider() {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
}

function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

function printUsage() {
  console.log(`
Usage:
  node file-organizer.js scan <directory>
  node file-organizer.js duplicates <directory>
  node file-organizer.js organize <source-directory> --output <target-directory>
  node file-organizer.js cleanup <directory> --older-than <days> [--confirm]

Examples:
  npm run scan -- ~/Downloads
  npm run duplicates -- ~/Downloads
  npm run organize -- ~/Downloads --output ~/Organized
  npm run cleanup -- ~/Downloads --older-than 90
  npm run cleanup -- ~/Downloads --older-than 90 --confirm
`.trim());
}

function getOption(name) {
  const index = args.indexOf(name);
  if (index === -1) return null;
  return args[index + 1] ?? null;
}

function hasFlag(name) {
  return args.includes(name);
}

function getFriendlyError(error) {
  const target = error.targetPath ? `: ${error.targetPath}` : '';

  if (error.code === 'ENOENT') {
    return `❌ Error: Path not found${target}`;
  }

  if (error.code === 'EACCES' || error.code === 'EPERM') {
    return `❌ Error: Permission denied${target}`;
  }

  if (error.code === 'ENOTDIR') {
    return `❌ Error: Not a directory${target}`;
  }

  return `❌ Unexpected error${target}: ${error.message}`;
}

async function runScan(directory) {
  const scanner = new Scanner();

  scanner.on('scan-start', ({ directory: root }) => {
    console.log(`📂 Scanning: ${root}`);
  });

  scanner.on('file-found', ({ processed, total }) => {
    writeProgress('Processing...', processed, total);
  });

  scanner.on('scan-complete', (statistics) => {
    if (statistics.totalFiles === 0) {
      writeProgress('Processing...', 0, 0);
      console.log('\n📊 Scan Results:');
    } else {
      console.log('\n📊 Scan Results:');
    }

    printDivider();
    console.log(`Total files: ${statistics.totalFiles}`);
    console.log(`Total size: ${formatSize(statistics.totalSize)}`);

    console.log('\nBy File Type:');
    const typeRows = [...statistics.byType.entries()]
      .sort((a, b) => b[1].totalSize - a[1].totalSize);

    for (const [extension, data] of typeRows) {
      console.log(`  ${extension.padEnd(12)} ${String(data.count).padStart(4)} files   ${formatSize(data.totalSize)}`);
    }

    console.log('\nFile Age:');
    console.log(`  Last 7 days:    ${statistics.age.last7Days} files`);
    console.log(`  Last 30 days:   ${statistics.age.last30Days} files`);
    console.log(`  Older than 90:  ${statistics.age.olderThan90Days} files`);

    console.log('\nLargest files:');
    if (statistics.largestFiles.length === 0) {
      console.log('  No files found');
    } else {
      statistics.largestFiles.forEach((file, index) => {
        console.log(`  ${index + 1}. ${path.basename(file.path)}    ${formatSize(file.size)}`);
      });
    }

    if (statistics.oldestFile) {
      console.log(`\nOldest file: ${path.basename(statistics.oldestFile.path)} (modified ${statistics.oldestFile.daysOld} days ago)`);
    }
  });

  await scanner.scan(directory);
}

async function runDuplicates(directory) {
  const finder = new DuplicateFinder();

  finder.on('search-start', ({ directory: root }) => {
    console.log(`🔍 Searching for duplicates in: ${root}`);
  });

  finder.on('file-processed', ({ processed, total }) => {
    writeProgress('Calculating hashes...', processed, total);
  });

  finder.on('file-error', ({ file, error }) => {
    process.stdout.write('\n');
    console.error(`⚠️  Could not hash ${file.path}: ${error.message}`);
  });

  finder.on('duplicates-found', (result) => {
    if (result.totalFiles === 0) {
      writeProgress('Calculating hashes...', 0, 0);
    }

    const groupWord = result.duplicateGroups.length === 1 ? 'group' : 'groups';
    console.log(`\nFound ${result.duplicateGroups.length} duplicate ${groupWord} (${formatSize(result.totalWastedSpace)} wasted):\n`);

    result.duplicateGroups.forEach((group, index) => {
      printDivider();
      console.log(`Group ${index + 1} (${group.copies} copies, ${formatSize(group.size)} each):`);
      console.log(`  SHA-256: ${group.hash}`);
      console.log('');

      for (const file of group.files) {
        console.log(`  📄 ${file.path}`);
      }

      console.log(`\n  Wasted space: ${formatSize(group.wastedSpace)}\n`);
    });

    printDivider();
    console.log(`💾 Total wasted space: ${formatSize(result.totalWastedSpace)}`);
  });

  await finder.find(directory);
}

async function runOrganize(sourceDirectory) {
  const outputDirectory = getOption('--output');

  if (!outputDirectory) {
    throw new Error('Missing required option: --output <target-directory>');
  }

  const organizer = new Organizer();

  organizer.on('organize-start', ({ source, output }) => {
    console.log(`📦 Organizing: ${source}`);
    console.log(`Target: ${output}`);
    console.log('\nCreating folders...');
  });

  organizer.on('folder-created', ({ category }) => {
    console.log(`  ✓ ${category}/`);
  });

  organizer.on('copy-start', ({ copied, total }) => {
    if (copied === 0) {
      process.stdout.write('\n');
      writeProgress('Copying files...', copied, total);
    }
  });

  organizer.on('copy-complete', ({ copied, total }) => {
    writeProgress('Copying files...', copied, total);
  });

  organizer.on('copy-error', ({ file, error }) => {
    process.stdout.write('\n');
    console.error(`⚠️  Could not copy ${file.path}: ${error.message}`);
  });

  organizer.on('organize-complete', (result) => {
    if (result.totalFiles === 0) {
      writeProgress('Copying files...', 0, 0);
    }

    console.log('\n✅ Organization complete!\n');
    console.log('Summary:');

    for (const category of Object.keys(categories)) {
      const row = result.summary[category];
      console.log(`  ${category.padEnd(10)} ${String(row.count).padStart(4)} files → ${row.directory}/`);
    }

    console.log(`\nTotal copied: ${result.copied} files (${formatSize(result.totalSize)})`);
  });

  await organizer.organize(sourceDirectory, outputDirectory);
}

async function runCleanup(directory) {
  const olderThan = getOption('--older-than');
  const confirm = hasFlag('--confirm');

  if (olderThan === null) {
    throw new Error('Missing required option: --older-than <days>');
  }

  const cleanup = new Cleanup();
  const candidates = [];
  let printedConfirmList = false;

  function printCleanupList(files, totalSize) {
    console.log(`\nFound ${files.length} files to delete:\n`);
    printDivider();

    for (const file of files) {
      console.log(file.path);
      console.log(`  Size: ${formatSize(file.size)}`);
      console.log(`  Modified: ${file.daysOld} days ago (${formatDate(file.mtime)})\n`);
    }

    printDivider();
    console.log(`\nTotal: ${files.length} files (${formatSize(totalSize)})`);
  }

  cleanup.on('cleanup-start', ({ directory: root, olderThan: days }) => {
    console.log(`🧹 Cleanup: ${root}`);
    console.log(`Looking for files older than ${days} days...`);
  });

  cleanup.on('file-found', (file) => {
    candidates.push(file);
  });

  cleanup.on('delete-start', ({ total }) => {
    if (!printedConfirmList) {
      const totalSize = candidates.reduce((sum, file) => sum + file.size, 0);
      printCleanupList(candidates, totalSize);
      console.log(`\n⚠️  DELETING ${total} files (${formatSize(totalSize)}). This action cannot be undone!\n`);
      printedConfirmList = true;
    }
  });

  cleanup.on('file-deleted', ({ deleted, total }) => {
    writeProgress('Deleting...', deleted, total);
  });

  cleanup.on('delete-error', ({ file, error }) => {
    process.stdout.write('\n');
    console.error(`⚠️  Could not delete ${file.path}: ${error.message}`);
  });

  cleanup.on('cleanup-complete', (result) => {
    if (!result.confirm) {
      printCleanupList(result.candidates, result.totalSize);

      console.log('\n⚠️  DRY RUN MODE: No files were deleted.');
      console.log('To actually delete these files, run with --confirm flag.');
      return;
    }

    if (result.candidates.length === 0) {
      printCleanupList(result.candidates, result.totalSize);
      console.log('\n✅ Cleanup complete!');
      console.log('Deleted: 0 files (0 B freed)');
      return;
    }

    console.log(`\n✅ Cleanup complete!`);
    console.log(`Deleted: ${result.deleted} files (${formatSize(result.freedSize)} freed)`);
  });

  await cleanup.cleanup(directory, { olderThan, confirm });
}

async function main() {
  if (!command || command === '--help' || command === '-h') {
    printUsage();
    return;
  }

  const directory = args[0];

  try {
    switch (command) {
      case 'scan':
        if (!directory) throw new Error('Missing directory for scan command');
        await runScan(directory);
        break;
      case 'duplicates':
        if (!directory) throw new Error('Missing directory for duplicates command');
        await runDuplicates(directory);
        break;
      case 'organize':
        if (!directory) throw new Error('Missing source directory for organize command');
        await runOrganize(directory);
        break;
      case 'cleanup':
        if (!directory) throw new Error('Missing directory for cleanup command');
        await runCleanup(directory);
        break;
      default:
        console.error(`Unknown command: ${command}\n`);
        printUsage();
        process.exitCode = 1;
    }
  } catch (error) {
    console.error(getFriendlyError(error));
    process.exitCode = 1;
  }
}

await main();
