# Caderno, Fase 1: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Um mod do Claude Code que mantém um caderno por projeto (`CADERNO.md`) com objetivo da sessão, tarefas, backlog e histórico. Ele mostra o caderno num painel lateral, dá ferramentas para o Claude ler e editar o caderno, oferece comandos rápidos e envia o caderno ao Claude a cada mensagem.

**Architecture:**
- **Lógica pura** (formato markdown ↔ objeto, e operações sobre o caderno) fica isolada em arquivos sem `$`. É testada com testes unitários.
- **`armazenamento.ts`** concentra todo acesso a arquivos, git, a trava entre sessões e o relógio, usando a API de mods.
- **`register.ts`** liga os eventos (`session.start`, `prompt.submit`, `command.run`, `tool.call`, `ui.render`) a essas peças.
- **Estado em memória:** só um cache por sessão. A fonte da verdade é sempre o arquivo, relido antes de cada alteração.

**Tech Stack:** mod do Claude Code em TypeScript, carregado direto sem build. Testes com `claude-code/testing` via `claude plugin test`. Validação com `claude plugin validate`.

**Spec:** `docs/superpowers/specs/2026-12-07-caderno-design.md`. Fase 1 = seção "Fases", item 1. A Fase 1 inclui as decisões de git, trava e "continuar ou fechar".

## Global Constraints

- Claude Code **v2.1.337** (instalado). Os recursos usados exigem pelo menos v2.1.293 (`isDeferred`) e v2.1.299 (`e.command`).
- Nome do plugin: **`caderno`**. As ferramentas aparecem ao Claude como `mcp__caderno__<nome>`.
- Caderno em **`CADERNO.md`** na raiz do projeto, e cada sessão fechada em **`caderno/sessoes/AAAA-MM-DD-<slug>.md`**.
- Caderno **fora do git por padrão**: acrescentar `CADERNO.md` e `caderno/` ao `.gitignore`, salvo se `userConfig.versionar` for `true`.
- Todo texto mostrado ao Raph ou ao Claude fica em **pt-br com acentuação correta**.
- O módulo de hooks não tem APIs do Node nem `setTimeout`. Tudo passa por `$` (`$.fs`, `$.process`, `$.store`, `$.clock`).
- Cada hook tem **no máximo 10 s**. `$.fs.write` **não é atômico**, então sempre se relê o arquivo antes de alterar.
- Id do painel: **`caderno`**. Comandos: **`/caderno`, `/nota`, `/tarefa`, `/objetivo`, `/fechar`**. Nenhum deles colide com comandos nativos. Conferir com `/` numa sessão.
- Fora da Fase 1: guarda de foco, subagentes e modelo por tarefa, `/autonomo`, decisões com ok e refazer.

## Review Focus

1. **O Raph edita o `CADERNO.md` à mão**: acrescenta uma seção própria, usa `* [X]` ou deixa linhas em branco. O mod precisa ler sem erro e **preservar** a seção desconhecida ao reescrever. Teste na Task 1.
2. **Dois terminais no mesmo projeto**: o segundo fica só para leitura e recusa alterações com uma mensagem clara. Uma trava largada por uma sessão que travou expira em 30 minutos. Teste na Task 3.
3. **Projeto sem git**, ou git ausente: nada de `.gitignore` nem branch, e nenhum erro. Teste na Task 3.
4. **Objetivo com acentos, emoji, `/` ou `..`**: o slug do arquivo de sessão é seguro (`checkout-em-1-passo`) e não sai da pasta. Teste na Task 2.
5. **`/nota` ou `/tarefa` sem texto, ou digitado enquanto o Claude trabalha**: não cria item vazio e funciona no meio do turno (`immediate: true`). Teste na Task 5.

---

## Estrutura de arquivos

