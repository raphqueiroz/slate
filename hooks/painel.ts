// O desenho do painel lateral: minimalista, sem caixas nem fundos, com linhas finas
// e as cores do tema. Só monta a árvore; quem muda o caderno são as ações.
import { progresso } from './operacoes'
import type { Caderno, DadosSessao, Estado, Idioma, LinhaHistorico } from './tipos'

export type Aba = 'tarefas' | 'notas' | 'historico'

/** O item aberto na tela de detalhes: uma tarefa ou uma ideia, pela posição (de 0). */
export type Aberto = { tipo: 'tarefa' | 'ideia'; indice: number }

export type VistaPainel = {
  caderno: Caderno
  somenteLeitura: boolean
  perguntarContinuar: boolean
  idioma: Idioma
  aba: Aba
  feitasEscondidas: boolean
  aberto: Aberto | null
  /** Uma sessão do History aberta na tela dela; `dados` é null quando o arquivo não existe. */
  sessao: { indice: number; dados: DadosSessao | null } | null
  /** O arquivo de cada sessão do History, na mesma ordem; null quando não existe. */
  dadosSessoes: (DadosSessao | null)[]
  confirmandoApagar: boolean
  /** A largura do corpo do painel, em colunas. */
  largura: number
  /** A altura do corpo do painel, em linhas: o rodapé fica na última. */
  altura: number
  /** Há quantos minutos esta sessão começou. */
  minutos: number
  /** Alterações não commitadas e commits desde o início do objetivo; null sem git. */
  git: { alteracoes: number; commits: number } | null
  /** Quantos traços da barra estão cheios agora: ela desliza até o valor certo. */
  barra: number
  /** As tarefas (de 0) que acabaram de ser feitas e brilham por um instante. */
  brilhando: number[]
  /** Enquanto o Claude trabalha, o ◐ das tarefas em andamento pisca: false é a fase apagada. */
  marcadorAceso: boolean
  /** Um campo de digitar tem o foco: as letras não viram atalhos. */
  digitando: boolean
  /** A aba Notes está no modo de edição (com o campo aberto). */
  editandoNotas: boolean
  /** O detalhe do item aberto está no modo de edição. */
  editandoDetalhe: boolean
  /** O título do item aberto está sendo renomeado. */
  renomeando: boolean
  /** Os cliques chegam ao painel (app desktop, ou terminal em tela cheia): Notes vira o editor livre. */
  ponteiro: boolean
  /** O painel tem o teclado. */
  painelEmFoco: boolean
  /** Quantas vezes o teclado saiu do editor de notas (ver editor-notas.ts). */
  saidasNotas: number
}

export type AcoesPainel = {
  definirObjetivo(texto: string): void
  usarBacklog(indice: number): void
  adicionarTarefa(texto: string): void
  alternarTarefa(numero: number): void
  adicionarIdeia(texto: string): void
  continuar(): void
  fecharAnterior(): void
  trocarAba(aba: Aba): void
  alternarFeitas(): void
  abrir(alvo: Aberto): void
  voltar(): void
  detalharTarefa(numero: number, texto: string): void
  detalharIdeia(indice: number, texto: string): void
  apagarIdeia(indice: number): void
  apagarTarefa(numero: number): void
  promoverIdeia(indice: number): void
  abrirSessao(indice: number): void
  renomear(): void
  renomearTarefa(numero: number, texto: string): void
  renomearIdeia(indice: number, texto: string): void
  pedirApagar(): void
  cancelarApagar(): void
  focar(campo: string): void
  salvarNotas(texto: string): void
  editarNotas(): void
  editarDetalhe(): void
}

type Elementos = { Box; Text; Button; Input; Client }

// Cores do tema do Claude Code: seguem o tema escolhido, sem fundo nem caixas.
const DESTAQUE = 'claude'
// A cor em que o Claude Code desenha as teclas dos atalhos (o roxo do rodapé)
const ACENTO = 'suggestion'
const FEITA = 'success'
const SECUNDARIO = 'inactive'
const LINHA = 'subtle'
// A margem de cada lado do painel, em colunas.
export const MARGEM = 5
// O espaço em branco acima de cada seção (Tasks, Backlog), no lugar de uma linha.
const ESPACO_SECAO = 3
// A largura da minibarra de progresso do History, em células.
const MINIBARRA = 10
// A altura do campo das notas, em linhas.
const LINHAS_NOTAS = 12
// A altura do campo de detalhe, em linhas.
const LINHAS_DETALHE = 4

