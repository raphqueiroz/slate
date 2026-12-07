import { expect, test } from 'claude-code/testing'
import { CADERNO_VAZIO, escreverCaderno, lerCaderno, lerSessao } from '../hooks/formato'
import type { Caderno } from '../hooks/tipos'

const CHEIO: Caderno = {
  objetivo: { texto: 'checkout em 1 passo', inicio: '2026-12-07', branch: 'feat/checkout' },
  tarefas: [
    { texto: 'tela de resumo', estado: 'feita' },
    { texto: 'validar cupom', estado: 'andamento' },
    { texto: 'mostrar frete', estado: 'pendente' },
    { texto: 'integrar frete', estado: 'bloqueada' },
  ],
  backlog: [{ texto: 'cor do header' }, { texto: 'frete grátis > R$100?' }],
  historico: [
    { data: '2026-12-05', objetivo: 'onboarding', feitas: 5, total: 8, arquivo: 'caderno/sessoes/2026-12-05-onboarding.md' },
  ],
  notas: '',
  extras: '',
}

test('ida e volta preserva o caderno', () => {
  expect(lerCaderno(escreverCaderno(CHEIO))).toEqual(CHEIO)
})

test('escreve o formato fixo', () => {
  const md = escreverCaderno(CHEIO)
  expect(md).toContain('## Goal\ncheckout em 1 passo\n<!-- started: 2026-12-07 · branch: feat/checkout -->')
  expect(md).toContain('## Tasks\n- [x] tela de resumo\n- [~] validar cupom\n- [ ] mostrar frete\n- [!] integrar frete')
  expect(md).toContain('## History\n- 2026-12-05 · onboarding · 5/8 · caderno/sessoes/2026-12-05-onboarding.md')
})

test('caderno vazio', () => {
  expect(escreverCaderno(CADERNO_VAZIO)).toContain('## Goal\n_(none)_')
  expect(lerCaderno('')).toEqual(CADERNO_VAZIO)
  expect(lerCaderno(escreverCaderno(CADERNO_VAZIO))).toEqual(CADERNO_VAZIO)
})

test('aceita edição à mão e preserva seções desconhecidas', () => {
  const md = '# Caderno\n\n## Tarefas\n\n* [X] a\n\n\n## Notas minhas\nlembrar X\n\n## Backlog\n- b\n'
  const c = lerCaderno(md)
  expect(c.tarefas).toEqual([{ texto: 'a', estado: 'feita' }])
  expect(c.backlog).toEqual([{ texto: 'b' }])
  expect(c.extras).toContain('## Notas minhas\nlembrar X')
  const reescrito = escreverCaderno(c)
  expect(reescrito.trimEnd().endsWith('## Notas minhas\nlembrar X')).toBe(true)
})

test('estados', () => {
  const c = lerCaderno('## Tarefas\n- [ ] a\n- [~] b\n- [x] c\n- [!] d\n')
  expect(c.tarefas.map((t) => t.estado)).toEqual(['pendente', 'andamento', 'feita', 'bloqueada'])
})

test('objetivo sem comentário', () => {
  const c = lerCaderno('## Objetivo\nlançar v2\n')
  expect(c.objetivo).toEqual({ texto: 'lançar v2', inicio: '' })
})

test('edição à mão: item sem caixinha vira tarefa pendente', () => {
  const c = lerCaderno('## Tarefas\n- [x] a\n- comprar domínio\n')
  expect(c.tarefas).toEqual([
    { texto: 'a', estado: 'feita' },
    { texto: 'comprar domínio', estado: 'pendente' },
  ])
})

test('edição à mão: linha de continuação junta ao item de cima; parágrafo solto vira item', () => {
  const c = lerCaderno('## Backlog\numa ideia em parágrafo\n- cor do\n  header\n\n## Tarefas\n- [ ] revisar\n  o texto todo\n')
  expect(c.backlog).toEqual([{ texto: 'uma ideia em parágrafo' }, { texto: 'cor do header' }])
  expect(c.tarefas).toEqual([{ texto: 'revisar o texto todo', estado: 'pendente' }])
})

test('edição à mão: objetivo em duas linhas fica inteiro', () => {
  expect(lerCaderno('## Goal\ncheckout\nem um passo\n').objetivo?.texto).toBe('checkout em um passo')
})

