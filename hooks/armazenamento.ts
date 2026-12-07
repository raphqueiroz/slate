// Todo acesso a arquivos, git, trava entre sessões e datas passa por aqui.
import { CADERNO_VAZIO, escreverCaderno, lerCaderno } from './formato'
import type { Caderno } from './tipos'

/**
 * O que o armazenamento precisa do mundo. O register.ts monta um a partir do `$`
 * (o carregador de mods não deixa passar `$` adiante); os testes usam um falso.
 */
export type Io = {
  existe(caminho: string): Promise<boolean>
  ler(caminho: string): Promise<string>
  escrever(caminho: string, texto: string): Promise<void>
  /** Pode rejeitar, por exemplo quando o programa não existe. */
  rodar(argv: string[]): Promise<{ exitCode: number; stdout: string; stderr: string }>
  storeGet(chave: string): Promise<unknown>
  storeSet(chave: string, valor: unknown): Promise<void>
  sessaoId(): Promise<string>
  cwd(): Promise<string>
}

export const CAMINHO = 'SLATE.md'
/** O arquivo do formato antigo, quando o plugin se chamava caderno: só lido, nunca alterado. */
export const CAMINHO_ANTIGO = 'CADERNO.md'
const TRAVA_EXPIRA_MS = 30 * 60 * 1000

/** A data AAAA-MM-DD no fuso local da máquina. */
export function hojeLocal(ms: number): string {
  const d = new Date(ms)
  const dois = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`
}

/** Roda git; devolve a saída aparada, ou undefined se falhar ou não houver git. */
async function rodarGit(io: Io, args: string[]): Promise<string | undefined> {
  try {
    const r = await io.rodar(['git', ...args])
    return r.exitCode === 0 ? r.stdout.trim() : undefined
  } catch {
    return undefined
  }
}

export async function carregar(io: Io): Promise<Caderno> {
  if (await io.existe(CAMINHO)) return lerCaderno(await io.ler(CAMINHO))
  // Sem SLATE.md, um projeto antigo ainda tem o CADERNO.md: lê dele até a primeira gravação
  if (await io.existe(CAMINHO_ANTIGO)) return lerCaderno(await io.ler(CAMINHO_ANTIGO))
  return { ...CADERNO_VAZIO, tarefas: [], backlog: [], historico: [] }
}

/** Escreve o SLATE.md a partir do CADERNO.md antigo, uma vez; o antigo fica como está. */
export async function migrar(io: Io): Promise<boolean> {
  if ((await io.existe(CAMINHO)) || !(await io.existe(CAMINHO_ANTIGO))) return false
  await io.escrever(CAMINHO, escreverCaderno(lerCaderno(await io.ler(CAMINHO_ANTIGO))))
  return true
}

async function garantirGitignore(io: Io): Promise<void> {
  if ((await rodarGit(io, ['rev-parse', '--is-inside-work-tree'])) !== 'true') return
  const raiz = await rodarGit(io, ['rev-parse', '--show-toplevel'])
  if (!raiz) return
  // Caminhos a partir da raiz do repositório: só o slate desta pasta, e não
  // qualquer outra pasta "slate" do projeto.
  const cwd = await io.cwd()
  const pasta = cwd.startsWith(raiz) ? cwd.slice(raiz.length).replace(/\/+$/, '') : ''
  const linhas = [`${pasta}/${CAMINHO}`, `${pasta}/slate/`]
  const caminho = raiz + '/.gitignore'
  const atual = (await io.existe(caminho)) ? await io.ler(caminho) : ''
  const presentes = new Set(atual.split('\n').map((l) => l.trim()))
  const faltam = linhas.filter((l) => !presentes.has(l))
  if (faltam.length === 0) return
  const base = atual === '' || atual.endsWith('\n') ? atual : atual + '\n'
  await io.escrever(caminho, base + faltam.join('\n') + '\n')
}

export async function salvar(io: Io, c: Caderno, opcoes: { versionar: boolean }): Promise<void> {
  await io.escrever(CAMINHO, escreverCaderno(c))
  if (!opcoes.versionar) await garantirGitignore(io)
}

/** Grava o resumo de uma sessão sem sobrescrever outro; devolve o caminho usado. */
export async function gravarSessao(io: Io, s: { caminho: string; conteudo: string }): Promise<string> {
  const base = s.caminho.replace(/\.md$/, '')
  let caminho = s.caminho
  for (let n = 2; await io.existe(caminho); n++) caminho = `${base}-${n}.md`
  await io.escrever(caminho, s.conteudo)
  return caminho
}

export type InfoGit = { alteracoes: number; commits: number }

/** Quantos arquivos têm alterações não commitadas e quantos commits há desde o dia `desde` (AAAA-MM-DD). */
export async function lerInfoGit(io: Io, desde?: string): Promise<InfoGit | undefined> {
  const status = await rodarGit(io, ['status', '--porcelain'])
  if (status === undefined) return undefined
  const alteracoes = status ? status.split('\n').filter((l) => l.trim() !== '').length : 0
  const contagem = desde ? await rodarGit(io, ['rev-list', '--count', `--since=${desde}T00:00:00`, 'HEAD']) : undefined
  return { alteracoes, commits: Number(contagem) || 0 }
}

export async function lerBranch(io: Io): Promise<string | undefined> {
  return (await rodarGit(io, ['branch', '--show-current'])) || undefined
}

type Trava = { sessao: string; em: number }

async function chaveTrava(io: Io): Promise<string> {
  return 'trava:' + (await io.cwd())
}

/** A sessão vira dona do caderno do projeto, a menos que outra sessão viva já seja. */
export async function assumirTrava(io: Io, agoraMs: number): Promise<{ somenteLeitura: boolean }> {
  const chave = await chaveTrava(io)
  const eu = await io.sessaoId()
  const trava = (await io.storeGet(chave)) as Trava | undefined
  const livre = !trava || trava.sessao === eu || agoraMs - trava.em > TRAVA_EXPIRA_MS
  if (!livre) return { somenteLeitura: true }
  await io.storeSet(chave, { sessao: eu, em: agoraMs })
  return { somenteLeitura: false }
}

/** Renova a trava, só se esta sessão for a dona. */
export async function renovarTrava(io: Io, agoraMs: number): Promise<void> {
  const chave = await chaveTrava(io)
  const eu = await io.sessaoId()
  const trava = (await io.storeGet(chave)) as Trava | undefined
  if (trava?.sessao === eu) await io.storeSet(chave, { sessao: eu, em: agoraMs })
}

/** Solta a trava ao fim da sessão, só se esta sessão for a dona. */
export async function liberarTrava(io: Io): Promise<void> {
  const chave = await chaveTrava(io)
  const trava = (await io.storeGet(chave)) as Trava | undefined
  if (trava?.sessao === (await io.sessaoId())) await io.storeSet(chave, null)
}
