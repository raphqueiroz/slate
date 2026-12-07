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
  expect(registradas.sort()).toEqual(['backlog_add', 'end', 'goal', 'read', 'task_mark', 'tasks_add'])
})

test('objetivo registra e grava com branch e data', async ($, on) => {
  const { d } = await iniciar($, on)
  expect(await chamar($, 'goal', { text: 'checkout' })).toBe('Objetivo registrado: "checkout".')
  expect(ler(d, 'SLATE.md')).toContain('## Goal\ncheckout\n<!-- started: 2026-12-07 · branch: feat/checkout -->')
})

test('tarefas_adicionar e tarefa_marcar informam o progresso', async ($, on) => {
  const { d } = await iniciar($, on)
  await chamar($, 'goal', { text: 'checkout' })
  expect(await chamar($, 'tasks_add', { texts: ['a', 'b'] })).toBe('2 tarefa(s) adicionada(s). Progresso: 0/2.')
  expect(await chamar($, 'task_mark', { number: 1, state: 'done' })).toBe('Tarefa 1 → done. Progresso: 1/2.')
  expect(ler(d, 'SLATE.md')).toContain('- [x] a\n- [ ] b')
})

test('tarefa inexistente vira resultado de erro, sem lançar', async ($, on) => {
  await iniciar($, on)
  await chamar($, 'goal', { text: 'checkout' })
  await chamar($, 'tasks_add', { texts: ['a', 'b'] })
  expect(await chamar($, 'task_mark', { number: 9, state: 'done' })).toBe('Erro: Tarefa 9 não existe (há 2).')
})

test('ler devolve o caderno', async ($, on) => {
  await iniciar($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- x\n' } })
  expect(await chamar($, 'read')).toContain('## Backlog\n- x')
})

test('backlog_adicionar guarda', async ($, on) => {
  const { d } = await iniciar($, on)
  expect(await chamar($, 'backlog_add', { text: 'cor do header' })).toBe('Guardado no backlog: "cor do header".')
  expect(ler(d, 'SLATE.md')).toContain('## Backlog\n- cor do header')
})

test('fechar grava a sessão, o histórico e devolve pendentes', async ($, on) => {
  const { d } = await iniciar($, on)
  await chamar($, 'goal', { text: 'checkout' })
  await chamar($, 'tasks_add', { texts: ['a', 'b'] })
  await chamar($, 'task_mark', { number: 1, state: 'done' })
  expect(await chamar($, 'end', { summary: 'Fizemos a.', decisions: ['modal'] })).toBe(
    'Sessão fechada. Resumo em slate/sessions/2026-12-07-checkout.md. 1 tarefa(s) voltaram ao backlog.',
  )
  expect(ler(d, 'slate/sessions/2026-12-07-checkout.md')).toContain('## Decisions\n- modal')
  const md = ler(d, 'SLATE.md') as string
  expect(md).toContain('## Goal\n_(none)_')
  expect(md).toContain('## Backlog\n- b')
  expect(md).toContain('- 2026-12-07 · checkout · 1/2 · slate/sessions/2026-12-07-checkout.md')
})

test('fechar duas vezes no mesmo dia aponta o histórico para o arquivo -2', async ($, on) => {
  const { d } = await iniciar($, on, { arquivos: { 'slate/sessions/2026-12-07-checkout.md': 'antigo' } })
  await chamar($, 'goal', { text: 'checkout' })
  await chamar($, 'end', { summary: 'r' })
  expect(ler(d, 'SLATE.md')).toContain('· slate/sessions/2026-12-07-checkout-2.md')
})

test('sessão só leitura recusa alterações e não grava', async ($, on) => {
  const { d } = await iniciar($, on, { kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } } })
  expect(await chamar($, 'backlog_add', { text: 'x' })).toBe(
    'Erro: O caderno está aberto em outra sessão; aqui ele é só leitura.',
  )
  expect(ler(d, 'SLATE.md')).toBe(undefined)
})

test('ao fim da sessão a trava é solta e outra sessão pode escrever', async ($, on) => {
  const { kv } = await iniciar($, on)
  expect(kv.get('trava:/work')).toEqual({ sessao: 'eu', em: HOJE_MS })
  await $.session.end({ reason: 'clear' })
  expect(await chamar($, 'backlog_add', { text: 'x' })).toBe('Guardado no backlog: "x".')
  const livre = kv.get('trava:/work') as { sessao: string } | null
  expect(livre === null || livre?.sessao === 'eu').toBe(true)
})

