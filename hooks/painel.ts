// O desenho do painel lateral. Só monta a árvore; quem muda o caderno são as ações.
import { MARCADOR } from './formato'
import { progresso } from './operacoes'
import type { Caderno } from './tipos'

export type VistaPainel = { caderno: Caderno; somenteLeitura: boolean; perguntarContinuar: boolean }

export type AcoesPainel = {
  definirObjetivo(texto: string): void
  usarBacklog(indice: number): void
  adicionarTarefa(texto: string): void
  alternarTarefa(numero: number): void
  adicionarIdeia(texto: string): void
  continuar(): void
  fecharAnterior(): void
}

type Elementos = { Box; Text; Button; Input }

const MAX_HISTORICO = 3

export function desenharPainel(ui: Elementos, v: VistaPainel, acoes: AcoesPainel) {
  const { Box, Text, Button, Input } = ui
  const { caderno: c, somenteLeitura } = v
  const editavel = !somenteLeitura
  const linha = (...children) => Box({ flexDirection: 'row', columnGap: 1, children })
  const titulo = (texto: string) => Text({ bold: true, children: [texto] })
  const espaco = () => Text({ children: [' '] })
  const filhos: unknown[] = []

  if (somenteLeitura) filhos.push(Text({ color: 'warning', children: ['🔒 Aberto em outra sessão — só leitura'] }), espaco())

  if (editavel && v.perguntarContinuar && c.objetivo) {
    filhos.push(
      Text({ children: [`Sessão anterior: "${c.objetivo.texto}"`] }),
      linha(
        Button({ key: 'continuar', label: 'Continuar', onPress: acoes.continuar }),
        Button({ key: 'fechar-anterior', label: 'Fechar e começar outro', onPress: acoes.fecharAnterior }),
      ),
      espaco(),
    )
  }

  // Cabeçalho: o objetivo, ou o campo para definir um
  if (c.objetivo) {
    const { feitas, total } = progresso(c)
    const branch = c.objetivo.branch ? ' · ' + c.objetivo.branch : ''
    filhos.push(titulo(`🎯 ${c.objetivo.texto} — ${feitas}/${total}${branch}`))
  } else if (editavel) {
    filhos.push(
      Input({
        key: 'objetivo',
        label: 'Objetivo',
        placeholder: 'Qual é o objetivo desta sessão?',
        value: '',
        submitLabel: 'definir',
        onSubmit: acoes.definirObjetivo,
      }),
    )
  } else {
    filhos.push(Text({ dimColor: true, children: ['Nenhum objetivo ativo'] }))
  }

  // Tarefas
  c.tarefas.forEach((t, i) => {
    const n = i + 1
    const marca = `[${MARCADOR[t.estado]}]`
    filhos.push(
      linha(
        editavel
          ? Button({ key: 't-' + n, label: marca, plain: true, onPress: () => acoes.alternarTarefa(n) })
          : Text({ children: [marca] }),
        Text({ dimColor: t.estado === 'feita', children: [`${n}. ${t.texto}`] }),
      ),
    )
  })
  if (editavel && c.objetivo) {
    filhos.push(Input({ key: 'nova-tarefa', label: 'Tarefa', value: '', submitLabel: 'adicionar', onSubmit: acoes.adicionarTarefa }))
  }

  // Backlog
  filhos.push(espaco(), titulo(`💡 Backlog (${c.backlog.length})`))
  c.backlog.forEach((item, i) => {
    const usar =
      editavel && !c.objetivo
        ? [Button({ key: 'b-' + i, label: 'usar como objetivo', plain: true, onPress: () => acoes.usarBacklog(i) })]
        : []
    filhos.push(linha(Text({ children: ['• ' + item] }), ...usar))
  })
  if (editavel) {
    filhos.push(Input({ key: 'nova-ideia', label: 'Ideia', value: '', submitLabel: 'guardar', onSubmit: acoes.adicionarIdeia }))
  }

  // Últimas sessões
  if (c.historico.length) {
    filhos.push(espaco(), titulo('Últimas sessões'))
    for (const h of c.historico.slice(0, MAX_HISTORICO)) {
      filhos.push(Text({ dimColor: true, children: [`${h.data} · ${h.objetivo} · ${h.feitas}/${h.total}`] }))
    }
  }

  return Box({ flexDirection: 'column', children: filhos })
}
