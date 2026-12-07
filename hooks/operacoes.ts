import { linhaTarefa } from './formato'
import type { Caderno, Estado, Ideia, LinhaHistorico, Tarefa } from './tipos'

/** Erro de uso do caderno, com mensagem pronta para mostrar ao Raph ou ao Claude. */
export class ErroCaderno extends Error {}

/** Uma linha só: quebras de linha e espaços repetidos viram um espaço. */
function umaLinha(texto: string): string {
  return texto.replace(/\s+/g, ' ').trim()
}

function aparar(texto: string): string {
  const t = umaLinha(texto)
  if (t === '') throw new ErroCaderno('Empty text.')
  return t
}

/** O detalhe numa linha só; vazio não vira detalhe. */
/** Um detalhe limpo: guarda as quebras de linha, tira as linhas vazias e os espaços sobrando. */
// O detalhe é markdown livre: guarda o recuo e as linhas em branco do meio, e tira
// os espaços do fim de cada linha e as linhas em branco das pontas.
function detalheDe(texto?: string): { detalhe?: string } {
  const linhas = (texto ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd())
  while (linhas.length && linhas[0] === '') linhas.shift()
  while (linhas.length && linhas.at(-1) === '') linhas.pop()
  const d = linhas.join('\n')
  return d ? { detalhe: d } : {}
}

/** O item sem o detalhe antigo e com o novo, se houver. */
function trocarDetalhe<T extends { detalhe?: string }>(item: T, detalhe: string): T {
  const { detalhe: _antigo, ...resto } = item
  return { ...resto, ...detalheDe(detalhe) } as T
}

function ideiaExiste(c: Caderno, indice: number): Ideia {
  const item = c.backlog[indice]
  if (item === undefined) throw new ErroCaderno(`Backlog item ${indice + 1} does not exist.`)
  return item
}

function tarefaExiste(c: Caderno, numero: number) {
  if (!Number.isInteger(numero) || numero < 1 || numero > c.tarefas.length) {
    throw new ErroCaderno(`Task ${numero} does not exist (there are ${c.tarefas.length}).`)
  }
}

/** O nome de branch sugerido para um objetivo: feat/ + o texto em minúsculas, sem acentos, com hífens. */
export function nomeDeBranch(texto: string): string {
  const base = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '')
  return 'feat/' + (base || 'objetivo')
}

/** O main ou o master: onde um objetivo não deveria começar. */
export function ehBranchPrincipal(branch: string | undefined): boolean {
  return branch === 'main' || branch === 'master'
}

export function definirObjetivo(c: Caderno, texto: string, hoje: string, branch?: string): Caderno {
  if (c.objetivo) {
    throw new ErroCaderno(`A goal is already active: "${c.objetivo.texto}". End the session with /end first.`)
  }
  const objetivo = { texto: aparar(texto), inicio: hoje, ...(branch ? { branch } : {}) }
  return { ...c, objetivo }
}

/** Novas tarefas pendentes; `detalhes`, se vier, segue a ordem de `textos`. */
export function adicionarTarefas(c: Caderno, textos: string[], detalhes: string[] = []): Caderno {
  const novas: Tarefa[] = textos
    .map((t, i) => ({ texto: umaLinha(t), ...detalheDe(detalhes[i]) }))
    .filter((t) => t.texto !== '')
    .map((t) => ({ ...t, estado: 'pendente' }))
  if (novas.length === 0) throw new ErroCaderno('Empty text.')
  return { ...c, tarefas: [...c.tarefas, ...novas] }
}

export function marcarTarefa(c: Caderno, numero: number, estado: Estado): Caderno {
  tarefaExiste(c, numero)
  return { ...c, tarefas: c.tarefas.map((t, i) => (i === numero - 1 ? { ...t, estado } : t)) }
}

/** Troca o detalhe da tarefa; texto vazio tira o detalhe. */
export function detalharTarefa(c: Caderno, numero: number, detalhe: string): Caderno {
  tarefaExiste(c, numero)
  return { ...c, tarefas: c.tarefas.map((t, i) => (i === numero - 1 ? trocarDetalhe(t, detalhe) : t)) }
}

export function adicionarBacklog(c: Caderno, texto: string, detalhe?: string): Caderno {
  return { ...c, backlog: [...c.backlog, { texto: aparar(texto), ...detalheDe(detalhe) }] }
}

/** Troca o detalhe de um item do backlog; texto vazio tira o detalhe. */
export function detalharIdeia(c: Caderno, indice: number, detalhe: string): Caderno {
  ideiaExiste(c, indice)
  return { ...c, backlog: c.backlog.map((b, i) => (i === indice ? trocarDetalhe(b, detalhe) : b)) }
}

