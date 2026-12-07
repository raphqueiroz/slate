import { expect, test } from 'claude-code/testing'
import { CADERNO_VAZIO } from '../hooks/formato'
import {
  ErroCaderno,
  adicionarBacklog,
  adicionarTarefas,
  apagarIdeia,
  apagarTarefa,
  ehBranchPrincipal,
  promoverIdeia,
  renomearIdeia,
  renomearTarefa,
  nomeDeBranch,
  definirNotas,
  definirObjetivo,
  detalharIdeia,
  detalharTarefa,
  fecharSessao,
  marcarTarefa,
  progresso,
  slug,
  usarBacklogComoObjetivo,
} from '../hooks/operacoes'
import type { Caderno } from '../hooks/tipos'

const comObjetivo = (): Caderno => definirObjetivo(CADERNO_VAZIO, 'Checkout em 1 passo', '2026-12-05', 'feat/checkout')

function erroDe(f: () => unknown): Error | undefined {
  try {
    f()
  } catch (e) {
    return e as Error
  }
  return undefined
}

test('slug simples', () => {
  expect(slug('Checkout em 1 passo!')).toBe('checkout-em-1-passo')
})

test('slug não sai da pasta e tira acentos', () => {
  expect(slug('../../etc ✨ Ação')).toBe('etc-acao')
})

test('slug vazio vira sessao', () => {
  expect(slug('🎉')).toBe('sessao')
})

test('slug tem no máximo 40 caracteres e sem hífen na ponta', () => {
  const s = slug('a'.repeat(39) + ' bbbbbbb')
  expect(s.length <= 40).toBe(true)
  expect(s.endsWith('-')).toBe(false)
})

test('definirObjetivo registra texto, início e branch', () => {
  expect(comObjetivo().objetivo).toEqual({ texto: 'Checkout em 1 passo', inicio: '2026-12-05', branch: 'feat/checkout' })
})

test('definirObjetivo recusa um segundo objetivo', () => {
  const erro = erroDe(() => definirObjetivo(comObjetivo(), 'outro', '2026-12-07'))
  expect(erro instanceof ErroCaderno).toBe(true)
  expect(erro?.message).toBe('A goal is already active: "Checkout em 1 passo". End the session with /end first.')
})

test('definirObjetivo recusa texto vazio', () => {
  expect(erroDe(() => definirObjetivo(CADERNO_VAZIO, '   ', '2026-12-07')) instanceof ErroCaderno).toBe(true)
})

test('adicionarTarefas apara e ignora vazios', () => {
  const c = adicionarTarefas(comObjetivo(), [' a ', '', 'b'])
  expect(c.tarefas).toEqual([
    { texto: 'a', estado: 'pendente' },
    { texto: 'b', estado: 'pendente' },
  ])
})

test('adicionarTarefas recusa lista só com vazios', () => {
  expect(erroDe(() => adicionarTarefas(comObjetivo(), ['  '])).message).toBe('Empty text.')
})

test('adicionarBacklog recusa texto vazio', () => {
  expect(erroDe(() => adicionarBacklog(CADERNO_VAZIO, ' '))?.message).toBe('Empty text.')
})

test('marcarTarefa muda o estado', () => {
  const c = marcarTarefa(adicionarTarefas(comObjetivo(), ['a', 'b']), 2, 'feita')
  expect(c.tarefas[1].estado).toBe('feita')
  expect(progresso(c)).toEqual({ feitas: 1, total: 2 })
})

test('marcarTarefa fora do intervalo', () => {
  const c = adicionarTarefas(comObjetivo(), ['a', 'b', 'c'])
  expect(erroDe(() => marcarTarefa(c, 9, 'feita'))?.message).toBe('Task 9 does not exist (there are 3).')
  expect(erroDe(() => marcarTarefa(c, 0, 'feita')) instanceof ErroCaderno).toBe(true)
})

test('operações não alteram o caderno original', () => {
  const c = comObjetivo()
  adicionarTarefas(c, ['a'])
  adicionarBacklog(c, 'b')
  expect(c.tarefas).toEqual([])
  expect(c.backlog).toEqual([])
})

