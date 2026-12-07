# Foco da sessão (opção A) — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O Claude passa a saber a branch atual a cada mensagem e a receber regras de foco; ao registrar um objetivo no `main`/`master`, a resposta sugere um nome de branch.

**Architecture:** Só texto muda. `operacoes.ts` ganha `nomeDeBranch`; `contexto.ts` ganha linhas de branch e a regra de foco, a partir de uma branch passada por `register.ts` (lida com `lerBranch` a cada `prompt.submit`); a ferramenta `objetivo` em `ferramentas.ts` anexa a sugestão. O `/objetivo` já passa pela mesma ferramenta.

**Tech Stack:** mod do Claude Code em TypeScript; testes com `claude-code/testing` (`claude plugin test .`), checagem com `claude plugin validate .`, ambos dentro de `~/claude/caderno`.

**Spec:** `docs/superpowers/specs/2026-12-07-foco-da-sessao-design.md`

## Global Constraints

- Branch de trabalho: `foco-da-sessao`. Não juntar nada ao `main`.
- Não mudam: o formato do `CADERNO.md`, as ferramentas `mcp__caderno__*` (nomes e parâmetros), os comandos e a trava.
- Nada bloqueia trabalho; fora de um repositório git, nenhuma linha de branch aparece.
- As linhas novas do contexto seguem o estilo das existentes (português); a linha "Write … in English." continua no fim com a opção English.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` e `Claude-Session: https://claude.ai/code/session_01A46QTbmTqC4VzV9hoHQfRA`.

## Review Focus

1. **HEAD destacado:** `git branch --show-current` volta vazio → sem linha "Branch atual" e sem aviso de troca. (Tarefa 2)
2. **Objetivo criado fora do git** (sem branch guardada) e sessão agora num repositório → só "Branch atual", sem aviso de troca. (Tarefa 2)
3. **Objetivo com acentos, pontuação ou só símbolos** → `nomeDeBranch("Ação: revisão do checkout!")` é `feat/acao-revisao-do-checkout`; só símbolos vira `feat/objetivo`. (Tarefa 1)
4. **Objetivo longo** → a parte depois de `feat/` tem no máximo 40 caracteres e não termina em `-`. (Tarefa 1)
5. **git ausente ou falhando** durante o `prompt.submit` → a mensagem segue com o contexto normal, sem erro. (Tarefa 2)

---

### Task 1: Sugestão de nome de branch ao registrar o objetivo

**Files:**
- Modify: `hooks/operacoes.ts` (nova função exportada)
- Modify: `hooks/ferramentas.ts:123-127` (caso `objetivo`)
- Test: `tests/operacoes.test.ts`, `tests/ferramentas.test.ts`

**Interfaces:**
- Produces: `nomeDeBranch(texto: string): string` e `ehBranchPrincipal(branch: string | undefined): boolean` em `hooks/operacoes.ts`.

- [ ] **Step 1: Testes que falham**

