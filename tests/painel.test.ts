import { expect, mock, test } from 'claude-code/testing'
import { disco, git, ler, sessao, store } from './apoio'

const HOJE_MS = new Date(2026, 11, 7, 10, 0).getTime()
const MIN = 60 * 1000

const PANE = {
  plugin: 'caderno',
  component: 'Pane',
  requestId: 'caderno',
  surface: 'terminal',
  viewport: { columns: 150, rows: 40 },
  props: {
    title: 'Caderno',
    isFocused: true,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const SO_LEITURA = 'Open in another session — read only'
const PT = { options: { idioma: 'Português' } }

async function abrir(
  $,
  on,
  o: {
    arquivos?: Record<string, string>
    kv?: Record<string, unknown>
    git?: { status?: string; commits?: number; chamadas?: string[] }
    /** O terminal no modo de tela cheia, onde os cliques chegam ao painel. */
    telaCheia?: boolean
  } = {},
) {
  const d = disco(on, o.arquivos)
  store(on, o.kv)
  sessao(on)
  git(on, { branch: 'feat/x', ...o.git })
  const relogio = mock.clock(on, { now: HOJE_MS })
  const sons: string[] = []
  on('tool.register', () => ({ value: undefined }))
  on('command.register', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', () => ({ cwd: '/work' }))
  on('audio.play', ($, e) => {
    sons.push(e.clip.asset)
    return { value: undefined }
  })
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  const ui = await $.ui.mount(o.telaCheia ? { ...PANE, viewport: { ...PANE.viewport, isFullscreen: true } } : PANE)
  return { d, ui, relogio, sons }
}

/** Um texto exato do painel, para não casar por pedaço com outro. */
const exato = (t: string) => new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '$')

/** A aba ativa: a única com o rótulo sublinhado. */
async function abaAtiva(ui, nomes = ['Planning', 'Notes', 'History']): Promise<string | undefined> {
  for (const nome of nomes) {
    const t = await ui.find({ type: 'Text', text: exato(nome) })
    if (t?.props.underline) return nome
  }
  return undefined
}

// --- Abas ---

test('abre na aba Planning, com duas abas e sem seta de recolher', async ($, on) => {
  const { ui } = await abrir($, on)
  expect(await ui.find({ key: 'aba-tarefas' })).toBeDefined()
  expect(await ui.find({ key: 'aba-historico' })).toBeDefined()
  expect(await ui.find({ key: 'aba-backlog' })).toBe(undefined)
  expect(await ui.find({ key: 'aba-sessao' })).toBe(undefined)
  expect(await ui.find({ key: 'recolher' })).toBe(undefined)
  expect(await abaAtiva(ui)).toBe('Planning')
})

test('a aba ativa tem o sublinhado na cor de destaque do tema, sem negrito, e a outra fica em cinza', async ($, on) => {
  const { ui } = await abrir($, on)
  const ativa = await ui.find({ type: 'Text', text: exato('Planning') })
  expect(ativa?.props).toMatchObject({ underline: true, color: 'claude' })
  expect(ativa?.props.bold).toBeFalsy()
  const outra = await ui.find({ type: 'Text', text: exato('History') })
  expect(outra?.props.color).toBe('inactive')
  expect(outra?.props.underline).toBeFalsy()
})

test('trocar de aba mostra o conteúdo daquela aba', async ($, on) => {
  const { ui } = await abrir($, on)
  await ui.press({ key: 'aba-historico' })
  expect(await abaAtiva(ui)).toBe('History')
  expect(await ui.find({ key: 'objetivo' })).toBe(undefined)
  expect(await ui.find({ key: 'nova-ideia' })).toBe(undefined)
  await ui.press({ key: 'aba-tarefas' })
  expect(await abaAtiva(ui)).toBe('Planning')
  expect(await ui.find({ key: 'objetivo' })).toBeDefined()
})

test('o link "Past sessions" abre a aba History', async ($, on) => {
  const { ui } = await abrir($, on)
  expect((await ui.find({ key: 'sessoes-anteriores' }))?.text).toBe('Past sessions')
  await ui.press({ key: 'sessoes-anteriores' })
  expect(await abaAtiva(ui)).toBe('History')
})

test('o desenho não usa emojis em nenhuma aba', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: {
      'CADERNO.md':
        '## Objetivo\nx\n<!-- inicio: 2026-12-05 -->\n\n## Tarefas\n- [ ] a\n- [~] b\n- [x] c\n- [!] d\n\n## Backlog\n- e\n\n## Histórico\n- 2026-12-05 · f · 1/2\n',
    },
    kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } },
  })
  const emoji = /\p{Extended_Pictographic}/u
  for (const aba of ['aba-tarefas', 'aba-historico']) {
    await ui.press({ key: aba })
    const textos = [...(await ui.findAll({ type: 'Text' })), ...(await ui.findAll({ type: 'Button' }))]
    for (const t of textos) expect(emoji.test(t.text)).toBe(false)
  }
})

// --- Tasks: objetivo e tarefas ---

test('sem objetivo: o campo é uma linha simples, com + e um exemplo, sem caixa', async ($, on) => {
  const { ui } = await abrir($, on)
  const campo = await ui.find({ key: 'objetivo' })
  expect(campo?.props).toMatchObject({ label: '+', placeholder: 'What is the goal of this session?' })
  expect((await ui.findAll({ type: 'Box' })).filter((b) => b.props.borderStyle)).toHaveLength(0)
})

test('sem objetivo: definir o objetivo mostra o cabeçalho com branch, data e nada por fazer', async ($, on) => {
  const { d, ui } = await abrir($, on)
  await ui.input({ key: 'objetivo', text: 'checkout' })
  expect(ler(d, 'CADERNO.md')).toContain('## Objetivo\ncheckout')
  const titulo = await ui.find({ type: 'Text', text: exato('checkout') })
  expect(titulo).toBeDefined()
  expect(titulo?.props.bold).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: exato('feat/x · since Dec 7') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Nothing to do yet') })).toBeDefined()
  expect(await ui.find({ key: 'objetivo' })).toBe(undefined)
  expect((await ui.find({ key: 'nova-tarefa' }))?.props).toMatchObject({ placeholder: 'New task…' })
})

test('sem caixas nem fundos: só uma linha ─, a do rodapé; as seções se separam por espaço', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n\n## Backlog\n- b\n' } })
  await ui.press({ key: 'continuar' })
  const caixas = await ui.findAll({ type: 'Box' })
  expect(caixas.filter((b) => b.props.borderStyle)).toHaveLength(0)
  expect(caixas.filter((b) => b.props.backgroundColor)).toHaveLength(0)
  // 60 colunas do corpo menos 5 de margem de cada lado
  const linhas = await ui.findAll({ type: 'Text', text: exato('─'.repeat(50)) })
  expect(linhas).toHaveLength(1)
  expect(linhas[0]?.props.color).toBe('subtle')
  // a linha fica logo acima dos atalhos
  const todos = await ui.findAll({})
  const linha = todos.findIndex((el) => el.text === '─'.repeat(50))
  const atalho = todos.findIndex((el) => el.key === 'atalho-tarefa')
  expect(linha).toBeLessThan(atalho)
  expect(todos.slice(linha, atalho).some((el) => el.key)).toBe(false)
  // Tasks fica a 1 linha da barra de progresso; Backlog ganha 3 linhas de espaço acima
  for (const [titulo, espaco] of [['Tasks', 1], ['Backlog', 3]] as const) {
    const i = todos.findIndex((el) => el.type === 'Text' && el.text === titulo)
    const caixa = todos.slice(0, i).reverse().find((el) => el.type === 'Box' && el.props.marginTop)
    expect(caixa?.props.marginTop).toBe(espaco)
  }
})

test('nenhum texto usa negrito nem o efeito apagado do terminal', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n- [ ] b\n\n## Backlog\n- c\n' } })
  const elementos = [...(await ui.findAll({ type: 'Text' })), ...(await ui.findAll({ type: 'Button' }))]
  for (const el of elementos) {
    expect(el.props.bold).toBeFalsy()
    expect(el.props.dimColor).toBeFalsy()
  }
})

