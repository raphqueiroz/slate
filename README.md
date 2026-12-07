# Caderno

Um caderno do projeto num painel lateral do Claude Code. Ele guarda o objetivo da sessão, as tarefas, o backlog e o histórico das sessões anteriores, num arquivo markdown dentro do próprio projeto.

## Instalar

No Claude Code:

```
/plugin marketplace add ~/claude/caderno
/plugin install caderno@caderno
```

Depois rode `/reload-plugins`, ou abra uma sessão nova.

O painel precisa da tela cheia do Claude Code. Ele abre sozinho ao lado da conversa quando o terminal tem pelo menos 144 colunas. Com menos, `/caderno` abre o painel em qualquer largura.

## Como usar

1. **Abra a sessão.** O Claude pergunta o objetivo. Escreva no campo de objetivo do painel, use `/objetivo <texto>`, ou escolha um item do backlog com "use as goal".
2. **Aprove um plano.** O Claude registra cada passo como tarefa e marca o andamento.
3. **Anote sem interromper.** Use `/nota <ideia>` para o backlog e `/tarefa <texto>` para uma tarefa nova. Os dois funcionam enquanto o Claude trabalha. Os campos "New task…" e "New idea…" do painel fazem o mesmo.
4. **Veja os detalhes de um item.** A lista mostra só o nome. Toque numa tarefa ou ideia para abrir uma tela só com ela: ali você lê e edita o detalhe, marca a tarefa como feita, usa a ideia como objetivo ou apaga a ideia (com confirmação). "‹ Back" volta para a lista.
5. **Feche a sessão** com `/fechar`. O Claude escreve um resumo e as decisões, e as tarefas não concluídas voltam ao backlog, com o detalhe junto.

Na sessão seguinte, o Claude já recebe o backlog e as últimas sessões.

## Comandos

| Comando | O que faz |
|---|---|
| `/caderno` | Abre o painel |
| `/objetivo <texto>` | Define o objetivo da sessão |
| `/tarefa <texto>` | Adiciona uma tarefa ao objetivo |
| `/nota <ideia>` | Guarda uma ideia no backlog |
| `/fechar` | Fecha a sessão com resumo e decisões |

## Onde ficam os arquivos

- `CADERNO.md`, na raiz do projeto: objetivo, tarefas, backlog e histórico. Pode ser editado à mão.
- `caderno/sessoes/AAAA-MM-DD-<objetivo>.md`: o resumo de cada sessão fechada.

Por padrão, os dois ficam fora do git: o caderno acrescenta `CADERNO.md` e `caderno/` ao `.gitignore`. Para versionar, ligue a opção "Versionar o caderno" nas configurações do plugin.

## Idioma

O painel vem em inglês, e o Claude escreve objetivo, tarefas, ideias e resumos em inglês. Para voltar ao português, mude a opção "Idioma" para "Português" nas configurações do plugin. O formato do `CADERNO.md` é o mesmo nos dois idiomas.

## Detalhes no CADERNO.md

O detalhe de uma tarefa ou ideia fica numa linha `> ` logo abaixo do item:

```markdown
## Tarefas
- [ ] show shipping
  > Calculate from ZIP before checkout.
```

Cadernos sem detalhes continuam funcionando como antes.

## Dois terminais no mesmo projeto

O primeiro terminal é o dono do caderno. Um segundo terminal aberto na mesma pasta mostra o caderno só para leitura, com o aviso 🔒, até o primeiro ficar 30 minutos parado.

## Desenvolvimento

```
claude plugin test
claude plugin validate .
```
