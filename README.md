# Slate

A small notebook beside Claude in the terminal. Slate keeps the session goal, its tasks, a backlog of ideas, free-form notes and the history of past sessions in a side panel, backed by a markdown file inside your project.

It is made for designers, PMs and anyone who works with Claude Code in the terminal and wants each session to have one goal, a visible plan, and a place to park ideas without losing focus.

## Install

Slate is installed from its GitHub repository, which is also its marketplace. In Claude Code:

```
/plugin marketplace add raphqueiroz/slate
/plugin install slate@slate
/reload-plugins
```

The first line registers the repository as a marketplace called `slate`; the second installs the plugin from it. You can also do the same from your shell:

```
claude plugin marketplace add raphqueiroz/slate
claude plugin install slate@slate
```

**Updating.** New versions are published by pushing to the repository. To get the latest one:

```
/plugin marketplace update slate
/reload-plugins
```

**Uninstalling.** `/plugin uninstall slate@slate`, and `/plugin marketplace remove slate` to forget the marketplace. Your `SLATE.md` and `slate/sessions/` stay in your projects.

**From a local clone** (to change Slate itself):

```
git clone https://github.com/raphqueiroz/slate.git ~/slate
/plugin marketplace add ~/slate
/plugin install slate@slate
```

A plugin installed from a folder is read from that folder: edit it and run `/reload-plugins`, with no reinstall.

The panel needs Claude Code's fullscreen mode. It opens by itself beside the conversation when the terminal is at least 144 columns wide. With fewer columns, `/slate` opens it at any width.

## How to use it

1. **Start a session.** Claude asks for the goal. Type it in the panel's goal field, use `/goal <text>`, or pick a backlog idea with "use as goal".
2. **Approve a plan.** Claude adds each step as a task and marks its progress. A step that was already a backlog idea is promoted instead of duplicated.
3. **Jot things down without interrupting.** Use `/idea <text>` for the backlog, `/task <text>` for a new task and `/note <text>` for a line in your notes. All three work while Claude is busy. The panel's "New task…" and "New idea…" fields do the same.
4. **Open an item.** The list shows only names. Tap a task or an idea to open a screen with just that item: read and edit its details, rename it, mark the task done, promote the idea to a task, or delete it (with a confirmation). "Back" (key `b`) returns to the list.
5. **End the session** with `/end`. Claude writes a short summary and the decisions, and unfinished tasks go back to the backlog with their details.

In the next session, Claude already gets the backlog and the recent sessions.

## The panel

The panel has three tabs: **Planning** (goal, tasks and backlog), **Notes** and **History**. It uses the terminal's own background, with no boxes and 5 columns of margin on each side: blank lines separate the header, the tasks and the backlog, and a thin rule sits above the shortcuts at the bottom. Colors come from the Claude Code theme. Each task's sign shows its state: `○` pending, `◐` in progress (orange), `●` done and `⊘` blocked. While Claude works, the `◐` blinks slowly.

The header shows the goal, the branch, the start date and how long this session has been running. A second line, only when there is something to say, shows files with uncommitted changes, commits made since the goal started, and blocked tasks in red. Git is read at most every 5 seconds, every minute and at the end of each turn.

When a task is done, it glows for a second and the progress bar slides to its new length. Done tasks are shown by default, struck through and gray; "Hide done" (key `h`) hides them, and while they are hidden a task that was just finished disappears only after its glow. After you add a task or an idea, the cursor stays in the same field for the next one. When the panel takes the keyboard, the cursor starts in "New task" (or in the goal field, when there is no goal).

Tapping a task or an idea opens its screen: Back at the top, the details in the middle and the actions at the bottom. In fullscreen (or in the desktop app) the details use the same free editor as Notes: type directly, Enter starts a new line, every key saves, and Esc gives the keyboard back to the prompt. Outside fullscreen they use a plain field, opened with Edit. Rename changes the title; on a task, Mark done; on an idea, Promote turns it into a task of this session, with its details, and removes it from the backlog. With no active goal, an idea offers "use as goal" instead: its title becomes the goal and the idea stays as the first task, with its details. Delete always asks first.

### History

Every ended session is listed with its goal, a mini progress bar, the date, the branch and the number of commits ("no branch" or "no commits" when there were none). Tapping a session opens a read-only screen with its branch, dates, progress, summary, decisions and tasks, read from the file `/end` writes in `slate/sessions/`.

### Notes

