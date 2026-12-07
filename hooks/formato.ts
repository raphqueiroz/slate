import type { Caderno, Estado, LinhaHistorico, Objetivo, Tarefa } from './tipos'

export const CADERNO_VAZIO: Caderno = Object.freeze({
  objetivo: null,
  tarefas: [],
  backlog: [],
  historico: [],
  extras: '',
}) as Caderno

const NENHUM = '_(nenhum)_'

export const MARCADOR: Record<Estado, string> = { pendente: ' ', andamento: '~', feita: 'x', bloqueada: '!' }

const ESTADO_DO_MARCADOR: Record<string, Estado> = { ' ': 'pendente', '~': 'andamento', x: 'feita', X: 'feita', '!': 'bloqueada' }

const SECAO = { objetivo: 'objetivo', tarefas: 'tarefas', backlog: 'backlog', historico: 'histórico' } as const

/** Normaliza o título de uma seção para comparar: minúsculas, sem acentos. */
function chave(titulo: string): string {
  return titulo.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function semFimEmBranco(linhas: string[]): string[] {
  const copia = [...linhas]
  while (copia.length > 0 && copia[copia.length - 1].trim() === '') copia.pop()
  while (copia.length > 0 && copia[0].trim() === '') copia.shift()
  return copia
}

function lerObjetivo(linhas: string[]): Objetivo | null {
  let texto = ''
  const meta: Record<string, string> = {}
  for (const linha of linhas) {
    const t = linha.trim()
    if (t === '' || t === NENHUM) continue
    const comentario = /^<!--(.*)-->$/.exec(t)
    if (comentario) {
      for (const parte of comentario[1].split('·')) {
        const m = /^\s*([^:]+):\s*(.*?)\s*$/.exec(parte)
        if (m) meta[chave(m[1])] = m[2]
      }
      continue
    }
    if (texto === '') texto = t
  }
  if (texto === '') return null
  const objetivo: Objetivo = { texto, inicio: meta.inicio ?? '' }
  if (meta.branch) objetivo.branch = meta.branch
  return objetivo
}

function itens(linhas: string[]): string[] {
  const saida: string[] = []
  for (const linha of linhas) {
    const m = /^\s*[-*]\s+(.*\S)\s*$/.exec(linha)
    if (m && m[1] !== NENHUM) saida.push(m[1])
  }
  return saida
}

function lerTarefas(linhas: string[]): Tarefa[] {
  const saida: Tarefa[] = []
  for (const item of itens(linhas)) {
    const m = /^\[([ ~xX!])\]\s+(.*)$/.exec(item)
    if (m) saida.push({ texto: m[2], estado: ESTADO_DO_MARCADOR[m[1]] })
  }
  return saida
}

function lerHistorico(linhas: string[]): LinhaHistorico[] {
  const saida: LinhaHistorico[] = []
  for (const item of itens(linhas)) {
    const partes = item.split(' · ')
    if (partes.length < 3) continue
    const progresso = /^(\d+)\/(\d+)$/.exec(partes[2].trim())
    if (!progresso) continue
    const linha: LinhaHistorico = {
      data: partes[0].trim(),
      objetivo: partes[1].trim(),
      feitas: Number(progresso[1]),
      total: Number(progresso[2]),
    }
    if (partes[3]) linha.arquivo = partes.slice(3).join(' · ').trim()
    saida.push(linha)
  }
  return saida
}

export function lerCaderno(md: string): Caderno {
  const secoes: { titulo: string; linhas: string[] }[] = []
  for (const linha of md.replace(/\r\n/g, '\n').split('\n')) {
    const titulo = /^##\s+(.*)$/.exec(linha)
    if (titulo) secoes.push({ titulo: titulo[1].trim(), linhas: [] })
    else if (secoes.length > 0) secoes[secoes.length - 1].linhas.push(linha)
  }

  const caderno: Caderno = { objetivo: null, tarefas: [], backlog: [], historico: [], extras: '' }
  const extras: string[] = []
  for (const secao of secoes) {
    switch (chave(secao.titulo)) {
      case chave(SECAO.objetivo):
        caderno.objetivo = lerObjetivo(secao.linhas)
        break
      case chave(SECAO.tarefas):
        caderno.tarefas = lerTarefas(secao.linhas)
        break
      case chave(SECAO.backlog):
        caderno.backlog = itens(secao.linhas)
        break
      case chave(SECAO.historico):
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
  if (o.inicio) meta.push('inicio: ' + o.inicio)
  if (o.branch) meta.push('branch: ' + o.branch)
  return meta.length > 0 ? [o.texto, '<!-- ' + meta.join(' · ') + ' -->'] : [o.texto]
}

function lista(linhas: string[]): string[] {
  return linhas.length > 0 ? linhas : [NENHUM]
}

export function escreverCaderno(c: Caderno): string {
  const blocos = [
    '# Caderno',
    ['## Objetivo', ...escreverObjetivo(c.objetivo)].join('\n'),
    ['## Tarefas', ...lista(c.tarefas.map((t) => `- [${MARCADOR[t.estado]}] ${t.texto}`))].join('\n'),
    ['## Backlog', ...lista(c.backlog.map((b) => '- ' + b))].join('\n'),
    [
      '## Histórico',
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
