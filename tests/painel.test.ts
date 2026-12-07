import { expect, mock, test } from 'claude-code/testing'
import { disco, git, ler, sessao, store } from './apoio'

const HOJE_MS = new Date(2026, 11, 7, 10, 0).getTime()
const MIN = 60 * 1000

const PANE = {
  plugin: 'caderno',
  component: 'Pane',
  requestId: 'caderno',
  surface: 'terminal',
  viewport: { columns: 150, rows: 40 },
  props: {
    title: 'Caderno',
    isFocused: true,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

async function abrir($, on, o: { arquivos?: Record<string, string>; kv?: Record<string, unknown> } = {}) {
  const d = disco(on, o.arquivos)
  store(on, o.kv)
  sessao(on)
  git(on, { branch: 'feat/x' })
  mock.clock(on, { now: HOJE_MS })
  on('tool.register', () => ({ value: undefined }))
  on('command.register', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', () => ({ cwd: '/work' }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  const ui = await $.ui.mount(PANE)
  return { d, ui }
}

test('sem objetivo: o campo define o objetivo e o cabeçalho aparece', async ($, on) => {
  const { d, ui } = await abrir($, on)
  await ui.input({ key: 'objetivo', text: 'checkout' })
  expect(await ui.find({ type: 'Text', text: /^🎯 checkout — 0\/0 · feat\/x/ })).toBeDefined()
  expect(ler(d, 'CADERNO.md')).toContain('## Objetivo\ncheckout')
  expect(await ui.find({ key: 'objetivo' })).toBe(undefined)
})

test('com objetivo: adicionar tarefa e marcar como feita', async ($, on) => {
  const { d, ui } = await abrir($, on)
  await ui.input({ key: 'objetivo', text: 'checkout' })
  await ui.input({ key: 'nova-tarefa', text: 'a' })
  expect(await ui.find({ type: 'Text', text: '1. a' })).toBeDefined()
  await ui.press({ key: 't-1' })
  expect(ler(d, 'CADERNO.md')).toContain('- [x] a')
  await ui.press({ key: 't-1' })
  expect(ler(d, 'CADERNO.md')).toContain('- [ ] a')
})

test('guardar uma ideia no backlog', async ($, on) => {
  const { d, ui } = await abrir($, on)
  await ui.input({ key: 'nova-ideia', text: 'cor' })
  expect(ler(d, 'CADERNO.md')).toContain('## Backlog\n- cor')
  expect(await ui.find({ type: 'Text', text: '💡 Backlog (1)' })).toBeDefined()
})

test('sem objetivo: um item do backlog vira o objetivo', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- a\n- b\n' } })
  await ui.press({ key: 'b-1' })
  const md = ler(d, 'CADERNO.md') as string
  expect(md).toContain('## Objetivo\nb')
  expect(md).toContain('## Backlog\n- a\n')
})

test('objetivo aberto de antes: continuar esconde a pergunta', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nantigo\n' } })
  expect(await ui.find({ type: 'Text', text: 'Sessão anterior: "antigo"' })).toBeDefined()
  await ui.press({ key: 'continuar' })
  expect(await ui.find({ key: 'continuar' })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: /^🎯 antigo/ })).toBeDefined()
})

test('objetivo aberto de antes: fechar grava a sessão e limpa o objetivo', async ($, on) => {
  const { d, ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nantigo\n<!-- inicio: 2026-12-05 -->\n\n## Tarefas\n- [ ] x\n' },
  })
  await ui.press({ key: 'fechar-anterior' })
  const md = ler(d, 'CADERNO.md') as string
  expect(md).toContain('## Objetivo\n_(nenhum)_')
  expect(md).toContain('## Backlog\n- x')
  expect(ler(d, 'caderno/sessoes/2026-12-07-antigo.md')).toContain('Fechada sem resumo (a sessão terminou sem /fechar).')
  expect(await ui.find({ key: 'objetivo' })).toBeDefined()
})

test('últimas sessões aparecem no fim', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Histórico\n- 2026-12-05 · onboarding · 5/8\n' } })
  expect(await ui.find({ type: 'Text', text: '2026-12-05 · onboarding · 5/8' })).toBeDefined()
})

test('só leitura: aviso e nenhum controle de alteração', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n\n## Backlog\n- b\n' },
    kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } },
  })
  expect(await ui.find({ type: 'Text', text: '🔒 Aberto em outra sessão — só leitura' })).toBeDefined()
  expect(await ui.find({ key: 'nova-ideia' })).toBe(undefined)
  expect(await ui.find({ key: 'nova-tarefa' })).toBe(undefined)
  expect(await ui.find({ key: 't-1' })).toBe(undefined)
  expect(await ui.find({ key: 'continuar' })).toBe(undefined)
})

test('o painel de outro mod passa adiante', async ($, on) => {
  await abrir($, on)
  const outro = await $.ui.mount({ ...PANE, plugin: 'outro', requestId: 'outro' })
  expect(await outro.keepsBeneath()).toBe(true)
})

test('a pergunta da sessão anterior some quando o objetivo muda por outro caminho', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nantigo\n' } })
  expect(await ui.find({ key: 'continuar' })).toBeDefined()
  await $.tool.call({ tool: 'mcp__caderno__fechar', resumo: 'r' })
  await $.tool.call({ tool: 'mcp__caderno__objetivo', texto: 'novo' })
  await ui.unmount()
  const ui2 = await $.ui.mount(PANE)
  expect(await ui2.find({ type: 'Text', text: /^🎯 novo/ })).toBeDefined()
  expect(await ui2.find({ key: 'continuar' })).toBe(undefined)
  expect(await ui2.find({ key: 'fechar-anterior' })).toBe(undefined)
})
