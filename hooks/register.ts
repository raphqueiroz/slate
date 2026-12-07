import { type InfoGit, type Io, carregar, hojeLocal, lerBranch, lerInfoGit, migrar } from './armazenamento'
import { montarContexto } from './contexto'
import { lerSessao } from './formato'
import { type CtxFerramenta, FERRAMENTAS, alterar, fecharEGravar, tratarFerramenta } from './ferramentas'
import {
  ErroCaderno,
  adicionarBacklog,
  adicionarTarefas,
  apagarIdeia,
  apagarTarefa,
  promoverIdeia,
  renomearIdeia,
  renomearTarefa,
  definirNotas,
  definirObjetivo,
  detalharIdeia,
  detalharTarefa,
  ehBranchPrincipal,
  marcarTarefa,
  nomeDeBranch,
  progresso,
  usarBacklogComoObjetivo,
} from './operacoes'
import { type Aba, type Aberto, type Elementos, desenharPainel, tamanhoBarra, tracosCheios } from './painel'
import type { EngineInterface, Register } from 'claude-code'
import type { Caderno, DadosSessao, Idioma } from './tipos'

// O nome do plugin: as ferramentas que o Claude vê se chamam mcp__<plugin>__<ferramenta>
const PLUGIN = 'slate'
const PREFIXO_FERRAMENTA = `mcp__${PLUGIN}__`
const PAINEL = 'slate'
// A largura que o painel pede ao abrir (a que a pessoa arrastar vale mais) e o
// fundo transparente: o mesmo do terminal, sem uma faixa de outra cor.
const ABRIR = { id: PAINEL, title: 'Slate', columns: 40, backgroundColor: 'transparent' }
// Os campos de digitar: com um deles em foco, as letras não viram atalhos.
const CAMPOS = new Set(['objetivo', 'nova-tarefa', 'nova-ideia', 'detalhe', 'notas', 'titulo'])
const SOM_TIQUE = 'sounds/tick.wav'
const SOM_ACORDE = 'sounds/chord.wav'
// Movimento: o brilho da tarefa feita, os passos da barra e o pulso do marcador.
const BRILHO_MS = 1000
const PASSO_BARRA_MS = 80
const PULSO_MS = 700
// O git é lido no máximo a cada GIT_MS, e o tempo da sessão é redesenhado a cada minuto.
const GIT_MS = 5000
const MINUTO_MS = 60 * 1000

/** O pedido que o /end manda ao Claude, como se a pessoa tivesse escrito: no idioma escolhido. */
export function textoFechar(idioma: Idioma): string {
  return idioma === 'pt'
    ? `Encerre a sessão atual do Slate: escreva um resumo curto (3 a 6 linhas) do que foi feito e liste as decisões tomadas nesta sessão. Depois chame ${PREFIXO_FERRAMENTA}end com esses dados. As tarefas não concluídas voltam ao backlog sozinhas.`
    : `End the current session on the Slate: write a short summary (3 to 6 lines) of what was done and list the decisions made in this session. Then call ${PREFIXO_FERRAMENTA}end with them. Unfinished tasks go back to the backlog on their own.`
}

// Os textos dos comandos, no idioma escolhido. Os nomes dos comandos são sempre em inglês.
const TEXTOS_COMANDOS = {
  en: {
    slate: 'Opens the Slate panel',
    goal: 'Sets the goal of this session',
    task: 'Adds a task to the session goal',
    idea: 'Saves an idea to the backlog without interrupting Claude',
    note: 'Adds a line to your notes without interrupting Claude',
    end: 'Ends the session: Claude writes the summary and the decisions',
    semTexto: 'Write the text after the command, for example /idea header color',
    ideiaGuardada: 'Saved to the backlog',
    tarefaAdicionada: 'Task added',
    notaAcrescentada: 'Added to your notes',
    objetivoDefinido: (t: string) => `Goal set: "${t}".`,
    sugestaoBranch: (b: string) => ` Tip: create the branch ${b} before you start.`,
  },
  pt: {
    slate: 'Abre o painel do Slate',
    goal: 'Define o objetivo desta sessão',
    task: 'Adiciona uma tarefa ao objetivo da sessão',
    idea: 'Guarda uma ideia no backlog, sem interromper o Claude',
    note: 'Acrescenta uma linha às suas notas, sem interromper o Claude',
    end: 'Encerra a sessão: o Claude escreve o resumo e as decisões',
    semTexto: 'Escreva o texto depois do comando, por exemplo /idea cor do header',
    ideiaGuardada: 'Guardado no backlog',
    tarefaAdicionada: 'Tarefa adicionada',
    notaAcrescentada: 'Acrescentado às notas',
    objetivoDefinido: (t: string) => `Objetivo registrado: "${t}".`,
    sugestaoBranch: (b: string) => ` Dica: crie a branch ${b} antes de começar.`,
  },
}

