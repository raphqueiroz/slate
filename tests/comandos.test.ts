import { expect, mock, test } from 'claude-code/testing'
import { textoFechar } from '../hooks/register'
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

test('Slate: registra os seis comandos em inglês; /slate, /idea, /note e /task rodam durante o turno', async ($, on) => {
  const { comandos } = await iniciar($, on)
  expect(Object.keys(comandos).sort()).toEqual(['end', 'goal', 'idea', 'note', 'slate', 'task'])
  for (const c of ['slate', 'idea', 'note', 'task']) expect(comandos[c].immediate).toBe(true)
  expect(comandos.goal.immediate).toBe(undefined)
  expect(comandos.idea.description).toBe('Saves an idea to the backlog without interrupting Claude')
  expect(comandos.note.argumentHint).toBe('<note>')
})

test('/idea guarda no backlog e avisa por toast, sem emoji', async ($, on) => {
  const { d, toasts } = await iniciar($, on)
  expect(await rodar($, 'idea', 'cor do header')).toEqual({})
  expect(ler(d, 'SLATE.md')).toContain('## Backlog\n- cor do header')
  expect(toasts).toEqual(['Saved to the backlog'])
})

test('/idea sem texto só explica, sem mudar nada', async ($, on) => {
  const { d, toasts } = await iniciar($, on)
  await rodar($, 'idea', '   ')
  expect(ler(d, 'SLATE.md')).toBe(undefined)
  expect(toasts).toEqual(['Write the text after the command, for example /idea header color'])
})

test('/note acrescenta uma linha às notas', async ($, on) => {
  const { d, toasts } = await iniciar($, on, { 'CADERNO.md': '## Notas\nprimeira\n' })
  await rodar($, 'note', 'segunda')
  expect(ler(d, 'SLATE.md')).toContain('## Notes\nprimeira\nsegunda')
  expect(toasts).toEqual(['Added to your notes'])
})

test('/note numa sessão só leitura não grava e explica', async ($, on) => {
  const d = disco(on, {})
  store(on, { 'trava:/work': { sessao: 'outra', em: HOJE_MS - 60 * 1000 } })
  sessao(on)
  git(on)
  mock.clock(on, { now: HOJE_MS })
  const toasts: string[] = []
  on('tool.register', () => ({ value: undefined }))
  on('command.register', () => ({ value: undefined }))
  on('ui.toast', ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', () => ({ cwd: '/work' }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  await rodar($, 'note', 'x')
  expect(ler(d, 'SLATE.md')).toBe(undefined)
  expect(toasts.length).toBe(1)
})

test('/task adiciona uma tarefa', async ($, on) => {
  const { d, toasts } = await iniciar($, on, COM_OBJETIVO)
  await rodar($, 'task', 'a')
  expect(ler(d, 'SLATE.md')).toContain('## Tasks\n- [ ] a')
  expect(toasts).toEqual(['Task added'])
})

test('/goal registra e responde em texto, sugerindo uma branch no main', async ($, on) => {
  const { d } = await iniciar($, on)
  expect(await rodar($, 'goal', 'checkout')).toEqual({ text: 'Goal set: "checkout".' })
  expect(ler(d, 'SLATE.md')).toContain('## Goal\ncheckout')
})

test('/goal com objetivo ativo avisa por toast', async ($, on) => {
  const { toasts } = await iniciar($, on, COM_OBJETIVO)
  expect(await rodar($, 'goal', 'outro')).toEqual({})
  expect(toasts[0]).toContain('/end')
})

test('/slate abre o painel com foco', async ($, on) => {
  const { abertos } = await iniciar($, on)
  abertos.length = 0
  expect(await rodar($, 'slate')).toEqual({})
  expect(abertos).toEqual([{ id: 'caderno', title: 'Caderno', columns: 40, backgroundColor: 'transparent', focus: true }])
})

test('/end pede ao Claude o resumo, em inglês', async ($, on) => {
  const { prompts, relogio } = await iniciar($, on, COM_OBJETIVO)
  expect(await rodar($, 'end')).toEqual({})
  expect(prompts).toEqual([])
  await relogio.settle()
  expect(prompts.some((p) => p.includes(textoFechar('en')))).toBe(true)
  expect(textoFechar('en')).toContain('__end')
  expect(textoFechar('en').startsWith('End the current session')).toBe(true)
})

test('ao começar a sessão, o painel pede 40 colunas e fundo transparente', async ($, on) => {
  const { abertos } = await iniciar($, on)
  expect(abertos[0]).toMatchObject({ id: 'caderno', columns: 40, backgroundColor: 'transparent' })
})

test('em português, os comandos mantêm os nomes em inglês e respondem em português', { options: { idioma: 'Português' } }, async ($, on) => {
  const { comandos, toasts } = await iniciar($, on)
  expect(comandos.idea.description).toBe('Guarda uma ideia no backlog, sem interromper o Claude')
  await rodar($, 'idea', 'x')
  expect(toasts).toEqual(['Guardado no backlog'])
  expect(await rodar($, 'goal', 'checkout')).toEqual({ text: 'Objetivo registrado: "checkout".' })
})
