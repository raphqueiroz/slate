import { type Io, assumirTrava, carregar, renovarTrava } from './armazenamento'
import { montarContexto } from './contexto'
import { type CtxFerramenta, FERRAMENTAS, tratarFerramenta } from './ferramentas'

const PREFIXO_FERRAMENTA = 'mcp__caderno__'
const PAINEL = 'caderno'

export const TEXTO_FECHAR =
  'Feche a sessão atual do caderno: escreva um resumo curto (3 a 6 linhas) do que foi feito e liste as decisões tomadas nesta sessão. Depois chame mcp__caderno__fechar com esses dados. As tarefas não concluídas voltam ao backlog sozinhas.'

const COMANDOS = [
  { name: 'caderno', description: 'Abre o painel do caderno do projeto', immediate: true },
  { name: 'nota', description: 'Guarda uma ideia no backlog, sem interromper o Claude', argumentHint: '<ideia>', immediate: true },
  { name: 'tarefa', description: 'Adiciona uma tarefa ao objetivo da sessão', argumentHint: '<tarefa>', immediate: true },
  { name: 'objetivo', description: 'Define o objetivo desta sessão', argumentHint: '<objetivo>' },
  { name: 'fechar', description: 'Fecha a sessão: o Claude escreve o resumo e as decisões' },
]

const SEM_TEXTO = 'Escreva o texto depois do comando, por exemplo /nota cor do header'

// Estado desta sessão. A fonte da verdade é o CADERNO.md, relido a cada mudança.
let somenteLeitura = false
let versionar = false

/** O Io do armazenamento, feito a partir do $ deste hook. */
function criarIo($): Io {
  return {
    existe: (p) => $.fs.exists(p),
    ler: (p) => $.fs.read(p),
    escrever: async (p, t) => {
      await $.fs.write(p, t)
    },
    rodar: (argv) => $.process.run(argv),
    storeGet: (k) => $.store.get(k),
    storeSet: async (k, v) => {
      await $.store.set(k, v)
    },
    sessaoId: () => $.session.id(),
    cwd: () => $.session.cwd(),
  }
}

async function criarCtx($): Promise<CtxFerramenta> {
  return {
    somenteLeitura,
    versionar,
    agoraMs: await $.clock.now(),
    aoMudar: () => $.ui.invalidate('ui.render'),
  }
}

/** Mostra um aviso curto e não imprime nada na conversa. */
function toast($, texto: string) {
  $.ui.toast(texto)
  return {}
}

export function register(on, options) {
  versionar = options?.versionar === true

  on('session.start', async ($, e, next) => {
    const io = criarIo($)
    somenteLeitura = (await assumirTrava(io, await $.clock.now())).somenteLeitura
    for (const ferramenta of FERRAMENTAS) await $.tool.register(ferramenta)
    // Comandos por último: um nome recusado lança, e o resto do hook não rodaria.
    for (const comando of COMANDOS) {
      try {
        await $.command.register(comando)
      } catch {
        // nome já usado por outro comando: segue sem ele
      }
    }
    return next(e)
  })

  on('command.run', { command: 'caderno' }, async ($) => {
    await $.ui.open({ id: PAINEL, title: 'Caderno', focus: true })
    return {}
  })

  on('command.run', { command: 'nota' }, async ($, e) => {
    if (!e.args.trim()) return toast($, SEM_TEXTO)
    const r = await tratarFerramenta(criarIo($), 'backlog_adicionar', { texto: e.args }, await criarCtx($))
    return toast($, r.startsWith('Erro: ') ? r.slice(6) : '💡 Guardado no backlog')
  })

  on('command.run', { command: 'tarefa' }, async ($, e) => {
    if (!e.args.trim()) return toast($, SEM_TEXTO)
    const r = await tratarFerramenta(criarIo($), 'tarefas_adicionar', { textos: [e.args] }, await criarCtx($))
    return toast($, r.startsWith('Erro: ') ? r.slice(6) : '✚ Tarefa adicionada')
  })

  on('command.run', { command: 'objetivo' }, async ($, e) => {
    if (!e.args.trim()) return toast($, SEM_TEXTO)
    const r = await tratarFerramenta(criarIo($), 'objetivo', { texto: e.args }, await criarCtx($))
    return r.startsWith('Erro: ') ? toast($, r.slice(6)) : { text: r }
  })

  on('command.run', { command: 'fechar' }, async ($) => {
    // Um comando não pode abrir um turno enquanto roda: o pedido sai num
    // temporizador, depois que o comando terminar.
    $.clock.after(0, () => {
      void $.prompt.submit({ text: TEXTO_FECHAR, asUser: true })
    })
    return {}
  })

  on('prompt.submit', async ($, e, next) => {
    const io = criarIo($)
    await renovarTrava(io, await $.clock.now())
    const texto = montarContexto(await carregar(io), { somenteLeitura })
    return next({ ...e, context: [...(e.context ?? []), texto] })
  })

  on('tool.call', async ($, e, next) => {
    if (typeof e.tool !== 'string' || !e.tool.startsWith(PREFIXO_FERRAMENTA)) return next(e)
    const { tool, ...args } = e
    const result = await tratarFerramenta(criarIo($), tool.slice(PREFIXO_FERRAMENTA.length), args, await criarCtx($))
    return { result }
  })
}