```
~/claude/caderno/
├── .claude-plugin/plugin.json        # manifesto + userConfig.versionar
├── .claude-plugin/marketplace.json   # marketplace local para instalar
├── hooks/hooks.json                  # { "modules": ["./register.ts"] }
├── hooks/tipos.ts                    # tipos compartilhados
├── hooks/formato.ts                  # markdown ↔ Caderno (puro)
├── hooks/operacoes.ts                # alterações no Caderno (puro)
├── hooks/contexto.ts                 # texto enviado ao Claude (puro)
├── hooks/armazenamento.ts            # fs, git, .gitignore, trava, data
├── hooks/ferramentas.ts              # definições e tratamento das ferramentas
├── hooks/painel.ts                   # árvore de elementos do painel
├── hooks/register.ts                 # liga eventos às peças acima
├── tests/*.test.ts
└── README.md                         # instalar e usar, em pt-br
```

---

### Task 1: Esqueleto do plugin e formato do caderno

**Files:**
- Create: `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `hooks/hooks.json`, `hooks/register.ts` (só `export function register(on, options) {}`), `hooks/tipos.ts`, `hooks/formato.ts`, `.gitignore` (`.DS_Store`, `.claude-plugin/types/`)
- Test: `tests/formato.test.ts`

**Interfaces:**
- Produces (`hooks/tipos.ts`):
  ```ts
  export type Estado = 'pendente' | 'andamento' | 'feita' | 'bloqueada'
  export type Tarefa = { texto: string; estado: Estado }
  export type Objetivo = { texto: string; inicio: string /* AAAA-MM-DD */; branch?: string }
  export type LinhaHistorico = { data: string; objetivo: string; feitas: number; total: number; arquivo?: string }
  export type Caderno = { objetivo: Objetivo | null; tarefas: Tarefa[]; backlog: string[]; historico: LinhaHistorico[]; extras: string /* seções desconhecidas, verbatim */ }
  ```
- Produces (`hooks/formato.ts`): `CADERNO_VAZIO: Caderno`, `lerCaderno(md: string): Caderno`, `escreverCaderno(c: Caderno): string`

**Formato fixo** (o `escreverCaderno` gera exatamente isto. A seção vazia leva `_(nenhum)_`):

```markdown
# Caderno

## Objetivo
checkout em 1 passo
<!-- inicio: 2026-12-07 · branch: feat/checkout -->

## Tarefas
- [x] tela de resumo
- [~] validar cupom
- [ ] mostrar frete
- [!] integrar frete

## Backlog
- cor do header

## Histórico
- 2026-12-05 · onboarding · 5/8 · caderno/sessoes/2026-12-05-onboarding.md
```

Marcadores: `[ ]` pendente, `[~]` andamento, `[x]`/`[X]` feita, `[!]` bloqueada. A leitura aceita `-` ou `*`, linhas em branco extras e a ausência do comentário `<!-- -->`. Qualquer seção `## ` desconhecida vai, verbatim, para `extras`, e o `escreverCaderno` a coloca no fim.

- [ ] **Step 1: Write the failing tests** em `tests/formato.test.ts`:
  - `ida e volta preserva o caderno`: `lerCaderno(escreverCaderno(c))` é igual a `c`, para um `c` com todos os campos preenchidos (incluindo `branch` e `arquivo`).
  - `caderno vazio`: `escreverCaderno(CADERNO_VAZIO)` contém `## Objetivo\n_(nenhum)_`, e `lerCaderno('')` é igual a `CADERNO_VAZIO`.
  - `aceita edição à mão`: `lerCaderno` de um texto com `* [X] a`, linhas em branco e `## Notas minhas\nlembrar X` resulta em `tarefas` = `[{texto:'a',estado:'feita'}]` e em `extras` contendo `## Notas minhas\nlembrar X`. Depois, `escreverCaderno` mantém esse trecho no fim.
  - `estados`: os quatro marcadores viram os quatro `Estado`.
