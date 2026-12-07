import { expect, test } from 'claude-code/testing'
import { assumirTrava, carregar, migrar, gravarSessao, hojeLocal, lerBranch, liberarTrava, renovarTrava, salvar } from '../hooks/armazenamento'
import { CADERNO_VAZIO } from '../hooks/formato'
import { definirObjetivo } from '../hooks/operacoes'
import { ioFalso, ler } from './apoio'

const C = definirObjetivo(CADERNO_VAZIO, 'checkout', '2026-12-07')
const MIN = 60 * 1000

test('hojeLocal usa a data local', () => {
  expect(hojeLocal(new Date(2026, 11, 7, 23, 30).getTime())).toBe('2026-12-07')
})

test('carregar sem arquivo dá o caderno vazio', async () => {
  expect(await carregar(ioFalso().io)).toEqual(CADERNO_VAZIO)
})

test('salvar grava o caderno e acrescenta ao .gitignore sem duplicar', async () => {
  const { io, arquivos } = ioFalso({ arquivos: { '.gitignore': 'node_modules\n' } })
  await salvar(io, C, { versionar: false })
  await salvar(io, C, { versionar: false })
  expect(ler(arquivos, 'SLATE.md')).toContain('## Goal\ncheckout')
  expect(ler(arquivos, '.gitignore')).toBe('node_modules\n/SLATE.md\n/slate/\n')
  expect(await carregar(io)).toEqual(C)
})

test('salvar cria o .gitignore quando não existe', async () => {
  const { io, arquivos } = ioFalso()
  await salvar(io, C, { versionar: false })
  expect(ler(arquivos, '.gitignore')).toBe('/SLATE.md\n/slate/\n')
})

test('salvar completa um .gitignore sem quebra de linha no fim', async () => {
  const { io, arquivos } = ioFalso({ arquivos: { '.gitignore': 'dist\n/CADERNO.md' } })
  await salvar(io, C, { versionar: false })
  expect(ler(arquivos, '.gitignore')).toBe('dist\n/CADERNO.md\n/SLATE.md\n/slate/\n')
})

test('salvar com versionar não mexe no .gitignore', async () => {
  const { io, arquivos } = ioFalso()
  await salvar(io, C, { versionar: true })
  expect(ler(arquivos, '.gitignore')).toBe(undefined)
  expect(ler(arquivos, 'SLATE.md')).toContain('checkout')
})

test('salvar sem git instalado grava e não falha', async () => {
  const { io, arquivos } = ioFalso({ git: { ausente: true } })
  await salvar(io, C, { versionar: false })
  expect(ler(arquivos, 'SLATE.md')).toContain('checkout')
  expect(ler(arquivos, '.gitignore')).toBe(undefined)
})

test('salvar fora de um repositório não cria .gitignore', async () => {
  const { io, arquivos } = ioFalso({ git: { repo: false } })
  await salvar(io, C, { versionar: false })
  expect(ler(arquivos, '.gitignore')).toBe(undefined)
})

test('gravarSessao não sobrescreve: usa -2', async () => {
  const { io, arquivos } = ioFalso({ arquivos: { 'caderno/sessoes/2026-12-07-x.md': 'antigo' } })
  const caminho = await gravarSessao(io, { caminho: 'caderno/sessoes/2026-12-07-x.md', conteudo: 'novo' })
  expect(caminho).toBe('caderno/sessoes/2026-12-07-x-2.md')
  expect(ler(arquivos, 'caderno/sessoes/2026-12-07-x-2.md')).toBe('novo')
  expect(ler(arquivos, 'caderno/sessoes/2026-12-07-x.md')).toBe('antigo')
})

test('lerBranch', async () => {
  expect(await lerBranch(ioFalso({ git: { branch: 'feat/x' } }).io)).toBe('feat/x')
})

test('lerBranch sem git ou sem branch dá undefined', async () => {
  expect(await lerBranch(ioFalso({ git: { ausente: true } }).io)).toBe(undefined)
  expect(await lerBranch(ioFalso().io)).toBe(undefined)
})

