import type { Caderno, DadosSessao, Estado, Ideia, LinhaHistorico, Objetivo, Tarefa } from './tipos'

export const CADERNO_VAZIO: Caderno = Object.freeze({
  objetivo: null,
  tarefas: [],
  backlog: [],
  historico: [],
  notas: '',
  extras: '',
}) as Caderno

// O que se grava numa seção vazia; o antigo, em português, também é lido
const NENHUM = '_(none)_'
const VAZIOS = new Set([NENHUM, '_(nenhum)_'])

export const MARCADOR: Record<Estado, string> = { pendente: ' ', andamento: '~', feita: 'x', bloqueada: '!' }

const ESTADO_DO_MARCADOR: Record<string, Estado> = { ' ': 'pendente', '~': 'andamento', x: 'feita', X: 'feita', '!': 'bloqueada' }

// Os títulos das seções: o primeiro é o que se grava (Slate, em inglês); os outros, do
// formato antigo do caderno, em português, continuam sendo lidos.
const SECAO = {
  objetivo: ['Goal', 'Objetivo'],
  tarefas: ['Tasks', 'Tarefas'],
  backlog: ['Backlog'],
  notas: ['Notes', 'Notas'],
  historico: ['History', 'Histórico'],
} as const

/** Normaliza o título de uma seção para comparar: minúsculas, sem acentos. */
function chave(titulo: string): string {
  return titulo.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function semFimEmBranco(linhas: string[]): string[] {
  const copia = [...linhas]
  while (copia.length > 0 && (copia.at(-1) ?? '').trim() === '') copia.pop()
  while (copia.length > 0 && (copia[0] ?? '').trim() === '') copia.shift()
  return copia
}

function lerObjetivo(linhas: string[]): Objetivo | null {
  let texto = ''
  const meta: Record<string, string> = {}
  for (const linha of linhas) {
    const t = linha.trim()
    if (t === '' || VAZIOS.has(t)) continue
    const comentario = /^<!--(.*)-->$/.exec(t)
    if (comentario) {
      for (const parte of (comentario[1] ?? '').split('·')) {
        const m = /^\s*([^:]+):\s*(.*?)\s*$/.exec(parte)
        if (m) meta[chave(m[1] ?? '')] = m[2] ?? ''
      }
      continue
    }
    texto = texto === '' ? t : texto + ' ' + t
  }
  if (texto === '') return null
  const objetivo: Objetivo = { texto, inicio: meta.started ?? meta.inicio ?? '' }
  if (meta.branch) objetivo.branch = meta.branch
  return objetivo
}

/**
 * Os itens de uma lista. Aceita o que se escreve à mão: uma linha sem marcador logo
 * abaixo de um item continua esse item; uma linha solta vira um item próprio.
 */
function itens(linhas: string[]): Ideia[] {
  const saida: Ideia[] = []
  let continua = false
  for (const linha of linhas) {
    const t = linha.trim()
    if (t === '' || VAZIOS.has(t)) {
      continua = false
      continue
    }
    const ultimo = saida[saida.length - 1]
    // Uma linha "> " logo abaixo de um item é o detalhe dele; ">" sozinho é uma linha em branco
    const detalhe = /^\s*>(?: ?(.*))?$/.exec(linha)
    if (detalhe && continua && ultimo) {
      const d = (detalhe[1] ?? '').trimEnd()
      if (d || ultimo.detalhe) ultimo.detalhe = ultimo.detalhe !== undefined ? ultimo.detalhe + '\n' + d : d
      continue
    }
    const m = /^[-*]\s+(.*)$/.exec(t)
    if (m) saida.push({ texto: m[1] ?? '' })
    else if (continua && ultimo) ultimo.texto += ' ' + t
    else saida.push({ texto: t })
    continua = true
  }
  return saida
}

/** A linha do item e, quando há detalhe, uma linha "> " para cada linha dele. */
function comDetalhe(linha: string, detalhe?: string): string[] {
  return detalhe ? [linha, ...detalhe.split('\n').map((l) => (l ? '  > ' + l : '  >'))] : [linha]
}

function lerTarefas(linhas: string[]): Tarefa[] {
  const saida: Tarefa[] = []
  for (const { texto, detalhe } of itens(linhas)) {
    const m = /^\[([ ~xX!])\]\s+(.*)$/.exec(texto)
    const tarefa: Tarefa = m ? { texto: m[2] ?? '', estado: ESTADO_DO_MARCADOR[m[1] ?? ' '] ?? 'pendente' } : { texto, estado: 'pendente' }
    if (detalhe) tarefa.detalhe = detalhe
    saida.push(tarefa)
  }
  return saida
}

function lerHistorico(linhas: string[]): LinhaHistorico[] {
  const saida: LinhaHistorico[] = []
  for (const { texto: item } of itens(linhas)) {
    // O objetivo pode ter " · ": o progresso é o último campo "f/t", lido da direita.
    const partes = item.split(' · ').map((p) => p.trim())
    let k = partes.length - 1
    while (k >= 2 && !/^\d+\/\d+$/.test(partes[k] ?? '')) k--
    if (k < 2) continue
    const [feitas = 0, total = 0] = (partes[k] ?? '').split('/').map(Number)
    const linha: LinhaHistorico = { data: partes[0] ?? '', objetivo: partes.slice(1, k).join(' · '), feitas, total }
    if (k < partes.length - 1) linha.arquivo = partes.slice(k + 1).join(' · ')
    saida.push(linha)
  }
  return saida
}

/** Qual seção conhecida um título é, em inglês ou em português; undefined para as outras. */
function qualSecao(titulo: string): keyof typeof SECAO | undefined {
  const k = chave(titulo)
  return (Object.keys(SECAO) as (keyof typeof SECAO)[]).find((s) => SECAO[s].some((nome) => chave(nome) === k))
}

export function lerCaderno(md: string): Caderno {
  const secoes: { titulo: string; linhas: string[] }[] = []
  const topo: string[] = []
  for (const linha of md.replace(/\r\n/g, '\n').split('\n')) {
    const titulo = /^##\s+(.*)$/.exec(linha)
    if (titulo) secoes.push({ titulo: (titulo[1] ?? '').trim(), linhas: [] })
    else if (secoes.length > 0) secoes.at(-1)?.linhas.push(linha)
    else if (!/^#\s+(Caderno|Slate)\s*$/i.test(linha.trim())) topo.push(linha)
  }
  // Texto escrito antes da primeira seção vai para as notas, depois do que já estava lá.
  if (topo.some((l) => l.trim() !== '')) secoes.push({ titulo: 'Notes', linhas: topo })

  const caderno: Caderno = { objetivo: null, tarefas: [], backlog: [], historico: [], notas: '', extras: '' }
  const extras: string[] = []
  for (const secao of secoes) {
    switch (qualSecao(secao.titulo)) {
      case 'objetivo':
        caderno.objetivo = lerObjetivo(secao.linhas)
        break
      case 'tarefas':
        caderno.tarefas = lerTarefas(secao.linhas)
        break
      case 'backlog':
        caderno.backlog = itens(secao.linhas)
        break
      case 'notas': {
        const texto = semFimEmBranco(secao.linhas).join('\n')
        if (texto) caderno.notas = caderno.notas ? caderno.notas + '\n\n' + texto : texto
        break
      }
      case 'historico':
        caderno.historico = lerHistorico(secao.linhas)
        break
      default:
        extras.push(['## ' + secao.titulo, ...semFimEmBranco(secao.linhas)].join('\n'))
    }
  }
  caderno.extras = extras.join('\n\n')
  return caderno
}

function escreverObjetivo(o: Objetivo | null): string[] {
  if (!o) return [NENHUM]
  const meta: string[] = []
  if (o.inicio) meta.push('started: ' + o.inicio)
  if (o.branch) meta.push('branch: ' + o.branch)
  return meta.length > 0 ? [o.texto, '<!-- ' + meta.join(' · ') + ' -->'] : [o.texto]
}

function lista(linhas: string[]): string[] {
  return linhas.length > 0 ? linhas : [NENHUM]
}

/** Uma tarefa como linha de lista, com o detalhe embaixo quando houver. */
export function linhaTarefa(t: Tarefa): string[] {
  return comDetalhe(`- [${MARCADOR[t.estado]}] ${t.texto}`, t.detalhe)
}

export function escreverCaderno(c: Caderno): string {
  const blocos = [
    '# Slate',
    ['## Goal', ...escreverObjetivo(c.objetivo)].join('\n'),
    ['## Tasks', ...lista(c.tarefas.flatMap(linhaTarefa))].join('\n'),
    ['## Backlog', ...lista(c.backlog.flatMap((b) => comDetalhe('- ' + b.texto, b.detalhe)))].join('\n'),
    ...((c.notas ?? '').trim() ? ['## Notes\n' + c.notas.trim()] : []),
    [
      '## History',
      ...lista(
        c.historico.map((h) =>
          ['- ' + h.data, h.objetivo, `${h.feitas}/${h.total}`, ...(h.arquivo ? [h.arquivo] : [])].join(' · '),
        ),
      ),
    ].join('\n'),
  ]
  if (c.extras.trim() !== '') blocos.push(c.extras.trim())
  return blocos.join('\n\n') + '\n'
}

/** Lê o arquivo que o /end grava (slate/sessions/…md, ou o antigo caderno/sessoes/…md) para o History. */
export function lerSessao(md: string): DadosSessao {
  const linhas = md.replace(/\r\n?/g, '\n').split('\n')
  const secoes: Record<string, string[]> = {}
  let atual = ''
  const cabeca: string[] = []
  for (const l of linhas) {
    const m = /^##\s+(.+?)\s*$/.exec(l)
    if (m) {
      atual = chave(m[1] ?? '')
      secoes[atual] = []
    } else if (atual) secoes[atual]?.push(l)
    else cabeca.push(l)
  }
  const dados: DadosSessao = { resumo: '', decisoes: [], tarefas: [] }
  for (const l of cabeca) {
    const data = /^- (?:Date|Data):\s*(\S+)\s*→\s*(\S+)/.exec(l)
    if (data) {
      if (data[1] !== '?') dados.inicio = data[1]
      dados.fim = data[2]
    }
    const branch = /^- Branch:\s*(.+?)\s*$/.exec(l)
    if (branch && branch[1] !== '—') dados.branch = branch[1]
    const commits = /^- Commits:\s*(\d+)\s*$/.exec(l)
    if (commits) dados.commits = Number(commits[1])
  }
  // Cada seção em inglês (Slate) ou em português (o formato antigo)
  const secao = (...nomes: string[]) => nomes.map((n) => secoes[chave(n)]).find(Boolean) ?? []
  const resumo = semFimEmBranco(secao('Summary', 'Resumo')).join('\n')
  if (resumo !== '_no summary_' && resumo !== '_sem resumo_') dados.resumo = resumo
  dados.decisoes = secao('Decisions', 'Decisões').filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim())
  // As tarefas têm o mesmo formato das do caderno: o mesmo leitor serve
  dados.tarefas = lerCaderno(['## Tasks', ...secao('Tasks', 'Tarefas')].join('\n')).tarefas
  // Campos ausentes ficam de fora, para a comparação ficar limpa
  return Object.fromEntries(Object.entries(dados).filter(([, v]) => v !== undefined)) as DadosSessao
}
