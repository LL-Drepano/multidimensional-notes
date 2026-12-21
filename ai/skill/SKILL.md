---
name: multidimensional-notes
description: Read and change the user's notes in Multidimensional Notes (text blocks shared between topic pages, with one perspective per topic) through the mdnotes_for_AI command line tool. Use when the user asks to look up, add, link, move or edit notes in Multidimensional Notes (for example “in my notes”, “nelle mie note”, “in Multidimensional Notes”, “with mdnotes_for_AI”).
---

# Multidimensional Notes

The user's notes live in the SQLite database of the Multidimensional Notes desktop app. Read and change them only with the command line tool `mdnotes_for_AI.exe` in the folder of this skill. Never open or edit the database file directly: the tool applies the same checks as the app (for example, no block linked to itself, no duplicate links). When the app is open, it shows the changes made with the tool within about a second.

The app and the tool also keep an export folder up to date (by default `Documents\Multidimensional Notes`): one Markdown file per page and `notes.json` with all data. You may read those files, but never edit them: they are rewritten after every change, and edits there do not reach the notes.

```bash
"$HOME/.claude/skills/multidimensional-notes/mdnotes_for_AI.exe" --help
```

When the environment variable `CLAUDE_CONFIG_DIR` is set, the skill folder is `$CLAUDE_CONFIG_DIR/skills/multidimensional-notes/` instead. Below, `mdnotes_for_AI` stands for the full path of the tool.

## Concepts

- **Block**: the only unit of content. It has a main text, the same on every page where it appears, and an optional title.
- **Page (topic)**: a block with a title. A page contains the blocks linked to it, in order. Pages can be linked to other pages.
- **Link**: connects a block to a topic. It holds the block's **perspective** for that topic: an additional text that explains the block from that topic's point of view. The main text is never copied: change it once and every page shows the change.
- **Highlight**: a link may highlight one passage of the block's main text, the part most relevant to that topic. It is stored as the exact text of the passage. If the main text no longer contains it (for example after `set-text`), `show` marks it “to review”: choose the new passage with `highlight`, or remove it with `highlight BLOCK TOPIC ""`. When you rewrite a main text with `set-text`, keep highlighted passages unchanged when you can.
- **Link type** (kind): an optional label of a link, such as “implementation”, “foundation”, “example” or “part of”. `mdnotes_for_AI kinds` lists the available types; a new type is added to the list when you first use it. Prefer an existing type when one fits.
- **Dynamic page**: a page with a **condition**. Instead of (or besides) the blocks linked to it by hand, it shows every block that satisfies the condition, computed again whenever the notes change. A condition is a list of rules, all required (default) or at least one (`--any`): linked to a topic (optionally with a link type), linked to any topic with a link type, contains words (as in `search`); each rule can be negated. `show` prints the condition and the blocks found; `pages` marks dynamic pages.
- **Blocks inside blocks**: in a page, a block with the switch “Show its blocks here” on shows the blocks linked to it inside itself, indented, in order; collapsed, it shows only its title. There are no groups any more (16 December 2026): this switch replaced them. The switch belongs to the link between the block and the page, so it holds only for that page (also when the block appears there inside another block): a block can show its blocks in one page and only its title and text in another. To gather some blocks of a page under one name (for example “Priority topics”), create a block in the page, turn its switch on with `show-blocks BLOCK PAGE`, then move the blocks into it with `move-into BLOCK PAGE CONTAINER`, which keeps their perspectives. When a block shows its blocks in a page, those blocks are also linked to that page: there they are shown only inside the block, and `show PAGE` marks them “(shown inside another block)” and the blocks with the switch on “(shows its blocks here)”. A block that is no longer shown inside another block of a page leaves that page: `unlink`, `hide-blocks` and `move-into` remove those links too. A block linked to a page with `link` starts with the switch off there. A block can also be shown directly on a page that already shows it inside another block (21 December 2026): `link BLOCK PAGE` on such a block does it, `show PAGE` marks it “(shown here and also inside another block)”, and `unlink BLOCK PAGE` makes it shown only inside the other block again.
- **Hidden title**: `hide-title BLOCK` makes a block show only its main text in the pages where it appears, always open, without title and perspective labels, like the text of the page (for example a callout between two blocks); `show BLOCK` marks it “(title hidden in pages)” and `show-title BLOCK` shows the title again. The hidden title stays saved and is still the name of the block for search and references. A block that shows its blocks in a page always shows its title, and a block whose page text is hidden in the app must show its title.
- **Title formatting**: in the app a title can be formatted like text (normal text or a heading of level 1 to 3, bold, colours). A title can also contain references to pages, which count for “Mentioned in”. `set-title` keeps the title's level but removes bold, colours and references.
- **Pinned** blocks appear in the app's sidebar.

## Commands

Every BLOCK or TOPIC argument is a block id or a block title (case is ignored). If two blocks share a title, the tool asks for the id. Where a TEXT is expected, `-` reads it from standard input; every line becomes a paragraph.