test('a barra de progresso ocupa a largura toda e mostra feitas e total', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n- [ ] b\n' },
  })
  // 60 colunas, menos 5 de margem de cada lado, menos " 1/2": 46 traços, metade cheios
  expect(await ui.find({ type: 'Text', text: exato('━'.repeat(23)) })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('─'.repeat(23)) })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato(' 1/2') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Nothing to do yet') })).toBe(undefined)
})

test('com objetivo: adicionar tarefa e marcar e desmarcar', async ($, on) => {
  const { d, ui } = await abrir($, on)
  await ui.input({ key: 'objetivo', text: 'checkout' })
  await ui.input({ key: 'nova-tarefa', text: 'a' })
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBeDefined()
  expect((await ui.find({ key: 't-1' }))?.text).toBe('○')
  await ui.press({ key: 't-1' })
  expect(ler(d, 'CADERNO.md')).toContain('- [x] a')
  expect((await ui.find({ key: 't-1' }))?.text).toBe('●')
  await ui.press({ key: 't-1' })
  expect(ler(d, 'CADERNO.md')).toContain('- [ ] a')
})

test('as feitas começam escondidas; Show done mostra e Hide done esconde de novo', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n- [ ] b\n- [x] c\n' },
  })
  await ui.press({ key: 'continuar' })
  expect((await ui.find({ key: 'feitas' }))?.text).toBe('Show done (2)')
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('c') })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('b') })).toBeDefined()
  await ui.press({ key: 'feitas' })
  expect((await ui.find({ key: 'feitas' }))?.text).toBe('Hide done')
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBeDefined()
  await ui.press({ key: 'feitas' })
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBe(undefined)
})

test('sem tarefas feitas, não há botão de esconder', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n' } })
  expect(await ui.find({ key: 'feitas' })).toBe(undefined)
})

test('as tarefas guardam o número que as ferramentas usam', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n- [ ] b\n' },
  })
  await ui.press({ key: 'continuar' })
  expect(await ui.find({ key: 't-1' })).toBe(undefined)
  expect(await ui.find({ key: 't-2' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('2.') })).toBeDefined()
})

test('objetivo aberto de antes: continuar esconde a pergunta', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nantigo\n' } })
  expect(await ui.find({ type: 'Text', text: 'Previous session: "antigo"' })).toBeDefined()
  expect((await ui.find({ key: 'continuar' }))?.text).toBe('Continue')
  expect((await ui.find({ key: 'fechar-anterior' }))?.text).toBe('Close and start another')
  await ui.press({ key: 'continuar' })
  expect(await ui.find({ key: 'continuar' })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('antigo') })).toBeDefined()
})

test('objetivo aberto de antes: fechar grava a sessão e limpa o objetivo', async ($, on) => {
  const { d, ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nantigo\n<!-- inicio: 2026-12-05 -->\n\n## Tarefas\n- [ ] x\n' },
  })
  await ui.press({ key: 'fechar-anterior' })
  const md = ler(d, 'CADERNO.md') as string
  expect(md).toContain('## Objetivo\n_(nenhum)_')
  expect(md).toContain('## Backlog\n- x')
  expect(ler(d, 'caderno/sessoes/2026-12-07-antigo.md')).toContain('Fechada sem resumo (a sessão terminou sem /fechar).')
  expect(await ui.find({ key: 'objetivo' })).toBeDefined()
})

test('a pergunta da sessão anterior some quando o objetivo muda por outro caminho', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nantigo\n' } })
  expect(await ui.find({ key: 'continuar' })).toBeDefined()
  await $.tool.call({ tool: 'mcp__caderno__fechar', resumo: 'r' })
  await $.tool.call({ tool: 'mcp__caderno__objetivo', texto: 'novo' })
  await ui.unmount()
  const ui2 = await $.ui.mount(PANE)
  expect(await ui2.find({ type: 'Text', text: exato('novo') })).toBeDefined()
  expect(await ui2.find({ key: 'continuar' })).toBe(undefined)
  expect(await ui2.find({ key: 'fechar-anterior' })).toBe(undefined)
})

// --- Tasks: backlog na mesma aba ---

test('o backlog fica na aba Tasks, abaixo das tarefas, com a contagem em cinza', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n\n## Backlog\n- b\n- c\n' } })
  await ui.press({ key: 'continuar' })
  expect(await ui.find({ type: 'Text', text: exato('Backlog') })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: exato('2') }))?.props.color).toBe('inactive')
  expect(await ui.find({ type: 'Text', text: exato('b') })).toBeDefined()
  expect(await ui.find({ key: 'nova-ideia' })).toBeDefined()
  const ordem = (await ui.findAll({})).map((el) => el.key ?? el.text)
  expect(ordem.indexOf('nova-tarefa')).toBeLessThan(ordem.indexOf('Backlog'))
  expect(ordem.indexOf('Backlog')).toBeLessThan(ordem.indexOf('nova-ideia'))
  expect(ordem.indexOf('nova-ideia')).toBeLessThan(ordem.indexOf('sessoes-anteriores'))
})

test('backlog vazio: mensagem amigável e o campo de nova ideia', async ($, on) => {
  const { ui } = await abrir($, on)
  expect(await ui.find({ type: 'Text', text: exato('Backlog') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('No ideas saved yet') })).toBeDefined()
  expect((await ui.find({ key: 'nova-ideia' }))?.props).toMatchObject({ placeholder: 'New idea…' })
})

test('guardar uma ideia no backlog', async ($, on) => {
  const { d, ui } = await abrir($, on)
  await ui.input({ key: 'nova-ideia', text: 'cor' })
  expect(ler(d, 'CADERNO.md')).toContain('## Backlog\n- cor')
  expect(await ui.find({ type: 'Text', text: exato('cor') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('1') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('No ideas saved yet') })).toBe(undefined)
})

test('sem objetivo: um item do backlog vira o objetivo', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- a\n- b\n' } })
  expect((await ui.find({ key: 'b-1' }))?.text).toBe('use as goal')
  await ui.press({ key: 'b-1' })
  const md = ler(d, 'CADERNO.md') as string
  expect(md).toContain('## Objetivo\nb')
  expect(md).toContain('## Backlog\n- a\n')
  expect(await ui.find({ type: 'Text', text: exato('b') })).toBeDefined()
})

test('com objetivo: os itens do backlog não oferecem "use as goal"', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Backlog\n- a\n' } })
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBeDefined()
  expect(await ui.find({ key: 'b-0' })).toBe(undefined)
})

// --- History ---

test('histórico vazio: mensagem amigável', async ($, on) => {
  const { ui } = await abrir($, on)
  await ui.press({ key: 'aba-historico' })
  expect(await ui.find({ type: 'Text', text: exato('No closed sessions yet') })).toBeDefined()
})

test('histórico: cada sessão com objetivo, data e progresso, todas elas', async ($, on) => {
  const linhas = ['2026-12-05 · onboarding · 5/8', '2026-12-04 · b · 1/1', '2026-12-03 · c · 0/2', '2026-12-02 · d · 2/2']
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Histórico\n' + linhas.map((l) => '- ' + l).join('\n') + '\n' } })
  await ui.press({ key: 'aba-historico' })
  expect(await ui.find({ type: 'Text', text: exato('onboarding') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato(' 5/8 · Dec 5') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('d') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('No closed sessions yet') })).toBe(undefined)
})

test('só leitura: aviso e nenhum controle de alteração em nenhuma aba', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n- [ ] b\n\n## Backlog\n- c\n' },
    kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } },
  })
  const semAlterar = async () => {
    expect(await ui.find({ type: 'Text', text: exato(SO_LEITURA) })).toBeDefined()
    expect(await ui.findAll({ type: 'Input' })).toHaveLength(0)
    for (const key of ['t-1', 't-2', 'b-0', 'continuar', 'fechar-anterior']) expect(await ui.find({ key })).toBe(undefined)
  }
  await semAlterar()
  // tarefas e backlog aparecem, só sem botão
  expect(await ui.find({ type: 'Text', text: exato('b') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('c') })).toBeDefined()
  // mostrar e esconder feitas só muda a vista, e continua valendo
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBe(undefined)
  await ui.press({ key: 'feitas' })
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBeDefined()
  await ui.press({ key: 'aba-historico' })
  await semAlterar()
})