test('usarBacklogComoObjetivo tira o item do backlog', () => {
  const c = adicionarBacklog(adicionarBacklog(CADERNO_VAZIO, 'x'), 'y')
  const d = usarBacklogComoObjetivo(c, 0, '2026-12-07')
  expect(d.objetivo?.texto).toBe('x')
  expect(d.backlog).toEqual([{ texto: 'y' }])
})

test('fecharSessao devolve pendentes ao backlog e registra histórico', () => {
  let c = adicionarBacklog(comObjetivo(), 'antigo')
  c = adicionarTarefas(c, ['feita', 'pendente', 'travada'])
  c = marcarTarefa(c, 1, 'feita')
  c = marcarTarefa(c, 3, 'bloqueada')
  const { caderno, sessao } = fecharSessao(c, { resumo: 'Fizemos o resumo.', decisoes: ['modal'], hoje: '2026-12-07' })
  expect(caderno.backlog).toEqual([{ texto: 'antigo' }, { texto: 'pendente' }, { texto: 'travada' }])
  expect(caderno.historico[0]).toEqual({
    data: '2026-12-07',
    objetivo: 'Checkout em 1 passo',
    feitas: 1,
    total: 3,
    arquivo: 'slate/sessions/2026-12-07-checkout-em-1-passo.md',
  })
  expect(caderno.objetivo).toBe(null)
  expect(caderno.tarefas).toEqual([])
  expect(sessao.caminho).toBe('slate/sessions/2026-12-07-checkout-em-1-passo.md')
  expect(sessao.conteudo).toContain('# Checkout em 1 passo\n\n- Date: 2026-12-05 → 2026-12-07\n- Branch: feat/checkout\n- Tasks: 1/3')
  expect(sessao.conteudo).toContain('## Summary\nFizemos o resumo.')
  expect(sessao.conteudo).toContain('## Decisions\n- modal')
  expect(sessao.conteudo).toContain('## Tasks\n- [x] feita\n- [ ] pendente\n- [!] travada')
})

test('fecharSessao põe a linha nova no topo do histórico e aceita sem decisões', () => {
  const primeira = fecharSessao(comObjetivo(), { resumo: 'r', decisoes: [], hoje: '2026-12-06' }).caderno
  const segunda = fecharSessao(definirObjetivo(primeira, 'Outro', '2026-12-07'), { resumo: 'r', decisoes: [], hoje: '2026-12-07' })
  expect(segunda.caderno.historico.map((h) => h.objetivo)).toEqual(['Outro', 'Checkout em 1 passo'])
  expect(segunda.sessao.conteudo).toContain('## Decisions\n_none_')
  expect(segunda.sessao.conteudo).toContain('- Branch: —')
})

test('fecharSessao sem objetivo recusa', () => {
  expect(erroDe(() => fecharSessao(CADERNO_VAZIO, { resumo: 'r', decisoes: [], hoje: '2026-12-07' })) instanceof ErroCaderno).toBe(true)
})

test('quebras de linha viram espaço: nada escrito cria seção nova', () => {
  const c = adicionarBacklog(CADERNO_VAZIO, 'x\n## Pirata\n- [x] y')
  expect(c.backlog).toEqual([{ texto: 'x ## Pirata - [x] y' }])
  expect(adicionarTarefas(CADERNO_VAZIO, ['a\nb']).tarefas[0].texto).toBe('a b')
  expect(definirObjetivo(CADERNO_VAZIO, 'obj\nlinha', '2026-12-07').objetivo?.texto).toBe('obj linha')
})

// --- Detalhes e apagar ideia ---

test('adicionarTarefas aceita um detalhe para cada tarefa, na mesma ordem', () => {
  const c = adicionarTarefas(comObjetivo(), ['a', 'b', 'c'], ['da', '', 'dc\nmais'])
  expect(c.tarefas).toEqual([
    { texto: 'a', estado: 'pendente', detalhe: 'da' },
    { texto: 'b', estado: 'pendente' },
    { texto: 'c', estado: 'pendente', detalhe: 'dc\nmais' },
  ])
})