test('trava livre: a sessão assume', async () => {
  const { io, kv } = ioFalso()
  expect(await assumirTrava(io, 1000)).toEqual({ somenteLeitura: false })
  expect(kv.get('trava:/work')).toEqual({ sessao: 'eu', em: 1000 })
})

test('trava recente de outra sessão: só leitura e não grava', async () => {
  const agora = 100 * MIN
  const { io, kv } = ioFalso({ store: { 'trava:/work': { sessao: 'outra', em: agora - 5 * MIN } } })
  expect(await assumirTrava(io, agora)).toEqual({ somenteLeitura: true })
  await renovarTrava(io, agora + MIN)
  expect(kv.get('trava:/work')).toEqual({ sessao: 'outra', em: agora - 5 * MIN })
})

test('trava velha de outra sessão: a sessão assume e renova', async () => {
  const agora = 100 * MIN
  const { io, kv } = ioFalso({ store: { 'trava:/work': { sessao: 'outra', em: agora - 31 * MIN } } })
  expect(await assumirTrava(io, agora)).toEqual({ somenteLeitura: false })
  expect(kv.get('trava:/work')).toEqual({ sessao: 'eu', em: agora })
  await renovarTrava(io, agora + MIN)
  expect(kv.get('trava:/work')).toEqual({ sessao: 'eu', em: agora + MIN })
})

test('liberarTrava solta só a trava desta sessão', async () => {
  const minha = ioFalso({ store: { 'trava:/work': { sessao: 'eu', em: 1 } } })
  await liberarTrava(minha.io)
  expect(await assumirTrava(ioFalso({ store: { 'trava:/work': minha.kv.get('trava:/work') } }).io, 2)).toEqual({ somenteLeitura: false })
  const alheia = ioFalso({ store: { 'trava:/work': { sessao: 'outra', em: 1 } } })
  await liberarTrava(alheia.io)
  expect(alheia.kv.get('trava:/work')).toEqual({ sessao: 'outra', em: 1 })
})

test('.gitignore só ignora o caderno da pasta do projeto, mesmo numa subpasta do repositório', async () => {
  const { io, arquivos } = ioFalso({ cwd: '/repo/app', git: { raiz: '/repo' } })
  await salvar(io, C, { versionar: false })
  expect(ler(arquivos, '/repo/.gitignore')).toBe('/app/SLATE.md\n/app/slate/\n')
})

// --- Slate: SLATE.md, e a migração do CADERNO.md sem mexer nele ---

const ANTIGO = '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n'

test('Slate: salvar grava SLATE.md e ignora SLATE.md e slate/ no git', async () => {
  const { io, arquivos } = ioFalso()
  await salvar(io, C, { versionar: false })
  expect(ler(arquivos, 'SLATE.md')).toContain('## Goal\ncheckout')
  expect(ler(arquivos, '.gitignore')).toBe('/SLATE.md\n/slate/\n')
})

test('Slate: sem SLATE.md, carregar lê o CADERNO.md antigo', async () => {
  const { io } = ioFalso({ arquivos: { 'CADERNO.md': ANTIGO } })
  const c = await carregar(io)
  expect(c.objetivo?.texto).toBe('x')
  expect(c.tarefas).toEqual([{ texto: 'a', estado: 'pendente' }])
})

test('Slate: migrar escreve SLATE.md a partir do CADERNO.md e não toca no antigo', async () => {
  const { io, arquivos } = ioFalso({ arquivos: { 'CADERNO.md': ANTIGO } })
  expect(await migrar(io)).toBe(true)
  expect(ler(arquivos, 'SLATE.md')).toContain('## Tasks\n- [ ] a')
  expect(ler(arquivos, 'CADERNO.md')).toBe(ANTIGO)
  // uma segunda vez não faz nada
  expect(await migrar(io)).toBe(false)
})

test('Slate: com SLATE.md, o CADERNO.md antigo é ignorado', async () => {
  const { io } = ioFalso({ arquivos: { 'CADERNO.md': ANTIGO, 'SLATE.md': '## Goal\nnovo\n' } })
  expect((await carregar(io)).objetivo?.texto).toBe('novo')
  expect(await migrar(io)).toBe(false)
})
