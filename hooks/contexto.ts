// O resumo do Slate que vai junto com cada mensagem para o Claude, sempre em inglês.
import { MARCADOR } from './formato'
import { ehBranchPrincipal, nomeDeBranch, progresso } from './operacoes'
import type { Caderno, Idioma } from './tipos'

const MAX_TAREFAS = 15
const MAX_BACKLOG = 10
const MAX_HISTORICO = 3
const MAX_DETALHE = 80
const MAX_NOTAS = 300

const SEM_OBJETIVO =
  'No active goal. Before starting any work, ask the user what the goal of this session is (they can pick a backlog item) and set it with mcp__slate__goal.'
const REGRAS =
  'Rules: when a plan is approved, add each step with mcp__slate__tasks_add; mark progress with mcp__slate__task_mark; ideas outside the goal go to the backlog with mcp__slate__backlog_add; a plan step that is already in the backlog becomes a task with mcp__slate__backlog_promote, and an idea that is no longer wanted goes away with mcp__slate__backlog_delete. The user ends the session with /end.'

// A lista de tarefas mostra o que está sendo feito: o painel pisca as que estão em andamento
const STATUS =
  'Status: keep the task list in step with the work. Mark a task in_progress right before you (or a subagent) start it, and done as soon as it is finished; when it stops or waits for the user, set it back to pending, or blocked if it is stuck. Several tasks can be in progress at once only when they really run in parallel.'

const FOCO =
  'Focus: compare each request from the user with the goal. Outside it: if it is small, do it and say in one line that it was outside the goal; if it is bigger, stop first and offer to save it to the backlog, include it anyway, or end this session and start another.'

// O que o Claude lê vem sempre em inglês; esta linha diz em que idioma ele escreve no Slate
const EM_INGLES = 'Write the goal, tasks, backlog ideas and session summaries in English.'
const EM_PORTUGUES = 'Write the goal, tasks, backlog ideas and session summaries in Portuguese.'

/** Corta um texto longo em `max` caracteres, com reticências. */
const cortar = (texto: string, max: number) => (texto.length > max ? texto.slice(0, max - 1) + '…' : texto)

const resto = (total: number, max: number) => (total > max ? `… and ${total - max} more` : '')

/** Itens numa linha só, separados por "•", com o corte no fim. */
function emLinha(itens: string[], max: number): string {
  return [...itens.slice(0, max).map((i) => '• ' + i), resto(itens.length, max)].filter(Boolean).join(' ')
}

/** `branch` é a branch atual, lida a cada mensagem; ausente fora do git ou com o HEAD destacado. */
export function montarContexto(c: Caderno, o: { idioma?: Idioma; branch?: string } = {}): string {
  const linhas = montarLinhas(c, o)
  if (o.idioma === 'en') linhas.push(EM_INGLES)
  if (o.idioma === 'pt') linhas.push(EM_PORTUGUES)
  return linhas.join('\n')
}

/** As notas numa linha só, cortadas: o Claude sabe que existem, sem tratá-las como tarefas. */
function linhaNotas(c: Caderno): string[] {
  if (!c.notas?.trim()) return []
  return [`User notes (ideas and insights not ready yet; do not act on them): ${cortar(c.notas.replace(/\s*\n\s*/g, ' / '), MAX_NOTAS)}`]
}

function montarLinhas(c: Caderno, o: { branch?: string }): string[] {
  const linhas = ['[Project slate]']

  if (!c.objetivo) {
    if (o.branch) linhas.push(`Current branch: ${o.branch}`)
    linhas.push(SEM_OBJETIVO)
    if (c.backlog.length) linhas.push(`Backlog (${c.backlog.length}): ${emLinha(c.backlog.map((b) => b.texto), MAX_BACKLOG)}`)
    if (c.historico.length) {
      const h = c.historico.map((l) => `${l.data} · ${l.objetivo} · ${l.feitas}/${l.total}`)
      linhas.push(`Recent sessions: ${emLinha(h, MAX_HISTORICO)}`)
      const ultimo = c.historico[0]?.arquivo
      if (ultimo) linhas.push(`Summary and decisions of the last session: ${ultimo} (read it if the user wants to continue from there).`)
    }
    linhas.push(...linhaNotas(c))
    return linhas
  }

  const { inicio, branch, texto } = c.objetivo
  const desde = [inicio && `since ${inicio}`, branch && `branch ${branch}`].filter(Boolean).join(', ')
  linhas.push(`Session goal: ${texto}${desde ? ` (${desde})` : ''}`)
  if (o.branch) {
    linhas.push(`Current branch: ${o.branch}`)
    // Sair do main para a branch do objetivo é o que se espera, não uma troca a avisar
    if (branch && branch !== o.branch && !ehBranchPrincipal(branch)) {
      linhas.push(`Warning: the goal started on branch ${branch}; we are now on ${o.branch}.`)
    }
    if (ehBranchPrincipal(o.branch)) {
      linhas.push(
        `The goal is on ${o.branch}: suggest once that the user create a branch for it before changing files (for example ${nomeDeBranch(texto)}); if they decline, stay on ${o.branch}.`,
      )
    }
  }
  if (c.tarefas.length) {
    const { feitas, total } = progresso(c)
    linhas.push(`Tasks ${feitas}/${total}:`)
    c.tarefas.slice(0, MAX_TAREFAS).forEach((t, i) => linhas.push(`${i + 1}. [${MARCADOR[t.estado]}] ${t.texto}${t.detalhe ? ' — ' + cortar(t.detalhe.split('\n').filter((l) => l.trim()).join(' / '), MAX_DETALHE) : ''}`))
    const r = resto(c.tarefas.length, MAX_TAREFAS)
    if (r) linhas.push(r)
  }
  if (c.backlog.length) linhas.push(`Backlog: ${c.backlog.length} items saved (do not work on them unless the user asks).`)
  linhas.push(...linhaNotas(c))
  linhas.push(FOCO)
  linhas.push(REGRAS)
  linhas.push(STATUS)
  return linhas
}
