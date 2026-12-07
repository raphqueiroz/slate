import { expect, mock, test } from 'claude-code/testing'
import { TEXTO_FECHAR } from '../hooks/register'
import { disco, git, ler, sessao, store } from './apoio'

const HOJE_MS = new Date(2026, 11, 7, 10, 0).getTime()

async function iniciar($, on, arquivos: Record<string, string> = {}) {
  const d = disco(on, arquivos)
  store(on)
  sessao(on)
  git(on)
  const relogio = mock.clock(on, { now: HOJE_MS })
  const comandos: Record<string, any> = {}
  const toasts: string[] = []
  const prompts: string[] = []
  const abertos: any[] = []
  on('tool.register', () => ({ value: undefined }))
  on('command.register', ($, e) => {
    comandos[e.name] = e
    return { value: undefined }
  })
  on('ui.toast', ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.open', ($, e) => {
    abertos.push(e)
    return { value: { isPlaced: true } }
  })
  on('prompt.submit', ($, e) => {
    prompts.push(e.text)
    return { text: e.text }
  })
  on('session.start', () => ({ cwd: '/work' }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  return { d, comandos, toasts, prompts, abertos, relogio }
}

const rodar = ($, command: string, args = '') => $.command.run({ command, args })
const COM_OBJETIVO = { 'CADERNO.md': '## Objetivo\ncheckout\n' }

test('registra os cinco comandos; /caderno, /nota e /tarefa rodam durante o turno', async ($, on) => {
  const { comandos } = await iniciar($, on)
  expect(Object.keys(comandos).sort()).toEqual(['caderno', 'fechar', 'nota', 'objetivo', 'tarefa'])
  expect(comandos.nota.immediate).toBe(true)
  expect(comandos.tarefa.immediate).toBe(true)
  expect(comandos.caderno.immediate).toBe(true)
  expect(comandos.objetivo.immediate).toBe(undefined)
})

test('/nota guarda no backlog e avisa por toast', async ($, on) => {
  const { d, toasts } = await iniciar($, on)
  expect(await rodar($, 'nota', 'cor do header')).toEqual({})
  expect(ler(d, 'CADERNO.md')).toContain('## Backlog\n- cor do header')
  expect(toasts).toEqual(['💡 Guardado no backlog'])
})

test('/nota sem texto só explica, sem mudar nada', async ($, on) => {
  const { d, toasts } = await iniciar($, on)
  await rodar($, 'nota', '   ')
  expect(ler(d, 'CADERNO.md')).toBe(undefined)
  expect(toasts).toEqual(['Escreva o texto depois do comando, por exemplo /nota cor do header'])
})

test('/tarefa adiciona uma tarefa', async ($, on) => {
  const { d, toasts } = await iniciar($, on, COM_OBJETIVO)
  await rodar($, 'tarefa', 'a')
  expect(ler(d, 'CADERNO.md')).toContain('## Tarefas\n- [ ] a')
  expect(toasts).toEqual(['✚ Tarefa adicionada'])
})

test('/objetivo registra e responde em texto', async ($, on) => {
  const { d } = await iniciar($, on)
  expect(await rodar($, 'objetivo', 'checkout')).toEqual({ text: 'Objetivo registrado: "checkout".' })
  expect(ler(d, 'CADERNO.md')).toContain('## Objetivo\ncheckout')
})

test('/objetivo com objetivo ativo avisa por toast', async ($, on) => {
  const { toasts } = await iniciar($, on, COM_OBJETIVO)
  expect(await rodar($, 'objetivo', 'outro')).toEqual({})
  expect(toasts).toEqual(['Já existe um objetivo ativo: "checkout". Feche a sessão com /fechar antes.'])
})

test('/caderno abre o painel com foco', async ($, on) => {
  const { abertos } = await iniciar($, on)
  abertos.length = 0
  expect(await rodar($, 'caderno')).toEqual({})
  expect(abertos).toEqual([{ id: 'caderno', title: 'Caderno', columns: 40, backgroundColor: 'transparent', focus: true }])
})

test('/fechar pede ao Claude o resumo', async ($, on) => {
  const { prompts, relogio } = await iniciar($, on, COM_OBJETIVO)
  expect(await rodar($, 'fechar')).toEqual({})
  expect(prompts).toEqual([])
  await relogio.settle()
  expect(prompts.some((p) => p.includes(TEXTO_FECHAR))).toBe(true)
})

test('ao começar a sessão, o painel pede 40 colunas e fundo transparente', async ($, on) => {
  const { abertos } = await iniciar($, on)
  expect(abertos[0]).toMatchObject({ id: 'caderno', columns: 40, backgroundColor: 'transparent' })
})