- [ ] **Step 2:** Rodar `claude plugin test` a partir de `~/claude/caderno`. Esperado: FAIL (módulo `formato` inexistente).
- [ ] **Step 3: Escrever os arquivos.**
  - `plugin.json`: `name: "caderno"`, `version: "0.1.0"`, descrição em pt-br, `author: { "name": "Raph" }`, e `userConfig.versionar` (boolean, default `false`, descrição "Versionar o caderno no git") no formato de https://code.claude.com/docs/en/plugins/components#user-configuration.
  - `marketplace.json`: `{ "name": "caderno", "owner": { "name": "Raph" }, "plugins": [{ "name": "caderno", "source": "./" }] }`.
  - `tipos.ts` e `formato.ts` conforme as interfaces acima.
- [ ] **Step 4:** Rodar `claude plugin test` (PASS) e `claude plugin validate` (sem erros).
- [ ] **Step 5: Commit:** `git add -A && git commit -m "feat: esqueleto do plugin e formato do caderno"`

---

### Task 2: Operações sobre o caderno

**Files:** Create `hooks/operacoes.ts`. Test: `tests/operacoes.test.ts`

**Interfaces:**
- Consumes: os tipos de `tipos.ts`
- Produces (todas puras e devolvem um novo `Caderno`. Em entrada inválida lançam `ErroCaderno` com mensagem em pt-br):
  ```ts
  export class ErroCaderno extends Error {}
  export function definirObjetivo(c: Caderno, texto: string, hoje: string, branch?: string): Caderno
  export function adicionarTarefas(c: Caderno, textos: string[]): Caderno
  export function marcarTarefa(c: Caderno, numero: number /* 1-based */, estado: Estado): Caderno
  export function adicionarBacklog(c: Caderno, texto: string): Caderno
  export function usarBacklogComoObjetivo(c: Caderno, indice: number /* 0-based */, hoje: string, branch?: string): Caderno
  export function fecharSessao(c: Caderno, d: { resumo: string; decisoes: string[]; hoje: string }): { caderno: Caderno; sessao: { caminho: string; conteudo: string } }
  export function progresso(c: Caderno): { feitas: number; total: number }
  export function slug(texto: string): string
  ```

**Regras:**
- `definirObjetivo` recusa quando já existe objetivo (`'Já existe um objetivo ativo: "<texto>". Feche a sessão com /fechar antes.'`) e quando o texto vem vazio.
- `adicionarTarefas` e `adicionarBacklog` aparam os textos e ignoram os vazios. Se sobrar nada, recusam com `'Texto vazio.'`.
- `usarBacklogComoObjetivo` tira o item do backlog e o define como objetivo.
- `fecharSessao` faz quatro coisas:
  - tarefas não `feita` vão para o fim do backlog, com o texto original;
  - acrescenta a `LinhaHistorico` no **topo** do histórico;
  - zera `objetivo` e `tarefas`;
  - monta `sessao.caminho = 'caderno/sessoes/' + hoje + '-' + slug(objetivo) + '.md'`.
- Conteúdo do arquivo de sessão: `# <objetivo>`, as linhas `- Data: <inicio> → <hoje>`, `- Branch: <branch ou —>` e `- Tarefas: <f>/<t>`, depois `## Resumo` e `## Decisões` (itens, ou `_nenhuma_`) e `## Tarefas` (no formato da Task 1).
- `slug`: minúsculas, sem acentos (NFD e remoção de marcas), só `[a-z0-9]`, separado por `-`, sem `-` nas pontas, no máximo 40 caracteres, e `sessao` quando o resultado for vazio.

