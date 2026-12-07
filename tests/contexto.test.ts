import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { expect, mock, test } from 'claude-code/testing'
import { montarContexto } from '../hooks/contexto'
import { CADERNO_VAZIO } from '../hooks/formato'
import { adicionarBacklog, adicionarTarefas, definirObjetivo } from '../hooks/operacoes'
import type { Caderno } from '../hooks/tipos'
import { disco, git, sessao, store } from './apoio'

const comBacklog = (c: Caderno, itens: string[]) => itens.reduce((acc, item) => adicionarBacklog(acc, item), c)

test('sem objetivo: pede o objetivo e lista backlog e últimas sessões', () => {
  const c: Caderno = {
    ...comBacklog(CADERNO_VAZIO, ['a', 'b']),
    historico: [{ data: '2026-12-05', objetivo: 'onboarding', feitas: 5, total: 8 }],
  }
  const t = montarContexto(c, {})
  expect(t.split('\n')[0]).toBe('[Project slate]')
  expect(t).toContain(
    'No active goal. Before starting any work, ask the user what the goal of this session is (they can pick a backlog item) and set it with mcp__slate__goal.',
  )
  expect(t).toContain('Backlog (2): • a • b')
  expect(t).toContain('Recent sessions: • 2026-12-05 · onboarding · 5/8')
})

test('com objetivo: objetivo, tarefas numeradas, backlog contado e regras', () => {
  let c = definirObjetivo(CADERNO_VAZIO, 'checkout', '2026-12-07', 'feat/checkout')
  c = adicionarTarefas(c, ['a', 'b'])
  c = { ...c, tarefas: [{ texto: 'a', estado: 'feita' }, c.tarefas[1]], backlog: [{ texto: 'x' }] }
  const t = montarContexto(c, {})
  expect(t).toContain('Session goal: checkout (since 2026-12-07, branch feat/checkout)')
  expect(t).toContain('Tasks 1/2:\n1. [x] a\n2. [ ] b')
  expect(t).toContain('Backlog: 1 items saved (do not work on them unless the user asks).')
  expect(t).toContain(
    'Rules: when a plan is approved, add each step with mcp__slate__tasks_add; mark progress with mcp__slate__task_mark; ideas outside the goal go to the backlog with mcp__slate__backlog_add; a plan step that is already in the backlog becomes a task with mcp__slate__backlog_promote, and an idea that is no longer wanted goes away with mcp__slate__backlog_delete. The user ends the session with /end.',
  )
})

test('listas longas são cortadas', () => {
  const textos = Array.from({ length: 20 }, (_, i) => 't' + (i + 1))
  const c = adicionarTarefas(definirObjetivo(CADERNO_VAZIO, 'x', '2026-12-07'), textos)
  const t = montarContexto(c, {})
  expect(t).toContain('Tasks 0/20:')
  expect(t).toContain('15. [ ] t15\n… and 5 more')
  expect(t).not.toContain('t16')
  const b = montarContexto(comBacklog(CADERNO_VAZIO, Array.from({ length: 12 }, (_, i) => 'b' + i)), {})
  expect(b).toContain('• b9 … and 2 more')
})

