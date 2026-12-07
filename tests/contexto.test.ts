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
  const t = montarContexto(c, { somenteLeitura: false })
  expect(t.split('\n')[0]).toBe('[Caderno do projeto]')
  expect(t).toContain(
    'Nenhum objetivo ativo. Antes de começar qualquer trabalho, pergunte ao Raph qual é o objetivo desta sessão (ele pode escolher um item do backlog) e registre com mcp__caderno__objetivo.',
  )
  expect(t).toContain('Backlog (2): • a • b')
  expect(t).toContain('Últimas sessões: • 2026-12-05 · onboarding · 5/8')
})

test('com objetivo: objetivo, tarefas numeradas, backlog contado e regras', () => {
  let c = definirObjetivo(CADERNO_VAZIO, 'checkout', '2026-12-07', 'feat/checkout')
  c = adicionarTarefas(c, ['a', 'b'])
  c = { ...c, tarefas: [{ texto: 'a', estado: 'feita' }, c.tarefas[1]], backlog: [{ texto: 'x' }] }
  const t = montarContexto(c, { somenteLeitura: false })
  expect(t).toContain('Objetivo da sessão: checkout (desde 2026-12-07, branch feat/checkout)')
  expect(t).toContain('Tarefas 1/2:\n1. [x] a\n2. [ ] b')
  expect(t).toContain('Backlog: 1 itens guardados (não executar sem o Raph pedir).')
  expect(t).toContain(
    'Regras: quando um plano for aprovado, registre cada passo com mcp__caderno__tarefas_adicionar; marque o andamento com mcp__caderno__tarefa_marcar; ideias fora do objetivo vão para o backlog com mcp__caderno__backlog_adicionar. O Raph fecha a sessão com /fechar.',
  )
})

test('listas longas são cortadas', () => {
  const textos = Array.from({ length: 20 }, (_, i) => 't' + (i + 1))
  const c = adicionarTarefas(definirObjetivo(CADERNO_VAZIO, 'x', '2026-12-07'), textos)
  const t = montarContexto(c, { somenteLeitura: false })
  expect(t).toContain('Tarefas 0/20:')
  expect(t).toContain('15. [ ] t15\n… e mais 5')
  expect(t).not.toContain('t16')
  const b = montarContexto(comBacklog(CADERNO_VAZIO, Array.from({ length: 12 }, (_, i) => 'b' + i)), { somenteLeitura: false })
  expect(b).toContain('• b9 … e mais 2')
})

test('só leitura avisa na primeira linha depois do título', () => {
  const t = montarContexto(CADERNO_VAZIO, { somenteLeitura: true })
  expect(t.split('\n')[1]).toBe('Atenção: o caderno está aberto em outra sessão; aqui ele é só leitura.')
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
  expect(r.context[1].startsWith('[Caderno do projeto]\nObjetivo da sessão: checkout')).toBe(true)
})

test('sem objetivo: aponta o resumo da última sessão', () => {
  const c: Caderno = {
    ...CADERNO_VAZIO,
    historico: [{ data: '2026-12-05', objetivo: 'onboarding', feitas: 5, total: 8, arquivo: 'caderno/sessoes/2026-12-05-onboarding.md' }],
  }
  expect(montarContexto(c, { somenteLeitura: false })).toContain(
    'Resumo e decisões da última sessão: caderno/sessoes/2026-12-05-onboarding.md (leia se o Raph quiser continuar dali).',
  )
})

// --- Idioma do que o Claude escreve ---

export const EM_INGLES = 'Write the goal, tasks, backlog ideas and session summaries in English.'

test('em inglês: pede ao Claude que escreva o caderno em inglês, na última linha', () => {
  const com = montarContexto(CADERNO_VAZIO, { somenteLeitura: false, idioma: 'en' })
  expect(com.split('\n').at(-1)).toBe(EM_INGLES)
  const c: Caderno = { ...CADERNO_VAZIO, objetivo: { texto: 'x', inicio: '' } }
  expect(montarContexto(c, { somenteLeitura: false, idioma: 'en' }).split('\n').at(-1)).toBe(EM_INGLES)
})

test('em português: não pede inglês', () => {
  expect(montarContexto(CADERNO_VAZIO, { somenteLeitura: false, idioma: 'pt' })).not.toContain('English')
})