function comandos(idioma: Idioma) {
  const tx = TEXTOS_COMANDOS[idioma]
  return [
    { name: 'slate', description: tx.slate, immediate: true as const },
    { name: 'goal', description: tx.goal, argumentHint: '<goal>' },
    { name: 'task', description: tx.task, argumentHint: '<task>', immediate: true as const },
    { name: 'idea', description: tx.idea, argumentHint: '<idea>', immediate: true as const },
    { name: 'note', description: tx.note, argumentHint: '<note>', immediate: true as const },
    { name: 'end', description: tx.end },
  ]
}

// Estado desta sessão. A fonte da verdade é o CADERNO.md, relido a cada mudança.
let versionar = false
let idioma: Idioma = 'en'
// O objetivo que ficou aberto de uma sessão anterior: o painel pergunta o que fazer
// com ele, enquanto ele continuar sendo o objetivo do caderno.
let objetivoAnterior: string | null = null
// O que o painel mostra: só a vista, nada disso vai para o CADERNO.md.
let aba: Aba = 'tarefas'
let feitasEscondidas = false
let digitando = false
// O campo que deve receber o foco de volta depois do próximo desenho. O motor guarda a
// posição do anel de foco, não o elemento: uma tarefa nova entra antes do campo New task e
// a posição passaria a apontar para ela. Pedir o foco pelo nome, depois de desenhar, corrige.
let focoPendente: string | null = null
const FOCO_DEPOIS_MS = 60
let editandoNotas = false
let editandoDetalhe = false
let renomeando = false
// O editor livre de notas disse que tem o teclado, e nada o tirou desde então.
let notasComTeclado = false
let saidasNotas = 0
// As notas gravam a cada tecla; uma fila mantém as gravações na ordem.
let filaNotas: Promise<unknown> = Promise.resolve()
let sons = true
// O item aberto na tela de detalhes, e se ela pergunta antes de apagar.
let aberto: Aberto | null = null
// A sessão do History aberta na tela dela, com o que foi lido do arquivo (null: não há arquivo)
let sessao: { indice: number; dados: DadosSessao | null } | null = null
// Os arquivos de sessões fechadas não mudam: cada um é lido uma vez
const sessoesLidas = new Map<string, DadosSessao | null>()
async function lerArquivoSessao(io: Io, arquivo: string | undefined): Promise<DadosSessao | null> {
  if (!arquivo) return null
  if (sessoesLidas.has(arquivo)) return sessoesLidas.get(arquivo) ?? null
  let dados: DadosSessao | null = null
  try {
    if (await io.existe(arquivo)) dados = lerSessao(await io.ler(arquivo))
  } catch {
    dados = null
  }
  sessoesLidas.set(arquivo, dados)
  return dados
}
let confirmandoApagar = false
// O último caderno visto por esta sessão: comparar com ele diz o que acabou de mudar.
let ultimo: Caderno | null = null
// Movimento. Os temporizadores ficam aqui para não empilhar dois iguais.
let barra: number | null = null
let alvoBarra = 0
let timerBarra: { cancel(): void } | null = null
let brilhando: number[] = []
let marcadorAceso = true
let timerPulso: { cancel(): void } | null = null
// O cabeçalho: quando a sessão começou e o git lido por último.
let inicioSessao = 0
let infoGit: InfoGit | null = null
let infoGitEm = -Infinity
let timerMinuto: { cancel(): void } | null = null

function pararTimers() {
  timerMinuto?.cancel()
  timerMinuto = null
  timerBarra?.cancel()
  timerBarra = null
  timerPulso?.cancel()
  timerPulso = null
}

function tocar($: EngineInterface, asset: string) {
  if (!sons) return
  void Promise.resolve()
    .then(() => $.audio.play({ asset }, { gain: 0.6 }))
    .catch(() => undefined)
}