test('só leitura sem objetivo: diz que não há objetivo e não oferece o campo', async ($, on) => {
  const { ui } = await abrir($, on, { kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } } })
  expect(await ui.find({ type: 'Text', text: exato('No active goal') })).toBeDefined()
  expect(await ui.find({ key: 'objetivo' })).toBe(undefined)
})

// --- Português, pela opção Idioma ---

test('em português: abas, campos e mensagens vazias', PT, async ($, on) => {
  const { ui } = await abrir($, on)
  expect(await abaAtiva(ui, ['Planejamento', 'Histórico'])).toBe('Planejamento')
  expect((await ui.find({ key: 'objetivo' }))?.props.placeholder).toBe('Qual é o objetivo desta sessão?')
  expect(await ui.find({ type: 'Text', text: exato('Nenhuma ideia guardada') })).toBeDefined()
  expect((await ui.find({ key: 'nova-ideia' }))?.props.placeholder).toBe('Nova ideia…')
  expect((await ui.find({ key: 'sessoes-anteriores' }))?.text).toBe('Sessões anteriores')
  await ui.press({ key: 'aba-historico' })
  expect(await abaAtiva(ui, ['Planejamento', 'Histórico'])).toBe('Histórico')
  expect(await ui.find({ type: 'Text', text: exato('Nenhuma sessão fechada ainda') })).toBeDefined()
})

test('em português: cartão, feitas, pergunta e histórico', PT, async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: {
      'CADERNO.md':
        '## Objetivo\nx\n<!-- inicio: 2026-12-05 -->\n<!-- branch: main -->\n\n## Tarefas\n- [x] a\n\n## Backlog\n- b\n\n## Histórico\n- 2026-12-05 · f · 1/2\n',
    },
  })
  expect(await ui.find({ type: 'Text', text: 'Sessão anterior: "x"' })).toBeDefined()
  expect((await ui.find({ key: 'continuar' }))?.text).toBe('Continuar')
  expect((await ui.find({ key: 'fechar-anterior' }))?.text).toBe('Fechar e começar outro')
  await ui.press({ key: 'continuar' })
  expect(await ui.find({ type: 'Text', text: /desde 05\/12$/ })).toBeDefined()
  expect((await ui.find({ key: 'feitas' }))?.text).toBe('Mostrar feitas (1)')
  await ui.press({ key: 'feitas' })
  expect((await ui.find({ key: 'feitas' }))?.text).toBe('Esconder feitas')
  await ui.press({ key: 'aba-historico' })
  expect(await ui.find({ type: 'Text', text: exato(' 1/2 · 05/12') })).toBeDefined()
})

test('em português: só leitura e sem objetivo', PT, async ($, on) => {
  const { ui } = await abrir($, on, { kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } } })
  expect(await ui.find({ type: 'Text', text: exato('Aberto em outra sessão — só leitura') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Nenhum objetivo ativo') })).toBeDefined()
})

test('em português: um item do backlog oferece "usar como objetivo"', PT, async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- a\n' } })
  expect((await ui.find({ key: 'b-0' }))?.text).toBe('usar como objetivo')
})

// --- Tela do item ---

const COM_DETALHES =
  '## Objetivo\nx\n\n## Tarefas\n- [ ] frete\n  > Calcular pelo CEP.\n- [x] resumo\n\n## Backlog\n- cor\n  > Testar o coral.\n- outra\n'

test('na lista aparece só o nome, com › para abrir', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_DETALHES } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'feitas' })
  expect(await ui.find({ type: 'Text', text: exato('frete') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Calcular pelo CEP.' })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: 'Testar o coral.' })).toBe(undefined)
  expect(await ui.find({ key: 'abrir-t-1' })).toBeDefined()
  expect(await ui.find({ key: 'abrir-b-0' })).toBeDefined()
  expect((await ui.findAll({ type: 'Text', text: exato('›') })).length).toBe(4)
})

test('abrir uma tarefa mostra uma tela só com ela, e Back volta', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_DETALHES } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-1' })
  expect(await ui.find({ key: 'aba-tarefas' })).toBe(undefined)
  expect(await ui.find({ key: 'nova-tarefa' })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('resumo') })).toBe(undefined)
  expect((await ui.find({ key: 'voltar' }))?.props.label).toBe('Back')
  expect(await ui.find({ type: 'Text', text: exato('frete') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Task 1') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('pending') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Calcular pelo CEP.') })).toBeDefined()
  await ui.press({ key: 'voltar' })
  expect(await ui.find({ key: 'voltar' })).toBe(undefined)
  expect(await ui.find({ key: 'aba-tarefas' })).toBeDefined()
})

test('na tela da tarefa: editar o detalhe e marcar como feita', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_DETALHES } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-1' })
  // Com detalhe: só o texto e o Edit, sem o campo
  expect(await ui.find({ type: 'Text', text: exato('Calcular pelo CEP.') })).toBeDefined()
  expect(await ui.find({ key: 'detalhe' })).toBe(undefined)
  expect((await ui.find({ key: 'editar-detalhe' }))?.props).toMatchObject({ label: 'Edit', hotkey: 'e' })
  await ui.press({ key: 'editar-detalhe' })
  // Um campo de 4 linhas, já preenchido; o texto não aparece repetido acima dele
  expect((await ui.find({ key: 'detalhe' }))?.props).toMatchObject({ label: '+', placeholder: 'Details…', value: 'Calcular pelo CEP.', rows: 4 })
  expect(await ui.find({ type: 'Text', text: exato('Calcular pelo CEP.') })).toBe(undefined)
  expect(await ui.find({ key: 'editar-detalhe' })).toBe(undefined)
  await ui.input({ key: 'detalhe', text: 'Pelo CEP, antes do pagamento.' })
  expect(ler(d, 'CADERNO.md')).toContain('- [ ] frete\n  > Pelo CEP, antes do pagamento.')
  // Salvo, o campo fecha e fica só o texto
  expect(await ui.find({ key: 'detalhe' })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('Pelo CEP, antes do pagamento.') })).toBeDefined()
  expect((await ui.find({ key: 'editar-detalhe' }))?.props.hotkey).toBe('e')
  expect((await ui.find({ key: 'marcar' }))?.text).toBe('Mark done')
  await ui.press({ key: 'marcar' })
  expect(ler(d, 'CADERNO.md')).toContain('- [x] frete')
  expect(await ui.find({ type: 'Text', text: exato('done') })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: exato('●') }))?.props.color).toBe('success')
  expect((await ui.find({ key: 'marcar' }))?.text).toBe('Mark not done')
})

test('tarefa sem detalhe: só o campo vazio, sem Edit', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_DETALHES } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'feitas' })
  await ui.press({ key: 'abrir-t-2' })
  expect((await ui.find({ key: 'detalhe' }))?.props.value).toBe('')
  expect(await ui.find({ type: 'Text', text: exato('No details yet') })).toBe(undefined)
  expect(await ui.find({ key: 'editar-detalhe' })).toBe(undefined)
})

test('só leitura, tarefa sem detalhe: a tela diz que ainda não há detalhes', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n' },
    kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } },
  })
  await ui.press({ key: 'abrir-t-1' })
  expect(await ui.find({ type: 'Text', text: exato('No details yet') })).toBeDefined()
  expect(await ui.find({ key: 'editar-detalhe' })).toBe(undefined)
})

test('Back no meio da edição descarta o campo: ao voltar ao item, aparece o texto de novo', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_DETALHES } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-1' })
  await ui.press({ key: 'editar-detalhe' })
  await ui.press({ key: 'voltar' })
  await ui.press({ key: 'abrir-t-1' })
  expect(await ui.find({ key: 'detalhe' })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('Calcular pelo CEP.') })).toBeDefined()
})

