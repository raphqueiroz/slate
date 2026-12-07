// O desenho do painel lateral, no visual do cc-todo. Só monta a árvore; quem muda
// o caderno são as ações. Sem emojis: só traços, círculos e setas.
import { progresso } from './operacoes'
import type { Caderno, Estado, Idioma } from './tipos'

export type Aba = 'tarefas' | 'historico'

export type VistaPainel = {
  caderno: Caderno
  somenteLeitura: boolean
  perguntarContinuar: boolean
  idioma: Idioma
  aba: Aba
  feitasEscondidas: boolean
  recolhido: boolean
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
  alternarRecolhido(): void
}

type Elementos = { Box; Text; Button; Input }

// As cores do cc-todo, fixas para valer em qualquer tema.
const CARTAO = '#1f2437'
const BORDA = '#7a7fd0'
const NOME = '#5ec4e8'
const MARCA = '#e8825a'
const FEITA = '#7fd88f'
const BARRA = 20

const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Uma data AAAA-MM-DD curta: "Dec 7" em inglês, "07/12" em português. */
function dataCurta(data: string, idioma: Idioma): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(data)
  if (!m) return data
  return idioma === 'en' ? `${MESES[Number(m[1]) - 1]} ${Number(m[2])}` : `${m[2]}/${m[1]}`
}

const TEXTOS = {
  en: {
    abas: { tarefas: 'Tasks', historico: 'History' },
    soLeitura: 'Open in another session — read only',
    anterior: (o: string) => `Previous session: "${o}"`,
    continuar: 'Continue',
    fecharAnterior: 'Close and start another',
    objetivo: 'What is the goal of this session?',
    semObjetivo: 'No active goal',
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
  },
  pt: {
    abas: { tarefas: 'Tarefas', historico: 'Histórico' },
    soLeitura: 'Aberto em outra sessão — só leitura',
    anterior: (o: string) => `Sessão anterior: "${o}"`,
    continuar: 'Continuar',
    fecharAnterior: 'Fechar e começar outro',
    objetivo: 'Qual é o objetivo desta sessão?',
    semObjetivo: 'Nenhum objetivo ativo',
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
  },
}

const ABAS: Aba[] = ['tarefas', 'historico']

const SINAL: Record<Estado, { texto: string; cor: string }> = {
  pendente: { texto: '○', cor: BORDA },
  andamento: { texto: '◐', cor: MARCA },
  feita: { texto: '●', cor: FEITA },
  bloqueada: { texto: '⊘', cor: 'error' },
}