test('cada mensagem leva o caderno no contexto, sem perder o que já havia', async ($, on) => {
  disco(on, { 'CADERNO.md': '## Objetivo\ncheckout\n' })
  store(on)
  sessao(on)
  git(on)
  mock.clock(on, { now: 1000 })
  on('tool.register', () => ({ value: undefined }))
  on('command.register', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', () => ({ cwd: '/work' }))
  on('prompt.submit', ($, e) => ({ text: e.text, context: e.context }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  const r = await $.prompt.submit({ text: 'oi', context: ['antes'] })
  expect(r.context[0]).toBe('antes')
  expect(r.context[1].startsWith('[Project slate]\nSession goal: checkout')).toBe(true)
})

test('sem objetivo: aponta o resumo da última sessão', () => {
  const c: Caderno = {
    ...CADERNO_VAZIO,
    historico: [{ data: '2026-12-05', objetivo: 'onboarding', feitas: 5, total: 8, arquivo: 'caderno/sessoes/2026-12-05-onboarding.md' }],
  }
  expect(montarContexto(c, {})).toContain(
    'Summary and decisions of the last session: caderno/sessoes/2026-12-05-onboarding.md (read it if the user wants to continue from there).',
  )
})

// --- Idioma do que o Claude escreve ---

export const EM_INGLES = 'Write the goal, tasks, backlog ideas and session summaries in English.'

test('em inglês: pede ao Claude que escreva o caderno em inglês, na última linha', () => {
  const com = montarContexto(CADERNO_VAZIO, { idioma: 'en' })
  expect(com.split('\n').at(-1)).toBe(EM_INGLES)
  const c: Caderno = { ...CADERNO_VAZIO, objetivo: { texto: 'x', inicio: '' } }
  expect(montarContexto(c, { idioma: 'en' }).split('\n').at(-1)).toBe(EM_INGLES)
})

test('em português: pede o Slate escrito em português, e não em inglês', () => {
  const t = montarContexto(CADERNO_VAZIO, { idioma: 'pt' })
  expect(t).not.toContain('English')
  expect(t.split('\n').at(-1)).toBe('Write the goal, tasks, backlog ideas and session summaries in Portuguese.')
})

test('o que o Claude lê vem em inglês e não cita o Raph', () => {
  let c = definirObjetivo(CADERNO_VAZIO, 'checkout', '2026-12-07', 'main')
  c = { ...adicionarTarefas(c, ['a']), backlog: [{ texto: 'x' }], notas: 'n' }
  for (const t of [montarContexto(c, { branch: 'main' }), montarContexto({ ...CADERNO_VAZIO, backlog: [{ texto: 'x' }], historico: [{ data: '2026-12-05', objetivo: 'o', feitas: 1, total: 1, arquivo: 'a.md' }] }, {})]) {
    expect(/Raph|ção|ões|não|sessão/.test(t)).toBe(false)
  }
})

async function mensagem($: Engine, on: On) {
  disco(on, { 'CADERNO.md': '## Objetivo\ncheckout\n' })
  store(on)
  sessao(on)
  git(on)
  mock.clock(on, { now: 1000 })
  on('tool.register', () => ({ value: undefined }))
  on('command.register', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', () => ({ cwd: '/work' }))
  on('prompt.submit', ($, e) => ({ text: e.text, context: e.context }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  const r = await $.prompt.submit({ text: 'oi' })
  return r.context.join('\n')
}

test('por padrão, cada mensagem pede o caderno em inglês', async ($, on) => {
  expect(await mensagem($, on)).toContain(EM_INGLES)
})

test('com a opção Português, a mensagem não pede inglês', { options: { language: 'Português' } }, async ($, on) => {
  expect(await mensagem($, on)).not.toContain('English')
})

// --- Detalhes ---

test('o detalhe de cada tarefa aparece depois de um travessão, cortado se for longo', () => {
  const longo = 'x'.repeat(100)
  const c: Caderno = {
    ...CADERNO_VAZIO,
    objetivo: { texto: 'o', inicio: '' },
    tarefas: [
      { texto: 'a', estado: 'pendente', detalhe: 'curto' },
      { texto: 'b', estado: 'pendente', detalhe: longo },
      { texto: 'c', estado: 'pendente' },
    ],
  }
  const t = montarContexto(c, {})
  expect(t).toContain('1. [ ] a — curto\n')
  expect(t).toContain('2. [ ] b — ' + 'x'.repeat(79) + '…\n')
  expect(t).toContain('3. [ ] c\n')
})

test('um detalhe de várias linhas aparece numa linha só no contexto', () => {
  const c: Caderno = {
    ...CADERNO_VAZIO,
    objetivo: { texto: 'o', inicio: '' },
    tarefas: [{ texto: 'a', estado: 'pendente', detalhe: 'um\ndois' }],
  }
  expect(montarContexto(c, {})).toContain('1. [ ] a — um / dois\n')
})

test('as notas vão para o contexto numa linha só, cortadas se forem longas, com e sem objetivo', () => {
  const notas = 'um\ndois ' + 'x'.repeat(400)
  for (const objetivo of [null, { texto: 'o', inicio: '' }]) {
    const t = montarContexto({ ...CADERNO_VAZIO, objetivo, notas }, {})
    const linha = t.split('\n').find((l) => l.startsWith('User notes'))
    expect(linha).toBeDefined()
    expect(linha).toContain('um / dois x')
    expect(linha?.endsWith('…')).toBe(true)
  }
  expect(montarContexto(CADERNO_VAZIO, {})).not.toContain('User notes')
})

// --- Branch atual e foco ---

const NO_MAIN: Caderno = { ...CADERNO_VAZIO, objetivo: { texto: 'checkout', inicio: '2026-12-07', branch: 'main' } }
const FOCO = 'Focus: compare each request from the user with the goal. Outside it: if it is small, do it and say in one line that it was outside the goal; if it is bigger, stop first and offer to save it to the backlog, include it anyway, or end this session and start another.'

test('com objetivo: branch atual, aviso de troca e regra de foco antes das regras', () => {
  const c: Caderno = { ...CADERNO_VAZIO, objetivo: { texto: 'checkout', inicio: '2026-12-07', branch: 'feat/a' } }
  const t = montarContexto(c, { branch: 'feat/x' }).split('\n')
  expect(t[1]).toBe('Session goal: checkout (since 2026-12-07, branch feat/a)')
  expect(t[2]).toBe('Current branch: feat/x')
  expect(t[3]).toBe('Warning: the goal started on branch feat/a; we are now on feat/x.')
  const foco = t.indexOf(FOCO)
  expect(foco).toBeGreaterThan(3)
  expect(foco).toBe(t.findIndex((l) => l.startsWith('Rules:')) - 1)
})

test('objetivo no main: sugere criar a branch, com o nome, e não avisa troca', () => {
  const t = montarContexto(NO_MAIN, { branch: 'main' })
  expect(t).toContain('Current branch: main')
  expect(t).toContain(
    'The goal is on main: suggest once that the user create a branch for it before changing files (for example feat/checkout); if they decline, stay on main.',
  )
  expect(t).not.toContain('Atenção: o objetivo começou')
})

test('sem branch (fora do git ou HEAD destacado): nenhuma linha de branch, mas o foco fica', () => {
  const t = montarContexto(NO_MAIN, {})
  expect(t).not.toContain('Branch atual')
  expect(t).not.toContain('Atenção: o objetivo começou')
  expect(t).not.toContain('O objetivo está no')
  expect(t).toContain(FOCO)
})

test('objetivo sem branch guardada: só a branch atual, sem aviso de troca', () => {
  const c: Caderno = { ...CADERNO_VAZIO, objetivo: { texto: 'checkout', inicio: '2026-12-07' } }
  const t = montarContexto(c, { branch: 'feat/x' })
  expect(t).toContain('Current branch: feat/x')
  expect(t).not.toContain('Atenção: o objetivo começou')
})

test('sem objetivo: só a branch atual, sem foco', () => {
  const t = montarContexto(CADERNO_VAZIO, { branch: 'feat/x' }).split('\n')
  expect(t[1]).toBe('Current branch: feat/x')
  expect(t.join('\n')).not.toContain('Foco:')
})

async function mensagem($: Engine, on: On, g: Parameters<typeof git>[1]) {
  disco(on, { 'CADERNO.md': '## Objetivo\ncheckout\n' })
  store(on)
  sessao(on)
  git(on, g)
  mock.clock(on, { now: 1000 })
  on('tool.register', () => ({ value: undefined }))
  on('command.register', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', () => ({ cwd: '/work' }))
  on('prompt.submit', ($, e) => ({ text: e.text, context: e.context }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  return (await $.prompt.submit({ text: 'oi' })).context.at(-1) as string
}

test('cada mensagem lê a branch atual do git', async ($, on) => {
  expect(await mensagem($, on, { branch: 'feat/y' })).toContain('\nCurrent branch: feat/y\n')
})

test('git ausente: a mensagem segue com o contexto, sem linha de branch', async ($, on) => {
  const t = await mensagem($, on, { ausente: true })
  expect(t.startsWith('[Project slate]\nSession goal: checkout')).toBe(true)
  expect(t).not.toContain('Branch atual')
})

test('objetivo começado no main e agora na branch sugerida: sem aviso de troca', () => {
  const t = montarContexto(NO_MAIN, { branch: 'feat/checkout' })
  expect(t).toContain('Current branch: feat/checkout')
  expect(t).not.toContain('Atenção: o objetivo começou')
})


test('com objetivo, uma regra pede que a lista de tarefas acompanhe o trabalho de verdade', () => {
  const c = adicionarTarefas(definirObjetivo(CADERNO_VAZIO, 'x', '2026-12-07'), ['a'])
  const linhas = montarContexto(c, {}).split('\n')
  const status = linhas.findIndex((l) => l.startsWith('Status:'))
  expect(status).toBe(linhas.findIndex((l) => l.startsWith('Rules:')) + 1)
  expect(linhas[status]).toBe(
    'Status: keep the task list in step with the work. Mark a task in_progress right before you (or a subagent) start it, and done as soon as it is finished; when it stops or waits for the user, set it back to pending, or blocked if it is stuck. Several tasks can be in progress at once only when they really run in parallel.',
  )
  expect(montarContexto(CADERNO_VAZIO, {})).not.toContain('Status:')
})

test('no contexto, as linhas em branco de um detalhe não viram separadores vazios', () => {
  const c: Caderno = { ...CADERNO_VAZIO, objetivo: { texto: 'o', inicio: '' }, tarefas: [{ texto: 'a', estado: 'pendente', detalhe: 'um\n\ndois' }] }
  expect(montarContexto(c, {})).toContain('1. [ ] a — um / dois')
})
