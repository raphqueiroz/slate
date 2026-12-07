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
    texto = texto === '' ? t : texto + ' ' + t
  }
  if (texto === '') return null
  const objetivo: Objetivo = { texto, inicio: meta.inicio ?? '' }
  if (meta.branch) objetivo.branch = meta.branch
  return objetivo
}

/**
 * Os itens de uma lista. Aceita o que se escreve à mão: uma linha sem marcador logo
 * abaixo de um item continua esse item; uma linha solta vira um item próprio.
 */
function itens(linhas: string[]): string[] {
  const saida: string[] = []
  let continua = false
  for (const linha of linhas) {
    const t = linha.trim()
    if (t === '' || t === NENHUM) {
      continua = false
      continue
    }
    const m = /^[-*]\s+(.*)$/.exec(t)
    if (m) saida.push(m[1])
    else if (continua) saida[saida.length - 1] += ' ' + t
    else saida.push(t)
    continua = true
  }
  return saida
}

function lerTarefas(linhas: string[]): Tarefa[] {
  const saida: Tarefa[] = []
  for (const item of itens(linhas)) {
    const m = /^\[([ ~xX!])\]\s+(.*)$/.exec(item)
    saida.push(m ? { texto: m[2], estado: ESTADO_DO_MARCADOR[m[1]] } : { texto: item, estado: 'pendente' })
  }
  return saida
}

function lerHistorico(linhas: string[]): LinhaHistorico[] {
  const saida: LinhaHistorico[] = []
  for (const item of itens(linhas)) {
    // O objetivo pode ter " · ": o progresso é o último campo "f/t", lido da direita.
    const partes = item.split(' · ').map((p) => p.trim())
    let k = partes.length - 1
    while (k >= 2 && !/^\d+\/\d+$/.test(partes[k])) k--
    if (k < 2) continue
    const [feitas, total] = partes[k].split('/').map(Number)
    const linha: LinhaHistorico = { data: partes[0], objetivo: partes.slice(1, k).join(' · '), feitas, total }
    if (k < partes.length - 1) linha.arquivo = partes.slice(k + 1).join(' · ')
    saida.push(linha)
  }
  return saida
}

export function lerCaderno(md: string): Caderno {
  const secoes: { titulo: string; linhas: string[] }[] = []
  const topo: string[] = []
  for (const linha of md.replace(/\r\n/g, '\n').split('\n')) {
    const titulo = /^##\s+(.*)$/.exec(linha)
    if (titulo) secoes.push({ titulo: titulo[1].trim(), linhas: [] })
    else if (secoes.length > 0) secoes[secoes.length - 1].linhas.push(linha)
    else if (!/^#\s+Caderno\s*$/i.test(linha.trim())) topo.push(linha)
  }
  // Texto escrito antes da primeira seção é guardado numa seção "Notas".
  if (topo.some((l) => l.trim() !== '')) secoes.push({ titulo: 'Notas', linhas: topo })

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
