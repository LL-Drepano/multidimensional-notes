<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/github/readme-banner-dark.png">
  <img alt="MDN – MultiDimensional Notes" src="assets/brand/github/readme-banner-light.png">
</picture>

# Multidimensional Notes

A note-taking app in which a block of text appears in several pages without being duplicated. Each topic page shows the block with its own perspective: an additional text specific to that topic.

The desktop app (Tauri) stores the notes in a SQLite database; the `mdnotes_for_AI` command line tool lets an AI read and change the notes too.

## Features

- **Blocks and pages**: a block is the only unit of content; a page is a block with a title. The same block can be linked to several pages, and each link holds the block's perspective for that page: an additional text, a link type (for example “implementation”) and a highlighted passage of the main text.
- **Editor**: text formatting and colors, headings, lists, to-do lists, quotes, callouts, toggles, code with syntax highlighting, LaTeX formulas, tables, images (resizable, aligned, with captions, also dragged from File Explorer), columns (from the “/” menu, or by dragging an element with “⠿” next to another one) and emoji, with a “/” menu. Block titles can be formatted like the text.
- **Blocks inside blocks**: with the switch “Show its blocks here” on, a block shows inside itself, indented, the blocks linked to it, and collapses to its title; blocks are moved into and out of it by dragging them. The switch holds only for one page: the same block can show its blocks in one page and only its title and text in another. The blocks shown inside a block are linked both to that block and to the page, where they are shown only inside the block; when a block is removed from a page, the blocks it showed inside itself leave the page too. A block that contains other blocks cannot be deleted until it is emptied.
- **Blocks without a visible title**: with “Has title” off (in the menu of a block), a block shows only its text, always open, like the text of the page, for example a callout between two blocks. The hidden title stays the name of the block in search and references.
- **References**: a word of the text or of a title can refer to a page or a block (“↗ Page” in the selection menu, or `[[`); the referenced page lists the blocks that mention it.
- **Dynamic pages**: a page with a condition shows the blocks that match it (linked to a page, with a link type, containing some words, or the opposite).
- **Graph** of all blocks and of each page, full-text **search**, collapsible blocks, undo of deletions with Ctrl+Z, Esc to go back to the previous screen, four themes.

## Export

After every change, the app and `mdnotes_for_AI` update the folder `Documents\Multidimensional Notes`: one Markdown file per page, with the blocks, the perspectives and the links written as `[[Page]]` (readable in Obsidian), and `notes.json` with all the data. The folder is only a copy: changes made there do not go back into the app. The environment variable `MDNOTES_EXPORT` sets another folder.

## Installation

`npm run desktop:build` creates the installer in `target\release\bundle\nsis\`. After the installation the app opens from the Start menu like any other program.

## Download

The installers are on the [Releases](https://github.com/LL-Drepano/multidimensional-notes/releases) page.

- Windows: download the file ending in `-setup.exe` and open it. The installer is not signed with a code signing certificate, so Windows may show “Windows protected your PC”: choose “More info”, then “Run anyway”.
- Linux: download the file ending in `.AppImage`, make it executable (`chmod +x`) and open it; on Debian, Ubuntu and similar distributions you can install the `.deb` package instead, and on Fedora and similar distributions the `.rpm` package (from the first release after 0.3.2).

The installed app updates itself (see “Updates” below).

## Updates

An installed copy of the app checks the latest release of this repository at every start (file `latest.json`). When a newer version exists, it shows “Version … is available” with “Install” and “Later”; “Install” downloads the installer, checks its signature with the public key in `src-tauri/tauri.conf.json` and runs it. The app closes during the installation; the notes stay where they are. A copy compiled from the source code (for example `target/release/multidimensional-notes`) shows “Download page” instead of “Install”, which opens the page of the latest release: such a copy is updated by compiling the new code.

To publish a version:

1. raise `version` in `src-tauri/tauri.conf.json`;
2. run the workflow `.github/workflows/release.yml` (`gh workflow run release.yml`, or “Run workflow” in the Actions tab): it builds the Windows installer, the Linux AppImage and the `.deb` and `.rpm` packages, and creates a draft release with them and `latest.json`. With `gh workflow run release.yml -f release=false` it only builds them, without a release, and keeps them among the artifacts of the run;
3. check the draft and publish it. Installed copies only see published releases.

The workflow signs the update with the private key in the repository secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. The installer is not signed with a Windows code signing certificate, so Windows may show “Windows protected your PC” when it is downloaded with a browser: choose “More info”, then “Run anyway”.

## Running from source

You need Node.js, Rust and, on Windows, the Visual Studio C++ build tools.

```powershell
npm install
npm run desktop
```

On Linux you also need the WebKitGTK libraries listed in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). The first start compiles the Rust part and takes a few minutes. The data is stored in `%APPDATA%\multidimensional-notes\notes.db` on Windows and in `~/.local/share/multidimensional-notes/notes.db` on Linux; the environment variable `MDNOTES_DB` sets another file.

## Import

The “Import from Markdown…” button of the sidebar, or the command `mdnotes_for_AI import FOLDER`, imports the `.md` files of a folder and its subfolders, for example a Notion export or an Obsidian vault. Each file becomes a page and each section a block of the page; `[[Page]]` references and links to other `.md` files become links. If a page with the same title already exists, the new blocks go into that page; importing the same folder again creates no duplicates.

## Command line tool and AI

`mdnotes_for_AI` reads and changes the notes in the same database as the app; if the app is open, it shows the changes within a second. `mdnotes_for_AI --help` lists the commands.

`npm run ai:install` builds `mdnotes_for_AI` and installs it, together with the skill `ai/skill/SKILL.md`, in `~/.claude/skills/multidimensional-notes`, so that Claude Code knows how to use it.

## Commands

- `npm run desktop`: starts the desktop app in development mode.
- `npm run desktop:build`: creates the installer of the desktop app.
- `npm run dev`: starts the Vite server of the interface, used by `npm run desktop`. Opened in a normal browser, the interface only shows a notice, because it reads the notes through the desktop app.
- `npm test`: runs the TypeScript tests.
- `cargo test`: runs the Rust tests.
- `npm run build`: checks the types and builds the production interface in `dist`.

## Structure

- `core/`: Rust library `mdnotes-core` with the data model, the SQLite database and all the operations. The desktop app and `mdnotes_for_AI` both use it.
- `cli/`: command line tool `mdnotes_for_AI`.
- `ai/skill/`: skill that explains to Claude how to use `mdnotes_for_AI`.
- `scripts/install-ai-tool.ps1`: installs `mdnotes_for_AI` and the skill.
- `src-tauri/`: Tauri desktop app; exposes the operations of `mdnotes-core` to the interface. `tauri.release.conf.json` adds the update files to the builds of the release workflow.
- `.github/workflows/release.yml`: builds the Windows installer and creates a draft release.
- `src/backend.ts`: desktop app commands used by the interface.
- `src/store.ts`: state of the interface (Zustand).
- `src/model.ts`, `src/operations.ts`: data types, and functions that derive from the loaded data what the interface shows.
- `src/components/`, `src/editor/`: sidebar, page, block and editor (Tiptap).

- `assets/brand/`: logo, app icon, favicons and GitHub images, with the colours and the rules in `BRAND.md`.

The code comments and the project notes for Claude (`CLAUDE.md`) are in Italian.

## License

MIT: see the [LICENSE](LICENSE) file.