test('abrir uma ideia: detalhe, use as goal e volta à lista', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- cor\n  > Testar o coral.\n' } })
  await ui.press({ key: 'abrir-b-0' })
  expect(await ui.find({ type: 'Text', text: exato('Idea') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Testar o coral.') })).toBeDefined()
  expect((await ui.find({ key: 'usar' }))?.text).toBe('use as goal')
  await ui.press({ key: 'usar' })
  expect(ler(d, 'CADERNO.md')).toContain('## Objetivo\ncor')
  expect(await ui.find({ key: 'voltar' })).toBe(undefined)
  expect(await ui.find({ key: 'aba-tarefas' })).toBeDefined()
})

test('editar o detalhe de uma ideia', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- cor\n' } })
  await ui.press({ key: 'abrir-b-0' })
  await ui.input({ key: 'detalhe', text: 'coral' })
  expect(ler(d, 'CADERNO.md')).toContain('- cor\n  > coral')
})

test('apagar uma ideia pede confirmação', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- a\n- b\n' } })
  await ui.press({ key: 'abrir-b-0' })
  expect((await ui.find({ key: 'apagar' }))?.text).toBe('Delete')
  await ui.press({ key: 'apagar' })
  expect(await ui.find({ type: 'Text', text: exato('Delete?') })).toBeDefined()
  expect((await ui.find({ key: 'apagar-sim' }))?.text).toBe('Yes')
  await ui.press({ key: 'apagar-nao' })
  expect(await ui.find({ key: 'apagar-sim' })).toBe(undefined)
  expect(ler(d, 'CADERNO.md')).toContain('## Backlog\n- a\n- b')
  await ui.press({ key: 'apagar' })
  await ui.press({ key: 'apagar-sim' })
  expect(ler(d, 'CADERNO.md')).toContain('## Backlog\n- b')
  expect(ler(d, 'CADERNO.md')).not.toContain('- a\n')
  expect(await ui.find({ key: 'voltar' })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('b') })).toBeDefined()
})

test('só leitura: a tela do item mostra o detalhe sem campo nem botões de mudar', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': COM_DETALHES },
    kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } },
  })
  await ui.press({ key: 'abrir-t-1' })
  expect(await ui.find({ type: 'Text', text: exato('Calcular pelo CEP.') })).toBeDefined()
  expect(await ui.findAll({ type: 'Input' })).toHaveLength(0)
  expect(await ui.find({ key: 'marcar' })).toBe(undefined)
  await ui.press({ key: 'voltar' })
  await ui.press({ key: 'abrir-b-0' })
  expect(await ui.find({ type: 'Text', text: exato('Testar o coral.') })).toBeDefined()
  expect(await ui.findAll({ type: 'Input' })).toHaveLength(0)
  for (const key of ['apagar', 'usar']) expect(await ui.find({ key })).toBe(undefined)
})

test('em português: a tela do item', PT, async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_DETALHES } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-1' })
  expect((await ui.find({ key: 'voltar' }))?.props.label).toBe('Voltar')
  expect(await ui.find({ type: 'Text', text: exato('Tarefa 1') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('pendente') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Detalhes') })).toBeDefined()
  expect((await ui.find({ key: 'editar-detalhe' }))?.props.label).toBe('Editar')
  await ui.press({ key: 'editar-detalhe' })
  expect((await ui.find({ key: 'detalhe' }))?.props.placeholder).toBe('Detalhes…')
  expect((await ui.find({ key: 'marcar' }))?.text).toBe('Marcar como feita')
  await ui.press({ key: 'voltar' })
  await ui.press({ key: 'abrir-b-1' })
  expect(await ui.find({ type: 'Text', text: exato('Ideia') })).toBeDefined()
  expect((await ui.find({ key: 'detalhe' }))?.props.value).toBe('')
  await ui.press({ key: 'apagar' })
  expect(await ui.find({ type: 'Text', text: exato('Apagar?') })).toBeDefined()
  expect((await ui.find({ key: 'apagar-sim' }))?.text).toBe('Sim')
  expect((await ui.find({ key: 'apagar-nao' }))?.text).toBe('Não')
})

test('o painel tem margem de 5 colunas dos dois lados', async ($, on) => {
  const { ui } = await abrir($, on)
  const raiz = (await ui.findAll({ type: 'Box' }))[0]
  expect(raiz?.props.paddingX).toBe(5)
})

test('Hide done fica em cinza, alinhado à direita', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n' } })
  const botao = await ui.find({ key: 'feitas' })
  expect(botao?.props).toMatchObject({ label: 'Show done (1)', hotkey: 'h' })
  expect((await ui.find({ type: 'Text', text: exato('Show done (1)') }))?.props.color).toBe('inactive')
})

test('o campo New task e o Hide done ficam na mesma linha, um em cada ponta', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n' } })
  await ui.press({ key: 'continuar' })
  const todos = await ui.findAll({})
  const campo = todos.findIndex((el) => el.key === 'nova-tarefa')
  const botao = todos.findIndex((el) => el.key === 'feitas')
  // A linha que abre logo antes do campo e guarda os dois
  let k = campo
  while (k >= 0 && !(todos[k]?.type === 'Box' && todos[k]?.props.justifyContent === 'space-between')) k--
  expect(k).toBeGreaterThanOrEqual(0)
  expect(todos[k]?.props.flexDirection).toBe('row')
  // entre a linha e o campo ficam só a seta ">" e as caixas que a seguram
  expect(campo - k).toBeLessThanOrEqual(6)
  expect(botao).toBeGreaterThan(campo)
  expect(botao - campo).toBeLessThanOrEqual(2)
})

test('só leitura: o Hide done fica sozinho, à direita', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n' },
    kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } },
  })
  const todos = await ui.findAll({})
  const i = todos.findIndex((el) => el.key === 'feitas')
  expect(await ui.find({ key: 'nova-tarefa' })).toBe(undefined)
  expect(todos[i - 1]?.props.justifyContent).toBe('flex-end')
})

test('uma quebra de linha digitada no detalhe vira outra linha "> " no CADERNO.md', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] frete\n' } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-1' })
  await ui.input({ key: 'detalhe', text: 'pelo CEP\nantes do pagamento' })
  expect(ler(d, 'CADERNO.md')).toContain('- [ ] frete\n  > pelo CEP\n  > antes do pagamento\n')
  // a tela do item mostra as duas linhas, e o campo volta com elas para editar
  expect(await ui.find({ type: 'Text', text: exato('pelo CEP\nantes do pagamento') })).toBeDefined()
  await ui.press({ key: 'editar-detalhe' })
  expect((await ui.find({ key: 'detalhe' }))?.props.value).toBe('pelo CEP\nantes do pagamento')
})

test('o objetivo vem depois de "Goal:" em verde', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\ncheckout\n' } })
  const rotulo = await ui.find({ type: 'Text', text: exato('Goal:') })
  expect(rotulo?.props.color).toBe('success')
  const textos = (await ui.findAll({ type: 'Text' })).map((t) => t.text)
  expect(textos[textos.indexOf('Goal:') + 1]).toBe('checkout')
})

test('em português, o rótulo do objetivo é "Objetivo:"', PT, async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\ncheckout\n' } })
  expect((await ui.find({ type: 'Text', text: exato('Objetivo:') }))?.props.color).toBe('success')
})

test('o título Backlog fica na cor da aba ativa', async ($, on) => {
  const { ui } = await abrir($, on)
  expect((await ui.find({ type: 'Text', text: exato('Backlog') }))?.props.color).toBe('claude')
})

test('não há linha logo abaixo das abas, nem em Tasks nem em History', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n' } })
  const depoisDasAbas = async () => {
    const textos = (await ui.findAll({ type: 'Text' })).map((t) => t.text)
    return textos[textos.indexOf('History') + 1] ?? ''
  }
  expect((await depoisDasAbas()).startsWith('─')).toBe(false)
  await ui.press({ key: 'aba-historico' })
  expect((await depoisDasAbas()).startsWith('─')).toBe(false)
})