/** Quantos traços a barra tem: a largura toda, menos as margens e o " feitas/total". */
export function tamanhoBarra(largura: number, feitas: number, total: number): number {
  return Math.max(10, largura - 2 * MARGEM - ` ${feitas}/${total}`.length)
}

/** Os traços cheios da barra para um progresso. */
export function tracosCheios(feitas: number, total: number, tamanho: number): number {
  return total === 0 ? 0 : Math.round((feitas / total) * tamanho)
}

const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Uma data AAAA-MM-DD curta: "Dec 7" em inglês, "07/12" em português. */
function dataCurta(data: string, idioma: Idioma): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(data)
  if (!m) return data
  return idioma === 'en' ? `${MESES[Number(m[1]) - 1]} ${Number(m[2])}` : `${m[2]}/${m[1]}`
}

const TEXTOS = {
  en: {
    abas: { tarefas: 'Planning', notas: 'Notes', historico: 'History' },
    notasExemplo: 'Ideas and insights not ready for the backlog…',
    editar: 'Edit',
    promover: 'Promote',
    sessao: 'Session',
    resumo: 'Summary',
    decisoes: 'Decisions',
    semArquivoSessao: 'Session file not found',
    semBranch: 'no branch',
    commitsSessao: (n?: number) => (n === undefined ? 'commits not recorded' : n === 0 ? 'no commits' : n === 1 ? '1 commit' : `${n} commits`),
    renomear: 'Rename',
    tituloTarefas: 'Tasks',
    soLeitura: 'Open in another session — read only',
    anterior: (o: string) => `Previous session: "${o}"`,
    continuar: 'Continue',
    fecharAnterior: 'Close and start another',
    objetivo: 'What is the goal of this session?',
    semObjetivo: 'No active goal',
    rotuloObjetivo: 'Goal:',
    alteracoes: (n: number) => `${n} changed`,
    commits: (n: number) => `${n} ${n === 1 ? 'commit' : 'commits'}`,
    bloqueadas: (n: number) => `${n} blocked`,
    desde: (d: string) => 'since ' + d,
    nadaPorFazer: 'Nothing to do yet',
    mostrarFeitas: (n: number) => `Show done (${n})`,
    esconderFeitas: 'Hide done',
    novaTarefa: 'New task…',
    novaIdeia: 'New idea…',
    semIdeias: 'No ideas saved yet',
    usarComoObjetivo: 'use as goal',
    semHistorico: 'No closed sessions yet',
    sessoesAnteriores: 'Past sessions',
    voltar: 'Back',
    novaTarefaAtalho: 'New task',
    novaIdeiaAtalho: 'New idea',
    tipoTarefa: (n: number) => `Task ${n}`,
    tituloDetalhes: 'Details',
    estados: { pendente: 'pending', andamento: 'in progress', feita: 'done', bloqueada: 'blocked' } as Record<Estado, string>,
    ideia: 'Idea',
    semDetalhe: 'No details yet',
    detalhes: 'Details…',
    marcarFeita: 'Mark done',
    desmarcar: 'Mark not done',
    apagar: 'Delete',
    apagarPergunta: 'Delete?',
    sim: 'Yes',
    nao: 'No',
  },
  pt: {
    abas: { tarefas: 'Planejamento', notas: 'Notas', historico: 'Histórico' },
    notasExemplo: 'Ideias e insights que ainda não vão para o backlog…',
    editar: 'Editar',
    promover: 'Promover',
    sessao: 'Sessão',
    resumo: 'Resumo',
    decisoes: 'Decisões',
    semArquivoSessao: 'Arquivo da sessão não encontrado',
    semBranch: 'sem branch',
    commitsSessao: (n?: number) => (n === undefined ? 'commits não registrados' : n === 0 ? 'sem commits' : n === 1 ? '1 commit' : `${n} commits`),
    renomear: 'Renomear',
    tituloTarefas: 'Tarefas',
    soLeitura: 'Aberto em outra sessão — só leitura',
    anterior: (o: string) => `Sessão anterior: "${o}"`,
    continuar: 'Continuar',
    fecharAnterior: 'Fechar e começar outro',
    objetivo: 'Qual é o objetivo desta sessão?',
    semObjetivo: 'Nenhum objetivo ativo',
    rotuloObjetivo: 'Objetivo:',
    alteracoes: (n: number) => `${n} ${n === 1 ? 'alteração' : 'alterações'}`,
    commits: (n: number) => `${n} ${n === 1 ? 'commit' : 'commits'}`,
    bloqueadas: (n: number) => `${n} ${n === 1 ? 'bloqueada' : 'bloqueadas'}`,
    desde: (d: string) => 'desde ' + d,
    nadaPorFazer: 'Nada por fazer ainda',
    mostrarFeitas: (n: number) => `Mostrar feitas (${n})`,
    esconderFeitas: 'Esconder feitas',
    novaTarefa: 'Nova tarefa…',
    novaIdeia: 'Nova ideia…',
    semIdeias: 'Nenhuma ideia guardada',
    usarComoObjetivo: 'usar como objetivo',
    semHistorico: 'Nenhuma sessão fechada ainda',
    sessoesAnteriores: 'Sessões anteriores',
    voltar: 'Voltar',
    novaTarefaAtalho: 'Nova tarefa',
    novaIdeiaAtalho: 'Nova ideia',
    tipoTarefa: (n: number) => `Tarefa ${n}`,
    tituloDetalhes: 'Detalhes',
    estados: { pendente: 'pendente', andamento: 'em andamento', feita: 'feita', bloqueada: 'bloqueada' } as Record<Estado, string>,
    ideia: 'Ideia',
    semDetalhe: 'Sem detalhes ainda',
    detalhes: 'Detalhes…',
    marcarFeita: 'Marcar como feita',
    desmarcar: 'Desmarcar',
    apagar: 'Apagar',
    apagarPergunta: 'Apagar?',
    sim: 'Sim',
    nao: 'Não',
  },
}