/** Troca as notas. Um título "## " viraria outra seção do caderno, então desce para "### ". */
export function definirNotas(c: Caderno, texto: string): Caderno {
  const notas = texto
    .replace(/^## /gm, '### ')
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n')
    .trim()
  return { ...c, notas }
}

export function apagarTarefa(c: Caderno, numero: number): Caderno {
  tarefaExiste(c, numero)
  return { ...c, tarefas: c.tarefas.filter((_, i) => i !== numero - 1) }
}

export function apagarIdeia(c: Caderno, indice: number): Caderno {
  ideiaExiste(c, indice)
  return { ...c, backlog: c.backlog.filter((_, i) => i !== indice) }
}

/** Troca o título de uma tarefa, mantendo o estado e o detalhe. */
export function renomearTarefa(c: Caderno, numero: number, texto: string): Caderno {
  tarefaExiste(c, numero)
  const novo = umaLinha(texto)
  if (!novo) throw new ErroCaderno('Empty text.')
  return { ...c, tarefas: c.tarefas.map((t, i) => (i === numero - 1 ? { ...t, texto: novo } : t)) }
}

/** Troca o título de uma ideia do backlog, mantendo o detalhe. */
export function renomearIdeia(c: Caderno, indice: number, texto: string): Caderno {
  ideiaExiste(c, indice)
  const novo = umaLinha(texto)
  if (!novo) throw new ErroCaderno('Empty text.')
  return { ...c, backlog: c.backlog.map((b, i) => (i === indice ? { ...b, texto: novo } : b)) }
}

/** A ideia vira uma tarefa pendente desta sessão, com o detalhe, e sai do backlog. */
export function promoverIdeia(c: Caderno, indice: number): Caderno {
  const item = ideiaExiste(c, indice)
  const comTarefa = adicionarTarefas(c, [item.texto], [item.detalhe ?? ''])
  return { ...comTarefa, backlog: c.backlog.filter((_, i) => i !== indice) }
}

export function usarBacklogComoObjetivo(c: Caderno, indice: number, hoje: string, branch?: string): Caderno {
  const item = ideiaExiste(c, indice)
  // O título vira o objetivo, e a ideia continua como primeira tarefa, com o detalhe
  const comObjetivo = adicionarTarefas(definirObjetivo(c, item.texto, hoje, branch), [item.texto], [item.detalhe ?? ''])
  return { ...comObjetivo, backlog: c.backlog.filter((_, i) => i !== indice) }
}

export function progresso(c: Caderno): { feitas: number; total: number } {
  return { feitas: c.tarefas.filter((t) => t.estado === 'feita').length, total: c.tarefas.length }
}

export function slug(texto: string): string {
  const s = texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
  return s === '' ? 'sessao' : s
}

export function fecharSessao(
  c: Caderno,
  d: { resumo: string; decisoes: string[]; hoje: string; commits?: number },
): { caderno: Caderno; sessao: { caminho: string; conteudo: string } } {
  const objetivo = c.objetivo
  if (!objetivo) throw new ErroCaderno('No active goal to end.')
  const { feitas, total } = progresso(c)
  const caminho = `slate/sessions/${d.hoje}-${slug(objetivo.texto)}.md`
  const pendentes: Ideia[] = c.tarefas
    .filter((t) => t.estado !== 'feita')
    .map((t) => ({ texto: t.texto, ...(t.detalhe ? { detalhe: t.detalhe } : {}) }))
  const linha: LinhaHistorico = { data: d.hoje, objetivo: objetivo.texto, feitas, total, arquivo: caminho }

  const decisoes = d.decisoes.map(umaLinha).filter((x) => x !== '')
  const conteudo =
    [
      `# ${objetivo.texto}`,
      [
        `- Date: ${objetivo.inicio || '?'} → ${d.hoje}`,
        `- Branch: ${objetivo.branch || '—'}`,
        `- Tasks: ${feitas}/${total}`,
        `- Commits: ${d.commits ?? '—'}`,
      ].join('\n'),
      ['## Summary', d.resumo.trim() || '_no summary_'].join('\n'),
      ['## Decisions', ...(decisoes.length > 0 ? decisoes.map((x) => '- ' + x) : ['_none_'])].join('\n'),
      [
        '## Tasks',
        ...(c.tarefas.length > 0 ? c.tarefas.flatMap(linhaTarefa) : ['_(none)_']),
      ].join('\n'),
    ].join('\n\n') + '\n'

  return {
    caderno: {
      ...c,
      objetivo: null,
      tarefas: [],
      backlog: [...c.backlog, ...pendentes],
      historico: [linha, ...c.historico],
    },
    sessao: { caminho, conteudo },
  }
}