test('os atalhos ficam no rodapé do painel, à direita', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n' } })
  await ui.press({ key: 'continuar' })
  // O corpo tem pelo menos a altura do painel, e um espaço que cresce empurra o rodapé para baixo
  const raiz = (await ui.findAll({ type: 'Box' }))[0]
  expect(raiz?.props.minHeight).toBe(30)
  const todos = await ui.findAll({})
  const ideia = todos.findIndex((el) => el.key === 'nova-ideia')
  const atalho = todos.findIndex((el) => el.key === 'atalho-tarefa')
  const espaco = todos.findIndex((el, i) => i > ideia && el.type === 'Box' && el.props.flexGrow === 1)
  expect(espaco).toBeGreaterThan(ideia)
  expect(espaco).toBeLessThan(atalho)
  expect(todos[atalho - 1]?.props.justifyContent).toBe('flex-end')
  const ordem = todos.map((el) => el.key).filter(Boolean)
  expect(ordem.slice(-3)).toEqual(['atalho-tarefa', 'atalho-ideia', 'sessoes-anteriores'])
})

test('a seção Tasks vem depois do cabeçalho do objetivo, com o título em laranja e a contagem em cinza', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n- [ ] b\n- [ ] c\n' } })
  await ui.press({ key: 'continuar' })
  const titulo = await ui.find({ type: 'Text', text: exato('Tasks') })
  expect(titulo?.props.color).toBe('claude')
  const textos = (await ui.findAll({ type: 'Text' })).map((t) => t.text)
  const i = textos.indexOf('Tasks')
  expect(textos[i + 1]).toBe('3')
  expect(i).toBeGreaterThan(textos.indexOf(' 1/3'))
  expect(i).toBeLessThan(textos.indexOf('b'))
  expect(textos[i - 1]?.startsWith('─')).toBe(false)
})

test('sem tarefas, a seção Tasks mostra "Nothing to do yet" e não tem contagem', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n' } })
  const textos = (await ui.findAll({ type: 'Text' })).map((t) => t.text)
  const i = textos.indexOf('Tasks')
  expect(i).toBeGreaterThanOrEqual(0)
  expect(textos[i + 1]).toBe('Nothing to do yet')
})

test('em português, a aba é Planejamento e a seção é Tarefas', PT, async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n' } })
  expect(await abaAtiva(ui, ['Planejamento', 'Histórico'])).toBe('Planejamento')
  expect((await ui.find({ type: 'Text', text: exato('Tarefas') }))?.props.color).toBe('claude')
})

// --- Cabeçalho: tempo, alterações, commits e bloqueadas ---

const COM_INICIO = '## Objetivo\nx\n<!-- inicio: 2026-12-05 · branch: feat/x -->\n\n## Tarefas\n- [ ] a\n'

test('o cabeçalho mostra há quanto tempo a sessão começou', async ($, on) => {
  const { ui, relogio } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_INICIO } })
  expect(await ui.find({ type: 'Text', text: exato(' · <1m') })).toBeDefined()
  await relogio.advance(12 * MIN)
  expect(await ui.find({ type: 'Text', text: exato(' · 12m') })).toBeDefined()
  await relogio.advance(88 * MIN)
  expect(await ui.find({ type: 'Text', text: exato(' · 1h 40m') })).toBeDefined()
})

test('o cabeçalho mostra as alterações não commitadas e os commits desde o início do objetivo', async ($, on) => {
  const chamadas: string[] = []
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': COM_INICIO },
    git: { status: ' M a.ts\n?? b.ts\n', commits: 5, chamadas },
  })
  expect((await ui.find({ type: 'Text', text: exato('2 changed') }))?.props.color).toBe('inactive')
  expect((await ui.find({ type: 'Text', text: exato('5 commits') }))?.props.color).toBe('inactive')
  expect(chamadas).toContain('git rev-list --count --since=2026-12-05T00:00:00 HEAD')
})

test('o git é lido no máximo a cada poucos segundos, não a cada desenho', async ($, on) => {
  const chamadas: string[] = []
  const { ui, relogio } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_INICIO }, git: { chamadas } })
  await ui.find({ key: 'aba-historico' })
  await ui.find({ key: 'aba-historico' })
  const status = () => chamadas.filter((c) => c === 'git status --porcelain').length
  expect(status()).toBe(1)
  // o redesenho de cada minuto lê de novo
  await relogio.advance(MIN)
  await ui.find({ key: 'aba-historico' })
  expect(status()).toBe(2)
  // o fim de um turno também, mesmo antes de passar o tempo
  await relogio.advance(1000)
  await $.turn.complete({ turnId: 't1', answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
  await ui.find({ key: 'aba-historico' })
  expect(status()).toBe(3)
})

test('sem alterações, commits nem bloqueadas, a segunda linha do cabeçalho não aparece', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_INICIO } })
  const textos = (await ui.findAll({ type: 'Text' })).map((t) => t.text)
  expect(textos.some((t) => /changed|commit|blocked/.test(t ?? ''))).toBe(false)
})

test('as tarefas bloqueadas aparecem em vermelho no cabeçalho', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [!] a\n- [!] b\n- [ ] c\n' } })
  expect((await ui.find({ type: 'Text', text: exato('2 blocked') }))?.props.color).toBe('error')
})

test('em português: alterações, commits e bloqueadas no singular e no plural', PT, async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n<!-- inicio: 2026-12-05 -->\n\n## Tarefas\n- [!] a\n' },
    git: { status: ' M a.ts\n', commits: 1 },
  })
  expect(await ui.find({ type: 'Text', text: exato('1 alteração') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('1 commit') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('1 bloqueada') })).toBeDefined()
})

test('depois de adicionar uma tarefa, o foco volta ao campo New task (as letras seguem sendo texto)', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n' } })
  expect((await ui.find({ key: 'atalho-ideia' }))?.props.hotkey).toBe('i')
  await ui.input({ key: 'nova-tarefa', text: 'a' })
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBeDefined()
  expect((await ui.find({ key: 'atalho-ideia' }))?.props.hotkey).toBe(undefined)
})

test('o campo New task começa com o foco quando o painel pega o teclado (autoFocus, como no cc-todo)', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n' } })
  expect((await ui.find({ key: 'nova-tarefa' }))?.props.autoFocus).toBe(true)
  expect((await ui.find({ key: 'nova-ideia' }))?.props.autoFocus).toBe(undefined)
})

test('sem objetivo, é o campo do objetivo que começa com o foco', async ($, on) => {
  const { ui } = await abrir($, on)
  expect((await ui.find({ key: 'objetivo' }))?.props.autoFocus).toBe(true)
})

test('depois de guardar uma ideia, o foco volta ao campo New idea', async ($, on) => {
  const { ui } = await abrir($, on)
  await ui.input({ key: 'nova-ideia', text: 'b' })
  expect((await ui.find({ key: 'atalho-tarefa' }))?.props.hotkey).toBe(undefined)
})

test('apagar uma tarefa pela tela dela, com confirmação; as seguintes descem um número', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n- [ ] b\n- [ ] c\n' } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-2' })
  expect((await ui.find({ key: 'apagar' }))?.props.hotkey).toBe('d')
  await ui.press({ key: 'apagar' })
  // a pergunta ainda não apaga
  expect(ler(d, 'CADERNO.md')).toContain('- [ ] b')
  await ui.press({ key: 'apagar-nao' })
  expect(await ui.find({ key: 'apagar' })).toBeDefined()
  await ui.press({ key: 'apagar' })
  await ui.press({ key: 'apagar-sim' })
  expect(ler(d, 'CADERNO.md')).toContain('## Tarefas\n- [ ] a\n- [ ] c\n')
  // volta para a lista, e "c" agora é a tarefa 2
  expect(await ui.find({ key: 'nova-tarefa' })).toBeDefined()
  expect(await ui.find({ key: 't-3' })).toBe(undefined)
  expect(await ui.find({ key: 'abrir-t-2' })).toBeDefined()
})

