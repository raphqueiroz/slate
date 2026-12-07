export type Estado = 'pendente' | 'andamento' | 'feita' | 'bloqueada'

export type Tarefa = { texto: string; estado: Estado; detalhe?: string }

/** Um item do backlog. */
export type Ideia = { texto: string; detalhe?: string }

/** `inicio` no formato AAAA-MM-DD, ou vazio quando o arquivo não diz. */
export type Objetivo = { texto: string; inicio: string; branch?: string }

export type LinhaHistorico = { data: string; objetivo: string; feitas: number; total: number; arquivo?: string }

export type Caderno = {
  objetivo: Objetivo | null
  tarefas: Tarefa[]
  backlog: Ideia[]
  historico: LinhaHistorico[]
  /** Um bloco livre de markdown: ideias e insights que ainda não vão para o backlog. */
  notas: string
  /** Seções `## ` que o mod não conhece, guardadas como estavam. */
  extras: string
}

/** O idioma do painel e do que o Claude escreve no caderno. */
export type Idioma = 'en' | 'pt'

/** O que o arquivo de uma sessão fechada guarda, lido de volta para a tela da sessão. */
export type DadosSessao = {
  inicio?: string
  fim?: string
  branch?: string
  /** Commits feitos na sessão; ausente quando o arquivo não registrou (sessões antigas ou sem git). */
  commits?: number
  resumo: string
  decisoes: string[]
  tarefas: Tarefa[]
}
