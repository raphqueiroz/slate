import { expect, test } from 'claude-code/testing'
import { CADERNO_VAZIO, escreverCaderno, lerCaderno } from '../hooks/formato'
import type { Caderno } from '../hooks/tipos'

const CHEIO: Caderno = {
  objetivo: { texto: 'checkout em 1 passo', inicio: '2026-12-07', branch: 'feat/checkout' },
  tarefas: [
    { texto: 'tela de resumo', estado: 'feita' },
    { texto: 'validar cupom', estado: 'andamento' },
    { texto: 'mostrar frete', estado: 'pendente' },
    { texto: 'integrar frete', estado: 'bloqueada' },
  ],
  backlog: ['cor do header', 'frete grátis > R$100?'],
  historico: [
    { data: '2026-12-05', objetivo: 'onboarding', feitas: 5, total: 8, arquivo: 'caderno/sessoes/2026-12-05-onboarding.md' },
  ],
  extras: '',
}

test('ida e volta preserva o caderno', () => {
  expect(lerCaderno(escreverCaderno(CHEIO))).toEqual(CHEIO)
})

test('escreve o formato fixo', () => {
  const md = escreverCaderno(CHEIO)
  expect(md).toContain('## Objetivo\ncheckout em 1 passo\n<!-- inicio: 2026-12-07 · branch: feat/checkout -->')
  expect(md).toContain('## Tarefas\n- [x] tela de resumo\n- [~] validar cupom\n- [ ] mostrar frete\n- [!] integrar frete')
  expect(md).toContain('## Histórico\n- 2026-12-05 · onboarding · 5/8 · caderno/sessoes/2026-12-05-onboarding.md')
})

test('caderno vazio', () => {
  expect(escreverCaderno(CADERNO_VAZIO)).toContain('## Objetivo\n_(nenhum)_')
  expect(lerCaderno('')).toEqual(CADERNO_VAZIO)
  expect(lerCaderno(escreverCaderno(CADERNO_VAZIO))).toEqual(CADERNO_VAZIO)
})

test('aceita edição à mão e preserva seções desconhecidas', () => {
  const md = '# Caderno\n\n## Tarefas\n\n* [X] a\n\n\n## Notas minhas\nlembrar X\n\n## Backlog\n- b\n'
  const c = lerCaderno(md)
  expect(c.tarefas).toEqual([{ texto: 'a', estado: 'feita' }])
  expect(c.backlog).toEqual(['b'])
  expect(c.extras).toContain('## Notas minhas\nlembrar X')
  const reescrito = escreverCaderno(c)
  expect(reescrito.trimEnd().endsWith('## Notas minhas\nlembrar X')).toBe(true)
})

test('estados', () => {
  const c = lerCaderno('## Tarefas\n- [ ] a\n- [~] b\n- [x] c\n- [!] d\n')
  expect(c.tarefas.map((t) => t.estado)).toEqual(['pendente', 'andamento', 'feita', 'bloqueada'])
})

test('objetivo sem comentário', () => {
  const c = lerCaderno('## Objetivo\nlançar v2\n')
  expect(c.objetivo).toEqual({ texto: 'lançar v2', inicio: '' })
})