- [ ] **Step 1: Write the failing tests:**
  - `slug('Checkout em 1 passo!')` resulta em `'checkout-em-1-passo'`.
  - `slug('../../etc ✨ Ação')` resulta em `'etc-acao'`.
  - `slug('🎉')` resulta em `'sessao'`.
  - Em `definirObjetivo`, um segundo objetivo lança `ErroCaderno`.
  - Em `marcarTarefa`, o número `0` ou maior que o total lança `ErroCaderno` com a mensagem `'Tarefa 9 não existe (há 3).'`.
  - `fecharSessao` com tarefas `[feita, pendente, bloqueada]` deixa `backlog` terminando com as duas não feitas, `historico[0]` com `feitas: 1, total: 3`, `objetivo` nulo e `sessao.caminho` igual a `'caderno/sessoes/2026-12-07-checkout-em-1-passo.md'`.
  - `usarBacklogComoObjetivo` remove o item do backlog.
- [ ] **Step 2:** `claude plugin test`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `hooks/operacoes.ts`.
- [ ] **Step 4:** `claude plugin test`. Esperado: PASS.
- [ ] **Step 5:** `git commit -am "feat: operações do caderno"` (adicionar os arquivos novos antes).

---

### Task 3: Armazenamento, git e trava entre sessões

**Files:** Create `hooks/armazenamento.ts`. Test: `tests/armazenamento.test.ts`

**Interfaces:**
- Consumes: `lerCaderno`, `escreverCaderno`, `CADERNO_VAZIO`
- Produces:
  ```ts
  export const CAMINHO = 'CADERNO.md'
  export function hojeLocal(ms: number): string             // AAAA-MM-DD no fuso local (getFullYear/getMonth/getDate)
  export async function carregar($): Promise<Caderno>        // arquivo ausente → CADERNO_VAZIO
  export async function salvar($, c: Caderno, opcoes: { versionar: boolean }): Promise<void>
  export async function gravarSessao($, s: { caminho: string; conteudo: string }): Promise<string> // caminho final
  export async function lerBranch($): Promise<string | undefined>
  export async function assumirTrava($, agoraMs: number): Promise<{ somenteLeitura: boolean }>
  export async function renovarTrava($, agoraMs: number): Promise<void>
  ```

**Regras:**
- **`salvar`:** se `!versionar` e `git rev-parse --is-inside-work-tree` sair com 0, garante as linhas `CADERNO.md` e `caderno/` no `.gitignore` da raiz do repositório (`git rev-parse --show-toplevel`). Acrescenta só as que faltam e cria o arquivo se não existir. Falha do git, ou git ausente (`$.process.run` rejeita), é ignorada.
- **`gravarSessao`:** se o caminho já existir, tenta `-2`, `-3` e assim por diante antes de `.md`.
- **`lerBranch`:** `git branch --show-current`, com `undefined` em erro ou saída vazia.
- **Trava:** chave `$.store` = `'trava:' + await $.session.cwd()`, valor `{ sessao: string, em: number }`. A sessão é dona quando não há trava, quando a trava é dela (`await $.session.id()`) ou quando `agoraMs - em > 30*60*1000`. Ao ser dona, grava a trava. Caso contrário, devolve `somenteLeitura: true` sem gravar. `renovarTrava` regrava `em` só se for dona.

- [ ] **Step 1: Write the failing tests.** Usam stubs de `fs.read`, `fs.write`, `fs.exists`, `process.run`, `store.get`, `store.set`, `session.id` e `session.cwd`, com um `Map` como disco:
  - Em `carregar` sem arquivo, o resultado é igual a `CADERNO_VAZIO`.
  - Com `salvar` num repositório git e um `.gitignore` contendo `node_modules`, o `.gitignore` final é `node_modules\nCADERNO.md\ncaderno/\n`. Um segundo `salvar` não duplica as linhas.
  - Com `salvar` e `versionar: true`, nenhuma escrita em `.gitignore`.
  - Com `salvar` e `process.run` respondendo `{ deny: 'sem git' }`, o arquivo é gravado e não há erro.
  - Em `gravarSessao`, um caminho existente resulta em `...-2.md`.
  - Trava de outra sessão com `em` há 5 min dá `somenteLeitura: true`. Há 31 min dá `false`, e a trava passa para a sessão atual.
