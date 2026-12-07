// Apoio para os testes: um disco em memória, um store em memória e git falso.

export type Disco = Map<string, string>

function achar(d: Disco, p: string): string | undefined {
  for (const k of d.keys()) if (k === p || k.endsWith('/' + p) || p.endsWith('/' + k)) return k
  return undefined
}

/** O conteúdo de um arquivo do disco em memória, pelo caminho relativo. */
export function ler(d: Disco, p: string): string | undefined {
  const k = achar(d, p)
  return k === undefined ? undefined : d.get(k)
}

/** Responde $.fs.read, $.fs.write e $.fs.exists a partir de um Map. */
export function disco(on, inicial: Record<string, string> = {}): Disco {
  const d: Disco = new Map(Object.entries(inicial))
  on('fs.exists', ($, e) => ({ value: achar(d, e.path) !== undefined }))
  on('fs.read', ($, e) => {
    const k = achar(d, e.path)
    return k === undefined ? { deny: 'ENOENT: ' + e.path } : { value: d.get(k) }
  })
  on('fs.write', ($, e) => {
    d.set(achar(d, e.path) ?? e.path, e.text)
    return { value: undefined }
  })
  return d
}

/** Responde $.store.get e $.store.set a partir de um Map. */
export function store(on, inicial: Record<string, unknown> = {}): Map<string, unknown> {
  const s = new Map<string, unknown>(Object.entries(inicial))
  on('store.get', ($, e) => ({ value: s.get(e.key) }))
  on('store.set', ($, e) => {
    s.set(e.key, e.value)
    return { value: undefined }
  })
  return s
}

/** Sessão falsa: id e pasta. */
export function sessao(on, id = 'eu', cwd = '/work') {
  on('session.id', () => ({ value: id }))
  on('session.cwd', () => ({ value: cwd }))
}

/** Git falso. `repo: false` simula pasta sem git; `ausente: true`, git não instalado. */
export function git(
  on,
  o: { repo?: boolean; ausente?: boolean; branch?: string; status?: string; commits?: number; chamadas?: string[] } = {},
) {
  const repo = o.repo ?? true
  on('process.run', ($, e) => {
    if (o.ausente) return { deny: 'git não encontrado' }
    const args = e.argv.join(' ')
    const ok = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '' } })
    const falha = { value: { exitCode: 128, stdout: '', stderr: 'fatal: not a git repository' } }
    if (!repo) return falha
    if (args === 'git rev-parse --is-inside-work-tree') return ok('true\n')
    if (args === 'git rev-parse --show-toplevel') return ok('/work\n')
    if (args === 'git branch --show-current') return ok((o.branch ?? '') + '\n')
    o.chamadas?.push(args)
    if (args === 'git status --porcelain') return ok(o.status ?? '')
    if (args.startsWith('git rev-list --count --since=')) return ok(String(o.commits ?? 0) + '\n')
    return falha
  })
}

/** Um Io falso, em memória, para testar o armazenamento sem o $. */
export function ioFalso(o: {
  arquivos?: Record<string, string>
  store?: Record<string, unknown>
  sessao?: string
  cwd?: string
  git?: { repo?: boolean; ausente?: boolean; branch?: string; raiz?: string }
} = {}) {
  const arquivos: Disco = new Map(Object.entries(o.arquivos ?? {}))
  const kv = new Map<string, unknown>(Object.entries(o.store ?? {}))
  const g = { repo: true, ausente: false, branch: '', raiz: '/work', ...(o.git ?? {}) }
  const io = {
    existe: async (p: string) => achar(arquivos, p) !== undefined,
    ler: async (p: string) => {
      const k = achar(arquivos, p)
      if (k === undefined) throw new Error('ENOENT: ' + p)
      return arquivos.get(k) as string
    },
    escrever: async (p: string, t: string) => {
      arquivos.set(achar(arquivos, p) ?? p, t)
    },
    rodar: async (argv: string[]) => {
      if (g.ausente) throw new Error('git não encontrado')
      const args = argv.join(' ')
      const ok = (stdout: string) => ({ exitCode: 0, stdout, stderr: '' })
      if (!g.repo) return { exitCode: 128, stdout: '', stderr: 'fatal: not a git repository' }
      if (args === 'git rev-parse --is-inside-work-tree') return ok('true\n')
      if (args === 'git rev-parse --show-toplevel') return ok(g.raiz + '\n')
      if (args === 'git branch --show-current') return ok(g.branch + '\n')
      return { exitCode: 1, stdout: '', stderr: 'desconhecido' }
    },
    storeGet: async (k: string) => kv.get(k),
    storeSet: async (k: string, v: unknown) => {
      kv.set(k, v)
    },
    sessaoId: async () => o.sessao ?? 'eu',
    cwd: async () => o.cwd ?? '/work',
  }
  return { io, arquivos, kv }
}
