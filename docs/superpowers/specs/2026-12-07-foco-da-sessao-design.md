# Foco da sessão (opção A) — design curto

## Por quê

O Raph quer que o caderno ajude a gerenciar o próprio trabalho, e não só registrá-lo: uma sessão tem um objetivo e uma branch. O problema a evitar é a branch que devia ser pequena ir crescendo até precisar ser separada em vários PRs.

## Objetivos

- Eu (Claude) passo a saber, a cada mensagem, **em que branch estamos agora**, e não só a branch de quando o objetivo começou.
- **Pedido fora do objetivo:**
  - se for pequeno, eu faço e aviso numa linha que estava fora do objetivo;
  - se for maior, paro antes e ofereço três saídas: guardar no backlog, incluir mesmo assim ou fechar esta sessão e começar outra.
- **Objetivo no `main` ou `master`:** eu sugiro criar uma branch para ele, com um nome tirado do objetivo (por exemplo `feat/checkout-1-passo`), e só crio se o Raph aceitar.
- **Branch diferente da do início:** se a branch atual não for a mesma de quando o objetivo começou, eu aviso.

## Fora do escopo

- **Sinais medidos pelo plugin e aviso no painel** (opção B). Está no backlog, "warn in the panel when a session drifts beyond its goal".
- **Worktrees.** Fica a meu critério, na hora.
- **Sub-agentes.** Está no backlog.
- **Mudanças no painel.**

## Anti-objetivos

- **Travar o trabalho:** nada bloqueia edições, e o Raph sempre pode incluir o pedido mesmo assim.
- **Atrapalhar projetos sem git ou sem GitHub:** fora de um repositório, nada disso aparece.

## Restrições

- **Nada muda** no formato do `CADERNO.md`, nas ferramentas `mcp__caderno__*`, nos comandos e na trava.
- **Só o contexto muda.** O que o caderno me envia a cada mensagem ganha linhas, no mesmo estilo das que já existem.

## Abordagens

- **A. Só instruções (escolhida pelo Raph).** O contexto ganha a branch atual e as regras de foco.
  - A favor: é barato e já resolve boa parte.
  - Contra: depende só do meu julgamento, e o crescimento gradual pode passar.
- **B. Instruções mais sinais medidos.** O plugin lê o git (tamanho da branch, troca de branch, tarefas fora do plano) e avisa no painel.
  - Ficou para depois, no backlog, para calibrar com o uso do A.
- **C. Travas.** Descartada, porque contraria o "não prender demais".

## Como funciona

**1. A cada mensagem (`prompt.submit`),** o caderno lê a branch atual com `git branch --show-current`. Com objetivo ativo, o contexto ganha linhas assim:

```
Branch atual: feat/checkout
Atenção: o objetivo começou na branch main; agora estamos em feat/checkout.   ← só se mudou
O objetivo está no main: sugira ao Raph criar uma branch para ele antes de alterar arquivos.   ← só no main/master
Foco: compare cada pedido do Raph com o objetivo. Fora dele: se for pequeno, faça e avise numa linha que estava fora do objetivo; se for maior, pare antes e ofereça guardar no backlog, incluir mesmo assim, ou fechar esta sessão e começar outra.
```

- **Sem objetivo:** só a branch atual aparece.
- **Fora de um repositório git:** nenhuma linha de branch aparece, e a regra de foco continua.

**2. Ao registrar o objetivo** (`mcp__caderno__objetivo` e o `/objetivo`): se a branch for `main` ou `master`, a resposta da ferramenta inclui a sugestão de nome, por exemplo `Sugestão: crie a branch feat/<slug-do-objetivo> antes de começar.`. Eu crio com git só depois que o Raph aceitar.

**3. Idioma:** as linhas seguem o idioma das que já existem. Com a opção English, as regras continuam como estão hoje.

## Decisões minhas (para o Raph conferir)

- **O que é "pequeno"** fica no meu julgamento: algo de poucos minutos, que não abre uma frente nova.
- **O nome sugerido** é `feat/` mais o objetivo em minúsculas, sem acentos e com hífens, cortado em cerca de 40 caracteres.
- **A branch é lida a cada mensagem,** com uma chamada ao git. Fora de um repositório, a chamada falha em silêncio.

## Testes

- **Contexto:** linha da branch atual; aviso de troca; sugestão no `main`; regra de foco; nada de branch fora do git.
- **Ferramenta de objetivo:** a sugestão de nome aparece no `main` e não aparece numa branch de feature.

## Ajustes depois da revisão

- Sem aviso de troca quando o objetivo começou no `main`/`master`: ir para a branch sugerida é o esperado.
- A sugestão de branch no contexto vale uma vez ("se ele recusar, siga no main") e não aparece em sessão só leitura, que divide a pasta com a outra sessão.
- A resposta da ferramenta passou a ser "Sugestão para o Raph: criar a branch X antes de começar (pergunte antes de criar).", para não soar como ordem.