export function desenharPainel(ui: Elementos, v: VistaPainel, acoes: AcoesPainel) {
  const { Box, Text, Button, Input } = ui
  const { caderno: c, somenteLeitura, idioma } = v
  const tx = TEXTOS[idioma]
  const editavel = !somenteLeitura
  const t = (texto: string, props: Record<string, unknown> = {}) => Text({ ...props, children: [texto] })
  const apagado = (texto: string) => t(texto, { dimColor: true })
  const linha = (props: Record<string, unknown>, ...children) => Box({ flexDirection: 'row', ...props, children })
  const cartao = (...children) =>
    Box({ flexDirection: 'column', borderStyle: 'round', borderColor: BORDA, backgroundColor: CARTAO, paddingX: 1, marginTop: 1, children })
  const campo = (key: string, placeholder: string, onSubmit: (texto: string) => void) =>
    Box({
      flexDirection: 'row',
      borderStyle: 'round',
      borderColor: BORDA,
      paddingX: 1,
      marginTop: 1,
      children: [Input({ key, label: '+', placeholder, value: '', submitLabel: '', onSubmit })],
    })
  const { feitas, total } = progresso(c)

  // Recolhido: uma linha só, que abre o painel de novo
  if (v.recolhido) {
    const conta = c.objetivo ? [apagado(` ${feitas}/${total}`)] : []
    return Box({
      flexDirection: 'column',
      paddingX: 1,
      children: [
        Button({
          key: 'expandir',
          plain: true,
          onPress: acoes.alternarRecolhido,
          children: [apagado('▸ '), t('Caderno', { bold: true, color: MARCA }), ...conta],
        }),
      ],
    })
  }

  // Cabeçalho: a seta colada na primeira aba e a ativa com o sublinhado laranja, como no cc-todo
  const botaoAba = (id: Aba) =>
    Button({
      key: 'aba-' + id,
      plain: true,
      onPress: () => acoes.trocarAba(id),
      children: [v.aba === id ? t(tx.abas[id], { bold: true, underline: true, color: MARCA }) : apagado(tx.abas[id])],
    })
  const seta = Button({ key: 'recolher', label: '▾', plain: true, dimColor: true, onPress: acoes.alternarRecolhido })
  const filhos: unknown[] = [
    linha({ columnGap: 2 }, ...ABAS.map((id, i) => (i === 0 ? linha({ columnGap: 1 }, seta, botaoAba(id)) : botaoAba(id)))),
  ]

  if (somenteLeitura) filhos.push(Box({ marginTop: 1, children: [t(tx.soLeitura, { color: 'warning' })] }))

  if (v.aba === 'tarefas') filhos.push(...abaTarefas(), ...backlog(), linkSessoes())
  else filhos.push(...abaHistorico())

  return Box({ flexDirection: 'column', paddingX: 1, children: filhos })

  function abaTarefas(): unknown[] {
    const saida: unknown[] = []

    if (editavel && v.perguntarContinuar && c.objetivo) {
      saida.push(
        Box({
          flexDirection: 'column',
          marginTop: 1,
          children: [
            t(tx.anterior(c.objetivo.texto)),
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
      if (editavel) saida.push(campo('objetivo', tx.objetivo, acoes.definirObjetivo))
      else saida.push(Box({ marginTop: 1, children: [apagado(tx.semObjetivo)] }))
      return saida
    }

    const o = c.objetivo
    const detalhe = [o.branch, o.inicio ? tx.desde(dataCurta(o.inicio, idioma)) : ''].filter(Boolean).join(' · ')
    const cheias = total === 0 ? 0 : Math.round((feitas / total) * BARRA)
    const corpo: unknown[] = [t(o.texto, { bold: true, color: NOME, wrap: 'truncate-end' })]
    if (detalhe) corpo.push(apagado(detalhe))
    if (total === 0) corpo.push(apagado(tx.nadaPorFazer))
    else corpo.push(linha({}, t('━'.repeat(cheias), { color: FEITA }), apagado('─'.repeat(BARRA - cheias)), apagado(` ${feitas}/${total}`)))

    c.tarefas.forEach((tarefa, i) => {
      const n = i + 1
      const feita = tarefa.estado === 'feita'
      if (feita && v.feitasEscondidas) return
      const sinal = SINAL[tarefa.estado]
      corpo.push(
        linha(
          { columnGap: 1 },
          editavel
            ? Button({ key: 't-' + n, label: sinal.texto, plain: true, color: sinal.cor, onPress: () => acoes.alternarTarefa(n) })
            : t(sinal.texto, { color: sinal.cor }),
          apagado(`${n}.`),
          Box({
            flexGrow: 1,
            flexShrink: 1,
            children: [t(tarefa.texto, feita ? { dimColor: true, strikethrough: true, wrap: 'wrap' } : { wrap: 'wrap' })],
          }),
        ),
      )
    })

    if (feitas > 0) {
      corpo.push(
        Button({
          key: 'feitas',
          label: v.feitasEscondidas ? tx.mostrarFeitas(feitas) : tx.esconderFeitas,
          plain: true,
          dimColor: true,
          onPress: acoes.alternarFeitas,
        }),
      )
    }
    saida.push(cartao(...corpo))
    if (editavel) saida.push(campo('nova-tarefa', tx.novaTarefa, acoes.adicionarTarefa))
    return saida
  }

  // O backlog vem na mesma aba, abaixo das tarefas
  function backlog(): unknown[] {
    const n = c.backlog.length
    const saida: unknown[] = [Box({ marginTop: 1, children: [t(n ? `Backlog (${n})` : 'Backlog', { bold: true })] })]
    if (!n) {
      saida.push(apagado(tx.semIdeias))
    } else {
      const podeUsar = editavel && !c.objetivo
      saida.push(
        cartao(
          ...c.backlog.map((item, i) =>
            linha(
              { columnGap: 1 },
              t('·', { color: BORDA }),
              Box({ flexGrow: 1, flexShrink: 1, children: [t(item, { wrap: 'wrap' })] }),
              ...(podeUsar
                ? [Button({ key: 'b-' + i, label: tx.usarComoObjetivo, plain: true, dimColor: true, onPress: () => acoes.usarBacklog(i) })]
                : []),
            ),
          ),
        ),
      )
    }
    if (editavel) saida.push(campo('nova-ideia', tx.novaIdeia, acoes.adicionarIdeia))
    return saida
  }

  function linkSessoes() {
    return linha(
      { justifyContent: 'flex-end', marginTop: 1 },
      Button({
        key: 'sessoes-anteriores',
        plain: true,
        onPress: () => acoes.trocarAba('historico'),
        children: [t(tx.sessoesAnteriores, { color: NOME })],
      }),
    )
  }

  function abaHistorico(): unknown[] {
    if (!c.historico.length) return [Box({ marginTop: 1, children: [apagado(tx.semHistorico)] })]
    return [
      cartao(
        ...c.historico.map((h) =>
          linha(
            { columnGap: 2, justifyContent: 'space-between' },
            Box({ flexShrink: 1, children: [t(h.objetivo, { wrap: 'truncate-end' })] }),
            Box({ flexShrink: 0, children: [apagado(`${dataCurta(h.data, idioma)} · ${h.feitas}/${h.total}`)] }),
          ),
        ),
      ),
    ]
  }
}