A free markdown block to dictate ideas and record insights that are not ready for the backlog yet. It lives in `SLATE.md`, in the `## Notes` section, and carries over between sessions. Claude gets the notes in its context, trimmed, and does not treat them as tasks. In fullscreen (or in the desktop app) the tab is a free editor adapted from cc-todo: type directly, Enter starts a new line, every key saves, and Esc gives the keyboard back to the prompt. The line with the cursor shows raw text and the others render as markdown. Outside fullscreen, clicks do not reach the panel, so the tab uses a plain field: it is there right away when the notes are empty; with text, `e` (Edit) opens it and Enter saves. Use `###` for headings inside the notes: a `## ` would start another section of the file, so it is saved as `###`.

### Shortcuts

With the panel focused (`/slate`, or a click on it):

| Key | In the list | On an item's screen |
|---|---|---|
| `n` | New task (or the goal, when there is none) | No, when confirming a delete |
| `i` | New idea | |
| `h` | Hide or show done tasks | |
| `p` | Past sessions | Promote the idea to a task |
| `r` | | Rename the task or idea |
| `b` | | Back |
| `x` | | Mark the task done or not done |
| `u` | | Use the idea as the goal |
| `d` | | Delete the task or idea |
| `e` | Edit the notes (Notes tab) | Edit the details |
| `y` | | Yes, when confirming a delete |

While a text field has the focus, letters are text, not shortcuts.

### Sounds

A short tick for each finished task, and a chord when all tasks are done or the session ends. To turn them off, uncheck "Sounds" in the plugin settings. Both sounds are generated by `scripts/generate-sounds.py`.

## Commands

| Command | What it does |
|---|---|
| `/slate` | Opens the panel |
| `/goal <text>` | Sets the session goal |
| `/task <text>` | Adds a task to the goal |
| `/idea <text>` | Saves an idea to the backlog |
| `/note <text>` | Adds a line to your notes |
| `/end` | Ends the session with a summary and decisions |

Command names are always in English; their descriptions and replies follow the "Language" setting.

## Tools Claude uses

Slate gives Claude these tools: `read`, `goal`, `tasks_add`, `task_mark`, `backlog_add`, `backlog_promote`, `backlog_delete` and `end` (as `mcp__slate__*`). With each message Claude also gets a short summary of the slate: the goal, the tasks, the backlog size, the current branch and a few rules.

## Where the files live

- `SLATE.md`, at the project root: goal, tasks, backlog, notes and history, in the sections `## Goal`, `## Tasks`, `## Backlog`, `## Notes` and `## History`. You can edit it by hand.
- `slate/sessions/YYYY-MM-DD-<goal>.md`: the summary of each ended session.

By default both stay out of git: Slate adds `SLATE.md` and `slate/` to `.gitignore`. To keep them in git, turn on "Version the slate in git" in the plugin settings.

### Coming from caderno

This plugin used to be called caderno. In a project that only has `CADERNO.md`, the first session writes `SLATE.md` from it. `CADERNO.md` and the `caderno/sessoes/` folder stay where they are, unchanged, and the old sessions still open in History.

## Language

The panel is in English, and Claude writes the goal, tasks, ideas and summaries in English. For Portuguese, set "Language" to "Português" in the plugin settings. The format of `SLATE.md` is the same in both languages. What only Claude reads (the context of each message, tool results and errors) is always in English; the setting decides the language Claude writes in.

## Details in SLATE.md

The details of a task or idea are free markdown and sit right below it, one `> ` line per line; a blank line inside them is a `>` on its own:

```markdown
## Tasks
- [ ] show shipping
  > Calculate from ZIP before checkout.
  >
  > Free above $100.
```

Items without details work as before.

## Session focus

Each session has one goal, and ideally one branch. With each message, Claude gets the current branch and a focus rule: a request outside the goal, if it is small, Claude does and says so in one line; if it is bigger, Claude stops first and offers to save it to the backlog, include it anyway, or end this session and start another. If the branch changes after the goal started, Claude says so. A goal set on `main` or `master` comes with a suggested branch name (for example `feat/one-step-checkout`), created only with your ok. Nothing blocks your work, and outside a git repository there are no branch lines.

## Two terminals in the same project

There is no lock: two terminals open in the same folder share the same `SLATE.md`, and both can change it. Each change re-reads the file right before writing, so one does not erase the other. Only two changes at the very same moment can collide, and then the last one wins.

## Development

```
claude plugin test
claude plugin validate .
```

## License

MIT. The notes editor is adapted from cc-todo by zihzihtw (MIT).