- [ ] **Step 2:** `claude plugin test`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `hooks/armazenamento.ts`.
- [ ] **Step 4:** `claude plugin test`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat: armazenamento, gitignore e trava`.

---

### Task 4: Ferramentas do Claude

**Files:** Create `hooks/ferramentas.ts`. Modify `hooks/register.ts`. Test: `tests/ferramentas.test.ts`

**Interfaces:**
- Consumes: `operacoes.ts` e `armazenamento.ts`
- Produces:
  - `FERRAMENTAS: Array<{ name; description; inputSchema; isDeferred: false }>`
  - `tratarFerramenta($, nome: string, args: Record<string, unknown>, ctx: CtxFerramenta): Promise<string>`
  - `type CtxFerramenta = { somenteLeitura: boolean; versionar: boolean; aoMudar: () => void }`
  - Em `register.ts`: `alterar($, ctx, fn: (c: Caderno) => Caderno): Promise<Caderno>` relê, aplica, salva, chama `renovarTrava` e `ctx.aoMudar()`. Com `somenteLeitura`, lança `ErroCaderno('O caderno está aberto em outra sessão; aqui ele é só leitura.')`.

**Ferramentas** (o nome registrado vem antes, e o Claude vê `mcp__caderno__<nome>`):

| nome | entrada | resultado em caso de sucesso |
|---|---|---|
| `ler` | `{}` | o `CADERNO.md` atual |
| `objetivo` | `{ texto: string }` | `Objetivo registrado: "<texto>".` (usa `lerBranch` e `hojeLocal`) |
| `tarefas_adicionar` | `{ textos: string[] }` | `<n> tarefa(s) adicionada(s). Progresso: <f>/<t>.` |
| `tarefa_marcar` | `{ numero: integer, estado: enum Estado }` | `Tarefa <n> → <estado>. Progresso: <f>/<t>.` |
| `backlog_adicionar` | `{ texto: string }` | `Guardado no backlog: "<texto>".` |
| `fechar` | `{ resumo: string, decisoes?: string[] }` | `Sessão fechada. Resumo em <caminho>. <k> tarefa(s) voltaram ao backlog.` |

As descrições, em pt-br, dizem **quando** usar cada uma. Por exemplo, `tarefas_adicionar`: "Use quando um plano for aprovado: registre cada passo como tarefa." Um `ErroCaderno` vira o resultado `Erro: <mensagem>` e não é relançado. Em `register.ts`, o `session.start` registra cada item de `FERRAMENTAS`, e um único `on('tool.call', …)` trata nomes que começam com `mcp__caderno__`.

- [ ] **Step 1: Write the failing tests** (disco em `Map`, com os mesmos stubs da Task 3 mais `tool.register`, `clock.now` via `mock.clock`, `ui.invalidate` sem stub e `session.start`):
  - `$.tool.call({ tool: 'mcp__caderno__objetivo', texto: 'checkout' })` responde `Objetivo registrado: "checkout".`, e o disco passa a ter `## Objetivo\ncheckout`.
  - `tarefas_adicionar` com `['a','b']` e depois `tarefa_marcar` com `{numero:1, estado:'feita'}` respondem com `Progresso: 1/2.`
  - `tarefa_marcar` com `{numero: 9}` responde `Erro: Tarefa 9 não existe (há 2).`
  - `fechar` grava `caderno/sessoes/<hoje>-checkout.md` e o histórico ganha uma linha.
  - Com a trava de outra sessão (há 1 min), `backlog_adicionar` responde com `Erro: O caderno está aberto em outra sessão; aqui ele é só leitura.`, e o disco não muda.
- [ ] **Step 2:** `claude plugin test`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `ferramentas.ts` e a ligação em `register.ts`. O `session.start` chama `assumirTrava` e guarda `somenteLeitura` no estado do módulo. `options.versionar` vem de `register(on, options)`.
- [ ] **Step 4:** `claude plugin test` (PASS) e `claude plugin validate`.
- [ ] **Step 5:** Commit `feat: ferramentas do caderno para o Claude`.

