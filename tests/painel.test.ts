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

async function abrir($, on, o: { arquivos?: Record<string, string>; kv?: Record<string, unknown> } = {}) {
  const d = disco(on, o.arquivos)
  store(on, o.kv)
  sessao(on)
  git(on, { branch: 'feat/x' })
  mock.clock(on, { now: HOJE_MS })
  on('tool.register', () => ({ value: undefined }))
  on('command.register', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', () => ({ cwd: '/work' }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  const ui = await $.ui.mount(PANE)
  return { d, ui }
}

/** Um texto exato do painel, para não casar por pedaço com outro. */
const exato = (t: string) => new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '$')

/** A aba ativa: a única com o rótulo sublinhado. */
async function abaAtiva(ui, nomes = ['Tasks', 'History']): Promise<string | undefined> {
  for (const nome of nomes) {
    const t = await ui.find({ type: 'Text', text: exato(nome) })
    if (t?.props.underline) return nome
  }
  return undefined
}

// --- Abas ---

test('abre na aba Tasks, com duas abas e a seta de recolher', async ($, on) => {
  const { ui } = await abrir($, on)
  expect(await ui.find({ key: 'aba-tarefas' })).toBeDefined()
  expect(await ui.find({ key: 'aba-historico' })).toBeDefined()
  expect(await ui.find({ key: 'aba-backlog' })).toBe(undefined)
  expect(await ui.find({ key: 'aba-sessao' })).toBe(undefined)
  expect((await ui.find({ key: 'recolher' }))?.text).toBe('▾')
  expect(await abaAtiva(ui)).toBe('Tasks')
})

test('a aba ativa tem o sublinhado laranja e a outra fica apagada', async ($, on) => {
  const { ui } = await abrir($, on)
  const ativa = await ui.find({ type: 'Text', text: exato('Tasks') })
  expect(ativa?.props).toMatchObject({ bold: true, underline: true, color: '#e8825a' })
  const outra = await ui.find({ type: 'Text', text: exato('History') })
  expect(outra?.props.dimColor).toBe(true)
  expect(outra?.props.underline).toBeFalsy()
})

test('trocar de aba mostra o conteúdo daquela aba', async ($, on) => {
  const { ui } = await abrir($, on)
  await ui.press({ key: 'aba-historico' })
  expect(await abaAtiva(ui)).toBe('History')
  expect(await ui.find({ key: 'objetivo' })).toBe(undefined)
  expect(await ui.find({ key: 'nova-ideia' })).toBe(undefined)
  await ui.press({ key: 'aba-tarefas' })
  expect(await abaAtiva(ui)).toBe('Tasks')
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

test('sem objetivo: o campo fica numa caixa arredondada, com + e um exemplo', async ($, on) => {
  const { ui } = await abrir($, on)
  const campo = await ui.find({ key: 'objetivo' })
  expect(campo?.props).toMatchObject({ label: '+', placeholder: 'What is the goal of this session?' })
  const caixa = (await ui.findAll({ type: 'Box' })).find((b) => b.props.borderStyle === 'round')
  expect(caixa?.props.borderColor).toBe('#7a7fd0')
})

test('sem objetivo: definir o objetivo mostra o cartão com branch, data e nada por fazer', async ($, on) => {
  const { d, ui } = await abrir($, on)
  await ui.input({ key: 'objetivo', text: 'checkout' })
  expect(ler(d, 'CADERNO.md')).toContain('## Objetivo\ncheckout')
  const titulo = await ui.find({ type: 'Text', text: exato('checkout') })
  expect(titulo?.props.bold).toBe(true)
  expect(await ui.find({ type: 'Text', text: exato('feat/x · since Dec 7') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Nothing to do yet') })).toBeDefined()
  expect(await ui.find({ key: 'objetivo' })).toBe(undefined)
  expect((await ui.find({ key: 'nova-tarefa' }))?.props).toMatchObject({ label: '+', placeholder: 'New task…' })
})

test('o objetivo fica num cartão de borda arredondada', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n' } })
  await ui.press({ key: 'continuar' })
  const cartoes = (await ui.findAll({ type: 'Box' })).filter((b) => b.props.borderStyle === 'round')
  expect(cartoes.length).toBe(3) // o cartão do objetivo, a caixa da nova tarefa e a da nova ideia
})

test('a barra de progresso mostra feitas e total', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n- [ ] b\n' },
  })
  expect(await ui.find({ type: 'Text', text: exato('━'.repeat(10)) })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('─'.repeat(10)) })).toBeDefined()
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

test('esconder e mostrar as tarefas feitas', async ($, on) => {
  const { ui } = await abrir($, on, {
    arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n- [ ] b\n- [x] c\n' },
  })
  await ui.press({ key: 'continuar' })
  expect((await ui.find({ key: 'feitas' }))?.text).toBe('Hide done')
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBeDefined()
  await ui.press({ key: 'feitas' })
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('c') })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: exato('b') })).toBeDefined()
  expect((await ui.find({ key: 'feitas' }))?.text).toBe('Show done (2)')
  await ui.press({ key: 'feitas' })
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBeDefined()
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
  await ui.press({ key: 'feitas' })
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