test('só leitura: a tela da tarefa não oferece apagar', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n' },
    kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } },
  })
  await ui.press({ key: 'abrir-t-1' })
  expect(await ui.find({ key: 'apagar' })).toBe(undefined)
})

test('a tela da tarefa: tipo em laranja, nome, status com o sinal, Details e as ações no pé, à direita', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n- [~] frete\n  > pelo CEP\n' } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-2' })
  const textos = (await ui.findAll({ type: 'Text' })).map((t) => t.text)
  // a ordem: tipo, nome, sinal e status, título Details, o detalhe
  const ordem = ['Task 2', 'frete', '◐', 'in progress', 'Details', 'pelo CEP'].map((x) => textos.indexOf(x))
  expect(ordem.every((i) => i >= 0)).toBe(true)
  expect([...ordem].sort((a, b) => a - b)).toEqual(ordem)
  expect((await ui.find({ type: 'Text', text: exato('Task 2') }))?.props.color).toBe('claude')
  expect((await ui.find({ type: 'Text', text: exato('Details') }))?.props.color).toBe('claude')
  expect((await ui.find({ type: 'Text', text: exato('◐') }))?.props.color).toBe('claude')
  expect((await ui.find({ type: 'Text', text: exato('in progress') }))?.props.color).toBe('inactive')
  // sem linhas no meio: só a do pé, logo acima das ações
  expect(await ui.findAll({ type: 'Text', text: exato('─'.repeat(50)) })).toHaveLength(1)
  const todos = await ui.findAll({})
  const marcar = todos.findIndex((el) => el.key === 'marcar')
  const espaco = todos.findIndex((el) => el.type === 'Box' && el.props.flexGrow === 1)
  expect(espaco).toBeGreaterThan(todos.findIndex((el) => el.type === 'Text' && el.text === 'pelo CEP'))
  expect(espaco).toBeLessThan(marcar)
  // a linha das ações começa logo antes do primeiro botão do rodapé (Edit)
  const primeiro = todos.findIndex((el) => el.key === 'editar-detalhe')
  expect(primeiro).toBeLessThan(marcar)
  expect(todos[primeiro - 1]?.props.justifyContent).toBe('flex-end')
  expect((await ui.findAll({ type: 'Box' }))[0]?.props.minHeight).toBe(30)
})

test('a tela da ideia mostra "Idea" em laranja e não tem linha de status', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- b\n' } })
  await ui.press({ key: 'abrir-b-0' })
  expect((await ui.find({ type: 'Text', text: exato('Idea') }))?.props.color).toBe('claude')
  for (const sinal of ['○', '◐', '●', '⊘']) expect(await ui.find({ type: 'Text', text: exato(sinal) })).toBe(undefined)
})

// --- Notes ---

test('três abas, nesta ordem: Planning, Notes e History', async ($, on) => {
  const { ui } = await abrir($, on)
  const ordem = (await ui.findAll({})).map((el) => el.key).filter((k) => k?.startsWith('aba-'))
  expect(ordem).toEqual(['aba-tarefas', 'aba-notas', 'aba-historico'])
})

test('Notes vazia: o campo de várias linhas já aparece, e Enter grava em "## Notas"', async ($, on) => {
  const { d, ui } = await abrir($, on)
  await ui.press({ key: 'aba-notas' })
  expect(await abaAtiva(ui)).toBe('Notes')
  expect((await ui.find({ key: 'notas' }))?.props).toMatchObject({ placeholder: 'Ideas and insights not ready for the backlog…' })
  expect((await ui.find({ key: 'notas' }))?.props.rows).toBeGreaterThanOrEqual(8)
  await ui.input({ key: 'notas', text: 'um insight\noutro' })
  expect(ler(d, 'CADERNO.md')).toContain('## Notas\num insight\noutro\n')
  // depois de gravar, mostra o texto e o botão de editar
  expect(await ui.find({ key: 'notas' })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('um insight\noutro') })).toBeDefined()
  expect((await ui.find({ key: 'editar-notas' }))?.props).toMatchObject({ label: 'Edit', hotkey: 'e' })
})

test('Notes com texto: Edit abre o campo já preenchido', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Notas\nlembrar X\n' } })
  await ui.press({ key: 'aba-notas' })
  expect(await ui.find({ type: 'Text', text: exato('lembrar X') })).toBeDefined()
  await ui.press({ key: 'editar-notas' })
  expect((await ui.find({ key: 'notas' }))?.props.value).toBe('lembrar X')
  // com o campo em foco, as letras são texto
  expect((await ui.find({ key: 'editar-notas' }))).toBe(undefined)
})

test('só leitura: Notes mostra o texto, sem campo nem Edit', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Notas\nlembrar X\n' },
    kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } },
  })
  await ui.press({ key: 'aba-notas' })
  expect(await ui.find({ type: 'Text', text: exato('lembrar X') })).toBeDefined()
  expect(await ui.find({ key: 'notas' })).toBe(undefined)
  expect(await ui.find({ key: 'editar-notas' })).toBe(undefined)
})

test('em português, a aba é Notas', PT, async ($, on) => {
  const { ui } = await abrir($, on)
  await ui.press({ key: 'aba-notas' })
  expect(await abaAtiva(ui, ['Planejamento', 'Notas', 'Histórico'])).toBe('Notas')
  expect((await ui.find({ key: 'notas' }))?.props.placeholder).toBe('Ideias e insights que ainda não vão para o backlog…')
})

// --- Notes: o editor livre, como no cc-todo ---

test('em tela cheia, Notes é um editor livre: Enter quebra a linha e cada tecla já grava', async ($, on) => {
  const { d, ui } = await abrir($, on, { telaCheia: true })
  await ui.press({ key: 'aba-notas' })
  expect(await ui.find({ key: 'notas' })).toBe(undefined)
  expect(await ui.find({ key: 'editar-notas' })).toBe(undefined)
  expect((await ui.find({ type: 'Client', key: 'editor-notas' }))?.props.module).toBe('hooks/editor-notas.ts')
  for (const k of ['o', 'i', 'return', 'x']) await ui.key({ key: k, in: 'editor-notas' })
  expect(ler(d, 'CADERNO.md')).toContain('## Notas\noi\nx\n')
})

test('o editor livre começa com as notas que já existem e continua de onde estão', async ($, on) => {
  const { d, ui } = await abrir($, on, { telaCheia: true, arquivos: { 'CADERNO.md': '## Notas\nlembrar X\n' } })
  await ui.press({ key: 'aba-notas' })
  // sem o teclado, as notas aparecem como texto
  expect(await ui.find({ in: 'editor-notas', text: 'lembrar X' })).toBeDefined()
  for (const k of ['space', 'e', ' ', 'Y']) await ui.key({ key: k, in: 'editor-notas' })
  expect(ler(d, 'CADERNO.md')).toContain('## Notas\nlembrar X e Y\n')
  await ui.key({ key: 'backspace', in: 'editor-notas' })
  expect(ler(d, 'CADERNO.md')).toContain('## Notas\nlembrar X e\n')
})

test('o cursor do editor aparece com o teclado e some quando outro botão do painel é apertado', async ($, on) => {
  const { ui } = await abrir($, on, { telaCheia: true })
  await ui.press({ key: 'aba-notas' })
  await ui.key({ key: 'a', in: 'editor-notas' })
  const cursor = async () => (await ui.findAll({ in: 'editor-notas', type: 'Text' })).some((t) => t.props.inverse)
  expect(await cursor()).toBe(true)
  await ui.press({ key: 'aba-notas' })
  expect(await cursor()).toBe(false)
})

test('em tela cheia e só leitura, Notes mostra o texto, sem editor', async ($, on) => {
  const { ui } = await abrir($, on, {
    telaCheia: true,
    arquivos: { 'CADERNO.md': '## Notas\nlembrar X\n' },
    kv: { 'trava:/work': { sessao: 'outra', em: HOJE_MS - MIN } },
  })
  await ui.press({ key: 'aba-notas' })
  expect(await ui.find({ type: 'Client' })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('lembrar X') })).toBeDefined()
})