---

### Task 5: Comandos

**Files:** Modify `hooks/register.ts`. Test: `tests/comandos.test.ts`

**Interfaces:**
- Consumes: `alterar`, `operacoes.ts`, `armazenamento.ts`
- Produces: `TEXTO_FECHAR: string` (exportado de `register.ts`, para teste):

  > Feche a sessão atual do caderno: escreva um resumo curto (3 a 6 linhas) do que foi feito e liste as decisões tomadas nesta sessão. Depois chame mcp__caderno__fechar com esses dados. As tarefas não concluídas voltam ao backlog sozinhas.

| comando | registro | o que faz | retorno |
|---|---|---|---|
| `/caderno` | `immediate: true` | `$.ui.open({ id: 'caderno', title: 'Caderno', focus: true })` | `{}` |
| `/nota <texto>` | `immediate: true`, `argumentHint: '<ideia>'` | `adicionarBacklog` e `$.ui.toast('💡 Guardado no backlog')` | `{}` |
| `/tarefa <texto>` | `immediate: true`, `argumentHint: '<tarefa>'` | `adicionarTarefas([texto])` e `$.ui.toast('✚ Tarefa adicionada')` | `{}` |
| `/objetivo <texto>` | normal | `definirObjetivo` | `{ text: 'Objetivo registrado: "<texto>".' }` |
| `/fechar` | normal | `void $.prompt.submit({ text: TEXTO_FECHAR, asUser: true })` (sem `await`) | `{}` |

Texto vazio em `/nota`, `/tarefa` ou `/objetivo` resulta em `$.ui.toast('Escreva o texto depois do comando, por exemplo /nota cor do header')` e nada muda. Um erro de `ErroCaderno` vira toast com a mensagem. Os comandos são registrados **por último** no `session.start`, cada um dentro de `try/catch`.

- [ ] **Step 1: Write the failing tests:**
  - `/nota cor do header` deixa o backlog no disco contendo `- cor do header` e gera o toast `💡 Guardado no backlog`.
  - `/nota` vazio gera o toast de instrução, e o disco não muda.
  - `/tarefa a` cria `- [ ] a`.
  - `/fechar` faz o stub `prompt.submit` receber `e.text === TEXTO_FECHAR`.
  - O stub `command.register` recebe `immediate: true` para `nota`, `tarefa` e `caderno`.
- [ ] **Step 2:** `claude plugin test`. Esperado: FAIL.
- [ ] **Step 3:** Implementar no `register.ts`.
- [ ] **Step 4:** `claude plugin test`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat: comandos /caderno /nota /tarefa /objetivo /fechar`.

---

### Task 6: Contexto para o Claude a cada mensagem

**Files:** Create `hooks/contexto.ts`. Modify `hooks/register.ts`. Test: `tests/contexto.test.ts`

**Interfaces:**
- Produces: `montarContexto(c: Caderno, o: { somenteLeitura: boolean }): string`
- Em `register.ts`: `on('prompt.submit', …)` faz `carregar` e acrescenta `montarContexto(...)` a `e.context`, mantendo o contexto que já existia, com `next({ ...e, context: [...(e.context ?? []), texto] })`. Também chama `renovarTrava`.

**Texto fixo.** As listas mostram no máximo 15 tarefas, 10 itens de backlog e 3 linhas de histórico. Acima disso, acrescentam `… e mais <n>`.

Sem objetivo:
```
[Caderno do projeto]
Nenhum objetivo ativo. Antes de começar qualquer trabalho, pergunte ao Raph qual é o objetivo desta sessão (ele pode escolher um item do backlog) e registre com mcp__caderno__objetivo.
Backlog (<n>): • <item> • <item>
Últimas sessões: • <data> · <objetivo> · <f>/<t>
```

Com objetivo:
```
[Caderno do projeto]
Objetivo da sessão: <texto> (desde <inicio><, branch <b>>)
Tarefas <f>/<t>:
1. [x] <texto>
2. [ ] <texto>
Backlog: <n> itens guardados (não executar sem o Raph pedir).
Regras: quando um plano for aprovado, registre cada passo com mcp__caderno__tarefas_adicionar; marque o andamento com mcp__caderno__tarefa_marcar; ideias fora do objetivo vão para o backlog com mcp__caderno__backlog_adicionar. O Raph fecha a sessão com /fechar.
```

Somente leitura: primeira linha extra `Atenção: o caderno está aberto em outra sessão; aqui ele é só leitura.`

- [ ] **Step 1: Write the failing tests:**
  - `montarContexto` sem objetivo contém `Nenhum objetivo ativo` e `Backlog (2): • a • b`.
  - Com objetivo e 20 tarefas, contém `Tarefas 0/20:` e `… e mais 5`.
  - Com somente leitura, a primeira linha é a de atenção.
  - `$.prompt.submit({ text: 'oi' })` com um stub `prompt.submit` que devolve `{ text: e.text, context: e.context }` faz o resultado ter `context` com um item começando por `[Caderno do projeto]`.
- [ ] **Step 2:** `claude plugin test`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `claude plugin test`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat: contexto do caderno em cada mensagem`.

