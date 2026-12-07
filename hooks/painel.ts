// O desenho do painel lateral, no visual do cc-todo. Só monta a árvore; quem muda
// o caderno são as ações. Sem emojis: só traços, círculos e setas.
import { progresso } from './operacoes'
import type { Caderno, Estado } from './tipos'

export type Aba = 'sessao' | 'backlog' | 'historico'

export type VistaPainel = {
  caderno: Caderno
  somenteLeitura: boolean
  perguntarContinuar: boolean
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

const ABAS: { id: Aba; rotulo: string }[] = [
  { id: 'sessao', rotulo: 'Sessão' },
  { id: 'backlog', rotulo: 'Backlog' },
  { id: 'historico', rotulo: 'Histórico' },
]

const SINAL: Record<Estado, { texto: string; cor: string }> = {
  pendente: { texto: '○', cor: BORDA },
  andamento: { texto: '◐', cor: MARCA },
  feita: { texto: '●', cor: FEITA },
  bloqueada: { texto: '⊘', cor: 'error' },
}

/** AAAA-MM-DD vira DD/MM; outro formato fica como está. */
function diaMes(data: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(data)
  return m ? `${m[2]}/${m[1]}` : data
}

export function desenharPainel(ui: Elementos, v: VistaPainel, acoes: AcoesPainel) {
  const { Box, Text, Button, Input } = ui
  const { caderno: c, somenteLeitura } = v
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

  // Cabeçalho: a seta e as abas, a ativa com o sublinhado laranja
  const botaoAba = ({ id, rotulo }: { id: Aba; rotulo: string }) =>
    Button({
      key: 'aba-' + id,
      plain: true,
      onPress: () => acoes.trocarAba(id),
      children: [v.aba === id ? t(rotulo, { bold: true, underline: true, color: MARCA }) : apagado(rotulo)],
    })
  // A seta vai colada na primeira aba, como no cc-todo
  const seta = Button({ key: 'recolher', label: '▾', plain: true, dimColor: true, onPress: acoes.alternarRecolhido })
  const filhos: unknown[] = [
    linha({ columnGap: 2 }, ...ABAS.map((a, i) => (i === 0 ? linha({ columnGap: 1 }, seta, botaoAba(a)) : botaoAba(a)))),
  ]

  if (somenteLeitura) filhos.push(Box({ marginTop: 1, children: [t('Aberto em outra sessão — só leitura', { color: 'warning' })] }))

  if (v.aba === 'sessao') filhos.push(...abaSessao())
  else if (v.aba === 'backlog') filhos.push(...abaBacklog())
  else filhos.push(...abaHistorico())

  return Box({ flexDirection: 'column', paddingX: 1, children: filhos })

  function abaSessao(): unknown[] {
    const saida: unknown[] = []

    if (editavel && v.perguntarContinuar && c.objetivo) {
      saida.push(
        Box({
          flexDirection: 'column',
          marginTop: 1,
          children: [
            t(`Sessão anterior: "${c.objetivo.texto}"`),
            linha(
              { columnGap: 2 },
              Button({ key: 'continuar', label: 'Continuar', onPress: acoes.continuar }),
              Button({ key: 'fechar-anterior', label: 'Fechar e começar outro', onPress: acoes.fecharAnterior }),
            ),
          ],
        }),
      )
    }

    if (!c.objetivo) {
      if (editavel) saida.push(campo('objetivo', 'Qual é o objetivo desta sessão?', acoes.definirObjetivo))
      else saida.push(Box({ marginTop: 1, children: [apagado('Nenhum objetivo ativo')] }))
    } else {
      const o = c.objetivo
      const detalhe = [o.branch, o.inicio ? 'desde ' + diaMes(o.inicio) : ''].filter(Boolean).join(' · ')
      const cheias = total === 0 ? 0 : Math.round((feitas / total) * BARRA)
      const corpo: unknown[] = [t(o.texto, { bold: true, color: NOME, wrap: 'truncate-end' })]
      if (detalhe) corpo.push(apagado(detalhe))
      if (total === 0) corpo.push(apagado('Nada por fazer ainda'))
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
            label: v.feitasEscondidas ? `Mostrar feitas (${feitas})` : 'Esconder feitas',
            plain: true,
            dimColor: true,
            onPress: acoes.alternarFeitas,
          }),
        )
      }
      saida.push(cartao(...corpo))
      if (editavel) saida.push(campo('nova-tarefa', 'Nova tarefa…', acoes.adicionarTarefa))
    }

    saida.push(
      linha(
        { justifyContent: 'flex-end', marginTop: 1 },
        Button({
          key: 'sessoes-anteriores',
          plain: true,
          onPress: () => acoes.trocarAba('historico'),
          children: [t('Sessões anteriores', { color: NOME })],
        }),
      ),
    )
    return saida
  }

  function abaBacklog(): unknown[] {
    const saida: unknown[] = []
    if (editavel) saida.push(campo('nova-ideia', 'Nova ideia…', acoes.adicionarIdeia))
    if (!c.backlog.length) {
      saida.push(Box({ marginTop: 1, children: [apagado('Nenhuma ideia guardada')] }))
      return saida
    }
    const podeUsar = editavel && !c.objetivo
    saida.push(
      cartao(
        ...c.backlog.map((item, i) =>
          linha(
            { columnGap: 1 },
            t('·', { color: BORDA }),
            Box({ flexGrow: 1, flexShrink: 1, children: [t(item, { wrap: 'wrap' })] }),
            ...(podeUsar
              ? [Button({ key: 'b-' + i, label: 'usar como objetivo', plain: true, dimColor: true, onPress: () => acoes.usarBacklog(i) })]
              : []),
          ),
        ),
      ),
    )
    return saida
  }

  function abaHistorico(): unknown[] {
    if (!c.historico.length) return [Box({ marginTop: 1, children: [apagado('Nenhuma sessão fechada ainda')] })]
    return [
      cartao(
        ...c.historico.map((h) =>
          linha(
            { columnGap: 2, justifyContent: 'space-between' },
            Box({ flexShrink: 1, children: [t(h.objetivo, { wrap: 'truncate-end' })] }),
            Box({ flexShrink: 0, children: [apagado(`${diaMes(h.data)} · ${h.feitas}/${h.total}`)] }),
          ),
        ),
      ),
    ]
  }
}
