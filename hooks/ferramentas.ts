// As ferramentas que o Claude usa para ler e editar o caderno.
import { type Io, carregar, gravarSessao, hojeLocal, lerBranch, lerInfoGit, salvar } from './armazenamento'
import { escreverCaderno } from './formato'
import {
  ErroCaderno,
  adicionarBacklog,
  adicionarTarefas,
  apagarIdeia,
  definirObjetivo,
  ehBranchPrincipal,
  fecharSessao,
  marcarTarefa,
  nomeDeBranch,
  progresso,
  promoverIdeia,
} from './operacoes'
import type { Caderno, Estado } from './tipos'

export type CtxFerramenta = { versionar: boolean; agoraMs: number; aoMudar: (c: Caderno) => void }

// Os estados como as ferramentas os nomeiam (em inglês), e o estado interno de cada um
const ESTADOS: Record<string, Estado> = { pending: 'pendente', in_progress: 'andamento', done: 'feita', blocked: 'bloqueada' }
const NOMES_ESTADOS = Object.keys(ESTADOS)

export const FERRAMENTAS = [
  {
    name: 'read',
    description: "Reads the project's slate (session goal, tasks, backlog, notes and history) as markdown.",
    inputSchema: { type: 'object', properties: {} },
    isDeferred: false,
  },
  {
    name: 'goal',
    description:
      'Sets the goal of this session. Use it when the user says what the goal is, or picks a backlog item. Works only when no goal is active.',
    inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    isDeferred: false,
  },
  {
    name: 'tasks_add',
    description: 'Use it when a plan is approved: add each step as a task, in order. Also adds tasks to the current goal.',
    inputSchema: {
      type: 'object',
      properties: {
        texts: { type: 'array', items: { type: 'string' } },
        details: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional: a short detail for each task, in the same order as texts ("" for a task without one).',
        },
      },
      required: ['texts'],
    },
    isDeferred: false,
  },
  {
    name: 'task_mark',
    description: 'Updates a task by its number (1, 2, 3...): when you start it (in_progress), finish it (done) or get stuck (blocked).',
    inputSchema: {
      type: 'object',
      properties: { number: { type: 'integer' }, state: { type: 'string', enum: NOMES_ESTADOS } },
      required: ['number', 'state'],
    },
    isDeferred: false,
  },
  {
    name: 'backlog_add',
    description: 'Saves an idea, a topic to discuss, or anything outside the session goal to the backlog. Backlog items are not worked on.',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string' }, detail: { type: 'string', description: 'Optional: a short detail for the idea.' } },
      required: ['text'],
    },
    isDeferred: false,
  },
  {
    name: 'backlog_promote',
    description:
      'Turns a backlog idea into a task of the current goal, keeping its detail, and removes it from the backlog. Use it when an approved plan includes something already in the backlog, instead of adding a duplicate task. number is its position in the backlog (1 = first), as read shows it.',
    inputSchema: { type: 'object', properties: { number: { type: 'integer' } }, required: ['number'] },
    isDeferred: false,
  },
  {
    name: 'backlog_delete',
    description: 'Deletes a backlog idea that is done or no longer wanted. number is its position in the backlog (1 = first), as read shows it.',
    inputSchema: { type: 'object', properties: { number: { type: 'integer' } }, required: ['number'] },
    isDeferred: false,
  },
  {
    name: 'end',
    description: 'Ends the session: saves the summary and the decisions, and sends unfinished tasks back to the backlog. Use it when the user asks to end the session (/end).',
    inputSchema: {
      type: 'object',
      properties: { summary: { type: 'string' }, decisions: { type: 'array', items: { type: 'string' } } },
      required: ['summary'],
    },
    isDeferred: false,
  },
]

/** Relê o caderno, aplica a mudança, grava e avisa. Recusa em sessão só leitura. */
export async function alterar(io: Io, ctx: CtxFerramenta, fn: (c: Caderno) => Caderno): Promise<Caderno> {
  // Relê o arquivo logo antes de mudar: outra sessão na mesma pasta pode ter gravado
  const c = fn(await carregar(io))
  await salvar(io, c, { versionar: ctx.versionar })
  ctx.aoMudar(c)
  return c
}

