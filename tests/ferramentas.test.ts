import { expect, mock, test } from 'claude-code/testing'
import { FERRAMENTAS } from '../hooks/ferramentas'
import { disco, git, ler, sessao, store } from './apoio'

const HOJE_MS = new Date(2026, 11, 7, 10, 0).getTime()
const MIN = 60 * 1000

/** Prepara stubs e dispara session.start, como Claude Code faria. */
async function iniciar($, on, o: { arquivos?: Record<string, string>; kv?: Record<string, unknown>; branch?: string } = {}) {
  const d = disco(on, o.arquivos)
  const kv = store(on, o.kv)
  sessao(on)
  git(on, { branch: o.branch ?? 'feat/checkout' })
  const relogio = mock.clock(on, { now: HOJE_MS })
  const registradas: string[] = []
  on('tool.register', ($, e) => {
    registradas.push(e.name)
    return { value: undefined }
  })
  on('command.register', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', () => ({ cwd: '/work' }))
  on('session.end', () => ({ sessionId: 'eu' }))
  on('tool.call', () => ({ result: 'ok' }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  return { d, kv, registradas, relogio }
}

const chamar = async ($, nome: string, args: Record<string, unknown> = {}) =>
  (await $.tool.call({ tool: 'mcp__caderno__' + nome, ...args })).result as string

test('session.start registra as seis ferramentas', async ($, on) => {
  const { registradas } = await iniciar($, on)
  expect(registradas.sort()).toEqual(['backlog_adicionar', 'fechar', 'ler', 'objetivo', 'tarefa_marcar', 'tarefas_adicionar'])
})

test('objetivo registra e grava com branch e data', async ($, on) => {
  const { d } = await iniciar($, on)
  expect(await chamar($, 'objetivo', { texto: 'checkout' })).toBe('Objetivo registrado: "checkout".')
  expect(ler(d, 'CADERNO.md')).toContain('## Objetivo\ncheckout\n<!-- inicio: 2026-12-07 · branch: feat/checkout -->')
})

test('tarefas_adicionar e tarefa_marcar informam o progresso', async ($, on) => {
  const { d } = await iniciar($, on)
  await chamar($, 'objetivo', { texto: 'checkout' })
  expect(await chamar($, 'tarefas_adicionar', { textos: ['a', 'b'] })).toBe('2 tarefa(s) adicionada(s). Progresso: 0/2.')
  expect(await chamar($, 'tarefa_marcar', { numero: 1, estado: 'feita' })).toBe('Tarefa 1 → feita. Progresso: 1/2.')
  expect(ler(d, 'CADERNO.md')).toContain('- [x] a\n- [ ] b')
})

test('tarefa inexistente vira resultado de erro, sem lançar', async ($, on) => {
  await iniciar($, on)
  await chamar($, 'objetivo', { texto: 'checkout' })
  await chamar($, 'tarefas_adicionar', { textos: ['a', 'b'] })
  expect(await chamar($, 'tarefa_marcar', { numero: 9, estado: 'feita' })).toBe('Erro: Tarefa 9 não existe (há 2).')
})

test('ler devolve o caderno', async ($, on) => {
  await iniciar($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- x\n' } })
  expect(await chamar($, 'ler')).toContain('## Backlog\n- x')
})

test('backlog_adicionar guarda', async ($, on) => {
  const { d } = await iniciar($, on)
  expect(await chamar($, 'backlog_adicionar', { texto: 'cor do header' })).toBe('Guardado no backlog: "cor do header".')
  expect(ler(d, 'CADERNO.md')).toContain('## Backlog\n- cor do header')
})

test('fechar grava a sessão, o histórico e devolve pendentes', async ($, on) => {
  const { d } = await iniciar($, on)
  await chamar($, 'objetivo', { texto: 'checkout' })
  await chamar($, 'tarefas_adicionar', { textos: ['a', 'b'] })
  await chamar($, 'tarefa_marcar', { numero: 1, estado: 'feita' })
  expect(await chamar($, 'fechar', { resumo: 'Fizemos a.', decisoes: ['modal'] })).toBe(
    'Sessão fechada. Resumo em caderno/sessoes/2026-12-07-checkout.md. 1 tarefa(s) voltaram ao backlog.',
  )
  expect(ler(d, 'caderno/sessoes/2026-12-07-checkout.md')).toContain('## Decisões\n- modal')
  const md = ler(d, 'CADERNO.md') as string
  expect(md).toContain('## Objetivo\n_(nenhum)_')
  expect(md).toContain('## Backlog\n- b')
  expect(md).toContain('- 2026-12-07 · checkout · 1/2 · caderno/sessoes/2026-12-07-checkout.md')
})

test('fechar duas vezes no mesmo dia aponta o histórico para o arquivo -2', async ($, on) => {
  const { d } = await iniciar($, on, { arquivos: { 'caderno/sessoes/2026-12-07-checkout.md': 'antigo' } })
  await chamar($, 'objetivo', { texto: 'checkout' })
  await chamar($, 'fechar', { resumo: 'r' })
  expect(ler(d, 'CADERNO.md')).toContain('· caderno/sessoes/2026-12-07-checkout-2.md')
})

test('sessão só leitura recusa alterações e não grava', async ($, on) => {
  const { d } = await iniciar($, on, { kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } } })
  expect(await chamar($, 'backlog_adicionar', { texto: 'x' })).toBe(
    'Erro: O caderno está aberto em outra sessão; aqui ele é só leitura.',
  )
  expect(ler(d, 'CADERNO.md')).toBe(undefined)
})

test('ao fim da sessão a trava é solta e outra sessão pode escrever', async ($, on) => {
  const { kv } = await iniciar($, on)
  expect(kv.get('trava:/work')).toEqual({ sessao: 'eu', em: HOJE_MS })
  await $.session.end({ reason: 'clear' })
  expect(await chamar($, 'backlog_adicionar', { texto: 'x' })).toBe('Guardado no backlog: "x".')
  const livre = kv.get('trava:/work') as { sessao: string } | null
  expect(livre === null || livre?.sessao === 'eu').toBe(true)
})

test('sessão só leitura passa a escrever quando a dona solta a trava', async ($, on) => {
  const { d, kv } = await iniciar($, on, { kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } } })
  expect(await chamar($, 'backlog_adicionar', { texto: 'x' })).toBe(
    'Erro: O caderno está aberto em outra sessão; aqui ele é só leitura.',
  )
  kv.set('trava:/work', null)
  expect(await chamar($, 'backlog_adicionar', { texto: 'y' })).toBe('Guardado no backlog: "y".')
  expect(ler(d, 'CADERNO.md')).toContain('- y')
  expect(kv.get('trava:/work')).toEqual({ sessao: 'eu', em: HOJE_MS })
})