test('New task e New idea começam com ">" na cor dos atalhos, no lugar do "+"', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n' } })
  const todos = await ui.findAll({})
  for (const key of ['nova-tarefa', 'nova-ideia']) {
    const i = todos.findIndex((el) => el.key === key)
    expect(todos[i]?.props.label).toBe(undefined)
    const seta = todos.slice(0, i).reverse().find((el) => el.type === 'Text')
    expect(seta?.text).toBe('>')
    expect(seta?.props.color).toBe('suggestion')
  }
})

// --- Ações no rodapé da tela do item, e Promote ---

test('Edit fica no rodapé da tela do item, junto das outras ações; Back continua no topo', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_DETALHES } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-1' })
  const todos = await ui.findAll({})
  const regua = todos.findIndex((el) => el.type === 'Text' && el.text?.startsWith('─'))
  const editar = todos.findIndex((el) => el.key === 'editar-detalhe')
  expect(todos.findIndex((el) => el.key === 'voltar')).toBeLessThan(regua)
  expect(editar).toBeGreaterThan(regua)
  expect(editar).toBeLessThan(todos.findIndex((el) => el.key === 'marcar'))
})

test('Promote leva a ideia para as tarefas, com o detalhe, e volta à lista', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n\n## Backlog\n- cor\n  > Testar o coral.\n- outra\n' } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-b-0' })
  expect((await ui.find({ key: 'promover' }))?.props).toMatchObject({ label: 'Promote', hotkey: 'p' })
  expect(await ui.find({ key: 'usar' })).toBe(undefined)
  await ui.press({ key: 'promover' })
  const md = ler(d, 'CADERNO.md')
  expect(md).toContain('## Tarefas\n- [ ] a\n- [ ] cor\n  > Testar o coral.\n')
  expect(md).toContain('## Backlog\n- outra\n')
  expect(await ui.find({ key: 'voltar' })).toBe(undefined)
  expect(await ui.find({ key: 'abrir-t-2' })).toBeDefined()
})

test('sem objetivo, a ideia oferece use as goal e não Promote; tarefas nunca têm Promote', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- cor\n' } })
  await ui.press({ key: 'abrir-b-0' })
  expect(await ui.find({ key: 'promover' })).toBe(undefined)
  expect(await ui.find({ key: 'usar' })).toBeDefined()
})

test('em português, Promote é Promover', PT, async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Backlog\n- cor\n' } })
  await ui.press({ key: 'abrir-b-0' })
  expect((await ui.find({ key: 'promover' }))?.props.label).toBe('Promover')
})

// --- Rename ---

test('Rename troca o título da tarefa num campo já preenchido; Enter grava e fecha', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_DETALHES } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-1' })
  expect((await ui.find({ key: 'renomear' }))?.props).toMatchObject({ label: 'Rename', hotkey: 'r' })
  await ui.press({ key: 'renomear' })
  expect((await ui.find({ key: 'titulo' }))?.props.value).toBe('frete')
  expect(await ui.find({ key: 'renomear' })).toBe(undefined)
  await ui.input({ key: 'titulo', text: 'frete grátis' })
  expect(ler(d, 'CADERNO.md')).toContain('- [ ] frete grátis\n  > Calcular pelo CEP.')
  expect(await ui.find({ key: 'titulo' })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('frete grátis') })).toBeDefined()
})

test('Rename também vale para ideias', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- cor\n' } })
  await ui.press({ key: 'abrir-b-0' })
  await ui.press({ key: 'renomear' })
  await ui.input({ key: 'titulo', text: 'cor do header' })
  expect(ler(d, 'CADERNO.md')).toContain('## Backlog\n- cor do header\n')
})

test('Back no meio do Rename descarta o campo', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- cor\n' } })
  await ui.press({ key: 'abrir-b-0' })
  await ui.press({ key: 'renomear' })
  await ui.press({ key: 'voltar' })
  await ui.press({ key: 'abrir-b-0' })
  expect(await ui.find({ key: 'titulo' })).toBe(undefined)
})

test('em português, Rename é Renomear', PT, async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- cor\n' } })
  await ui.press({ key: 'abrir-b-0' })
  expect((await ui.find({ key: 'renomear' }))?.props.label).toBe('Renomear')
})

// --- History: mais informação ---

const COM_HISTORICO = {
  'CADERNO.md': '## Histórico\n- 2026-12-07 · checkout · 1/2 · caderno/sessoes/2026-12-07-checkout.md\n- 2026-12-01 · antiga · 3/3\n',
  'caderno/sessoes/2026-12-07-checkout.md':
    '# checkout\n\n- Data: 2026-12-05 → 2026-12-07\n- Branch: feat/checkout\n- Tarefas: 1/2\n- Commits: 2\n\n## Resumo\nFizemos o resumo.\n\n## Decisões\n- cupom fica para depois\n\n## Tarefas\n- [x] resumo\n- [ ] frete\n',
}

test('cada linha do History mostra o objetivo, uma minibarra de progresso e a data', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: COM_HISTORICO })
  await ui.press({ key: 'aba-historico' })
  expect((await ui.find({ key: 'abrir-h-0' }))?.text).toBe('checkout')
  expect(await ui.find({ type: 'Text', text: exato('━'.repeat(5)) })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato(' 1/2 · Dec 7') })).toBeDefined()
})

test('tocar numa sessão abre a tela dela: branch, datas, resumo, decisões e tarefas; Back volta ao History', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: COM_HISTORICO })
  await ui.press({ key: 'aba-historico' })
  await ui.press({ key: 'abrir-h-0' })
  expect(await ui.find({ key: 'aba-historico' })).toBe(undefined)
  expect((await ui.find({ key: 'voltar' }))?.props.label).toBe('Back')
  expect((await ui.find({ type: 'Text', text: exato('Session') }))?.props.color).toBe('claude')
  expect(await ui.find({ type: 'Text', text: exato('checkout') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('feat/checkout · 2 commits · Dec 5 → Dec 7') })).toBeDefined()
  for (const titulo of ['Summary', 'Decisions', 'Tasks']) {
    expect((await ui.find({ type: 'Text', text: exato(titulo) }))?.props.color).toBe('claude')
  }
  expect(await ui.find({ type: 'Text', text: exato('Fizemos o resumo.') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('cupom fica para depois') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('frete') })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: exato('●') }))?.props.color).toBe('success')
  // só leitura: nada que altere
  expect(await ui.find({ key: 't-1' })).toBe(undefined)
  await ui.press({ key: 'voltar' })
  expect(await abaAtiva(ui)).toBe('History')
})

test('sessão sem arquivo: a tela diz que o arquivo não foi encontrado', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: COM_HISTORICO })
  await ui.press({ key: 'aba-historico' })
  await ui.press({ key: 'abrir-h-1' })
  expect(await ui.find({ type: 'Text', text: exato('antiga') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Session file not found') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('no branch · commits not recorded · Dec 1') })).toBeDefined()
})

test('cada linha do History diz a branch e os commits, e avisa quando não há', async ($, on) => {
  const arquivos = {
    ...COM_HISTORICO,
    'CADERNO.md': COM_HISTORICO['CADERNO.md'] + '- 2026-11-30 · local · 1/1 · caderno/sessoes/local.md\n',
    'caderno/sessoes/local.md': '# local\n\n- Data: 2026-11-30 → 2026-11-30\n- Branch: —\n- Tarefas: 1/1\n- Commits: 0\n\n## Resumo\nr\n',
  }
  const { ui } = await abrir($, on, { arquivos })
  await ui.press({ key: 'aba-historico' })
  expect(await ui.find({ type: 'Text', text: exato('feat/checkout · 2 commits') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('no branch · commits not recorded') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('no branch · no commits') })).toBeDefined()
})

test('em português: sem branch e commits não registrados', PT, async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: COM_HISTORICO })
  await ui.press({ key: 'aba-historico' })
  expect(await ui.find({ type: 'Text', text: exato('sem branch · commits não registrados') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('feat/checkout · 2 commits') })).toBeDefined()
})