test('o backlog fica na aba Tasks, abaixo das tarefas', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [ ] a\n\n## Backlog\n- b\n- c\n' } })
  await ui.press({ key: 'continuar' })
  expect(await ui.find({ type: 'Text', text: exato('Backlog (2)') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('b') })).toBeDefined()
  expect(await ui.find({ key: 'nova-ideia' })).toBeDefined()
  const ordem = (await ui.findAll({})).map((el) => el.key ?? el.text)
  expect(ordem.indexOf('nova-tarefa')).toBeLessThan(ordem.indexOf('Backlog (2)'))
  expect(ordem.indexOf('Backlog (2)')).toBeLessThan(ordem.indexOf('nova-ideia'))
  expect(ordem.indexOf('nova-ideia')).toBeLessThan(ordem.indexOf('sessoes-anteriores'))
})

test('backlog vazio: mensagem amigável e o campo de nova ideia', async ($, on) => {
  const { ui } = await abrir($, on)
  expect(await ui.find({ type: 'Text', text: exato('Backlog') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('No ideas saved yet') })).toBeDefined()
  expect((await ui.find({ key: 'nova-ideia' }))?.props).toMatchObject({ label: '+', placeholder: 'New idea…' })
})

test('guardar uma ideia no backlog', async ($, on) => {
  const { d, ui } = await abrir($, on)
  await ui.input({ key: 'nova-ideia', text: 'cor' })
  expect(ler(d, 'CADERNO.md')).toContain('## Backlog\n- cor')
  expect(await ui.find({ type: 'Text', text: exato('cor') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Backlog (1)') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('No ideas saved yet') })).toBe(undefined)
})

test('sem objetivo: um item do backlog vira o objetivo', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Backlog\n- a\n- b\n' } })
  expect((await ui.find({ key: 'b-1' }))?.text).toBe('use as goal')
  await ui.press({ key: 'b-1' })
  const md = ler(d, 'CADERNO.md') as string
  expect(md).toContain('## Objetivo\nb')
  expect(md).toContain('## Backlog\n- a\n')
  expect((await ui.find({ type: 'Text', text: exato('b') }))?.props.bold).toBe(true)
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
  expect(await ui.find({ type: 'Text', text: exato('Dec 5 · 5/8') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('d') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('No closed sessions yet') })).toBe(undefined)
})

// --- Recolher ---

test('a seta recolhe o painel numa linha, e tocar nela abre de novo', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': '## Objetivo\nx\n\n## Tarefas\n- [x] a\n- [ ] b\n' } })
  await ui.press({ key: 'recolher' })
  expect(await ui.find({ key: 'aba-tarefas' })).toBe(undefined)
  expect(await ui.find({ key: 't-1' })).toBe(undefined)
  expect((await ui.find({ key: 'expandir' }))?.text).toBe('▸ Caderno 1/2')
  await ui.press({ key: 'expandir' })
  expect(await ui.find({ key: 'expandir' })).toBe(undefined)
  expect(await ui.find({ key: 'aba-tarefas' })).toBeDefined()
})

// --- Só leitura ---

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
  await ui.press({ key: 'feitas' })
  expect(await ui.find({ type: 'Text', text: exato('a') })).toBe(undefined)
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
  expect(await abaAtiva(ui, ['Tarefas', 'Histórico'])).toBe('Tarefas')
  expect((await ui.find({ key: 'objetivo' }))?.props.placeholder).toBe('Qual é o objetivo desta sessão?')
  expect(await ui.find({ type: 'Text', text: exato('Nenhuma ideia guardada') })).toBeDefined()
  expect((await ui.find({ key: 'nova-ideia' }))?.props.placeholder).toBe('Nova ideia…')
  expect((await ui.find({ key: 'sessoes-anteriores' }))?.text).toBe('Sessões anteriores')
  await ui.press({ key: 'aba-historico' })
  expect(await abaAtiva(ui, ['Tarefas', 'Histórico'])).toBe('Histórico')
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
  expect((await ui.find({ key: 'feitas' }))?.text).toBe('Esconder feitas')
  await ui.press({ key: 'feitas' })
  expect((await ui.find({ key: 'feitas' }))?.text).toBe('Mostrar feitas (1)')
  await ui.press({ key: 'aba-historico' })
  expect(await ui.find({ type: 'Text', text: exato('05/12 · 1/2') })).toBeDefined()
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
  expect((await ui.find({ key: 'voltar' }))?.text).toBe('‹ Back')
  expect((await ui.find({ type: 'Text', text: exato('frete') }))?.props.bold).toBe(true)
  expect(await ui.find({ type: 'Text', text: exato('Task 1 · pending') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Calcular pelo CEP.') })).toBeDefined()
  await ui.press({ key: 'voltar' })
  expect(await ui.find({ key: 'voltar' })).toBe(undefined)
  expect(await ui.find({ key: 'aba-tarefas' })).toBeDefined()
})

test('na tela da tarefa: editar o detalhe e marcar como feita', async ($, on) => {
  const { d, ui } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_DETALHES } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-1' })
  expect((await ui.find({ key: 'detalhe' }))?.props).toMatchObject({ label: '+', placeholder: 'Details…', value: 'Calcular pelo CEP.' })
  await ui.input({ key: 'detalhe', text: 'Pelo CEP, antes do pagamento.' })
  expect(ler(d, 'CADERNO.md')).toContain('- [ ] frete\n  > Pelo CEP, antes do pagamento.')
  expect(await ui.find({ type: 'Text', text: exato('Pelo CEP, antes do pagamento.') })).toBeDefined()
  expect((await ui.find({ key: 'marcar' }))?.text).toBe('Mark done')
  await ui.press({ key: 'marcar' })
  expect(ler(d, 'CADERNO.md')).toContain('- [x] frete')
  expect(await ui.find({ type: 'Text', text: exato('Task 1 · done') })).toBeDefined()
  expect((await ui.find({ key: 'marcar' }))?.text).toBe('Mark not done')
})

test('tarefa sem detalhe: a tela diz que ainda não há detalhes', async ($, on) => {
  const { ui } = await abrir($, on, { arquivos: { 'CADERNO.md': COM_DETALHES } })
  await ui.press({ key: 'continuar' })
  await ui.press({ key: 'abrir-t-2' })
  expect(await ui.find({ type: 'Text', text: exato('No details yet') })).toBeDefined()
  expect((await ui.find({ key: 'detalhe' }))?.props.value).toBe('')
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
  expect((await ui.find({ key: 'voltar' }))?.text).toBe('‹ Voltar')
  expect(await ui.find({ type: 'Text', text: exato('Tarefa 1 · pendente') })).toBeDefined()
  expect((await ui.find({ key: 'detalhe' }))?.props.placeholder).toBe('Detalhes…')
  expect((await ui.find({ key: 'marcar' }))?.text).toBe('Marcar como feita')
  await ui.press({ key: 'voltar' })
  await ui.press({ key: 'abrir-b-1' })
  expect(await ui.find({ type: 'Text', text: exato('Ideia') })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: exato('Sem detalhes ainda') })).toBeDefined()
  await ui.press({ key: 'apagar' })
  expect(await ui.find({ type: 'Text', text: exato('Apagar?') })).toBeDefined()
  expect((await ui.find({ key: 'apagar-sim' }))?.text).toBe('Sim')
  expect((await ui.find({ key: 'apagar-nao' }))?.text).toBe('Não')
})

// --- Outros mods ---

test('o painel de outro mod passa adiante', async ($, on) => {
  await abrir($, on)
  const outro = await $.ui.mount({ ...PANE, plugin: 'outro', requestId: 'outro' })
  expect(await outro.keepsBeneath()).toBe(true)
})
