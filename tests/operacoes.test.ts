import { expect, test } from 'claude-code/testing'
import { CADERNO_VAZIO } from '../hooks/formato'
import {
  ErroCaderno,
  adicionarBacklog,
  adicionarTarefas,
  definirObjetivo,
  fecharSessao,
  marcarTarefa,
  progresso,
  slug,
  usarBacklogComoObjetivo,
} from '../hooks/operacoes'
import type { Caderno } from '../hooks/tipos'

const comObjetivo = (): Caderno => definirObjetivo(CADERNO_VAZIO, 'Checkout em 1 passo', '2026-12-05', 'feat/checkout')

function erroDe(f: () => unknown): Error | undefined {
  try {
    f()
  } catch (e) {
    return e as Error
  }
  return undefined
}

test('slug simples', () => {
  expect(slug('Checkout em 1 passo!')).toBe('checkout-em-1-passo')
})

test('slug não sai da pasta e tira acentos', () => {
  expect(slug('../../etc ✨ Ação')).toBe('etc-acao')
})

test('slug vazio vira sessao', () => {
  expect(slug('🎉')).toBe('sessao')
})

test('slug tem no máximo 40 caracteres e sem hífen na ponta', () => {
  const s = slug('a'.repeat(39) + ' bbbbbbb')
  expect(s.length <= 40).toBe(true)
  expect(s.endsWith('-')).toBe(false)
})

test('definirObjetivo registra texto, início e branch', () => {
  expect(comObjetivo().objetivo).toEqual({ texto: 'Checkout em 1 passo', inicio: '2026-12-05', branch: 'feat/checkout' })
})

test('definirObjetivo recusa um segundo objetivo', () => {
  const erro = erroDe(() => definirObjetivo(comObjetivo(), 'outro', '2026-12-07'))
  expect(erro instanceof ErroCaderno).toBe(true)
  expect(erro?.message).toBe('Já existe um objetivo ativo: "Checkout em 1 passo". Feche a sessão com /fechar antes.')
})

test('definirObjetivo recusa texto vazio', () => {
  expect(erroDe(() => definirObjetivo(CADERNO_VAZIO, '   ', '2026-12-07')) instanceof ErroCaderno).toBe(true)
})

test('adicionarTarefas apara e ignora vazios', () => {
  const c = adicionarTarefas(comObjetivo(), [' a ', '', 'b'])
  expect(c.tarefas).toEqual([
    { texto: 'a', estado: 'pendente' },
    { texto: 'b', estado: 'pendente' },
  ])
})

test('adicionarTarefas recusa lista só com vazios', () => {
  expect(erroDe(() => adicionarTarefas(comObjetivo(), ['  '])).message).toBe('Texto vazio.')
})

test('adicionarBacklog recusa texto vazio', () => {
  expect(erroDe(() => adicionarBacklog(CADERNO_VAZIO, ' '))?.message).toBe('Texto vazio.')
})

test('marcarTarefa muda o estado', () => {
  const c = marcarTarefa(adicionarTarefas(comObjetivo(), ['a', 'b']), 2, 'feita')
  expect(c.tarefas[1].estado).toBe('feita')
  expect(progresso(c)).toEqual({ feitas: 1, total: 2 })
})

test('marcarTarefa fora do intervalo', () => {
  const c = adicionarTarefas(comObjetivo(), ['a', 'b', 'c'])
  expect(erroDe(() => marcarTarefa(c, 9, 'feita'))?.message).toBe('Tarefa 9 não existe (há 3).')
  expect(erroDe(() => marcarTarefa(c, 0, 'feita')) instanceof ErroCaderno).toBe(true)
})

test('operações não alteram o caderno original', () => {
  const c = comObjetivo()
  adicionarTarefas(c, ['a'])
  adicionarBacklog(c, 'b')
  expect(c.tarefas).toEqual([])
  expect(c.backlog).toEqual([])
})

test('usarBacklogComoObjetivo tira o item do backlog', () => {
  const c = adicionarBacklog(adicionarBacklog(CADERNO_VAZIO, 'x'), 'y')
  const d = usarBacklogComoObjetivo(c, 0, '2026-12-07')
  expect(d.objetivo?.texto).toBe('x')
  expect(d.backlog).toEqual(['y'])
})

test('fecharSessao devolve pendentes ao backlog e registra histórico', () => {
  let c = adicionarBacklog(comObjetivo(), 'antigo')
  c = adicionarTarefas(c, ['feita', 'pendente', 'travada'])
  c = marcarTarefa(c, 1, 'feita')
  c = marcarTarefa(c, 3, 'bloqueada')
  const { caderno, sessao } = fecharSessao(c, { resumo: 'Fizemos o resumo.', decisoes: ['modal'], hoje: '2026-12-07' })
  expect(caderno.backlog).toEqual(['antigo', 'pendente', 'travada'])
  expect(caderno.historico[0]).toEqual({
    data: '2026-12-07',
    objetivo: 'Checkout em 1 passo',
    feitas: 1,
    total: 3,
    arquivo: 'caderno/sessoes/2026-12-07-checkout-em-1-passo.md',
  })
  expect(caderno.objetivo).toBe(null)
  expect(caderno.tarefas).toEqual([])
  expect(sessao.caminho).toBe('caderno/sessoes/2026-12-07-checkout-em-1-passo.md')
  expect(sessao.conteudo).toContain('# Checkout em 1 passo\n\n- Data: 2026-12-05 → 2026-12-07\n- Branch: feat/checkout\n- Tarefas: 1/3')
  expect(sessao.conteudo).toContain('## Resumo\nFizemos o resumo.')
  expect(sessao.conteudo).toContain('## Decisões\n- modal')
  expect(sessao.conteudo).toContain('## Tarefas\n- [x] feita\n- [ ] pendente\n- [!] travada')
})

test('fecharSessao põe a linha nova no topo do histórico e aceita sem decisões', () => {
  const primeira = fecharSessao(comObjetivo(), { resumo: 'r', decisoes: [], hoje: '2026-12-06' }).caderno
  const segunda = fecharSessao(definirObjetivo(primeira, 'Outro', '2026-12-07'), { resumo: 'r', decisoes: [], hoje: '2026-12-07' })
  expect(segunda.caderno.historico.map((h) => h.objetivo)).toEqual(['Outro', 'Checkout em 1 passo'])
  expect(segunda.sessao.conteudo).toContain('## Decisões\n_nenhuma_')
  expect(segunda.sessao.conteudo).toContain('- Branch: —')
})

test('fecharSessao sem objetivo recusa', () => {
  expect(erroDe(() => fecharSessao(CADERNO_VAZIO, { resumo: 'r', decisoes: [], hoje: '2026-12-07' })) instanceof ErroCaderno).toBe(true)
})

test('quebras de linha viram espaço: nada escrito cria seção nova', () => {
  const c = adicionarBacklog(CADERNO_VAZIO, 'x\n## Pirata\n- [x] y')
  expect(c.backlog).toEqual(['x ## Pirata - [x] y'])
  expect(adicionarTarefas(CADERNO_VAZIO, ['a\nb']).tarefas[0].texto).toBe('a b')
  expect(definirObjetivo(CADERNO_VAZIO, 'obj\nlinha', '2026-12-07').objetivo?.texto).toBe('obj linha')
})