test('adicionarBacklog aceita um detalhe', () => {
  expect(adicionarBacklog(CADERNO_VAZIO, 'x', 'y').backlog).toEqual([{ texto: 'x', detalhe: 'y' }])
  expect(adicionarBacklog(CADERNO_VAZIO, 'x', '  ').backlog).toEqual([{ texto: 'x' }])
})

test('detalharTarefa troca o detalhe, e texto vazio tira', () => {
  let c = adicionarTarefas(comObjetivo(), ['a'])
  c = detalharTarefa(c, 1, 'novo')
  expect(c.tarefas[0]).toEqual({ texto: 'a', estado: 'pendente', detalhe: 'novo' })
  c = detalharTarefa(c, 1, ' ')
  expect(c.tarefas[0]).toEqual({ texto: 'a', estado: 'pendente' })
  expect(erroDe(() => detalharTarefa(c, 2, 'x')) instanceof ErroCaderno).toBe(true)
})

test('detalharTarefa guarda o texto como markdown: quebras, recuo e linhas em branco do meio', () => {
  let c = adicionarTarefas(comObjetivo(), ['a'])
  c = detalharTarefa(c, 1, '  primeira   linha \n\n segunda\n')
  expect(c.tarefas[0]?.detalhe).toBe('  primeira   linha\n\n segunda')
})

test('detalharIdeia troca o detalhe, e texto vazio tira', () => {
  let c = adicionarBacklog(CADERNO_VAZIO, 'x')
  c = detalharIdeia(c, 0, 'novo')
  expect(c.backlog).toEqual([{ texto: 'x', detalhe: 'novo' }])
  expect(detalharIdeia(c, 0, '').backlog).toEqual([{ texto: 'x' }])
  expect(erroDe(() => detalharIdeia(c, 1, 'x')) instanceof ErroCaderno).toBe(true)
})

test('apagarTarefa tira só aquela tarefa, pelo número, e recusa um número que não existe', () => {
  const c = adicionarTarefas(comObjetivo(), ['a', 'b', 'c'])
  expect(apagarTarefa(c, 2).tarefas.map((t) => t.texto)).toEqual(['a', 'c'])
  expect(erroDe(() => apagarTarefa(c, 4)) instanceof ErroCaderno).toBe(true)
})

test('apagarIdeia tira só aquele item', () => {
  const c = adicionarBacklog(adicionarBacklog(adicionarBacklog(CADERNO_VAZIO, 'a'), 'b'), 'c')
  expect(apagarIdeia(c, 1).backlog).toEqual([{ texto: 'a' }, { texto: 'c' }])
  expect(erroDe(() => apagarIdeia(c, 3)) instanceof ErroCaderno).toBe(true)
})

test('fecharSessao leva o detalhe junto quando a tarefa volta ao backlog', () => {
  let c = adicionarTarefas(comObjetivo(), ['a', 'b'], ['da', 'db'])
  c = marcarTarefa(c, 1, 'feita')
  const { caderno, sessao } = fecharSessao(c, { resumo: 'r', decisoes: [], hoje: '2026-12-07' })
  expect(caderno.backlog).toEqual([{ texto: 'b', detalhe: 'db' }])
  expect(sessao.conteudo).toContain('- [x] a\n  > da\n- [ ] b\n  > db')
})

test('definirNotas guarda o texto sem os espaços sobrando no fim e protege os títulos "## "', () => {
  const c = definirNotas(CADERNO_VAZIO, 'a\n## título\n\n\n')
  expect(c.notas).toBe('a\n### título')
  expect(definirNotas(c, '   ').notas).toBe('')
})

test('nomeDeBranch: feat/ + objetivo em minúsculas, sem acentos, com hífens', () => {
  expect(nomeDeBranch('Checkout em 1 passo')).toBe('feat/checkout-em-1-passo')
  expect(nomeDeBranch('Ação: revisão do checkout!')).toBe('feat/acao-revisao-do-checkout')
  expect(nomeDeBranch('!!! ???')).toBe('feat/objetivo')
  const longo = nomeDeBranch('refine the caderno workflow for working with Claude Code in the terminal')
  expect(longo.length - 'feat/'.length).toBeLessThanOrEqual(40)
  expect(longo.endsWith('-')).toBe(false)
})