test('sessão só leitura passa a escrever quando a dona solta a trava', async ($, on) => {
  const { d, kv } = await iniciar($, on, { kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } } })
  expect(await chamar($, 'backlog_add', { text: 'x' })).toBe(
    'Erro: O caderno está aberto em outra sessão; aqui ele é só leitura.',
  )
  kv.set('trava:/work', null)
  expect(await chamar($, 'backlog_add', { text: 'y' })).toBe('Guardado no backlog: "y".')
  expect(ler(d, 'SLATE.md')).toContain('- y')
  expect(kv.get('trava:/work')).toEqual({ sessao: 'eu', em: HOJE_MS })
})

test('outra sessão assumiu a trava: esta passa a só leitura', async ($, on) => {
  const { kv } = await iniciar($, on)
  kv.set('trava:/work', { sessao: 'outra', em: HOJE_MS })
  expect(await chamar($, 'backlog_add', { text: 'x' })).toBe(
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
  await chamar($, 'goal', { text: 'checkout' })
  await chamar($, 'tasks_add', { texts: ['a', 'b'], details: ['da'] })
  expect(ler(d, 'SLATE.md')).toContain('- [ ] a\n  > da\n- [ ] b\n')
})

test('backlog_adicionar aceita um detalhe', async ($, on) => {
  const { d } = await iniciar($, on)
  await chamar($, 'backlog_add', { text: 'cor', detail: 'coral' })
  expect(ler(d, 'SLATE.md')).toContain('## Backlog\n- cor\n  > coral')
})

test('as ferramentas dizem que o detalhe é opcional', () => {
  const props = (n: string) => FERRAMENTAS.find((f) => f.name === n)?.inputSchema.properties as Record<string, unknown>
  expect(props('tasks_add').details).toBeDefined()
  expect(props('backlog_add').detail).toBeDefined()
  expect(FERRAMENTAS.find((f) => f.name === 'tasks_add')?.inputSchema.required).toEqual(['texts'])
})

test('objetivo registrado no main sugere uma branch', async ($, on) => {
  await iniciar($, on, { branch: 'main' })
  expect(await chamar($, 'goal', { text: 'Checkout em 1 passo' })).toBe(
    'Objetivo registrado: "Checkout em 1 passo". Sugestão para o Raph: criar a branch feat/checkout-em-1-passo antes de começar (pergunte antes de criar).',
  )
})

test('objetivo registrado no master também sugere (numa branch de feature, não: ver o teste de registro)', async ($, on) => {
  await iniciar($, on, { branch: 'master' })
  expect(await chamar($, 'goal', { text: 'x' })).toContain('Sugestão para o Raph: criar a branch feat/x antes de começar (pergunte antes de criar).')
})

test('Slate: as ferramentas têm nomes, argumentos e descrições em inglês', () => {
  expect(FERRAMENTAS.map((f) => f.name)).toEqual(['read', 'goal', 'tasks_add', 'task_mark', 'backlog_add', 'end'])
  const marcar = FERRAMENTAS.find((f) => f.name === 'task_mark')?.inputSchema as { properties: { state: { enum: string[] } }; required: string[] }
  expect(marcar.properties.state.enum).toEqual(['pending', 'in_progress', 'done', 'blocked'])
  expect(marcar.required).toEqual(['number', 'state'])
  expect(FERRAMENTAS.find((f) => f.name === 'end')?.inputSchema.required).toEqual(['summary'])
  for (const f of FERRAMENTAS) {
    expect(/ção|ões|ê|á|Raph/.test(f.description)).toBe(false)
  }
})

test('Slate: task_mark recusa um estado desconhecido, listando os válidos', async ($, on) => {
  await iniciar($, on)
  await chamar($, 'goal', { text: 'x' })
  await chamar($, 'tasks_add', { texts: ['a'] })
  expect(await chamar($, 'task_mark', { number: 1, state: 'feita' })).toBe('Erro: Estado inválido: "feita". Use pending, in_progress, done, blocked.')
})
