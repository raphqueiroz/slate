# Slate

Um caderninho ao lado do Claude no terminal, num painel lateral. Ele guarda o objetivo da sessão, as tarefas, o backlog e o histórico das sessões anteriores, num arquivo markdown dentro do próprio projeto.

## Instalar

No Claude Code:

```
/plugin marketplace add ~/claude/caderno
/plugin install slate@slate
```

Depois rode `/reload-plugins`, ou abra uma sessão nova.

O painel precisa da tela cheia do Claude Code. Ele abre sozinho ao lado da conversa quando o terminal tem pelo menos 144 colunas. Com menos, `/slate` abre o painel em qualquer largura.

## Como usar

1. **Abra a sessão.** O Claude pergunta o objetivo. Escreva no campo de objetivo do painel, use `/goal <texto>`, ou escolha um item do backlog com "use as goal".
2. **Aprove um plano.** O Claude registra cada passo como tarefa e marca o andamento.
3. **Anote sem interromper.** Use `/idea <ideia>` para o backlog, `/task <texto>` para uma tarefa nova e `/note <texto>` para uma linha nas notas. Os três funcionam enquanto o Claude trabalha. Os campos "New task…" e "New idea…" do painel fazem o mesmo.
4. **Veja os detalhes de um item.** A lista mostra só o nome. Toque numa tarefa ou ideia para abrir uma tela só com ela: ali você lê e edita o detalhe, marca a tarefa como feita, usa a ideia como objetivo ou apaga a ideia (com confirmação). "Back" (tecla `b`) volta para a lista.
5. **Encerre a sessão** com `/end`. O Claude escreve um resumo e as decisões, e as tarefas não concluídas voltam ao backlog, com o detalhe junto.

Na sessão seguinte, o Claude já recebe o backlog e as últimas sessões.

## O painel

O painel tem três abas: **Planning** (objetivo, tarefas e backlog), **Notes** e **History**. Ele usa o fundo do próprio terminal, sem caixas e com 5 colunas de margem de cada lado: espaços em branco separam o cabeçalho, as tarefas e o backlog, e uma linha fina fica acima dos atalhos, no pé do painel. As cores vêm do tema do Claude Code. O sinal de cada tarefa mostra o status: `○` pendente, `◐` em andamento (laranja), `●` feita e `⊘` bloqueada. Enquanto o Claude trabalha, o `◐` pisca devagar.

O cabeçalho mostra o objetivo, a branch, a data de início e há quanto tempo esta sessão começou. Numa segunda linha, só quando há algo, aparecem os arquivos com alterações não commitadas, os commits feitos desde o início do objetivo e as tarefas bloqueadas, em vermelho. O git é lido no máximo a cada 5 segundos, a cada minuto e no fim de cada turno.

Quando uma tarefa é feita, ela brilha por um segundo e a barra de progresso desliza até o novo tamanho. As feitas aparecem por padrão, riscadas e em cinza; "Hide done" (tecla `h`) as esconde, e com elas escondidas a recém-feita só some depois do brilho. Depois de adicionar uma tarefa ou ideia, o cursor continua no mesmo campo para a próxima. Quando o painel pega o teclado, o cursor começa em New task (ou no campo do objetivo, se não houver objetivo).

Tocar numa tarefa ou ideia abre a tela dela: Back no topo e, no rodapé, as ações. Rename troca o título; Edit abre o detalhe; numa tarefa, Mark done; numa ideia, Promote leva a ideia para as tarefas desta sessão, com o detalhe, e a tira do backlog (sem objetivo ativo, a ideia oferece "use as goal" no lugar). Delete apaga, sempre com uma pergunta antes.

### History

Cada sessão fechada aparece com o objetivo, uma minibarra de progresso e a data. Tocar numa sessão abre a tela dela, só de leitura: branch, datas, progresso, resumo, decisões e tarefas, lidos do arquivo que o `/end` grava em `slate/sessions/`. Se o arquivo não existir mais, a tela avisa.

### Notes

Um bloco livre de markdown para ditar ideias e registrar insights que ainda não estão prontos para o backlog. Fica no `SLATE.md`, na seção `## Notes`, e vale entre sessões. O Claude recebe as notas no contexto, cortadas, sem tratá-las como tarefas. Com o terminal em tela cheia (ou no app desktop), a aba é um editor livre, adaptado do cc-todo: digite direto, Enter quebra a linha, cada tecla já grava e Esc devolve o teclado ao prompt. A linha do cursor aparece crua e as outras formatadas em markdown. Fora da tela cheia, os cliques não chegam ao painel, então a aba usa um campo comum: com as notas vazias, ele já aparece; com texto, `e` (Edit) abre o campo, e Enter grava. Dentro das notas, use `###` para títulos: um `## ` viraria outra seção do Slate, então ele é gravado como `###`.