Em `tests/operacoes.test.ts`:
```ts
test('nomeDeBranch: feat/ + objetivo em minúsculas, sem acentos, com hífens', () => {
  expect(nomeDeBranch('Checkout em 1 passo')).toBe('feat/checkout-em-1-passo')
  expect(nomeDeBranch('Ação: revisão do checkout!')).toBe('feat/acao-revisao-do-checkout')
  expect(nomeDeBranch('!!! ???')).toBe('feat/objetivo')
  const longo = nomeDeBranch('refine the caderno workflow for working with Claude Code in the terminal')
  expect(longo.length - 'feat/'.length).toBeLessThanOrEqual(40)
  expect(longo.endsWith('-')).toBe(false)
})
test('ehBranchPrincipal: só main e master', () => {
  expect(ehBranchPrincipal('main')).toBe(true)
  expect(ehBranchPrincipal('master')).toBe(true)
  expect(ehBranchPrincipal('feat/x')).toBe(false)
  expect(ehBranchPrincipal(undefined)).toBe(false)
})
```
Em `tests/ferramentas.test.ts` (o `iniciar` usa a branch `feat/checkout`; o teste existente de `objetivo` continua igual). Acrescentar a `iniciar` uma opção `branch` repassada a `git(on, { branch })`, e:
```ts
test('objetivo registrado no main sugere uma branch', async ($, on) => {
  await iniciar($, on, { branch: 'main' })
  expect(await chamar($, 'objetivo', { texto: 'Checkout em 1 passo' })).toBe(
    'Objetivo registrado: "Checkout em 1 passo". Sugestão: crie a branch feat/checkout-em-1-passo antes de começar.',
  )
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `claude plugin test .` — Expected: falham os 3 testes novos (`nomeDeBranch`/`ehBranchPrincipal` não existem; resposta sem sugestão).

- [ ] **Step 3: Implementar**

`nomeDeBranch`: `normalize('NFD')` e tirar as marcas de acento, minúsculas, todo trecho que não é `[a-z0-9]` vira `-`, tirar `-` das pontas, cortar em 40 e tirar `-` final de novo; vazio vira `objetivo`; prefixo `feat/`.
`ehBranchPrincipal`: `branch === 'main' || branch === 'master'`.
No caso `objetivo` de `tratarFerramenta`: se `ehBranchPrincipal(branch)`, anexar ` Sugestão: crie a branch ${nomeDeBranch(c.objetivo.texto)} antes de começar.` à resposta atual.

- [ ] **Step 4: Rodar e ver passar**

Run: `claude plugin test .` — Expected: `0 fail`.

- [ ] **Step 5: Commit**

```bash
git add hooks/operacoes.ts hooks/ferramentas.ts tests/operacoes.test.ts tests/ferramentas.test.ts
git commit -m "Objetivo no main sugere um nome de branch"
```

### Task 2: Branch atual e regra de foco no contexto de cada mensagem

**Files:**
- Modify: `hooks/contexto.ts` (`montarContexto`, `montarLinhas`)
- Modify: `hooks/register.ts:512-517` (`prompt.submit`)
- Modify: `README.md` (seção sobre o contexto/foco)
- Test: `tests/contexto.test.ts`

**Interfaces:**
- Consumes: `nomeDeBranch`, `ehBranchPrincipal` da Tarefa 1.
- Produces: `montarContexto(c: Caderno, o: { somenteLeitura: boolean; idioma?: Idioma; branch?: string }): string`. `branch` ausente = fora do git ou HEAD destacado.

Texto exato das linhas (todas com objetivo ativo, nesta ordem, logo depois de "Objetivo da sessão: …"):
- `Branch atual: ${branch}` — sempre que `branch` existe (também sem objetivo, depois de `[Caderno do projeto]`/aviso de só leitura).
- `Atenção: o objetivo começou na branch ${objetivo.branch}; agora estamos em ${branch}.` — só se as duas existem e diferem.
- `O objetivo está no ${branch}: sugira ao Raph criar uma branch para ele antes de alterar arquivos (por exemplo ${nomeDeBranch(objetivo.texto)}).` — só se `ehBranchPrincipal(branch)`.
- Logo antes da linha `Regras: …`: `Foco: compare cada pedido do Raph com o objetivo. Fora dele: se for pequeno, faça e avise numa linha que estava fora do objetivo; se for maior, pare antes e ofereça guardar no backlog, incluir mesmo assim, ou fechar esta sessão e começar outra.` — só com objetivo ativo, com ou sem git.

- [ ] **Step 1: Testes que falham** (em `tests/contexto.test.ts`; `c` = caderno com objetivo `checkout` e `branch: 'main'` no objetivo)

```ts
test('com objetivo: branch atual, aviso de troca e regra de foco antes das regras', () => {
  const t = montarContexto(c, { somenteLeitura: false, branch: 'feat/x' }).split('\n')
  expect(t[2]).toBe('Branch atual: feat/x')
  expect(t[3]).toBe('Atenção: o objetivo começou na branch main; agora estamos em feat/x.')
  const foco = t.findIndex((l) => l.startsWith('Foco: compare cada pedido do Raph com o objetivo.'))
  expect(foco).toBe(t.findIndex((l) => l.startsWith('Regras:')) - 1)
})
test('objetivo no main: sugere criar a branch, com o nome', () => {
  expect(montarContexto(c, { somenteLeitura: false, branch: 'main' })).toContain(
    'O objetivo está no main: sugira ao Raph criar uma branch para ele antes de alterar arquivos (por exemplo feat/checkout).',
  )
})
test('sem branch (fora do git ou HEAD destacado): nenhuma linha de branch, mas o foco fica', () => {
  const t = montarContexto(c, { somenteLeitura: false })
  expect(t).not.toContain('Branch atual')
  expect(t).not.toContain('Atenção: o objetivo começou')
  expect(t).toContain('Foco: compare cada pedido')
})
test('objetivo sem branch guardada: só a branch atual, sem aviso de troca', () => { /* objetivo sem branch, branch: 'feat/x' */ })
test('sem objetivo: só a branch atual, sem foco', () => { /* CADERNO_VAZIO, branch: 'feat/x' → contém 'Branch atual: feat/x', não contém 'Foco:' */ })
```
E no teste de integração existente (`cada mensagem leva o caderno no contexto…`), um irmão com `git(on, { branch: 'feat/y' })` esperando `'Branch atual: feat/y'` em `r.context[1]`, e outro com `git(on, { ausente: true })` esperando o contexto normal sem "Branch atual".

- [ ] **Step 2: Rodar e ver falhar**

Run: `claude plugin test .` — Expected: falham os testes novos.

- [ ] **Step 3: Implementar**

`montarContexto` repassa `o.branch` a `montarLinhas`, que acrescenta as linhas acima. Em `register.ts`, o `prompt.submit` passa `branch: await lerBranch(io)` (já devolve `undefined` em falha ou saída vazia).

- [ ] **Step 4: Rodar e ver passar**

Run: `claude plugin test .` — Expected: `0 fail`.

- [ ] **Step 5: README e validação**

No `README.md`, um parágrafo curto: a cada mensagem o Claude recebe a branch atual e a regra de foco; objetivo no `main` gera sugestão de branch; nada bloqueia. Run: `claude plugin validate .` — Expected: `✔ Validation passed` (mesmos avisos de antes).

- [ ] **Step 6: Commit**

```bash
git add hooks/contexto.ts hooks/register.ts README.md tests/contexto.test.ts
git commit -m "Contexto: branch atual, aviso de troca e regra de foco"
```
