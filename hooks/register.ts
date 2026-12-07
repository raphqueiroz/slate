import { type Io, assumirTrava, carregar, hojeLocal, lerBranch, liberarTrava, renovarTrava } from './armazenamento'
import { montarContexto } from './contexto'
import { type CtxFerramenta, FERRAMENTAS, alterar, fecharEGravar, tratarFerramenta } from './ferramentas'
import {
  ErroCaderno,
  adicionarBacklog,
  adicionarTarefas,
  apagarIdeia,
  definirObjetivo,
  detalharIdeia,
  detalharTarefa,
  marcarTarefa,
  usarBacklogComoObjetivo,
} from './operacoes'
import { type Aba, type Aberto, desenharPainel } from './painel'
import type { Caderno, Idioma } from './tipos'

const PREFIXO_FERRAMENTA = 'mcp__caderno__'
const PAINEL = 'caderno'
// A largura que o painel pede ao abrir; a que a pessoa arrastar vale mais.
const ABRIR = { id: PAINEL, title: 'Caderno', columns: 40 }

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
let idioma: Idioma = 'en'
// O objetivo que ficou aberto de uma sessão anterior: o painel pergunta o que fazer
// com ele, enquanto ele continuar sendo o objetivo do caderno.
let objetivoAnterior: string | null = null
// O que o painel mostra: só a vista, nada disso vai para o CADERNO.md.
let aba: Aba = 'tarefas'
let feitasEscondidas = false
let recolhido = false
// O item aberto na tela de detalhes, e se ela pergunta antes de apagar.
let aberto: Aberto | null = null
let confirmandoApagar = false

function chaveObjetivo(c: Caderno): string | null {
  return c.objetivo ? c.objetivo.inicio + '|' + c.objetivo.texto : null
}

const RESUMO_SEM_FECHAR = 'Fechada sem resumo (a sessão terminou sem /fechar).'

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

/**
 * Confere quem é dono do caderno antes de cada mudança, mensagem ou desenho:
 * a dona renova a trava, uma sessão só leitura assume se a outra terminou, e uma
 * dona que ficou parada demais e perdeu a trava passa a só leitura.
 */
async function revisarTrava($): Promise<void> {
  somenteLeitura = (await assumirTrava(criarIo($), await $.clock.now())).somenteLeitura
}

