// As ferramentas que o Claude usa para ler e editar o caderno.
import { type Io, carregar, gravarSessao, hojeLocal, lerBranch, lerInfoGit, renovarTrava, salvar } from './armazenamento'
import { escreverCaderno } from './formato'
import {
  ErroCaderno,
  adicionarBacklog,
  adicionarTarefas,
  definirObjetivo,
  ehBranchPrincipal,
  fecharSessao,
  marcarTarefa,
  nomeDeBranch,
  progresso,
} from './operacoes'
import type { Caderno, Estado } from './tipos'

export type CtxFerramenta = { somenteLeitura: boolean; versionar: boolean; agoraMs: number; aoMudar: (c: Caderno) => void }

export const SO_LEITURA = 'O caderno está aberto em outra sessão; aqui ele é só leitura.'

const ESTADOS: Estado[] = ['pendente', 'andamento', 'feita', 'bloqueada']

export const FERRAMENTAS = [
  {
    name: 'ler',
    description: 'Lê o caderno do projeto (objetivo da sessão, tarefas, backlog e histórico) em markdown.',
    inputSchema: { type: 'object', properties: {} },
    isDeferred: false,
  },
  {
    name: 'objetivo',
    description:
      'Registra o objetivo desta sessão. Use quando o Raph disser qual é o objetivo, ou escolher um item do backlog. Só funciona se não houver objetivo ativo.',
    inputSchema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] },
    isDeferred: false,
  },
  {
    name: 'tarefas_adicionar',
    description: 'Use quando um plano for aprovado: registre cada passo como tarefa, na ordem. Também serve para acrescentar tarefas do objetivo atual.',
    inputSchema: {
      type: 'object',
      properties: {
        textos: { type: 'array', items: { type: 'string' } },
        detalhes: {
          type: 'array',
          items: { type: 'string' },
          description: 'Opcional: um detalhe curto para cada tarefa, na mesma ordem de textos ("" para tarefa sem detalhe).',
        },
      },
      required: ['textos'],
    },
    isDeferred: false,
  },
  {
    name: 'tarefa_marcar',
    description: 'Atualiza o estado de uma tarefa pelo número dela (1, 2, 3...): ao começar (andamento), ao terminar (feita) ou ao travar (bloqueada).',
    inputSchema: {
      type: 'object',
      properties: { numero: { type: 'integer' }, estado: { type: 'string', enum: ESTADOS } },
      required: ['numero', 'estado'],
    },
    isDeferred: false,
  },
  {
    name: 'backlog_adicionar',
    description: 'Guarda no backlog uma ideia, um assunto para discutir ou algo fora do objetivo da sessão. Itens do backlog não são executados.',
    inputSchema: {
      type: 'object',
      properties: { texto: { type: 'string' }, detalhe: { type: 'string', description: 'Opcional: um detalhe curto da ideia.' } },
      required: ['texto'],
    },
    isDeferred: false,
  },
  {
    name: 'fechar',
    description: 'Fecha a sessão: grava o resumo e as decisões, e devolve ao backlog as tarefas não concluídas. Use quando o Raph pedir para fechar a sessão (/fechar).',
    inputSchema: {
      type: 'object',
      properties: { resumo: { type: 'string' }, decisoes: { type: 'array', items: { type: 'string' } } },
      required: ['resumo'],
    },
    isDeferred: false,
  },
]

/** Relê o caderno, aplica a mudança, grava e avisa. Recusa em sessão só leitura. */
export async function alterar(io: Io, ctx: CtxFerramenta, fn: (c: Caderno) => Caderno): Promise<Caderno> {
  if (ctx.somenteLeitura) throw new ErroCaderno(SO_LEITURA)
  const c = fn(await carregar(io))
  await salvar(io, c, { versionar: ctx.versionar })
  await renovarTrava(io, ctx.agoraMs)
  ctx.aoMudar(c)
  return c
}

/** Fecha a sessão ativa e grava o arquivo da sessão. Devolve o caminho e quantas tarefas voltaram ao backlog. */
export async function fecharEGravar(
  io: Io,
  ctx: CtxFerramenta,
  d: { resumo: string; decisoes: string[] },
): Promise<{ caminho: string; devolvidas: number }> {
  if (ctx.somenteLeitura) throw new ErroCaderno(SO_LEITURA)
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
      case 'ler':
        return escreverCaderno(await carregar(io))
      case 'objetivo': {
        const branch = await lerBranch(io)
        const c = await alterar(io, ctx, (c) => definirObjetivo(c, texto(args.texto), hojeLocal(ctx.agoraMs), branch))
        const sugestao = ehBranchPrincipal(branch) ? ` Sugestão para o Raph: criar a branch ${nomeDeBranch(c.objetivo?.texto ?? '')} antes de começar (pergunte antes de criar).` : ''
        return `Objetivo registrado: "${c.objetivo?.texto}".${sugestao}`
      }
      case 'tarefas_adicionar': {
        const textos = Array.isArray(args.textos) ? args.textos.map(texto) : []
        const n = textos.filter((t) => t.trim() !== '').length
        const detalhes = Array.isArray(args.detalhes) ? args.detalhes.map(texto) : []
        const c = await alterar(io, ctx, (c) => adicionarTarefas(c, textos, detalhes))
        return `${n} tarefa(s) adicionada(s). ${textoProgresso(c)}`
      }
      case 'tarefa_marcar': {
        const numero = Number(args.numero)
        const estado = texto(args.estado) as Estado
        if (!ESTADOS.includes(estado)) throw new ErroCaderno(`Estado inválido: "${args.estado}". Use ${ESTADOS.join(', ')}.`)
        const c = await alterar(io, ctx, (c) => marcarTarefa(c, numero, estado))
        return `Tarefa ${numero} → ${estado}. ${textoProgresso(c)}`
      }
      case 'backlog_adicionar': {
        const t = texto(args.texto).trim()
        const detalhe = args.detalhe === undefined ? undefined : texto(args.detalhe)
        await alterar(io, ctx, (c) => adicionarBacklog(c, t, detalhe))
        return `Guardado no backlog: "${t}".`
      }
      case 'fechar': {
        const decisoes = Array.isArray(args.decisoes) ? args.decisoes.map(texto) : []
        const { caminho, devolvidas } = await fecharEGravar(io, ctx, { resumo: texto(args.resumo), decisoes })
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