test('em português: Sessão, Resumo e Decisões', PT, async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: COM_HISTORICO })
  await ui.press({ key: 'aba-historico' })
  await ui.press({ key: 'abrir-h-0' })
  for (const titulo of ['Sessão', 'Resumo', 'Decisões', 'Tarefas']) expect(await ui.find({ type: 'Text', text: exato(titulo) })).toBeDefined()
})

// --- Cores do tema ---

test('os sinais das tarefas usam as cores do tema, dentro do botão', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n- [~] b\n- [x] c\n- [!] d\n' },
  })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'feitas' })
  const cor = async (sinal: string) => (await ui.find({ type: 'Text', text: exato(sinal) }))?.props.color
  expect(await cor('○')).toBe('inactive')
  expect(await cor('◐')).toBe('claude')
  expect(await cor('●')).toBe('success')
  expect(await cor('⊘')).toBe('error')
  for (const b of await ui.findAll({ type: 'Button' })) expect(b.props.color).toBe(undefined)
})

// --- Tarefa atual ---

test('não há marcador ▸: o status vem do próprio sinal, e ◐ fica laranja', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n- [ ] b\n- [~] c\n' },
  })
  expect(await ui.findAll({ type: 'Text', text: exato('▸') })).toHaveLength(0)
  expect((await ui.find({ type: 'Text', text: exato('◐') }))?.props.color).toBe('claude')
  const ordem = (await ui.findAll({ type: 'Text' })).map((t) => t.text)
  expect(ordem.indexOf('◐')).toBe(ordem.indexOf('c') - 2) // sinal, número, nome
})

// --- Atalhos ---

test('atalhos na lista: h esconde feitas, n e i levam aos campos, p abre o histórico', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n' } })
  await ui.press({ key: 'continuar' })
  expect((await ui.find({ key: 'feitas' }))?.props.hotkey).toBe('h')
  expect((await ui.find({ key: 'atalho-tarefa' }))?.props).toMatchObject({ hotkey: 'n', label: 'New task' })
  expect((await ui.find({ key: 'atalho-ideia' }))?.props).toMatchObject({ hotkey: 'i', label: 'New idea' })
  expect((await ui.find({ key: 'sessoes-anteriores' }))?.props).toMatchObject({ hotkey: 'p', label: 'Past sessions' })
  await ui.press({ key: 'sessoes-anteriores' })
  expect(await abaAtiva(ui)).toBe('History')
})

test('n leva o foco ao campo da nova tarefa, e aí as letras deixam de ser atalhos', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n' } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'atalho-tarefa' })
  expect((await ui.find({ key: 'feitas' }))?.props.hotkey).toBe(undefined)
  expect((await ui.find({ key: 'atalho-ideia' }))?.props.hotkey).toBe(undefined)
})

test('i leva o foco ao campo da nova ideia', async ($, on) => {
  const { ui } = await abrir($, on)
  await ui.press({ key: 'atalho-ideia' })
  expect((await ui.find({ key: 'sessoes-anteriores' }))?.props.hotkey).toBe(undefined)
})

test('atalhos na tela do item: b volta, x marca, u usa, d apaga e y/n confirmam', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n\n## Backlog\n- b\n' } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-1' })
  expect((await ui.find({ key: 'voltar' }))?.props.hotkey).toBe('b')
  expect((await ui.find({ key: 'marcar' }))?.props.hotkey).toBe('x')
  await ui.press({ key: 'voltar' })
  await ui.press({ key: 'abrir-b-0' })
  expect((await ui.find({ key: 'apagar' }))?.props.hotkey).toBe('d')
  await ui.press({ key: 'apagar' })
  expect((await ui.find({ key: 'apagar-sim' }))?.props.hotkey).toBe('y')
  expect((await ui.find({ key: 'apagar-nao' }))?.props.hotkey).toBe('n')
})

test('atalho u na tela de uma ideia, quando não há objetivo', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- b\n' } })
  await ui.press({ key: 'abrir-b-0' })
  expect((await ui.find({ key: 'usar' }))?.props.hotkey).toBe('u')
})

// --- Movimento ---

test('a tarefa recém-feita brilha por um segundo, à vista mesmo com as feitas escondidas, e depois some', async ($, on) => {
  const { ui, relogio } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n- [ ] b\n' } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 't-1' })
  expect((await ui.find({ type: 'Text', text: exato('a') }))?.props.color).toBe('claude')
  await relogio.advance(1000)
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBe(undefined)
})

test('com as feitas à mostra, a recém-feita fica riscada e cinza depois do brilho', async ($, on) => {
  const { ui, relogio } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] z\n- [ ] a\n' } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'feitas' })
  await ui.press({ key: 't-2' })
  await relogio.advance(1000)
  const depois = await ui.find({ type: 'Text', text: exato('a') })
  expect(depois?.props.color).toBe('inactive')
  expect(depois?.props.strikethrough).toBe(true)
})

test('a barra desliza até o novo tamanho', async ($, on) => {
  const { ui, relogio } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n- [ ] b\n' } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 't-1' })
  expect(await ui.find({ type: 'Text', text: exato('━'.repeat(23)) })).toBe(undefined)
  await relogio.advance(500)
  expect(await ui.find({ type: 'Text', text: exato('━'.repeat(23)) })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato(' 1/2') })).toBeDefined()
})

test('enquanto o Claude trabalha, o ◐ das tarefas em andamento pisca devagar, e para no fim do turno', async ($, on) => {
  const { ui, relogio } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [~] a\n- [ ] b\n' } })
  const cor = async () => (await ui.find({ type: 'Text', text: exato('◐') }))?.props.color
  const corPendente = async () => (await ui.find({ type: 'Text', text: exato('○') }))?.props.color
  expect(await cor()).toBe('claude')
  await $.turn.start({ text: 'oi', turnId: 't1' })
  await relogio.advance(700)
  expect(await cor()).toBe('inactive')
  expect(await corPendente()).toBe('inactive')
  await relogio.advance(700)
  expect(await cor()).toBe('claude')
  await relogio.advance(700)
  await $.turn.complete({ turnId: 't1', answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
  expect(await cor()).toBe('claude')
  await relogio.advance(2000)
  expect(await cor()).toBe('claude')
})

test('turnos de subagentes não fazem o ◐ piscar', async ($, on) => {
  const { ui, relogio } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [~] a\n' } })
  await $.turn.start({ text: '', turnId: 't2', agentId: 'sub' })
  await relogio.advance(700)
  expect((await ui.find({ type: 'Text', text: exato('◐') }))?.props.color).toBe('claude')
})

// --- Som ---

test('som: um tique a cada tarefa feita e um acorde quando todas terminam', async ($, on) => {
  const { ui, sons } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n- [ ] b\n' } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 't-1' })
  expect(sons).toEqual(['sons/tique.wav'])
  await ui.press({ key: 't-1' })
  expect(sons).toEqual(['sons/tique.wav'])
  await $.tool.call({ tool: 'mcp__caderno__tarefa_marcar', numero: 1, estado: 'feita' })
  await $.tool.call({ tool: 'mcp__caderno__tarefa_marcar', numero: 2, estado: 'feita' })
  expect(sons).toEqual(['sons/tique.wav', 'sons/tique.wav', 'sons/acorde.wav'])
})

test('som: um acorde quando a sessão fecha', async ($, on) => {
  const { sons } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n' } })
  await $.tool.call({ tool: 'mcp__caderno__fechar', resumo: 'r' })
  expect(sons).toEqual(['sons/acorde.wav'])
})

test('som desligado pela opção Sons', { options: { sons: false } }, async ($, on) => {
  const { ui, sons } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n' } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 't-1' })
  expect(sons).toEqual([])
})

// --- Outros mods ---

test('o painel de outro mod passa adiante', async ($, on) => {
  await abrir($, on)
  const outro = await $.ui.mount({ ...PANE, plugin: 'outro', requestId: 'outro' })
  expect(await outro.keepsBeneath()).toBe(true)
})