test('outra sessão assumiu a trava: esta passa a só leitura', async ($, on) => {
  const { kv } = await iniciar($, on)
  kv.set('trava:/work', { sessao: 'outra', em: HOJE_MS })
  expect(await chamar($, 'backlog_adicionar', { texto: 'x' })).toBe(
    'Erro: O caderno está aberto em outra sessão; aqui ele é só leitura.',
  )
})

test('qualquer ferramenta usada num turno longo renova a trava', async ($, on) => {
  const { kv, relogio } = await iniciar($, on)
  await relogio.advance(20 * MIN)
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' })).result).toBe('ok')
  expect(kv.get('trava:/work')).toEqual({ sessao: 'eu', em: HOJE_MS + 20 * MIN })
})

// --- Detalhes ---

test('tarefas_adicionar aceita detalhes, na mesma ordem dos textos', async ($, on) => {
  const { d } = await iniciar($, on)
  await chamar($, 'objetivo', { texto: 'checkout' })
  await chamar($, 'tarefas_adicionar', { textos: ['a', 'b'], detalhes: ['da'] })
  expect(ler(d, 'CADERNO.md')).toContain('- [ ] a\n  > da\n- [ ] b\n')
})

test('backlog_adicionar aceita um detalhe', async ($, on) => {
  const { d } = await iniciar($, on)
  await chamar($, 'backlog_adicionar', { texto: 'cor', detalhe: 'coral' })
  expect(ler(d, 'CADERNO.md')).toContain('## Backlog\n- cor\n  > coral')
})

test('as ferramentas dizem que o detalhe é opcional', () => {
  const props = (n: string) => FERRAMENTAS.find((f) => f.name === n)?.inputSchema.properties as Record<string, unknown>
  expect(props('tarefas_adicionar').detalhes).toBeDefined()
  expect(props('backlog_adicionar').detalhe).toBeDefined()
  expect(FERRAMENTAS.find((f) => f.name === 'tarefas_adicionar')?.inputSchema.required).toEqual(['textos'])
})

test('objetivo registrado no main sugere uma branch', async ($, on) => {
  await iniciar($, on, { branch: 'main' })
  expect(await chamar($, 'objetivo', { texto: 'Checkout em 1 passo' })).toBe(
    'Objetivo registrado: "Checkout em 1 passo". Sugestão para o Raph: criar a branch feat/checkout-em-1-passo antes de começar (pergunte antes de criar).',
  )
})

test('objetivo registrado no master também sugere (numa branch de feature, não: ver o teste de registro)', async ($, on) => {
  await iniciar($, on, { branch: 'master' })
  expect(await chamar($, 'objetivo', { texto: 'x' })).toContain('Sugestão para o Raph: criar a branch feat/x antes de começar (pergunte antes de criar).')
})
