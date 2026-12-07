import { type Io, assumirTrava } from './armazenamento'
import { type CtxFerramenta, FERRAMENTAS, tratarFerramenta } from './ferramentas'

const PREFIXO_FERRAMENTA = 'mcp__caderno__'

// Estado desta sessão. A fonte da verdade é o CADERNO.md, relido a cada mudança.
let somenteLeitura = false
let versionar = false

/** O Io do armazenamento, feito a partir do $ deste hook. */
function criarIo($): Io {
  return {
    existe: (p) => $.fs.exists(p),
    ler: (p) => $.fs.read(p),
    escrever: async (p, t) => {
      await $.fs.write(p, t)
    },
    rodar: (argv) => $.process.run(argv),
    storeGet: (k) => $.store.get(k),
    storeSet: async (k, v) => {
      await $.store.set(k, v)
    },
    sessaoId: () => $.session.id(),
    cwd: () => $.session.cwd(),
  }
}

async function criarCtx($): Promise<CtxFerramenta> {
  return {
    somenteLeitura,
    versionar,
    agoraMs: await $.clock.now(),
    aoMudar: () => $.ui.invalidate('ui.render'),
  }
}

export function register(on, options) {
  versionar = options?.versionar === true

  on('session.start', async ($, e, next) => {
    const io = criarIo($)
    somenteLeitura = (await assumirTrava(io, await $.clock.now())).somenteLeitura
    for (const ferramenta of FERRAMENTAS) await $.tool.register(ferramenta)
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    if (typeof e.tool !== 'string' || !e.tool.startsWith(PREFIXO_FERRAMENTA)) return next(e)
    const { tool, ...args } = e
    const result = await tratarFerramenta(criarIo($), tool.slice(PREFIXO_FERRAMENTA.length), args, await criarCtx($))
    return { result }
  })
}