| Command | What it does |
| --- | --- |
| `mdnotes_for_AI pages` | List the pages; `*` marks pinned ones. |
| `mdnotes_for_AI list` | List all blocks. |
| `mdnotes_for_AI show BLOCK` | Main text, perspectives (topics the block is linked to) and blocks in its page. |
| `mdnotes_for_AI search WORDS` | Find blocks whose title, main text or perspectives contain all the words (a word may be the start of a longer word; case and accents are ignored). Best matches first, with an excerpt where found words are in `[brackets]`. |
| `mdnotes_for_AI kinds` | List the link types. |
| `mdnotes_for_AI new-page TITLE [--unpinned]` | Create a page (pinned unless `--unpinned`). |
| `mdnotes_for_AI new-block --in TOPIC [--title T] [--text TEXT] [--perspective P] [--kind K]` | Create a block at the end of TOPIC's page. |
| `mdnotes_for_AI set-text BLOCK TEXT` | Replace the main text. |
| `mdnotes_for_AI set-title BLOCK TITLE` | Change the title (its level stays, bold, colours and references are removed). |
| `mdnotes_for_AI link BLOCK TOPIC [--perspective P] [--kind K]` | Link a block to another topic. |
| `mdnotes_for_AI perspective BLOCK TOPIC TEXT` | Replace the perspective of BLOCK for TOPIC. |
| `mdnotes_for_AI highlight BLOCK TOPIC TEXT` | Highlight TEXT (a passage of the main text, within one paragraph) in the perspective of TOPIC (`""` removes it). |
| `mdnotes_for_AI rename-kind OLD NEW` | Rename a link type everywhere (list, links, rules of dynamic pages); if NEW exists, the two types merge. Only when the user asks. |
| `mdnotes_for_AI delete-kind NAME --yes` | Remove a link type from the list; its links are left without a type. Only when the user asks. |
| `mdnotes_for_AI set-kind BLOCK TOPIC KIND` | Set the type of the link between BLOCK and TOPIC (`""` removes it). |
| `mdnotes_for_AI unlink BLOCK TOPIC` | Remove a block from TOPIC's page (the block stays on its other pages). The blocks it showed inside itself there, and any other block no longer shown inside another block, leave the page too. |
| `mdnotes_for_AI move BLOCK TOPIC up\|down` | Move a block one place in TOPIC's page. |
| `mdnotes_for_AI move-into BLOCK FROM TO [--position N]` | Move a block from FROM's page to TO's page (for example into a block that shows its blocks in that page, or out of it), at the end or at position N (from 1), keeping perspective, link type, highlight and switch. |
| `mdnotes_for_AI show-blocks BLOCK PAGE` / `mdnotes_for_AI hide-blocks BLOCK PAGE` | Turn on or off, in PAGE only, the switch “Show its blocks here” of BLOCK (it must be linked to PAGE). Turned off, the blocks it showed inside itself leave PAGE; they stay linked to BLOCK. |
| `mdnotes_for_AI hide-title BLOCK` / `mdnotes_for_AI show-title BLOCK` | Make a block show only its text in pages (the title stays saved), or show its title again. |
| `mdnotes_for_AI condition PAGE [--any] [--linked TOPIC[=KIND]]... [--kind KIND]... [--text WORDS]... [--not-linked …] [--not-kind …] [--not-text …]` | Make PAGE a dynamic page with these rules, replacing its previous condition. Example: `condition "Da ripassare" --linked Python --linked Matematica --not-linked Fatto`. |
| `mdnotes_for_AI condition PAGE --clear` | Make PAGE a normal page again (blocks linked by hand stay). |
| `mdnotes_for_AI pin BLOCK` / `mdnotes_for_AI unpin BLOCK` | Add to or remove from the sidebar. |
| `mdnotes_for_AI delete BLOCK --yes` | Delete a block from every page. A block that contains other blocks (blocks linked to it) cannot be deleted: remove them from it first. |
| `mdnotes_for_AI import DIR` | Import the Markdown files of DIR and its subfolders (for example a Notion export or an Obsidian vault). Each file becomes a page (title: the first `# ` line, else the file name without Notion's id); the text before the first section becomes the page text; each section (headings of the highest level used in the file, usually `##`; in Notion exports every heading and every toggle, in file order) becomes a block linked to the page; a Notion subpage is linked to its parent page with the link type “part of”; `[[Page]]` and links to other `.md` files become links. Formulas (`$…$`, `$$…$$`), tables, code blocks with their language and Notion's `<aside>` boxes (as callouts) are kept; local images are copied into the `files` folder next to the database. A page with the same title receives the new blocks; importing the same folder again creates no duplicates. Pages of files in DIR itself are pinned. |
| `mdnotes_for_AI export [--dir DIR]` | Rewrite the export folder (one Markdown file per page and `notes.json`). Commands that change notes already do it. |
| `mdnotes_for_AI path` | Paths of the database and of the export folder. |

Add `--json` to any command to get JSON instead of text; use it when you need ids or want to parse the result.

## How to work

- Before changing a block, run `mdnotes_for_AI show BLOCK` to see its current text and perspectives.
- Prefer adding a perspective or linking an existing block over creating a new block with the same content: avoiding copies is the purpose of the app.
- When the user wants a page that collects blocks by topic, link type or words, use a dynamic page (`condition`) instead of linking the blocks one by one. Do not link blocks to a dynamic page by hand to make them appear there: give them what the condition requires (for example a link to a page). The app has no tags: to mark blocks (for example “to study”), link them to a page with that name.
- `set-text` replaces the whole main text: rewrite it from the current text, keeping what the user did not ask to change.
- Delete a block (`delete --yes`) or remove it from a page (`unlink`) only when the user asked for it in the chat.
- Import a folder (`import`) only when the user asked for it, and report the summary the command prints, including pages not found and files skipped.
- After changing notes, tell the user what you changed, naming the blocks and pages.