const ABAS: Aba[] = ['tarefas', 'notas', 'historico']

const SINAL: Record<Estado, { texto: string; cor: string }> = {
  pendente: { texto: '○', cor: SECUNDARIO },
  andamento: { texto: '◐', cor: DESTAQUE },
  feita: { texto: '●', cor: FEITA },
  bloqueada: { texto: '⊘', cor: 'error' },
}

/** Uma duração curta: "<1m", "12m", "1h 40m". */
export function duracao(minutos: number): string {
  if (minutos < 1) return '<1m'
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return h ? `${h}h ${m}m` : `${m}m`
}

export function desenharPainel(ui: Elementos, v: VistaPainel, acoes: AcoesPainel) {
  const { Box, Text, Button, Input, Client } = ui
  const { caderno: c, somenteLeitura, idioma } = v
  const tx = TEXTOS[idioma]
  const editavel = !somenteLeitura
  const t = (texto: string, props: Record<string, unknown> = {}) => Text({ ...props, children: [texto] })
  const cinza = (texto: string, props: Record<string, unknown> = {}) => t(texto, { color: SECUNDARIO, ...props })
  const linha = (props: Record<string, unknown>, ...children) => Box({ flexDirection: 'row', ...props, children })
  const regua = () => Box({ marginTop: 1, children: [t('─'.repeat(Math.max(1, v.largura - 2 * MARGEM)), { color: LINHA })] })
  // Um atalho só vale quando nenhum campo de digitar tem o foco.
  const tecla = (k: string) => (v.digitando ? {} : { hotkey: k })
  // rows a partir de 2: o texto quebra no fim da linha e continua à vista
  const campo = (key: string, placeholder: string, onSubmit: (texto: string) => void, value = '', rows = 1) =>
    Box({ marginTop: 1, children: [Input({ key, label: '+', placeholder, value, submitLabel: '', onSubmit, ...(rows > 1 ? { rows } : {}) })] })
  // Os campos de adicionar da lista: um ">" na cor dos atalhos do rodapé, e o campo ao lado
  const seta = () => Box({ flexShrink: 0, children: [t('>', { color: ACENTO })] })
  // `foco`: o campo onde o anel de foco começa quando o painel pega o teclado (o primeiro desenhado vence)
  const campoDaLista = (key: string, placeholder: string, onSubmit: (texto: string) => void, foco = false) =>
    linha(
      { columnGap: 1 },
      seta(),
      Box({ flexGrow: 1, flexShrink: 1, children: [Input({ key, placeholder, value: '', submitLabel: '', onSubmit, ...(foco ? { autoFocus: true } : {}) })] }),
    )
  const { feitas, total } = progresso(c)

  // Um item aberto: uma tela só com ele, como uma página nova
  const item = v.aberto ? itemAberto(v.aberto) : null
  if (item) return telaDoItem(item)
  if (v.sessao && c.historico[v.sessao.indice]) return telaDaSessao(c.historico[v.sessao.indice], v.sessao.dados)

  const botaoAba = (id: Aba) =>
    Button({
      key: 'aba-' + id,
      plain: true,
      onPress: () => acoes.trocarAba(id),
      children: [v.aba === id ? t(tx.abas[id], { underline: true, color: DESTAQUE }) : cinza(tx.abas[id])],
    })
  const filhos: unknown[] = [linha({ columnGap: 3 }, ...ABAS.map(botaoAba))]

  if (somenteLeitura) filhos.push(Box({ marginTop: 1, children: [t(tx.soLeitura, { color: 'warning' })] }))

  // Um espaço que cresce empurra a linha e os atalhos para o pé do painel
  if (v.aba === 'tarefas') filhos.push(...abaTarefas(), ...backlog(), Box({ flexGrow: 1 }), regua(), rodape())
  else if (v.aba === 'notas') filhos.push(...abaNotas())
  else filhos.push(...abaHistorico())

  return Box({ flexDirection: 'column', paddingX: MARGEM, minHeight: v.altura, children: filhos })

  function abaTarefas(): unknown[] {
    const saida: unknown[] = []

    if (editavel && v.perguntarContinuar && c.objetivo) {
      saida.push(
        Box({
          flexDirection: 'column',
          marginTop: 1,
          children: [
            t(tx.anterior(c.objetivo.texto), { wrap: 'wrap' }),
            linha(
              { columnGap: 2 },
              Button({ key: 'continuar', label: tx.continuar, onPress: acoes.continuar }),
              Button({ key: 'fechar-anterior', label: tx.fecharAnterior, onPress: acoes.fecharAnterior }),
            ),
          ],
        }),
      )
    }

    if (!c.objetivo) {
      if (editavel) {
        saida.push(Box({ marginTop: 1, children: [Input({ key: 'objetivo', label: '+', placeholder: tx.objetivo, value: '', submitLabel: '', autoFocus: true, onSubmit: acoes.definirObjetivo })] }))
      }
      else saida.push(Box({ marginTop: 1, children: [cinza(tx.semObjetivo)] }))
      return saida
    }

    const o = c.objetivo
    const detalhe = [o.branch, o.inicio ? tx.desde(dataCurta(o.inicio, idioma)) : ''].filter(Boolean).join(' · ')
    const cabeca: unknown[] = [
      linha({ columnGap: 1 }, t(tx.rotuloObjetivo, { color: FEITA }), Box({ flexShrink: 1, children: [t(o.texto, { wrap: 'wrap' })] })),
    ]
    // Linha 1: branch, data de início e o tempo desta sessão
    cabeca.push(linha({ flexWrap: 'wrap' }, ...(detalhe ? [cinza(detalhe)] : []), cinza((detalhe ? ' · ' : '') + duracao(v.minutos))))
    // Linha 2, só quando há algo: alterações, commits e bloqueadas (em vermelho)
    const bloqueadas = c.tarefas.filter((x) => x.estado === 'bloqueada').length
    const extras: unknown[] = []
    if (v.git?.alteracoes) extras.push(cinza(tx.alteracoes(v.git.alteracoes)))
    if (v.git?.commits) extras.push(cinza(tx.commits(v.git.commits)))
    if (bloqueadas) extras.push(t(tx.bloqueadas(bloqueadas), { color: 'error' }))
    if (extras.length) cabeca.push(linha({ flexWrap: 'wrap' }, ...extras.flatMap((x, i) => (i === 0 ? [x] : [cinza(' · '), x]))))
    if (total > 0) {
      const tamanho = tamanhoBarra(v.largura, feitas, total)
      const cheias = Math.max(0, Math.min(tamanho, v.barra))
      cabeca.push(linha({}, t('━'.repeat(cheias), { color: FEITA }), t('─'.repeat(tamanho - cheias), { color: LINHA }), cinza(` ${feitas}/${total}`)))
    }
    saida.push(Box({ flexDirection: 'column', marginTop: 1, children: cabeca }))

    const linhas: unknown[] = []
    c.tarefas.forEach((tarefa, i) => {
      const n = i + 1
      const feita = tarefa.estado === 'feita'
      // Escondidas, as feitas somem, menos a que acabou de ser feita e ainda brilha
      if (feita && v.feitasEscondidas && !v.brilhando.includes(i)) return
      // Enquanto o Claude trabalha, o ◐ das tarefas em andamento pisca
      const piscando = tarefa.estado === 'andamento' && !v.marcadorAceso
      const sinal = t(SINAL[tarefa.estado].texto, { color: piscando ? SECUNDARIO : SINAL[tarefa.estado].cor })
      const estilo = v.brilhando.includes(i) ? { color: DESTAQUE } : feita ? { color: SECUNDARIO, strikethrough: true } : {}
      linhas.push(
        linha(
          { columnGap: 1 },
          editavel ? Button({ key: 't-' + n, plain: true, onPress: () => acoes.alternarTarefa(n), children: [sinal] }) : sinal,
          cinza(`${n}.`),
          nomeQueAbre('abrir-t-' + n, { tipo: 'tarefa', indice: i }, tarefa.texto, estilo),
          cinza('›'),
        ),
      )
    })
    // A seção Tasks, no mesmo formato do Backlog: linha, título laranja e a contagem
    // Tasks fica perto da barra de progresso, logo abaixo do cabeçalho
    saida.push(Box({ marginTop: 1, children: [titulo(tx.tituloTarefas, total)] }))
    if (total === 0) saida.push(cinza(tx.nadaPorFazer))
    if (linhas.length) saida.push(Box({ flexDirection: 'column', children: linhas }))

    const botaoFeitas =
      feitas > 0
        ? Button({
            key: 'feitas',
            label: v.feitasEscondidas ? tx.mostrarFeitas(feitas) : tx.esconderFeitas,
            plain: true,
            ...tecla('h'),
            onPress: acoes.alternarFeitas,
            children: [cinza(v.feitasEscondidas ? tx.mostrarFeitas(feitas) : tx.esconderFeitas)],
          })
        : null
    // O campo da nova tarefa à esquerda e o Hide done à direita, na mesma linha
    if (editavel) {
      saida.push(
        linha(
          { justifyContent: 'space-between', columnGap: 2, marginTop: 1 },
          Box({ flexGrow: 1, flexShrink: 1, children: [campoDaLista('nova-tarefa', tx.novaTarefa, acoes.adicionarTarefa, true)] }),
          ...(botaoFeitas ? [Box({ flexShrink: 0, children: [botaoFeitas] })] : []),
        ),
      )
    } else if (botaoFeitas) {
      saida.push(linha({ justifyContent: 'flex-end', marginTop: 1 }, botaoFeitas))
    }
    return saida
  }

  // O backlog vem na mesma aba, abaixo das tarefas
  function backlog(): unknown[] {
    const n = c.backlog.length
    const saida: unknown[] = [Box({ marginTop: ESPACO_SECAO, children: [titulo('Backlog', n)] })]
    if (!n) {
      saida.push(cinza(tx.semIdeias))
    } else {
      const podeUsar = editavel && !c.objetivo
      saida.push(
        ...c.backlog.map((ideia, i) =>
          linha(
            { columnGap: 1 },
            cinza('·'),
            nomeQueAbre('abrir-b-' + i, { tipo: 'ideia', indice: i }, ideia.texto),
            ...(podeUsar
              ? [Button({ key: 'b-' + i, plain: true, onPress: () => acoes.usarBacklog(i), children: [cinza(tx.usarComoObjetivo)] })]
              : []),
            cinza('›'),
          ),
        ),
      )
    }
    if (editavel) saida.push(Box({ marginTop: 1, children: [campoDaLista('nova-ideia', tx.novaIdeia, acoes.adicionarIdeia)] }))
    return saida
  }

  /** O título de uma seção em laranja, com a contagem em cinza ao lado quando há itens. */
  function titulo(texto: string, n: number) {
    return linha({ columnGap: 2 }, t(texto, { color: DESTAQUE }), ...(n ? [cinza(String(n))] : []))
  }

  // O rodapé: os atalhos, cada um um botão que mostra a própria tecla
  function rodape() {
    const botoes: unknown[] = []
    if (editavel) {
      botoes.push(
        Button({ key: 'atalho-tarefa', label: tx.novaTarefaAtalho, plain: true, ...tecla('n'), onPress: () => acoes.focar(c.objetivo ? 'nova-tarefa' : 'objetivo') }),
        Button({ key: 'atalho-ideia', label: tx.novaIdeiaAtalho, plain: true, ...tecla('i'), onPress: () => acoes.focar('nova-ideia') }),
      )
    }
    botoes.push(
      Button({ key: 'sessoes-anteriores', label: tx.sessoesAnteriores, plain: true, ...tecla('p'), onPress: () => acoes.trocarAba('historico') }),
    )
    return linha({ columnGap: 2, flexWrap: 'wrap', justifyContent: 'flex-end', marginTop: 1 }, ...botoes)
  }

  /** O nome de um item na lista: tocar nele abre a tela do item. */
  function nomeQueAbre(key: string, alvo: Aberto, texto: string, estilo: Record<string, unknown> = {}) {
    return Box({
      flexGrow: 1,
      flexShrink: 1,
      children: [Button({ key, plain: true, onPress: () => acoes.abrir(alvo), children: [t(texto, { ...estilo, wrap: 'wrap' })] })],
    })
  }

  type ItemAberto = { tipo: 'tarefa' | 'ideia'; indice: number; texto: string; detalhe?: string; estado?: Estado }

  /** O item que está aberto, ou null se ele não existe mais (o caderno mudou por outro caminho). */
  function itemAberto(a: Aberto): ItemAberto | null {
    if (a.tipo === 'tarefa') {
      const tarefa = c.tarefas[a.indice]
      return tarefa ? { ...a, ...tarefa } : null
    }
    const ideia = c.backlog[a.indice]
    return ideia ? { ...a, ...ideia } : null
  }

  function telaDoItem(item: ItemAberto) {
    const numero = item.indice + 1
    const ehTarefa = item.tipo === 'tarefa'
    const filhosTela: unknown[] = [linha({}, Button({ key: 'voltar', label: tx.voltar, plain: true, ...tecla('b'), onPress: acoes.voltar }))]
    if (somenteLeitura) filhosTela.push(Box({ marginTop: 1, children: [t(tx.soLeitura, { color: 'warning' })] }))

    // O cabeçalho do item: o tipo em laranja, o nome e, numa tarefa, o sinal com o status
    // Renomeando, o título vira um campo já preenchido, no mesmo lugar
    const renomeando = editavel && v.renomeando
    const salvarTitulo = (texto: string) => (ehTarefa ? acoes.renomearTarefa(numero, texto) : acoes.renomearIdeia(item.indice, texto))
    const nome = renomeando
      ? Input({ key: 'titulo', label: '+', value: item.texto, submitLabel: '', onSubmit: salvarTitulo })
      : t(item.texto, { wrap: 'wrap' })
    const cabeca: unknown[] = [t(ehTarefa ? tx.tipoTarefa(numero) : tx.ideia, { color: DESTAQUE }), nome]
    if (ehTarefa && item.estado) {
      const sinal = SINAL[item.estado]
      const piscando = item.estado === 'andamento' && !v.marcadorAceso
      cabeca.push(linha({ columnGap: 1 }, t(sinal.texto, { color: piscando ? SECUNDARIO : sinal.cor }), cinza(tx.estados[item.estado])))
    }
    filhosTela.push(
      Box({ flexDirection: 'column', marginTop: 2, children: cabeca }),
      // Details, no mesmo formato dos títulos das seções
      Box({ marginTop: 2, children: [titulo(tx.tituloDetalhes, 0)] }),
    )
    const tela = (filhos: unknown[]) => Box({ flexDirection: 'column', paddingX: MARGEM, minHeight: v.altura, children: filhos })
    if (!editavel) {
      filhosTela.push(item.detalhe ? t(item.detalhe, { wrap: 'wrap' }) : cinza(tx.semDetalhe))
      return tela(filhosTela)
    }

    // O detalhe aparece uma vez só: o texto com Edit, ou o campo (editando, ou ainda sem detalhe)
    if (item.detalhe && !v.editandoDetalhe) {
      filhosTela.push(
        t(item.detalhe, { wrap: 'wrap' }),
      )
    } else {
      const salvar = (texto: string) => (ehTarefa ? acoes.detalharTarefa(numero, texto) : acoes.detalharIdeia(item.indice, texto))
      filhosTela.push(campo('detalhe', tx.detalhes, salvar, item.detalhe ?? '', LINHAS_DETALHE))
    }
    // As ações vão para o pé da tela, à direita, como os atalhos da lista
    filhosTela.push(Box({ flexGrow: 1 }), regua())

    const botoes: unknown[] = []
    // Edit abre o campo do detalhe; sem detalhe, ou já editando, o campo está à vista
    if (item.detalhe && !v.editandoDetalhe) {
      botoes.push(Button({ key: 'editar-detalhe', label: tx.editar, plain: true, ...tecla('e'), onPress: acoes.editarDetalhe }))
    }
    if (!renomeando) botoes.push(Button({ key: 'renomear', label: tx.renomear, plain: true, ...tecla('r'), onPress: acoes.renomear }))
    if (ehTarefa) {
      botoes.push(
        Button({
          key: 'marcar',
          label: item.estado === 'feita' ? tx.desmarcar : tx.marcarFeita,
          plain: true,
          ...tecla('x'),
          onPress: () => acoes.alternarTarefa(numero),
        }),
      )
    } else if (c.objetivo) {
      botoes.push(Button({ key: 'promover', label: tx.promover, plain: true, ...tecla('p'), onPress: () => acoes.promoverIdeia(item.indice) }))
    } else {
      botoes.push(Button({ key: 'usar', label: tx.usarComoObjetivo, plain: true, ...tecla('u'), onPress: () => acoes.usarBacklog(item.indice) }))
    }
    // Apagar vale para tarefas e ideias, sempre com uma pergunta antes
    const apagar = () => (ehTarefa ? acoes.apagarTarefa(numero) : acoes.apagarIdeia(item.indice))
    if (v.confirmandoApagar) {
      botoes.push(
        t(tx.apagarPergunta, { color: DESTAQUE }),
        Button({ key: 'apagar-sim', label: tx.sim, plain: true, ...tecla('y'), onPress: apagar }),
        Button({ key: 'apagar-nao', label: tx.nao, plain: true, ...tecla('n'), onPress: acoes.cancelarApagar }),
      )
    } else {
      botoes.push(Button({ key: 'apagar', label: tx.apagar, plain: true, ...tecla('d'), onPress: acoes.pedirApagar }))
    }
    filhosTela.push(linha({ columnGap: 2, flexWrap: 'wrap', justifyContent: 'flex-end', marginTop: 1 }, ...botoes))
    return tela(filhosTela)
  }

  // Notes: um bloco livre. Lendo, o texto e o Edit; editando (ou vazio), o campo grande.
  function abaNotas(): unknown[] {
    const notas = c.notas
    // Com cliques, o editor livre do cc-todo: Enter quebra a linha e cada tecla já grava
    if (editavel && v.ponteiro) {
      return [
        Box({
          marginTop: 1,
          children: [
            Client({
              key: 'editor-notas',
              module: './editor-notas.ts',
              props: { texto: notas, saidas: v.saidasNotas, painelEmFoco: v.painelEmFoco, exemplo: tx.notasExemplo },
              width: '100%',
            }),
          ],
        }),
      ]
    }
    if (editavel && (v.editandoNotas || !notas)) {
      return [
        Box({
          marginTop: 1,
          children: [Input({ key: 'notas', placeholder: tx.notasExemplo, value: notas, submitLabel: '', rows: LINHAS_NOTAS, onSubmit: acoes.salvarNotas })],
        }),
      ]
    }
    const saida: unknown[] = [Box({ marginTop: 1, children: [notas ? t(notas, { wrap: 'wrap' }) : cinza(tx.notasExemplo)] })]
    if (editavel) {
      saida.push(linha({ justifyContent: 'flex-end', marginTop: 1 }, Button({ key: 'editar-notas', label: tx.editar, plain: true, ...tecla('e'), onPress: acoes.editarNotas })))
    }
    return saida
  }

  // Uma minibarra de progresso: ━ feitas em verde, ─ o resto, e o contador
  function minibarra(feitas: number, total: number, depois = '') {
    const cheias = tracosCheios(feitas, total, MINIBARRA)
    return linha(
      {},
      t('━'.repeat(cheias), { color: FEITA }),
      t('─'.repeat(MINIBARRA - cheias), { color: LINHA }),
      cinza(` ${feitas}/${total}${depois}`),
    )
  }

  // Branch e commits de uma sessão, sempre ditos: sem eles, a linha avisa em vez de sumir
  function gitDaSessao(dados: DadosSessao | null | undefined) {
    return `${dados?.branch || tx.semBranch} · ${tx.commitsSessao(dados?.commits)}`
  }

  // History: cada sessão em três linhas, o objetivo (toque para abrir) e a minibarra com a data
  function abaHistorico(): unknown[] {
    if (!c.historico.length) return [Box({ marginTop: 1, children: [cinza(tx.semHistorico)] })]
    return c.historico.map((h, i) =>
      Box({
        flexDirection: 'column',
        marginTop: 1,
        children: [
          linha(
            { justifyContent: 'space-between', columnGap: 1 },
            Box({
              flexShrink: 1,
              children: [Button({ key: 'abrir-h-' + i, plain: true, onPress: () => acoes.abrirSessao(i), children: [t(h.objetivo, { wrap: 'truncate-end' })] })],
            }),
            Box({ flexShrink: 0, children: [cinza('›')] }),
          ),
          minibarra(h.feitas, h.total, ` · ${dataCurta(h.data, idioma)}`),
          cinza(gitDaSessao(v.dadosSessoes[i])),
        ],
      }),
    )
  }

  // A tela de uma sessão fechada: só leitura, com o que o /fechar gravou no arquivo dela
  function telaDaSessao(h: LinhaHistorico, dados: DadosSessao | null) {
    const datas = dados?.inicio && dados.fim ? `${dataCurta(dados.inicio, idioma)} → ${dataCurta(dados.fim, idioma)}` : dataCurta(h.data, idioma)
    const filhos: unknown[] = [
      linha({}, Button({ key: 'voltar', label: tx.voltar, plain: true, ...tecla('b'), onPress: acoes.voltar })),
      Box({
        flexDirection: 'column',
        marginTop: 2,
        children: [t(tx.sessao, { color: DESTAQUE }), t(h.objetivo, { wrap: 'wrap' }), cinza(`${gitDaSessao(dados)} · ${datas}`), minibarra(h.feitas, h.total)],
      }),
    ]
    if (!dados) {
      filhos.push(Box({ marginTop: 2, children: [cinza(tx.semArquivoSessao)] }))
    } else {
      filhos.push(
        Box({ marginTop: 2, children: [titulo(tx.resumo, 0)] }),
        dados.resumo ? t(dados.resumo, { wrap: 'wrap' }) : cinza('—'),
        Box({ marginTop: 2, children: [titulo(tx.decisoes, dados.decisoes.length)] }),
        ...(dados.decisoes.length ? dados.decisoes.map((d) => linha({ columnGap: 1 }, cinza('·'), t(d, { wrap: 'wrap' }))) : [cinza('—')]),
        Box({ marginTop: 2, children: [titulo(tx.tituloTarefas, dados.tarefas.length)] }),
        ...dados.tarefas.map((tf) => linha({ columnGap: 1 }, t(SINAL[tf.estado].texto, { color: SINAL[tf.estado].cor }), t(tf.texto, { wrap: 'wrap' }))),
      )
    }
    return Box({ flexDirection: 'column', paddingX: MARGEM, minHeight: v.altura, children: filhos })
  }
}