---

### Task 7: Painel lateral

**Files:** Create `hooks/painel.ts`. Modify `hooks/register.ts`. Test: `tests/painel.test.ts`

**Interfaces:**
- Produces: `desenharPainel(ui: { Box; Text; Button; Input }, v: VistaPainel, acoes: AcoesPainel)`, que devolve a árvore de elementos.
  ```ts
  type VistaPainel = { caderno: Caderno; somenteLeitura: boolean; perguntarContinuar: boolean }
  type AcoesPainel = {
    definirObjetivo(texto: string): void; usarBacklog(indice: number): void
    adicionarTarefa(texto: string): void; alternarTarefa(numero: number): void
    adicionarIdeia(texto: string): void; continuar(): void; fecharAnterior(): void
  }
  ```
- Em `register.ts`:
  - O `session.start` carrega o caderno e define `perguntarContinuar = caderno.objetivo !== null`. Depois chama `$.ui.open({ id: 'caderno', title: 'Caderno' })` sem `focus` e sem `await` bloqueante (por causa do limite de 10 s), e trata `isPlaced: false` em silêncio.
  - `on('ui.render', { component: 'Pane' }, …)` passa adiante (`next(e)`) quando `e.requestId !== 'caderno'`.
  - Cada ação chama `alterar(...)` e depois `$.ui.invalidate('ui.render')`.
  - `fecharAnterior` usa `fecharSessao` com o resumo `'Fechada sem resumo (a sessão terminou sem /fechar).'`, `decisoes: []` e `gravarSessao`.

**Conteúdo, de cima para baixo (keys fixas para os testes):**
1. **Somente leitura:** `Text` "🔒 Aberto em outra sessão — só leitura". Nesse caso não há `Input` nem `Button` de alteração.
2. **`perguntarContinuar`:** `Text` `Sessão anterior: "<objetivo>"`, depois `Button` key `continuar` com label `Continuar` e `Button` key `fechar-anterior` com label `Fechar e começar outro`.
3. **Cabeçalho:** com objetivo, `Text` `🎯 <objetivo> — <f>/<t><ou " · <branch>">`. Sem objetivo, `Input` key `objetivo` com label `Objetivo`, placeholder `Qual é o objetivo desta sessão?` e submitLabel `definir`.
4. **Tarefas:**
   - Uma linha por tarefa: `Button` key `t-<n>` (plain) com label `[x]`/`[~]`/`[ ]`/`[!]` e `Text` `<n>. <texto>`. Ao pressionar, alterna entre feita e pendente (`alternarTarefa`).
   - Depois, `Input` key `nova-tarefa`, label `Tarefa`, submitLabel `adicionar`. Só aparece quando há objetivo.