/** Fecha a sessão ativa e grava o arquivo da sessão. Devolve o caminho e quantas tarefas voltaram ao backlog. */
export async function fecharEGravar(
  io: Io,
  ctx: CtxFerramenta,
  d: { resumo: string; decisoes: string[] },
): Promise<{ caminho: string; devolvidas: number }> {
  const antes = await carregar(io)
  // Os commits desde o início do objetivo; fora do git (ou sem data de início), não há o que contar
  const inicio = antes.objetivo?.inicio || undefined
  const git = inicio ? await lerInfoGit(io, inicio).catch(() => undefined) : undefined
  const { caderno, sessao } = fecharSessao(antes, { ...d, hoje: hojeLocal(ctx.agoraMs), commits: git?.commits })
  const caminho = await gravarSessao(io, sessao)
  const historico = caderno.historico.map((h, i) => (i === 0 ? { ...h, arquivo: caminho } : h))
  await alterar(io, ctx, () => ({ ...caderno, historico }))
  return { caminho, devolvidas: antes.tarefas.filter((t) => t.estado !== 'feita').length }
}

function texto(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

function textoProgresso(c: Caderno): string {
  const { feitas, total } = progresso(c)
  return `Progresso: ${feitas}/${total}.`
}

export async function tratarFerramenta(io: Io, nome: string, args: Record<string, unknown>, ctx: CtxFerramenta): Promise<string> {
  try {
    switch (nome) {
      case 'read':
        return escreverCaderno(await carregar(io))
      case 'goal': {
        const branch = await lerBranch(io)
        const c = await alterar(io, ctx, (c) => definirObjetivo(c, texto(args.text), hojeLocal(ctx.agoraMs), branch))
        const sugestao = ehBranchPrincipal(branch) ? ` Sugestão para o Raph: criar a branch ${nomeDeBranch(c.objetivo?.texto ?? '')} antes de começar (pergunte antes de criar).` : ''
        return `Objetivo registrado: "${c.objetivo?.texto}".${sugestao}`
      }
      case 'tasks_add': {
        const textos = Array.isArray(args.texts) ? args.texts.map(texto) : []
        const n = textos.filter((t) => t.trim() !== '').length
        const detalhes = Array.isArray(args.details) ? args.details.map(texto) : []
        const c = await alterar(io, ctx, (c) => adicionarTarefas(c, textos, detalhes))
        return `${n} tarefa(s) adicionada(s). ${textoProgresso(c)}`
      }
      case 'task_mark': {
        const numero = Number(args.number)
        const nome = texto(args.state)
        const estado = Object.hasOwn(ESTADOS, nome) ? ESTADOS[nome] : undefined
        if (!estado) throw new ErroCaderno(`Estado inválido: "${args.state}". Use ${NOMES_ESTADOS.join(', ')}.`)
        const c = await alterar(io, ctx, (c) => marcarTarefa(c, numero, estado))
        return `Tarefa ${numero} → ${nome}. ${textoProgresso(c)}`
      }
      case 'backlog_add': {
        const t = texto(args.text).trim()
        const detalhe = args.detail === undefined ? undefined : texto(args.detail)
        await alterar(io, ctx, (c) => adicionarBacklog(c, t, detalhe))
        return `Guardado no backlog: "${t}".`
      }
      case 'backlog_promote': {
        const n = Number(args.number)
        const antes = await carregar(io)
        if (!antes.objetivo) throw new ErroCaderno('Não há objetivo ativo: defina o objetivo antes de promover uma ideia.')
        const c = await alterar(io, ctx, (c) => promoverIdeia(c, n - 1))
        return `Ideia ${n} virou a tarefa ${c.tarefas.length}: "${c.tarefas.at(-1)?.texto}". ${textoProgresso(c)}`
      }
      case 'backlog_delete': {
        const n = Number(args.number)
        const ideia = (await carregar(io)).backlog[n - 1]
        await alterar(io, ctx, (c) => apagarIdeia(c, n - 1))
        return `Ideia ${n} apagada: "${ideia?.texto}".`
      }
      case 'end': {
        const decisoes = Array.isArray(args.decisions) ? args.decisions.map(texto) : []
        const { caminho, devolvidas } = await fecharEGravar(io, ctx, { resumo: texto(args.summary), decisoes })
        return `Sessão fechada. Resumo em ${caminho}. ${devolvidas} tarefa(s) voltaram ao backlog.`
      }
      default:
        return `Erro: ferramenta desconhecida "${nome}".`
    }
  } catch (e) {
    if (e instanceof ErroCaderno) return 'Erro: ' + e.message
    throw e
  }
}