/**
 * Depois de cada mudança feita por esta sessão: a tarefa recém-feita brilha e
 * faz um tique; todas feitas, ou a sessão fechada, tocam o acorde.
 */
function reagirMudanca($: EngineInterface, depois: Caderno) {
  const antes = ultimo
  ultimo = depois
  if (!antes) return
  if (antes.objetivo && !depois.objetivo && depois.historico.length > antes.historico.length) {
    tocar($, SOM_ACORDE)
    return
  }
  const novas = depois.tarefas
    .map((t, i) => (t.estado === 'feita' && antes.tarefas.find((a) => a.texto === t.texto)?.estado !== 'feita' ? i : -1))
    .filter((i) => i >= 0)
  if (!novas.length) return
  const p = progresso(depois)
  const antesP = progresso(antes)
  tocar($, p.total > 0 && p.feitas === p.total && antesP.feitas !== antesP.total ? SOM_ACORDE : SOM_TIQUE)
  brilhando = [...brilhando, ...novas]
  $.clock.after(BRILHO_MS, () => {
    brilhando = brilhando.filter((i) => !novas.includes(i))
    $.ui.invalidate('ui.render')
  })
}

/** A barra desliza até o valor novo em poucos passos, em vez de pular. */
function moverBarra($: EngineInterface, alvo: number) {
  alvoBarra = alvo
  if (barra === null) barra = alvo
  if (barra === alvo || timerBarra) return
  timerBarra = $.clock.every(PASSO_BARRA_MS, () => {
    if (barra === null || barra === alvoBarra) {
      timerBarra?.cancel()
      timerBarra = null
      return
    }
    const falta = alvoBarra - barra
    barra += Math.sign(falta) * Math.max(1, Math.ceil(Math.abs(falta) / 2))
    $.ui.invalidate('ui.render')
  })
}

function chaveObjetivo(c: Caderno): string | null {
  return c.objetivo ? c.objetivo.inicio + '|' + c.objetivo.texto : null
}

const RESUMO_SEM_FECHAR = 'Ended without a summary (the session ended without /end).'

/** O Io do armazenamento, feito a partir do $ deste hook. */
function criarIo($: EngineInterface): Io {
  return {
    existe: (p) => $.fs.exists(p),
    ler: (p) => $.fs.read(p),
    escrever: async (p, t) => {
      await $.fs.write(p, t)
    },
    rodar: (argv) => $.process.run(argv),
    cwd: () => $.session.cwd(),
  }
}

// Não há trava entre sessões: cada mudança relê o arquivo logo antes de gravar.
async function criarCtx($: EngineInterface): Promise<CtxFerramenta> {
  return {
    versionar,
    agoraMs: await $.clock.now(),
    aoMudar: (c: Caderno) => {
      reagirMudanca($, c)
      infoGitEm = -Infinity
      $.ui.invalidate('ui.render')
    },
  }
}

/** Mostra um aviso curto e não imprime nada na conversa. */
function toast($: EngineInterface, texto: string) {
  $.ui.toast(texto)
  return {}
}

// Grava as notas que o editor livre postou. Sem toast: um erro a cada tecla seria ruído.
async function agirNotas($: EngineInterface, texto: string) {
  await alterar(criarIo($), await criarCtx($), (c) => definirNotas(c, texto))
}

// Os editores livres: o das Notes e o do detalhe de cada item (editor-detalhe-t-3, editor-detalhe-b-0)
const ehEditor = (chave: unknown): chave is string => typeof chave === 'string' && (chave === 'editor-notas' || chave.startsWith('editor-detalhe-'))

// Grava o detalhe que o editor livre de um item postou; um item que já não existe é ignorado.
async function agirDetalhe($: EngineInterface, chave: string, texto: string) {
  const m = /^editor-detalhe-([tb])-(\d+)$/.exec(chave)
  if (!m) return
  const n = Number(m[2])
  try {
    await alterar(criarIo($), await criarCtx($), (c) => (m[1] === 't' ? detalharTarefa(c, n, texto) : detalharIdeia(c, n, texto)))
  } catch (erro) {
    if (!(erro instanceof ErroCaderno)) throw erro
  }
}