5. **`💡 Backlog (<n>)`:**
   - Uma linha por item, com `Text` `• <item>`.
   - Sem objetivo, cada item ganha `Button` key `b-<i>` com label `usar como objetivo`.
   - Depois, `Input` key `nova-ideia`, label `Ideia`, submitLabel `guardar`.
6. **`Últimas sessões`:** até 3 linhas `Text` `<data> · <objetivo> · <f>/<t>`, com `dimColor`.

- [ ] **Step 1: Write the failing tests.** Usam o `PANE` do guia de testes, com `plugin: 'caderno'` e `requestId: 'caderno'`, disco em `Map`, `mock.clock`, `ui.open` com stub `{ value: { isPlaced: true } }` e `session.start` disparado:
  - Sem objetivo: `ui.input({ key: 'objetivo', text: 'checkout' })` faz `find({ type: 'Text', text: /^🎯 checkout — 0\/0/ })` ficar definido, e o disco ter o objetivo.
  - Com objetivo: `ui.input({ key: 'nova-tarefa', text: 'a' })` e depois `ui.press({ key: 't-1' })` deixam o disco com `- [x] a`.
  - `ui.input({ key: 'nova-ideia', text: 'cor' })` deixa o backlog com `- cor`.
  - Com um caderno já com objetivo no disco antes do `session.start`, `find({ key: 'continuar' })` está definido. `press({ key: 'fechar-anterior' })` deixa o objetivo nulo e grava o arquivo de sessão.
  - Somente leitura: `find({ key: 'nova-ideia' })` é `undefined`.
- [ ] **Step 2:** `claude plugin test`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `painel.ts` e a ligação.
- [ ] **Step 4:** `claude plugin test` (PASS) e `claude plugin validate`.
- [ ] **Step 5:** Commit `feat: painel lateral do caderno`.

---

### Task 8: Instalação local, README e teste de ponta a ponta

**Files:** Create `README.md` (pt-br: o que é, como instalar, os comandos e onde ficam os arquivos)

- [ ] **Step 1:** Escrever o `README.md`, curto, com a instalação:
  ```
  /plugin marketplace add ~/claude/caderno
  /plugin install caderno@caderno
  ```
  O README avisa que o painel abre sozinho a partir de 144 colunas e que `/caderno` abre o painel em qualquer largura.
- [ ] **Step 2:** `claude plugin validate` e `claude plugin test` sem falhas.
- [ ] **Step 3: Instalar** pelos dois comandos acima e rodar `/reload-plugins`. Conferir em `/plugin`, aba Installed, que `caderno` aparece.
- [ ] **Step 4: Roteiro manual, com o Raph**, numa pasta de teste `~/claude/caderno-teste` com `git init`:
  1. Abrir `claude`. O Claude pergunta o objetivo, e o painel mostra "Qual é o objetivo desta sessão?".
  2. Definir o objetivo pelo painel. O cabeçalho mostra 🎯 e o branch.
  3. Pedir um plano curto e aprovar. As tarefas aparecem no painel.
  4. **Risco 1 do spec:** enquanto o Claude trabalha, digitar no campo "Ideia" do painel e usar `/nota`. Anotar se cada um funciona no meio do turno.
  5. Abrir um segundo terminal na mesma pasta. O painel mostra 🔒 só leitura.
  6. `/fechar`. Conferir que existe `caderno/sessoes/...md`, que o histórico ganhou uma linha e que as tarefas pendentes foram para o backlog.
  7. `git status` não mostra `CADERNO.md` nem `caderno/`.
  8. Nova sessão. O Claude cita o backlog e a última sessão ao perguntar o objetivo.
- [ ] **Step 5:** Registrar o resultado do roteiro, sobretudo o item 4, no fim do spec, numa seção `## Resultado da Fase 1`. Commit: `docs: README e resultado da fase 1`.