async function mensagem($, on) {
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

test('com a opção Português, a mensagem não pede inglês', { options: { idioma: 'Português' } }, async ($, on) => {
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
  const t = montarContexto(c, { somenteLeitura: false })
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
  expect(montarContexto(c, { somenteLeitura: false })).toContain('1. [ ] a — um / dois\n')
})

test('as notas vão para o contexto numa linha só, cortadas se forem longas, com e sem objetivo', () => {
  const notas = 'um\ndois ' + 'x'.repeat(400)
  for (const objetivo of [null, { texto: 'o', inicio: '' }]) {
    const t = montarContexto({ ...CADERNO_VAZIO, objetivo, notas }, { somenteLeitura: false })
    const linha = t.split('\n').find((l) => l.startsWith('Notas do Raph'))
    expect(linha).toBeDefined()
    expect(linha).toContain('um / dois x')
    expect(linha?.endsWith('…')).toBe(true)
  }
  expect(montarContexto(CADERNO_VAZIO, { somenteLeitura: false })).not.toContain('Notas do Raph')
})

// --- Branch atual e foco ---

const NO_MAIN: Caderno = { ...CADERNO_VAZIO, objetivo: { texto: 'checkout', inicio: '2026-12-07', branch: 'main' } }
const FOCO = 'Foco: compare cada pedido do Raph com o objetivo. Fora dele: se for pequeno, faça e avise numa linha que estava fora do objetivo; se for maior, pare antes e ofereça guardar no backlog, incluir mesmo assim, ou fechar esta sessão e começar outra.'

test('com objetivo: branch atual, aviso de troca e regra de foco antes das regras', () => {
  const c: Caderno = { ...CADERNO_VAZIO, objetivo: { texto: 'checkout', inicio: '2026-12-07', branch: 'feat/a' } }
  const t = montarContexto(c, { somenteLeitura: false, branch: 'feat/x' }).split('\n')
  expect(t[1]).toBe('Objetivo da sessão: checkout (desde 2026-12-07, branch feat/a)')
  expect(t[2]).toBe('Branch atual: feat/x')
  expect(t[3]).toBe('Atenção: o objetivo começou na branch feat/a; agora estamos em feat/x.')
  const foco = t.indexOf(FOCO)
  expect(foco).toBeGreaterThan(3)
  expect(foco).toBe(t.findIndex((l) => l.startsWith('Regras:')) - 1)
})

test('objetivo no main: sugere criar a branch, com o nome, e não avisa troca', () => {
  const t = montarContexto(NO_MAIN, { somenteLeitura: false, branch: 'main' })
  expect(t).toContain('Branch atual: main')
  expect(t).toContain(
    'O objetivo está no main: sugira uma vez ao Raph criar uma branch para ele antes de alterar arquivos (por exemplo feat/checkout); se ele recusar, siga no main.',
  )
  expect(t).not.toContain('Atenção: o objetivo começou')
})

test('sem branch (fora do git ou HEAD destacado): nenhuma linha de branch, mas o foco fica', () => {
  const t = montarContexto(NO_MAIN, { somenteLeitura: false })
  expect(t).not.toContain('Branch atual')
  expect(t).not.toContain('Atenção: o objetivo começou')
  expect(t).not.toContain('O objetivo está no')
  expect(t).toContain(FOCO)
})

test('objetivo sem branch guardada: só a branch atual, sem aviso de troca', () => {
  const c: Caderno = { ...CADERNO_VAZIO, objetivo: { texto: 'checkout', inicio: '2026-12-07' } }
  const t = montarContexto(c, { somenteLeitura: false, branch: 'feat/x' })
  expect(t).toContain('Branch atual: feat/x')
  expect(t).not.toContain('Atenção: o objetivo começou')
})

test('sem objetivo: só a branch atual, sem foco', () => {
  const t = montarContexto(CADERNO_VAZIO, { somenteLeitura: false, branch: 'feat/x' }).split('\n')
  expect(t[1]).toBe('Branch atual: feat/x')
  expect(t.join('\n')).not.toContain('Foco:')
})

async function mensagem($, on, g: Parameters<typeof git>[1]) {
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
  expect(await mensagem($, on, { branch: 'feat/y' })).toContain('\nBranch atual: feat/y\n')
})

test('git ausente: a mensagem segue com o contexto, sem linha de branch', async ($, on) => {
  const t = await mensagem($, on, { ausente: true })
  expect(t.startsWith('[Caderno do projeto]\nObjetivo da sessão: checkout')).toBe(true)
  expect(t).not.toContain('Branch atual')
})

test('objetivo começado no main e agora na branch sugerida: sem aviso de troca', () => {
  const t = montarContexto(NO_MAIN, { somenteLeitura: false, branch: 'feat/checkout' })
  expect(t).toContain('Branch atual: feat/checkout')
  expect(t).not.toContain('Atenção: o objetivo começou')
})

test('só leitura no main: não sugere criar branch (a pasta é a mesma da outra sessão)', () => {
  const t = montarContexto(NO_MAIN, { somenteLeitura: true, branch: 'main' })
  expect(t).toContain('Branch atual: main')
  expect(t).not.toContain('O objetivo está no')
})