### Atalhos

Com o painel em foco (`/slate`, ou um clique nele):

| Tecla | Na lista | Na tela de um item |
|---|---|---|
| `n` | Nova tarefa (ou o objetivo, se não houver) | Não, ao confirmar que apaga |
| `i` | Nova ideia | |
| `h` | Esconder ou mostrar as feitas | |
| `p` | Sessões anteriores | Promover a ideia a tarefa |
| `r` | | Renomear a tarefa ou a ideia |
| `b` | | Voltar |
| `x` | | Marcar ou desmarcar a tarefa |
| `u` | | Usar a ideia como objetivo |
| `d` | | Apagar a tarefa ou a ideia |
| `e` | Editar as notas (na aba Notes) | Editar o detalhe |
| `y` | | Sim, ao confirmar que apaga |

Enquanto um campo de digitar tem o foco, as letras são texto, não atalhos.

### Sons

Um tique curto a cada tarefa feita, e um acorde quando todas terminam ou a sessão fecha. Para desligar, desmarque a opção "Sounds" nas configurações do plugin. Os dois sons são gerados por `scripts/gerar-sons.py`.

## Comandos

| Comando | O que faz |
|---|---|
| `/slate` | Abre o painel |
| `/goal <texto>` | Define o objetivo da sessão |
| `/task <texto>` | Adiciona uma tarefa ao objetivo |
| `/idea <ideia>` | Guarda uma ideia no backlog |
| `/note <texto>` | Acrescenta uma linha às notas |
| `/end` | Encerra a sessão com resumo e decisões |

Os nomes dos comandos são sempre em inglês; as descrições e as respostas seguem a opção "Language".

## Onde ficam os arquivos

- `SLATE.md`, na raiz do projeto: objetivo, tarefas, backlog, notas e histórico, com as seções `## Goal`, `## Tasks`, `## Backlog`, `## Notes` e `## History`. Pode ser editado à mão.
- `slate/sessions/AAAA-MM-DD-<objetivo>.md`: o resumo de cada sessão encerrada.

Por padrão, os dois ficam fora do git: o Slate acrescenta `SLATE.md` e `slate/` ao `.gitignore`. Para versionar, ligue a opção "Version the slate in git" nas configurações do plugin.

### Vindo do caderno

Este plugin se chamava caderno. Num projeto que só tem o `CADERNO.md`, a primeira sessão escreve o `SLATE.md` a partir dele. O `CADERNO.md` e a pasta `caderno/sessoes/` ficam onde estão, sem mudança, e as sessões antigas continuam abrindo no History.

## Idioma

O painel vem em inglês, e o Claude escreve objetivo, tarefas, ideias e resumos em inglês. Para usar o português, mude a opção "Language" para "Português" nas configurações do plugin. O formato do `SLATE.md` é o mesmo nos dois idiomas. O que só o Claude lê (o contexto de cada mensagem, as respostas das ferramentas e os erros) vem sempre em inglês; a opção diz em que idioma ele escreve no Slate.

## Detalhes no SLATE.md

O detalhe de uma tarefa ou ideia fica logo abaixo do item, uma linha `> ` para cada linha dele:

```markdown
## Tasks
- [ ] show shipping
  > Calculate from ZIP before checkout.
  > Free above $100.
```

Itens sem detalhe continuam funcionando como antes.

## Foco da sessão

Cada sessão tem um objetivo, e de preferência uma branch. A cada mensagem, o Claude recebe a branch atual e uma regra de foco: um pedido fora do objetivo, se for pequeno, ele faz e avisa numa linha; se for maior, para antes e oferece guardar no backlog, incluir mesmo assim, ou encerrar a sessão e começar outra. Se a branch mudar desde o início do objetivo, ele avisa. Um objetivo registrado no `main` ou `master` vem com a sugestão de uma branch (por exemplo `feat/checkout-em-1-passo`), criada só com o seu ok. Nada bloqueia o trabalho, e fora de um repositório git as linhas de branch não aparecem.

## Dois terminais no mesmo projeto

Não há trava: dois terminais abertos na mesma pasta usam o mesmo `SLATE.md` e os dois podem mudar o Slate. Cada mudança relê o arquivo logo antes de gravar, então uma não apaga a outra. Só duas mudanças no mesmo instante podem colidir, e aí vale a última.

## Desenvolvimento

```
claude plugin test
claude plugin validate .
```
