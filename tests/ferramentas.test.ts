import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { expect, mock, test } from 'claude-code/testing'
import { FERRAMENTAS } from '../hooks/ferramentas'
import { disco, git, ler, sessao, store } from './apoio'

const HOJE_MS = new Date(2026, 11, 7, 10, 0).getTime()
const MIN = 60 * 1000

/** Prepara stubs e dispara session.start, como Claude Code faria. */
async function iniciar($: Engine, on: On, o: { arquivos?: Record<string, string>; kv?: Record<string, unknown>; branch?: string } = {}) {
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
  (await $.tool.call({ tool: 'mcp__slate__' + nome, ...args })).result as string

test('session.start registra as seis ferramentas', async ($, on) => {
  const { registradas } = await iniciar($, on)
  expect(registradas.sort()).toEqual(['backlog_add', 'backlog_delete', 'backlog_promote', 'end', 'goal', 'read', 'task_mark', 'tasks_add'])
})

test('objetivo registra e grava com branch e data', async ($, on) => {
  const { d } = await iniciar($, on)
  expect(await chamar($, 'goal', { text: 'checkout' })).toBe('Goal set: "checkout".')
  expect(ler(d, 'SLATE.md')).toContain('## Goal\ncheckout\n<!-- started: 2026-12-07 · branch: feat/checkout -->')
})

test('tarefas_adicionar e tarefa_marcar informam o progresso', async ($, on) => {
  const { d } = await iniciar($, on)
  await chamar($, 'goal', { text: 'checkout' })
  expect(await chamar($, 'tasks_add', { texts: ['a', 'b'] })).toBe('2 task(s) added. Progress: 0/2.')
  expect(await chamar($, 'task_mark', { number: 1, state: 'done' })).toBe('Task 1 → done. Progress: 1/2.')
  expect(ler(d, 'SLATE.md')).toContain('- [x] a\n- [ ] b')
})

test('tarefa inexistente vira resultado de erro, sem lançar', async ($, on) => {
  await iniciar($, on)
  await chamar($, 'goal', { text: 'checkout' })
  await chamar($, 'tasks_add', { texts: ['a', 'b'] })
  expect(await chamar($, 'task_mark', { number: 9, state: 'done' })).toBe('Error: Task 9 does not exist (there are 2).')
})

test('ler devolve o caderno', async ($, on) => {
  await iniciar($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- x\n' } })
  expect(await chamar($, 'read')).toContain('## Backlog\n- x')
})

test('backlog_adicionar guarda', async ($, on) => {
  const { d } = await iniciar($, on)
  expect(await chamar($, 'backlog_add', { text: 'cor do header' })).toBe('Saved to the backlog: "cor do header".')
  expect(ler(d, 'SLATE.md')).toContain('## Backlog\n- cor do header')
})

test('fechar grava a sessão, o histórico e devolve pendentes', async ($, on) => {
  const { d } = await iniciar($, on)
  await chamar($, 'goal', { text: 'checkout' })
  await chamar($, 'tasks_add', { texts: ['a', 'b'] })
  await chamar($, 'task_mark', { number: 1, state: 'done' })
  expect(await chamar($, 'end', { summary: 'Fizemos a.', decisions: ['modal'] })).toBe(
    'Session ended. Summary in slate/sessions/2026-12-07-checkout.md. 1 task(s) went back to the backlog.',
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
    'Goal set: "Checkout em 1 passo". Suggestion for the user: create the branch feat/checkout-em-1-passo before starting (ask before creating it).',
  )
})

test('objetivo registrado no master também sugere (numa branch de feature, não: ver o teste de registro)', async ($, on) => {
  await iniciar($, on, { branch: 'master' })
  expect(await chamar($, 'goal', { text: 'x' })).toContain('Suggestion for the user: create the branch feat/x before starting (ask before creating it).')
})

test('Slate: as ferramentas têm nomes, argumentos e descrições em inglês', () => {
  expect(FERRAMENTAS.map((f) => f.name)).toEqual(['read', 'goal', 'tasks_add', 'task_mark', 'backlog_add', 'backlog_promote', 'backlog_delete', 'end'])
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
  expect(await chamar($, 'task_mark', { number: 1, state: 'feita' })).toBe('Error: Invalid state: "feita". Use pending, in_progress, done, blocked.')
})

test('Slate: sem trava, duas sessões na mesma pasta gravam; cada gravação relê o arquivo', async ($, on) => {
  const { d } = await iniciar($, on, { kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } } })
  expect(await chamar($, 'backlog_add', { text: 'a' })).toBe('Saved to the backlog: "a".')
  // outra sessão escreveu no arquivo enquanto isso
  const chave = [...d.keys()].find((k) => k.endsWith('SLATE.md')) as string
  d.set(chave, (d.get(chave) as string).replace('- a', '- a\n- da outra sessão'))
  await chamar($, 'backlog_add', { text: 'b' })
  expect(ler(d, 'SLATE.md')).toContain('- a\n- da outra sessão\n- b')
})

test('backlog_promote leva a ideia (pela posição) para as tarefas, com o detalhe, e a tira do backlog', async ($, on) => {
  const { d } = await iniciar($, on, { arquivos: { 'SLATE.md': '## Goal\nx\n\n## Tasks\n- [ ] a\n\n## Backlog\n- cor\n- frete\n  > pelo CEP\n' } })
  expect(await chamar($, 'backlog_promote', { number: 2 })).toBe('Idea 2 became task 2: "frete". Progress: 0/2.')
  const md = ler(d, 'SLATE.md') as string
  expect(md).toContain('## Tasks\n- [ ] a\n- [ ] frete\n  > pelo CEP')
  expect(md).toContain('## Backlog\n- cor\n')
  expect(md).not.toContain('- frete\n  > pelo CEP\n\n## History')
})

test('backlog_promote sem objetivo ativo recusa', async ($, on) => {
  await iniciar($, on, { arquivos: { 'SLATE.md': '## Backlog\n- cor\n' } })
  expect(await chamar($, 'backlog_promote', { number: 1 })).toBe('Error: No active goal: set the goal before promoting an idea.')
})

test('backlog_delete apaga a ideia pela posição; posição inválida dá erro', async ($, on) => {
  const { d } = await iniciar($, on, { arquivos: { 'SLATE.md': '## Backlog\n- cor\n- frete\n' } })
  expect(await chamar($, 'backlog_delete', { number: 1 })).toBe('Idea 1 deleted: "cor".')
  expect(ler(d, 'SLATE.md')).toContain('## Backlog\n- frete\n')
  expect(await chamar($, 'backlog_delete', { number: 5 })).toBe('Error: Backlog item 5 does not exist.')
})