test('ehBranchPrincipal: só main e master', () => {
  expect(ehBranchPrincipal('main')).toBe(true)
  expect(ehBranchPrincipal('master')).toBe(true)
  expect(ehBranchPrincipal('feat/x')).toBe(false)
  expect(ehBranchPrincipal(undefined)).toBe(false)
})

test('promoverIdeia vira tarefa pendente com o detalhe, e sai do backlog', () => {
  const c = adicionarBacklog(adicionarBacklog(comObjetivo(), 'a', 'det'), 'b')
  const p = promoverIdeia(c, 0)
  expect(p.tarefas.at(-1)).toEqual({ texto: 'a', detalhe: 'det', estado: 'pendente' })
  expect(p.backlog.map((b) => b.texto)).toEqual(['b'])
  expect(erroDe(() => promoverIdeia(c, 5)) instanceof ErroCaderno).toBe(true)
})

test('renomear tarefa e ideia troca só o título; vazio é recusado', () => {
  const c = adicionarBacklog(adicionarTarefas(comObjetivo(), ['a'], ['det']), 'b', 'dd')
  expect(renomearTarefa(c, 1, '  novo\n título ').tarefas[0]).toEqual({ texto: 'novo título', detalhe: 'det', estado: 'pendente' })
  expect(renomearIdeia(c, 0, 'outra').backlog[0]).toEqual({ texto: 'outra', detalhe: 'dd' })
  expect(erroDe(() => renomearTarefa(c, 1, '   ')) instanceof ErroCaderno).toBe(true)
  expect(erroDe(() => renomearIdeia(c, 3, 'x')) instanceof ErroCaderno).toBe(true)
})

test('fecharSessao grava os commits da sessão; sem git, grava um traço', () => {
  const com = fecharSessao(comObjetivo(), { resumo: 'r', decisoes: [], hoje: '2026-12-07', commits: 3 })
  expect(com.sessao.conteudo).toContain('- Tasks: 0/0\n- Commits: 3\n')
  const sem = fecharSessao(comObjetivo(), { resumo: 'r', decisoes: [], hoje: '2026-12-07' })
  expect(sem.sessao.conteudo).toContain('- Commits: —\n')
})

test('Slate: a sessão fechada vai para slate/sessions/, em inglês', () => {
  const c = adicionarTarefas(comObjetivo(), ['a'])
  const { sessao, caderno } = fecharSessao(c, { resumo: '', decisoes: [], hoje: '2026-12-07', commits: 1 })
  expect(sessao.caminho.startsWith('slate/sessions/2026-12-07-')).toBe(true)
  expect(caderno.historico[0].arquivo).toBe(sessao.caminho)
  expect(sessao.conteudo).toContain('- Date: ')
  expect(sessao.conteudo).toContain('- Tasks: 0/1\n- Commits: 1\n')
  expect(sessao.conteudo).toContain('## Summary\n_no summary_')
  expect(sessao.conteudo).toContain('## Decisions\n_none_')
  expect(sessao.conteudo).toContain('## Tasks\n- [ ] a')
})

test('o detalhe mantém linhas em branco do meio e o recuo, e tira as das pontas', () => {
  const c = detalharTarefa(adicionarTarefas(comObjetivo(), ['a']), 1, '\n\num\n\n  - item\n\n')
  expect(c.tarefas[0]?.detalhe).toBe('um\n\n  - item')
})

test('usarBacklogComoObjetivo mantém a ideia como primeira tarefa, com o detalhe', () => {
  const c = adicionarBacklog(adicionarBacklog(CADERNO_VAZIO, 'outra'), 'melhorar detalhes', 'como nas notas\n\nsem Shift+Enter')
  const d = usarBacklogComoObjetivo(c, 1, '2026-12-07', 'main')
  expect(d.objetivo).toEqual({ texto: 'melhorar detalhes', inicio: '2026-12-07', branch: 'main' })
  expect(d.tarefas).toEqual([{ texto: 'melhorar detalhes', estado: 'pendente', detalhe: 'como nas notas\n\nsem Shift+Enter' }])
  expect(d.backlog.map((b) => b.texto)).toEqual(['outra'])
})