async function criarCtx($): Promise<CtxFerramenta> {
  await revisarTrava($)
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
  idioma = options?.idioma === 'Português' ? 'pt' : 'en'

  on('session.start', async ($, e, next) => {
    const io = criarIo($)
    somenteLeitura = (await assumirTrava(io, await $.clock.now())).somenteLeitura
    objetivoAnterior = chaveObjetivo(await carregar(io))
    aba = 'tarefas'
    feitasEscondidas = false
    recolhido = false
    aberto = null
    confirmandoApagar = false
    for (const ferramenta of FERRAMENTAS) await $.tool.register(ferramenta)
    // Comandos por último: um nome recusado lança, e o resto do hook não rodaria.
    for (const comando of COMANDOS) {
      try {
        await $.command.register(comando)
      } catch {
        // nome já usado por outro comando: segue sem ele
      }
    }
    // Abre o painel sem esperar: o hook tem limite de tempo. Sem espaço na tela, segue sem ele.
    void $.ui.open(ABRIR).catch(() => undefined)
    return next(e)
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PAINEL) return next(e)
    const io = criarIo($)
    await revisarTrava($)
    const caderno = await carregar(io)

    /** Roda uma ação do painel: muda o caderno e redesenha; um erro do caderno vira aviso. */
    const agir = async (fn: (c: Caderno, d: { hoje: string; branch?: string }) => Caderno) => {
      try {
        const ctx = await criarCtx($)
        const d = { hoje: hojeLocal(ctx.agoraMs), branch: await lerBranch(io) }
        await alterar(io, ctx, (c) => fn(c, d))
      } catch (erro) {
        if (!(erro instanceof ErroCaderno)) throw erro
        $.ui.toast(erro.message)
      }
    }
    const comTexto = (fn: (c: Caderno, t: string, d: { hoje: string; branch?: string }) => Caderno) => (t: string) =>
      t.trim() ? agir((c, d) => fn(c, t, d)) : undefined

    return desenharPainel($.ui.resolve(e), {
      caderno,
      somenteLeitura,
      perguntarContinuar: objetivoAnterior !== null && objetivoAnterior === chaveObjetivo(caderno),
      idioma,
      aba,
      feitasEscondidas,
      recolhido,
      aberto,
      confirmandoApagar,
    }, {
      definirObjetivo: comTexto((c, t, d) => definirObjetivo(c, t, d.hoje, d.branch)),
      adicionarTarefa: comTexto((c, t) => adicionarTarefas(c, [t])),
      adicionarIdeia: comTexto((c, t) => adicionarBacklog(c, t)),
      usarBacklog: (i) => {
        aberto = null
        return agir((c, d) => usarBacklogComoObjetivo(c, i, d.hoje, d.branch))
      },
      detalharTarefa: (n, t) => agir((c) => detalharTarefa(c, n, t)),
      detalharIdeia: (i, t) => agir((c) => detalharIdeia(c, i, t)),
      apagarIdeia: (i) => {
        aberto = null
        confirmandoApagar = false
        return agir((c) => apagarIdeia(c, i))
      },
      abrir: (alvo) => {
        aberto = alvo
        confirmandoApagar = false
        $.ui.invalidate('ui.render')
      },
      voltar: () => {
        aberto = null
        confirmandoApagar = false
        $.ui.invalidate('ui.render')
      },
      pedirApagar: () => {
        confirmandoApagar = true
        $.ui.invalidate('ui.render')
      },
      cancelarApagar: () => {
        confirmandoApagar = false
        $.ui.invalidate('ui.render')
      },
      alternarTarefa: (n) =>
        agir((c) => marcarTarefa(c, n, c.tarefas[n - 1]?.estado === 'feita' ? 'pendente' : 'feita')),
      trocarAba: (nova) => {
        aba = nova
        aberto = null
        $.ui.invalidate('ui.render')
      },
      alternarFeitas: () => {
        feitasEscondidas = !feitasEscondidas
        $.ui.invalidate('ui.render')
      },
      alternarRecolhido: () => {
        recolhido = !recolhido
        $.ui.invalidate('ui.render')
      },
      continuar: () => {
        objetivoAnterior = null
        $.ui.invalidate('ui.render')
      },
      fecharAnterior: async () => {
        objetivoAnterior = null
        try {
          await fecharEGravar(io, await criarCtx($), { resumo: RESUMO_SEM_FECHAR, decisoes: [] })
        } catch (erro) {
          if (!(erro instanceof ErroCaderno)) throw erro
          $.ui.toast(erro.message)
          $.ui.invalidate('ui.render')
        }
      },
    })
  })

  on('command.run', { command: 'caderno' }, async ($) => {
    await $.ui.open({ ...ABRIR, focus: true })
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

  on('session.end', async ($, e, next) => {
    try {
      await liberarTrava(criarIo($))
    } catch {
      // o fim da sessão não pode falhar por causa do caderno
    }
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const io = criarIo($)
    await revisarTrava($)
    const texto = montarContexto(await carregar(io), { somenteLeitura, idioma })
    return next({ ...e, context: [...(e.context ?? []), texto] })
  })

  on('tool.call', async ($, e, next) => {
    if (typeof e.tool !== 'string' || !e.tool.startsWith(PREFIXO_FERRAMENTA)) {
      // Num turno longo, cada ferramenta usada mostra que a sessão está viva.
      try {
        await renovarTrava(criarIo($), await $.clock.now())
      } catch {
        // a trava nunca atrapalha as outras ferramentas
      }
      return next(e)
    }
    const { tool, ...args } = e
    const result = await tratarFerramenta(criarIo($), tool.slice(PREFIXO_FERRAMENTA.length), args, await criarCtx($))
    return { result }
  })
}