// O teclado foi para outro lugar: o editor de notas deixa de mostrar o cursor.
function sairDoEditor($: EngineInterface) {
  if (!notasComTeclado) return
  notasComTeclado = false
  saidasNotas += 1
  digitando = false
  $.ui.invalidate('ui.render')
}

export const register: Register = (on, options) => {
  versionar = options?.version === true
  idioma = options?.language === 'Português' ? 'pt' : 'en'
  sons = options?.sounds !== false

  on('session.start', async ($, e, next) => {
    const io = criarIo($)
    // Um projeto do tempo em que o plugin se chamava caderno ganha o SLATE.md; o antigo fica
    await migrar(io).catch(() => false)
    ultimo = await carregar(io)
    objetivoAnterior = chaveObjetivo(ultimo)
    aba = 'tarefas'
    feitasEscondidas = false
    digitando = false
    editandoNotas = false
    editandoDetalhe = false
    aberto = null
    confirmandoApagar = false
    pararTimers()
    inicioSessao = await $.clock.now()
    infoGit = null
    infoGitEm = -Infinity
    timerMinuto = $.clock.every(MINUTO_MS, () => $.ui.invalidate('ui.render'))
    barra = null
    brilhando = []
    marcadorAceso = true
    for (const ferramenta of FERRAMENTAS) await $.tool.register(ferramenta)
    // Comandos por último: um nome recusado lança, e o resto do hook não rodaria.
    for (const comando of comandos(idioma)) {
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
    if (focoPendente) {
      const campo = focoPendente
      focoPendente = null
      // Este desenho já tem o item novo; o pedido sai depois que ele estiver na tela
      $.clock.after(FOCO_DEPOIS_MS, () => {
        void $.ui.focus({ requestId: PAINEL, key: campo }).catch(() => undefined)
      })
    }
    const io = criarIo($)
    const caderno = await carregar(io)
    const { feitas, total } = progresso(caderno)
    const largura = e.props?.bodyColumns ?? 40
    const agora = await $.clock.now()
    if (agora - infoGitEm >= GIT_MS) {
      infoGit = (await lerInfoGit(io, caderno.objetivo?.inicio || undefined)) ?? null
      infoGitEm = agora
    }
    moverBarra($, tracosCheios(feitas, total, tamanhoBarra(largura, feitas, total)))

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
    // Leva o foco a um campo de digitar; um painel sem o teclado recusa, e tudo bem.
    // O próprio pedido não passa pelo hook de foco deste mod, então marca aqui.
    const focarCampo = (campo: string) => {
      digitando = CAMPOS.has(campo)
      $.ui.invalidate('ui.render')
      return $.ui.focus({ requestId: PAINEL, key: campo }).catch(() => undefined)
    }
    // Depois de gravar: o próximo desenho devolve o foco ao campo (ver focoPendente)
    const devolverFoco = (campo: string) => {
      focoPendente = campo
      $.ui.invalidate('ui.render')
    }
    const comTexto = (fn: (c: Caderno, t: string, d: { hoje: string; branch?: string }) => Caderno) => (t: string) =>
      t.trim() ? agir((c, d) => fn(c, t, d)) : undefined

    // O editor livre (Client) só é desenhado onde há ponteiro: terminal em tela cheia ou desktop, que o têm
    return desenharPainel($.ui.resolve(e) as Elementos, {
      caderno,
      perguntarContinuar: objetivoAnterior !== null && objetivoAnterior === chaveObjetivo(caderno),
      idioma,
      aba,
      feitasEscondidas,
      aberto,
      sessao,
      dadosSessoes: aba === 'historico' ? await Promise.all(caderno.historico.map((h) => lerArquivoSessao(io, h.arquivo))) : [],
      confirmandoApagar,
      largura,
      altura: e.props?.scroll?.bodyRows ?? 0,
      minutos: Math.floor((agora - inicioSessao) / MINUTO_MS),
      git: infoGit,
      barra: barra ?? 0,
      brilhando,
      marcadorAceso,
      digitando,
      editandoNotas,
      editandoDetalhe,
      renomeando,
      ponteiro: e.surface === 'desktop' || (e.surface === 'terminal' && e.viewport?.isFullscreen === true),
      painelEmFoco: e.props?.isFocused === true,
      saidasNotas,
    }, {
      definirObjetivo: comTexto((c, t, d) => definirObjetivo(c, t, d.hoje, d.branch)),
      // Depois de adicionar, o cursor volta ao mesmo campo para seguir digitando
      // O Enter devolve na hora; gravado o item, o foco volta ao campo depois do desenho
      adicionarTarefa: (t) => {
        digitando = true
        void Promise.resolve(comTexto((c, x) => adicionarTarefas(c, [x]))(t)).then(() => devolverFoco('nova-tarefa'))
      },
      adicionarIdeia: (t) => {
        digitando = true
        void Promise.resolve(comTexto((c, x) => adicionarBacklog(c, x))(t)).then(() => devolverFoco('nova-ideia'))
      },
      promoverIdeia: (i) => {
        aberto = null
        return agir((c) => promoverIdeia(c, i))
      },
      usarBacklog: (i) => {
        aberto = null
        return agir((c, d) => usarBacklogComoObjetivo(c, i, d.hoje, d.branch))
      },
      // Salvo o detalhe, o campo fecha e fica só o texto
      detalharTarefa: (n, t) => {
        editandoDetalhe = false
        digitando = false
        return agir((c) => detalharTarefa(c, n, t))
      },
      detalharIdeia: (i, t) => {
        editandoDetalhe = false
        digitando = false
        return agir((c) => detalharIdeia(c, i, t))
      },
      editarDetalhe: () => {
        editandoDetalhe = true
        return focarCampo('detalhe')
      },
      renomear: () => {
        renomeando = true
        return focarCampo('titulo')
      },
      renomearTarefa: (n, t) => {
        renomeando = false
        digitando = false
        return agir((c) => renomearTarefa(c, n, t))
      },
      renomearIdeia: (i, t) => {
        renomeando = false
        digitando = false
        return agir((c) => renomearIdeia(c, i, t))
      },
      apagarTarefa: (n) => {
        aberto = null
        confirmandoApagar = false
        return agir((c) => apagarTarefa(c, n))
      },
      apagarIdeia: (i) => {
        aberto = null
        confirmandoApagar = false
        return agir((c) => apagarIdeia(c, i))
      },
      abrir: (alvo) => {
        aberto = alvo
        confirmandoApagar = false
        editandoDetalhe = false
        renomeando = false
        $.ui.invalidate('ui.render')
      },
      abrirSessao: async (i) => {
        const h = caderno.historico[i]
        if (!h) return
        sessao = { indice: i, dados: await lerArquivoSessao(io, h.arquivo) }
        $.ui.invalidate('ui.render')
      },
      voltar: () => {
        aberto = null
        sessao = null
        confirmandoApagar = false
        editandoDetalhe = false
        renomeando = false
        digitando = false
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
        sessao = null
        editandoNotas = false
        $.ui.invalidate('ui.render')
      },
      alternarFeitas: () => {
        feitasEscondidas = !feitasEscondidas
        $.ui.invalidate('ui.render')
      },
      // Leva o foco a um campo de digitar; um painel sem o teclado recusa, e tudo bem.
      focar: focarCampo,
      // Gravar as notas volta para a leitura; Edit abre o campo com o cursor nele
      salvarNotas: async (texto) => {
        editandoNotas = false
        digitando = false
        await agir((c) => definirNotas(c, texto))
      },
      editarNotas: () => {
        editandoNotas = true
        return focarCampo('notas')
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

  // Quem tem o foco no painel: num campo de digitar, as letras são texto, não atalhos.
  on('ui.focus', { requestId: PAINEL }, async ($, e, next) => {
    const agora = typeof e.element === 'string' && CAMPOS.has(e.element)
    if (agora !== digitando) {
      digitando = agora
      $.ui.invalidate('ui.render')
    }
    if (!ehEditor(e.element)) sairDoEditor($)
    return next(e)
  }).catch(($, e, next) => next(e))

  // Um botão apertado no painel também tira o teclado do editor de notas.
  on('ui.press', { requestId: PAINEL }, async ($, e, next) => {
    if (!ehEditor(e.element)) sairDoEditor($)
    return next(e)
  })

  // O editor livre de notas posta o texto a cada tecla, e { comTeclado } quando pega o teclado.
  on('ui.message', async ($, e, next) => {
    if (!ehEditor(e.element)) return next(e)
    const chave = e.element
    if (!notasComTeclado) {
      notasComTeclado = true
      digitando = true
      $.ui.invalidate('ui.render')
    }
    const dados = e.data as { texto?: unknown } | null
    if (dados && typeof dados.texto === 'string') {
      const texto = dados.texto
      const gravar = () => (chave === 'editor-notas' ? agirNotas($, texto) : agirDetalhe($, chave, texto))
      filaNotas = filaNotas.then(gravar).catch(() => undefined)
      await filaNotas
    }
    return next(e)
  })

  // Enquanto o Claude trabalha num turno (não num subagente), o marcador pulsa devagar.
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined && !timerPulso) {
      timerPulso = $.clock.every(PULSO_MS, () => {
        marcadorAceso = !marcadorAceso
        $.ui.invalidate('ui.render')
      })
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      timerPulso?.cancel()
      timerPulso = null
      marcadorAceso = true
      // O turno pode ter mudado arquivos e feito commits: o git é lido de novo.
      infoGitEm = -Infinity
      $.ui.invalidate('ui.render')
    }
    return next(e)
  })

  on('command.run', { command: 'slate' }, async ($) => {
    await $.ui.open({ ...ABRIR, focus: true })
    return {}
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'idea' }, async ($, e) => {
    const tx = TEXTOS_COMANDOS[idioma]
    if (!e.args.trim()) return toast($, tx.semTexto)
    const r = await tratarFerramenta(criarIo($), 'backlog_add', { text: e.args }, await criarCtx($))
    return toast($, r.startsWith('Error: ') ? r.slice(6) : tx.ideiaGuardada)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'note' }, async ($, e) => {
    const tx = TEXTOS_COMANDOS[idioma]
    const linha = e.args.trim()
    if (!linha) return toast($, tx.semTexto)
    try {
      await alterar(criarIo($), await criarCtx($), (c) => definirNotas(c, c.notas.trim() ? c.notas.trimEnd() + '\n' + linha : linha))
      return toast($, tx.notaAcrescentada)
    } catch (erro) {
      if (erro instanceof ErroCaderno) return toast($, erro.message)
      throw erro
    }
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'task' }, async ($, e) => {
    const tx = TEXTOS_COMANDOS[idioma]
    if (!e.args.trim()) return toast($, tx.semTexto)
    const r = await tratarFerramenta(criarIo($), 'tasks_add', { texts: [e.args] }, await criarCtx($))
    return toast($, r.startsWith('Error: ') ? r.slice(6) : tx.tarefaAdicionada)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'goal' }, async ($, e) => {
    const tx = TEXTOS_COMANDOS[idioma]
    if (!e.args.trim()) return toast($, tx.semTexto)
    const io = criarIo($)
    const r = await tratarFerramenta(io, 'goal', { text: e.args }, await criarCtx($))
    if (r.startsWith('Error: ')) return toast($, r.slice(6))
    // A resposta é para a pessoa: no idioma dela, com a dica da branch quando está no main
    const objetivo = (await carregar(io)).objetivo?.texto ?? e.args.trim()
    const branch = await lerBranch(io)
    return { text: tx.objetivoDefinido(objetivo) + (ehBranchPrincipal(branch) ? tx.sugestaoBranch(nomeDeBranch(objetivo)) : '') }
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'end' }, async ($) => {
    // Um comando não pode abrir um turno enquanto roda: o pedido sai num
    // temporizador, depois que o comando terminar.
    $.clock.after(0, () => {
      void $.prompt.submit({ text: textoFechar(idioma), asUser: true })
    })
    return {}
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    const io = criarIo($)
    const texto = montarContexto(await carregar(io), { idioma, branch: await lerBranch(io) })
    return next({ ...e, context: [...(e.context ?? []), texto] })
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    if (typeof e.tool !== 'string' || !e.tool.startsWith(PREFIXO_FERRAMENTA)) return next(e)
    const { tool, ...args } = e
    const result = await tratarFerramenta(criarIo($), tool.slice(PREFIXO_FERRAMENTA.length), args, await criarCtx($))
    return { result }
  }).catch(($, e, next) =>
    // Uma falha numa ferramenta do Slate vira um erro que o Claude lê; as outras ferramentas seguem
    next.called || typeof e.tool !== 'string' || !e.tool.startsWith(PREFIXO_FERRAMENTA)
      ? next(e)
      : { result: 'Error: Slate could not run this tool.' },
  )
}
