# Slate: the plugin's new name, commands and file

## Why

The plugin's name and every command are in Portuguese, while the panel already
defaults to English. The audience is designers and PMs who work in the terminal
and want a small notebook beside Claude: the next tasks, an overview of the work,
the context kept between sessions. A Portuguese name and Portuguese commands
don't explain themselves to them.

## Decided with Raph

- Name: **Slate** (the writing slate, "what's on the slate", "a clean slate"
  each session). Checked: no plugin by that name in the official marketplace
  or in a web search. "schedule" was dropped: `/schedule` already exists.
- Commands:

| Today | New | What it does |
|---|---|---|
| `/caderno` | `/slate` | Opens the panel |
| `/objetivo` | `/goal` | Sets the session goal |
| `/tarefa` | `/task` | Adds a task |
| `/nota` | `/idea` | Saves an idea to the backlog |
| (new) | `/note` | Appends a line to the Notes tab |
| `/fechar` | `/end` | Ends the session: summary and decisions |

This also settles the backlog item about `/nota`: a note goes to Notes, an idea
goes to the backlog.

## My calls (correct any of them)

1. **Plugin id, panel and settings.** `plugin.json` name `slate`; the panel
   title "Slate". Settings get English keys and titles: `version` ("Version the
   slate in git"), `language` ("Language", English / Português), `sounds`
   ("Sounds"). The old keys are not read: the defaults are the same, so only
   someone who changed a setting sets it again.
2. **Tools Claude uses.** Renamed with the plugin to `mcp__slate__*`, in English:
   `read`, `goal`, `tasks_add`, `task_mark`, `backlog_add`, `end`. Their
   arguments too (`texts`, `details`, `number`, `state` with `pending`,
   `in_progress`, `done`, `blocked`; `summary`, `decisions`), and their
   descriptions. They show in permission prompts and in the transcript.
3. **The file.** `SLATE.md` with `## Goal`, `## Tasks`, `## Backlog`,
   `## Notes`, `## History`, and the goal's metadata as `<!-- started: … -->`
   and `<!-- branch: … -->`. Closed sessions go to `slate/sessions/`, with
   `- Date`, `- Branch`, `- Tasks`, `- Commits` and `## Summary`,
   `## Decisions`, `## Tasks`.
4. **Migration, without deleting anything.** The reader accepts both the
   Portuguese and the English section names and session files. When a project
   has `CADERNO.md` and no `SLATE.md`, the plugin reads the old file once and
   writes `SLATE.md`. `CADERNO.md` and `caderno/sessoes/` stay where they are,
   untouched; History keeps pointing at the old session files, which still open.
   `.gitignore` gets `SLATE.md` and `slate/`.
5. **Command messages.** The toasts and replies of the commands follow the
   language setting ("Saved to the backlog", "Task added"), without emojis.
   Command descriptions follow it too.

## Out of scope (goes to the backlog)

- Translating what only Claude reads: the context sent each message, tool
  results and error messages. They stay in Portuguese for now; Claude reads them
  fine, but a public release should have them in English.
- Renaming the repository folder `~/claude/caderno` and internal code
  identifiers: that belongs to the publish session.

## Done when

- `/slate`, `/goal`, `/task`, `/idea`, `/note`, `/end` work; the old Portuguese
  commands are gone.
- A project with only `CADERNO.md` opens with its goal, tasks, backlog, notes
  and History intact, now in `SLATE.md`.
- `claude plugin test` and `claude plugin validate .` pass; README updated.
