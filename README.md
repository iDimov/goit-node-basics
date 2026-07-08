# file-organizer

CLI application for analyzing a directory, finding duplicate files, organizing files by category, and deleting old files safely.

## Requirements

- Node.js 18 or newer

No external packages are required.

## Project Structure

```text
file-organizer/
├── package.json
├── .gitignore
├── README.md
├── file-organizer.js
└── lib/
    ├── scanner.js
    ├── duplicates.js
    ├── organizer.js
    ├── cleanup.js
    └── utils.js
```

Each command is implemented as a separate class that extends `EventEmitter`. The main CLI file subscribes to events and displays progress bars, summaries, and errors. Shared helpers (recursive directory traversal, file age calculation) live in `lib/utils.js`.

## Installation

```bash
cd file-organizer
npm install
```

`npm install` is optional because the project uses only built-in Node.js modules, but it is safe to run.

## Commands

### Scan Directory

Recursively scans a directory and prints total files, total size, statistics by file type, age distribution, the top 3 largest files, and the oldest file.

```bash
node file-organizer.js scan /path/to/directory
```

Or with npm:

```bash
npm run scan -- /path/to/directory
```

### Find Duplicates

Calculates SHA-256 hashes with streams and reports groups of files with identical content. The report includes wasted disk space for every duplicate group.

```bash
node file-organizer.js duplicates /path/to/directory
```

Or with npm:

```bash
npm run duplicates -- /path/to/directory
```

### Organize Files

Copies files from the source directory into category folders in the target directory. Original files stay in place.

```bash
node file-organizer.js organize /source/directory --output /target/directory
```

Or with npm:

```bash
npm run organize -- /source/directory --output /target/directory
```

Categories:

- `Documents`: `.pdf`, `.docx`, `.doc`, `.txt`, `.md`, `.xlsx`, `.pptx`
- `Images`: `.png`, `.jpg`, `.jpeg`, `.gif`, `.svg`, `.webp`, `.bmp`
- `Archives`: `.zip`, `.rar`, `.tar`, `.gz`, `.7z`
- `Code`: `.js`, `.py`, `.java`, `.cpp`, `.html`, `.css`, `.json`
- `Videos`: `.mp4`, `.avi`, `.mkv`, `.mov`, `.webm`
- `Other`: all unknown extensions

Files larger than or equal to 10 MB are copied with streams through `pipeline()`. Smaller files use `fs.copyFile()`. If a file name already exists in the target folder, the application creates a unique name such as `file(1).pdf` or `file(2).pdf`.

### Cleanup Old Files

Dry run mode is the default. It shows which files are older than the selected number of days without deleting them.

```bash
node file-organizer.js cleanup /path/to/directory --older-than 90
```

To actually delete the files, add `--confirm`:

```bash
node file-organizer.js cleanup /path/to/directory --older-than 90 --confirm
```

Or with npm:

```bash
npm run cleanup -- /path/to/directory --older-than 90
npm run cleanup -- /path/to/directory --older-than 90 --confirm
```

## Error Handling

All filesystem operations are wrapped in `try...catch` blocks or promise error handlers. The CLI prints clear messages for common filesystem errors:

- `ENOENT`: path not found
- `EACCES` / `EPERM`: permission denied
- `ENOTDIR`: expected a directory

## EventEmitter Architecture

- `Scanner` emits `scan-start`, `file-found`, and `scan-complete`
- `DuplicateFinder` emits `search-start`, `file-processed`, `file-error`, and `duplicates-found`
- `Organizer` emits `organize-start`, `folder-created`, `copy-start`, `copy-complete`, `copy-error`, and `organize-complete`
- `Cleanup` emits `cleanup-start`, `file-found`, `delete-start`, `file-deleted`, `delete-error`, and `cleanup-complete`

This keeps file-processing logic separate from console output and progress rendering.
