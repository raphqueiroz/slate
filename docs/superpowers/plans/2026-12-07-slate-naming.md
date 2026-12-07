# Slate naming: implementation plan

**Spec:** docs/superpowers/specs/2026-12-07-slate-naming-design.md
**Branch:** feat/naming. Tests first in every task; `claude plugin test .` must stay green.

## Task 1: the file (SLATE.md) and the migration
- `formato.ts`: the reader accepts both section names (Objetivo/Goal, Tarefas/Tasks,
  Backlog, Notas/Notes, Histórico/History) and both metadata comments
  (`inicio`/`started`, `branch`). The writer writes the English names.
- `lerSessao` reads both session formats (Data/Date, Tarefas/Tasks, Resumo/Summary,
  Decisões/Decisions); `fecharSessao` writes the English one into `slate/sessions/`.
- `armazenamento.ts`: `CAMINHO = 'SLATE.md'`; `carregar` falls back to `CADERNO.md`
  when `SLATE.md` is missing and writes `SLATE.md` from it once. `CADERNO.md` is
  never changed or removed. `.gitignore` handling adds `SLATE.md` and `slate/`.
- Tests: an old CADERNO.md opens intact and SLATE.md appears; the old file is untouched;
  old session files still open in History.

## Task 2: tools in English
- `mcp__slate__read`, `goal`, `tasks_add` (`texts`, `details`), `task_mark`
  (`number`, `state`: pending / in_progress / done / blocked), `backlog_add`
  (`text`, `detail`), `end` (`summary`, `decisions`). English descriptions.
- Tests: names, required args, state values.

## Task 3: commands
- `/slate`, `/goal`, `/task`, `/idea`, `/note`, `/end`. `/note` appends a line to Notes.
  Toasts and descriptions follow the language setting, no emojis.
- Tests: each command, empty argument, read-only, Portuguese messages.

## Task 4: plugin id, panel, settings, docs
- `plugin.json` and `marketplace.json` name `slate`; panel title "Slate";
  settings `version`, `language`, `sounds` with English titles. README rewritten for
  the new names. Context rules mention the new tool names.

## Task 5: verify and commit
- `claude plugin test .`, `claude plugin validate .`, commit; then Raph reinstalls
  (`caderno@caderno` → `slate@slate`) and reloads.
