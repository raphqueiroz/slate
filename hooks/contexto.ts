// O resumo do caderno que vai junto com cada mensagem do Raph para o Claude.
import { MARCADOR } from './formato'
import { ehBranchPrincipal, nomeDeBranch, progresso } from './operacoes'
import type { Caderno, Idioma } from './tipos'

const MAX_TAREFAS = 15
const MAX_BACKLOG = 10
const MAX_HISTORICO = 3
const MAX_DETALHE = 80
const MAX_NOTAS = 300

const SO_LEITURA = 'Atenção: o caderno está aberto em outra sessão; aqui ele é só leitura.'
const SEM_OBJETIVO =
  'Nenhum objetivo ativo. Antes de começar qualquer trabalho, pergunte ao Raph qual é o objetivo desta sessão (ele pode escolher um item do backlog) e registre com mcp__caderno__objetivo.'
const REGRAS =
  'Regras: quando um plano for aprovado, registre cada passo com mcp__caderno__tarefas_adicionar; marque o andamento com mcp__caderno__tarefa_marcar; ideias fora do objetivo vão para o backlog com mcp__caderno__backlog_adicionar. O Raph fecha a sessão com /fechar.'

const FOCO =
  'Foco: compare cada pedido do Raph com o objetivo. Fora dele: se for pequeno, faça e avise numa linha que estava fora do objetivo; se for maior, pare antes e ofereça guardar no backlog, incluir mesmo assim, ou fechar esta sessão e começar outra.'

const EM_INGLES = 'Write the goal, tasks, backlog ideas and session summaries in English.'

/** Corta um texto longo em `max` caracteres, com reticências. */
const cortar = (texto: string, max: number) => (texto.length > max ? texto.slice(0, max - 1) + '…' : texto)

const resto = (total: number, max: number) => (total > max ? `… e mais ${total - max}` : '')

/** Itens numa linha só, separados por "•", com o corte no fim. */
function emLinha(itens: string[], max: number): string {
  return [...itens.slice(0, max).map((i) => '• ' + i), resto(itens.length, max)].filter(Boolean).join(' ')
}

/** `branch` é a branch atual, lida a cada mensagem; ausente fora do git ou com o HEAD destacado. */
export function montarContexto(c: Caderno, o: { somenteLeitura: boolean; idioma?: Idioma; branch?: string }): string {
  const linhas = montarLinhas(c, o)
  if (o.idioma === 'en') linhas.push(EM_INGLES)
  return linhas.join('\n')
}

/** As notas numa linha só, cortadas: o Claude sabe que existem, sem tratá-las como tarefas. */
function linhaNotas(c: Caderno): string[] {
  if (!c.notas?.trim()) return []
  return [`Notas do Raph (ideias e insights ainda não prontos; não executar): ${cortar(c.notas.replace(/\s*\n\s*/g, ' / '), MAX_NOTAS)}`]
}

function montarLinhas(c: Caderno, o: { somenteLeitura: boolean; branch?: string }): string[] {
  const linhas = ['[Caderno do projeto]']
  if (o.somenteLeitura) linhas.push(SO_LEITURA)

  if (!c.objetivo) {
    if (o.branch) linhas.push(`Branch atual: ${o.branch}`)
    linhas.push(SEM_OBJETIVO)
    if (c.backlog.length) linhas.push(`Backlog (${c.backlog.length}): ${emLinha(c.backlog.map((b) => b.texto), MAX_BACKLOG)}`)
    if (c.historico.length) {
      const h = c.historico.map((l) => `${l.data} · ${l.objetivo} · ${l.feitas}/${l.total}`)
      linhas.push(`Últimas sessões: ${emLinha(h, MAX_HISTORICO)}`)
      const ultimo = c.historico[0].arquivo
      if (ultimo) linhas.push(`Resumo e decisões da última sessão: ${ultimo} (leia se o Raph quiser continuar dali).`)
    }
    linhas.push(...linhaNotas(c))
    return linhas
  }

  const { inicio, branch, texto } = c.objetivo
  const desde = [inicio && `desde ${inicio}`, branch && `branch ${branch}`].filter(Boolean).join(', ')
  linhas.push(`Objetivo da sessão: ${texto}${desde ? ` (${desde})` : ''}`)
  if (o.branch) {
    linhas.push(`Branch atual: ${o.branch}`)
    // Sair do main para a branch do objetivo é o que se espera, não uma troca a avisar
    if (branch && branch !== o.branch && !ehBranchPrincipal(branch)) {
      linhas.push(`Atenção: o objetivo começou na branch ${branch}; agora estamos em ${o.branch}.`)
    }
    // Em só leitura a pasta é a mesma da outra sessão: trocar de branch aqui mexeria nela
    if (ehBranchPrincipal(o.branch) && !o.somenteLeitura) {
      linhas.push(
        `O objetivo está no ${o.branch}: sugira uma vez ao Raph criar uma branch para ele antes de alterar arquivos (por exemplo ${nomeDeBranch(texto)}); se ele recusar, siga no ${o.branch}.`,
      )
    }
  }
  if (c.tarefas.length) {
    const { feitas, total } = progresso(c)
    linhas.push(`Tarefas ${feitas}/${total}:`)
    c.tarefas.slice(0, MAX_TAREFAS).forEach((t, i) => linhas.push(`${i + 1}. [${MARCADOR[t.estado]}] ${t.texto}${t.detalhe ? ' — ' + cortar(t.detalhe.replace(/\n/g, ' / '), MAX_DETALHE) : ''}`))
    const r = resto(c.tarefas.length, MAX_TAREFAS)
    if (r) linhas.push(r)
  }
  if (c.backlog.length) linhas.push(`Backlog: ${c.backlog.length} itens guardados (não executar sem o Raph pedir).`)
  linhas.push(...linhaNotas(c))
  linhas.push(FOCO)
  linhas.push(REGRAS)
  return linhas
}