test('edição à mão: texto antes da primeira seção é preservado', () => {
  const md = escreverCaderno(lerCaderno('# Caderno\nminha nota do topo\n\n## Backlog\n- a\n'))
  expect(md).toContain('minha nota do topo')
  expect(lerCaderno(md).backlog).toEqual([{ texto: 'a' }])
})

test('histórico com " · " no objetivo volta igual', () => {
  const c = {
    ...CADERNO_VAZIO,
    historico: [{ data: '2026-12-07', objetivo: 'a · b', feitas: 1, total: 2, arquivo: 'caderno/sessoes/x.md' }],
  }
  expect(lerCaderno(escreverCaderno(c)).historico).toEqual(c.historico)
})

// --- Detalhes ---

const COM_DETALHES: Caderno = {
  ...CHEIO,
  tarefas: [
    { texto: 'mostrar frete', estado: 'pendente', detalhe: 'Calcular pelo CEP antes do checkout.' },
    { texto: 'tela de resumo', estado: 'feita' },
  ],
  backlog: [{ texto: 'cor do header', detalhe: 'Testar o coral do cc-todo.' }, { texto: 'b' }],
}

test('o detalhe fica numa linha "> " logo abaixo do item', () => {
  const md = escreverCaderno(COM_DETALHES)
  expect(md).toContain('## Tasks\n- [ ] mostrar frete\n  > Calcular pelo CEP antes do checkout.\n- [x] tela de resumo\n')
  expect(md).toContain('## Backlog\n- cor do header\n  > Testar o coral do cc-todo.\n- b\n')
})

test('ida e volta preserva os detalhes', () => {
  expect(lerCaderno(escreverCaderno(COM_DETALHES))).toEqual(COM_DETALHES)
})

test('várias linhas "> " formam um detalhe só, uma linha cada', () => {
  const c = lerCaderno('## Tarefas\n- [ ] a\n  > primeira\n  > segunda\n- [ ] b\n')
  expect(c.tarefas).toEqual([
    { texto: 'a', estado: 'pendente', detalhe: 'primeira\nsegunda' },
    { texto: 'b', estado: 'pendente' },
  ])
})

test('um detalhe de várias linhas vira uma linha "> " para cada uma, e volta igual', () => {
  const c: Caderno = {
    ...CADERNO_VAZIO,
    tarefas: [{ texto: 'a', estado: 'pendente', detalhe: 'primeira\nsegunda' }],
    backlog: [{ texto: 'b', detalhe: 'um\ndois' }],
  }
  const md = escreverCaderno(c)
  expect(md).toContain('- [ ] a\n  > primeira\n  > segunda\n')
  expect(md).toContain('- b\n  > um\n  > dois\n')
  expect(lerCaderno(md)).toEqual(c)
})

// --- Notas ---

test('as notas ficam em "## Notas", depois do backlog, como foram escritas, e voltam iguais', () => {
  const c: Caderno = { ...CADERNO_VAZIO, backlog: [{ texto: 'b' }], notas: 'ideia solta\n\n- um insight\n### um título' }
  const md = escreverCaderno(c)
  expect(md).toContain('## Backlog\n- b\n\n## Notes\nideia solta\n\n- um insight\n### um título\n\n## History')
  expect(lerCaderno(md)).toEqual(c)
})

test('sem notas, a seção "## Notas" não aparece', () => {
  expect(escreverCaderno(CADERNO_VAZIO)).not.toContain('## Notes')
})

test('texto escrito antes da primeira seção vai para as notas', () => {
  const c = lerCaderno('# Caderno\nminha nota do topo\n\n## Notas\njá estava\n\n## Backlog\n- a\n')
  expect(c.notas).toBe('já estava\n\nminha nota do topo')
  expect(c.extras).toBe('')
})

// --- Arquivo de uma sessão fechada ---

const SESSAO_MD = `# checkout

- Data: 2026-12-05 → 2026-12-07
- Branch: feat/checkout
- Tarefas: 1/2
- Commits: 4

## Resumo
Fizemos o resumo.
Faltou o frete.

## Decisões
- cupom fica para depois
- sem frete grátis

## Tarefas
- [x] resumo
- [ ] frete
  > pelo CEP
`

test('lerSessao lê datas, branch, resumo, decisões e tarefas do arquivo da sessão', () => {
  expect(lerSessao(SESSAO_MD)).toEqual({
    inicio: '2026-12-05',
    fim: '2026-12-07',
    branch: 'feat/checkout',
    commits: 4,
    resumo: 'Fizemos o resumo.\nFaltou o frete.',
    decisoes: ['cupom fica para depois', 'sem frete grátis'],
    tarefas: [
      { texto: 'resumo', estado: 'feita' },
      { texto: 'frete', estado: 'pendente', detalhe: 'pelo CEP' },
    ],
  })
})

test('lerSessao: sem resumo, sem decisões, sem branch e sem tarefas', () => {
  const md = '# x\n\n- Data: ? → 2026-12-07\n- Branch: —\n- Tarefas: 0/0\n\n## Resumo\n_sem resumo_\n\n## Decisões\n_nenhuma_\n\n## Tarefas\n_(nenhum)_\n'
  expect(lerSessao(md)).toEqual({ fim: '2026-12-07', resumo: '', decisoes: [], tarefas: [] })
})

// --- Slate: grava em inglês, lê os dois idiomas ---

test('Slate: grava as seções em inglês', () => {
  const md = escreverCaderno({ ...CHEIO, notas: 'n' })
  expect(md.startsWith('# Slate\n')).toBe(true)
  expect(md).toContain('## Goal\ncheckout em 1 passo\n<!-- started: 2026-12-07 · branch: feat/checkout -->')
  expect(md).toContain('## Tasks\n- [x] tela de resumo')
  expect(md).toContain('## Notes\nn')
  expect(md).toContain('## History\n- 2026-12-05 · onboarding')
  expect(escreverCaderno(CADERNO_VAZIO)).toContain('## Goal\n_(none)_')
})

test('Slate: lê um caderno antigo em português e um novo em inglês do mesmo jeito', () => {
  const pt = '# Caderno\n\n## Objetivo\nx\n<!-- inicio: 2026-12-07 · branch: main -->\n\n## Tarefas\n- [ ] a\n\n## Backlog\n_(nenhum)_\n\n## Notas\nn\n\n## Histórico\n- 2026-12-01 · y · 1/1\n'
  const en = '# Slate\n\n## Goal\nx\n<!-- started: 2026-12-07 · branch: main -->\n\n## Tasks\n- [ ] a\n\n## Backlog\n_(none)_\n\n## Notes\nn\n\n## History\n- 2026-12-01 · y · 1/1\n'
  expect(lerCaderno(en)).toEqual(lerCaderno(pt))
  expect(lerCaderno(pt).objetivo).toEqual({ texto: 'x', inicio: '2026-12-07', branch: 'main' })
  expect(lerCaderno(pt).backlog).toEqual([])
})

test('Slate: lerSessao lê o arquivo de sessão em inglês', () => {
  const md = '# x\n\n- Date: 2026-12-05 → 2026-12-07\n- Branch: feat/x\n- Tasks: 1/1\n- Commits: 2\n\n## Summary\nr\n\n## Decisions\n- d\n\n## Tasks\n- [x] a\n'
  expect(lerSessao(md)).toEqual({ inicio: '2026-12-05', fim: '2026-12-07', branch: 'feat/x', commits: 2, resumo: 'r', decisoes: ['d'], tarefas: [{ texto: 'a', estado: 'feita' }] })
  const vazio = '# x\n\n- Date: ? → 2026-12-07\n- Branch: —\n- Tasks: 0/0\n- Commits: —\n\n## Summary\n_no summary_\n\n## Decisions\n_none_\n\n## Tasks\n_(none)_\n'
  expect(lerSessao(vazio)).toEqual({ fim: '2026-12-07', resumo: '', decisoes: [], tarefas: [] })
})

test('um detalhe guarda as linhas em branco do meio, como ">" sozinho', () => {
  const md = '## Tasks\n- [ ] a\n  > um\n  >\n  > dois\n'
  const c = lerCaderno(md)
  expect(c.tarefas[0]?.detalhe).toBe('um\n\ndois')
  expect(escreverCaderno(c)).toContain('- [ ] a\n  > um\n  >\n  > dois\n')
})
