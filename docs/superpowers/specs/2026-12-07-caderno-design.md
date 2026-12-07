# Caderno: painel de projeto para trabalhar com o Claude Code

> Desenho (design doc) do mod "caderno". Depois da aprovação, este texto vai para `~/claude/caderno/docs/superpowers/specs/2026-12-07-caderno-design.md`.
>
> **Depois da aprovação, nesta ordem:**
> 1. Criar o repositório `~/claude/caderno` e salvar este desenho como spec.
> 2. Escrever o plano de implementação da **Fase 1**, com a skill `superpowers:writing-plans`.
>
> Nenhum código do mod é escrito antes do passo 2.

## Contexto e motivo

O Raph não é desenvolvedor. Com o Claude Code, ele faz o papel de gerente de projeto: define o objetivo da sessão, coordena e revisa. Prefere o terminal, porque é rápido e dá liberdade de permissões. Os problemas aparecem em projetos maiores:

- Uma tarefa leva de 20 a 30 minutos, e nesse tempo surgem ideias e ajustes. Hoje, uma mensagem digitada entra na fila e chega ao Claude no meio do turno, logo depois da próxima ferramenta, como instrução. O `/btw` responde, mas não guarda nada.
- Não há um lugar simples para o backlog. O Linear é complicado demais para isso.
- O objetivo e o tamanho da sessão se perdem, principalmente quando ele muda de assunto. Ele considera mudar de assunto um erro e quer que a ferramenta ajude a manter o foco.
- Ele quer delegar a subagentes com o modelo adequado e continuar conversando enquanto eles trabalham.
- Ele quer um modo autônomo durante a noite, com as decisões registradas para revisar pela manhã.

**O que se quer:** um **caderno do projeto** num painel lateral do terminal, preenchido pelo Raph e pelo Claude. Ele mostra o objetivo da sessão, as tarefas, o backlog e as decisões, e o Claude principal vira um **coordenador sempre livre para conversar**.

## Metas

1. **Uma sessão, um objetivo.** O objetivo aparece no painel o tempo todo, com progresso (3/8) e o branch, quando houver.
2. **Anotar sem interromper.** O Raph acrescenta tarefas ou itens de backlog enquanto o Claude trabalha.
3. **Lista compartilhada.** O plano aprovado preenche as tarefas, o Raph acrescenta outras, e o Claude marca o andamento.
4. **Continuidade entre sessões.** Uma sessão nova recebe o backlog e o resumo e as decisões das sessões anteriores. Não é preciso achar conversas antigas.
5. **Coordenador e subagentes.** As tarefas são executadas por subagentes em segundo plano, com o modelo escolhido pelo Claude, e o painel mostra quem está em cada uma. O coordenador fica livre para conversar e só faz ajustes pequenos.
6. **Modo autônomo com registro de decisões**, revisadas de manhã com "ok" ou "refazer".

## Não-metas

- Gerenciar vários projetos ou um time. É uma pessoa e um projeto por vez.
- Substituir o git ou o GitHub, ou sincronizar com Linear ou Jira.
- Rodar na nuvem. O modo autônomo roda no Mac, com os arquivos locais.

## Anti-metas (falhou se acontecer)

- Ficar burocrático como o Linear, com campos e cerimônia demais.
- Interromper o trabalho do Claude ou atrapalhar a conversa.
- O caderno ficar desatualizado e o Raph deixar de confiar nele.
- O Claude tomar decisões grandes sozinho sem registrar.

## Conceitos

| Conceito | O que é | Quem cria |
|---|---|---|
| **Projeto** | A pasta onde o `claude` é aberto. Tem um caderno | — |
| **Sessão** | Uma conversa do Claude Code com **um objetivo** | O Raph define o objetivo, ou escolhe um item do backlog |
| **Tarefa** | Algo para fazer dentro do objetivo. Estados: pendente, em andamento (com subagente e modelo), feita, bloqueada | O plano, o Raph ou o Claude |
| **Backlog** | Ideias, assuntos para discutir e outros temas. **Nunca é executado sozinho** | O Raph ou o Claude (assuntos guardados por estarem fora do foco) |
| **Decisão** | O que foi decidido, por quê, qual a alternativa e o estado (para revisar, ok ou refazer) | O Claude |

**Armazenamento:** markdown dentro do projeto, legível e versionável:
- `CADERNO.md` na raiz guarda a sessão ativa (objetivo, tarefas), o backlog, as decisões para revisar e um histórico com uma linha por sessão.
- `caderno/sessoes/AAAA-MM-DD-<slug>.md` guarda o resumo completo de cada sessão fechada.

O formato exato do markdown fica a cargo do construtor. Ele só precisa ser legível por humanos e estável para o mod ler e escrever.

**Git (decisão minha):** o caderno fica **fora do git por padrão**. O mod adiciona `CADERNO.md` e `caderno/` ao `.gitignore`, e existe uma opção para versionar. O motivo é que o painel altera o arquivo o tempo todo, e essas mudanças se misturariam aos diffs e commits dos subagentes. Em projetos sem git, o caderno funciona do mesmo jeito.

**Sessão sem `/fechar` (decisão minha):** o objetivo ativo pertence ao **projeto**, não a uma conversa específica. Isso vale para `/clear`, terminal fechado, travamento, `/resume` e compactação. No `session.start`, se houver um objetivo aberto, o painel pergunta: "Continuar '<objetivo>' ou fechar e começar outro?". Um segundo `claude` aberto no mesmo projeto mostra o caderno **só para leitura**, com aviso.

## Fluxos

1. **Abrir uma sessão nova.**
   - O painel mostra o backlog e um resumo da última sessão.
   - O Claude recebe o caderno resumido (backlog, últimas sessões, decisões pendentes) e pergunta o objetivo. O Raph pode escrever um ou escolher um item do backlog.
2. **Planejar.** Quando o Raph aprova um plano, o Claude cria as tarefas no caderno. Não existe evento de "plano aprovado", então isso vem de uma instrução fixa enviada ao Claude.
3. **Trabalhar como coordenador.**
   - **Ritmo (decisão do Raph):** depois que o plano é aprovado, as tarefas **andam sozinhas**. O coordenador delega uma após a outra sem esperar mensagem. Diante de uma escolha importante, ele **para e pergunta ao Raph**, que está por perto. A única diferença no modo autônomo é que ele decide e registra em vez de perguntar.
   - O Claude principal delega a execução das tarefas. Ele delega cada uma a um subagente em segundo plano e escolhe o modelo: Haiku para o simples, Sonnet para código comum, Opus para o difícil. O Raph pode trocar o modelo **antes** de a tarefa começar.
   - **Rigidez (decisão do Raph):** a regra é **só instrução, sem bloqueio**. O coordenador pode ler e fazer ajustes pequenos sozinho. Mesmo assim, deve delegar tudo o que for demorado, para não travar a conversa.
   - Ao delegar e ao receber o resultado, o Claude atualiza a tarefa no caderno, e o painel mostra "⚙ subagente · modelo · tempo".
   - Subagentes rodam em sequência, a menos que as tarefas mexam em arquivos diferentes.
   - Enquanto isso, o coordenador fica livre para conversar e revisa cada resultado.
4. **Anotar.**
   - Pelo campo do painel ou por um comando curto (`/nota`), com dois tipos: **tarefa** ou **backlog**.
   - Uma tarefa nova entra na lista e o coordenador pega na ordem. O backlog só é guardado.
5. **Guardar o foco.** Se uma mensagem do Raph parecer fora do objetivo, o Claude pergunta: "Guardar no backlog ou fazer agora?". Ele só segue depois da resposta. Para isso, o objetivo e a regra vão com cada mensagem.
6. **Fechar a sessão** com `/fechar`, por exemplo.
   - O Claude escreve o resumo e as decisões em `caderno/sessoes/…`.
   - As tarefas não feitas voltam ao backlog.
   - Ele sugere `/rename <nome>` e depois `/clear`.
7. **Modo autônomo** com `/autonomo`, por exemplo.
   - Executa as tarefas pendentes da sessão ativa, com o Mac ligado e em modo auto.
   - Diante de uma escolha, o Claude **decide pela opção mais segura e mais fácil de desfazer**, registra a decisão (o que, por quê e a alternativa) e segue.
   - **Limite rígido (decisão do Raph):** **nunca apagar arquivos ou dados**. Isso inclui excluir arquivos, limpar bancos de dados e rodar migrações destrutivas. O mod bloqueia essas ações com um guard em `tool.check` durante o modo autônomo. Publicar (push, PR, deploy), instalar dependências e usar serviços externos **são permitidos** e ficam registrados como decisão.
   - **Tarefa que falha ou trava (decisão minha):** é marcada como bloqueada, com o motivo, e o Claude passa para a próxima.
   - **Ao terminar a lista (decisão minha):** escreve um resumo da noite e encerra o turno.
8. **Revisão de manhã.** O painel mostra "Decisões para revisar" com os botões **ok** e **refazer**. "Refazer" vira um item do **backlog** (decisão minha), para não mudar o objetivo da sessão atual.

### Esboço do painel

```
┌ 🎯 checkout em 1 passo ─ 3/8 · feat/checkout ┐
│ [x] tela de resumo                          │
│ [~] validar cupom   ⚙ Sonnet · 12 min       │
│ [ ] mostrar frete                           │
│ [ ] botão "editar"            ✚ você        │
│ ＋ tarefa…                                  │
├ 💡 Backlog (5) ─────────────────────────────┤
│ • cor do header  • frete grátis > R$100?    │
│ ＋ ideia…                                   │
├ 📝 Decisões para revisar (2) ───────────────┤
│ • modal em vez de página  [ok] [refazer]    │
└─────────────────────────────────────────────┘
```

## Abordagens consideradas

| Abordagem | Vantagem | Custo | Resultado |
|---|---|---|---|
| **A. Mod próprio com painel** | Integrado ao terminal, painel ao vivo, ferramentas para o Claude | Construir e manter o código, numa API de mods que ainda muda | **Escolhida pelo Raph** |
| B. Arquivo e comandos, sem painel | Rápido de fazer, funciona em qualquer terminal | Sem visão lateral ao vivo, que é o motivo do projeto | Descartada |
| Adaptar o cc-todo | Painel pronto | Guarda tudo por sessão, e o modelo aqui é por projeto. Seria reescrever quase tudo | Descartada. Reaproveitar só peças, como o editor de notas e o arrastar (licença MIT) |
| Trocar pelo agente do Warp | Já tem planos, tarefas e painéis | Só funciona com o agente do Warp, não com o Claude Code, e guarda tudo na nuvem do Warp | Descartada. O Warp serve como terminal, opcional |

## Terminais pesquisados (07/12/2026)

| Terminal | Licença | O que já resolve | Aceita plugins? |
|---|---|---|---|
| **cmux** (base Ghostty, nativo do Mac) | GPL-3.0 (app) | Barra lateral por área de trabalho com branch, PR, pasta e última notificação; anel azul quando o Claude precisa de você; painel de notificações; visualizadores de arquivo e de markdown; barra lateral direita; navegador embutido; `cmux claude-teams` | Sem plugins de interface, mas tem **CLI, socket API e comandos próprios** (`cmux.json`). Dá para controlar o cmux por scripts |
| **Warp** | AGPL-3.0 (cliente) | Visualizador e editor de markdown numa divisão de tela; telas de configuração de MCP, Rules e Skills **para o agente do próprio Warp** (ele lê a configuração do Claude); abas com estado e notificações via plugin oficial `claude-code-warp` | **Não tem API de extensões.** O pedido existe desde 2022 e nunca foi atendido |
| **Wave** | Apache-2.0 (Electron) | Layout em blocos com visualização e edição de markdown, widgets próprios (`widgets.json`) e IA embutida | Widgets que rodam comandos ou páginas. Não tem nada específico para o Claude Code |
| **Ghostty** | MIT | O terminal mais recomendado para o Claude Code: notificações nativas, Shift+Enter e Cmd-click para abrir arquivo ao lado | Não aceita plugins |
| Kitty / WezTerm | GPL / MIT | Scripts (kittens em Python, Lua) | Sim, mas são feitos para programadores |

**Conclusão:** nenhum terminal resolve o centro do problema: objetivo da sessão, tarefas, coordenador e decisões. Só o Claude Code sabe o que o agente está fazendo, então essa parte continua sendo o **mod**. O terminal **complementa** com notificações, branch e PR na barra lateral, e o visualizador de markdown para o `CADERNO.md`. O cmux é a melhor base para combinar com o mod, por ser programável. O Warp tem as telas de MCP e Skills mais amigáveis, mas elas configuram o agente do Warp, não o Claude Code, e ele não aceita extensões.

**Item novo:** ter mais controle e uma visão simples de MCPs e skills do Claude Code. Isso não estava no desenho e pode virar uma aba futura do caderno.

Achado extra: o mod [claude-mdview](https://github.com/xuanji86/claude-mdview) mostra arquivos markdown renderizados ao lado da sessão, dentro do próprio Claude Code. É um projeto novo, com 7 estrelas.

## Decisões já tomadas

**Pelo Raph:**
- Uma sessão, um objetivo.
- Dois tipos de anotação: tarefa e backlog.
- O caderno é um `.md` dentro do projeto.
- Assunto fora do foco: o Claude avisa e oferece guardar no backlog.
- Modo autônomo: o Claude decide, registra e segue.
- O Claude principal vira coordenador e sempre delega a subagentes.
- Abordagem A.
- Ritmo: as tarefas andam sozinhas e o Claude para quando tiver dúvida.
- Regra do coordenador: só instrução, sem bloqueio.
- No modo autônomo, nunca apagar arquivos ou dados. O resto é permitido e fica registrado.
- Terminal: **seguir com o mod agora**. O mod não depende do terminal, e a escolha (cmux, Warp, Ghostty) fica para depois. Uma integração com o cmux pela CLI dele é uma possibilidade futura, fora da Fase 1.

**Minhas, e o Raph pode mudar:**
- Tarefas não feitas voltam ao backlog ao fechar a sessão.
- O Claude escolhe o modelo de cada subagente. Só dá para trocar antes de a tarefa começar.
- "Refazer" vira um item do backlog.
- O caderno fica fora do git por padrão.
- O objetivo pertence ao projeto, e um segundo terminal só lê o caderno.
- No modo autônomo, uma tarefa que trava é pulada, e o Claude escreve um resumo da noite.
- Os nomes "caderno", `/nota`, `/fechar` e `/autonomo`.
- Os arquivos `CADERNO.md` e `caderno/sessoes/`.
- Continuar no Terminal do macOS.

## Restrições técnicas (fatos da documentação de mods, Claude Code 2.1.337)

- **Painel:** o painel lateral (`Pane`, placement `dock`) exige tela cheia, que já está ligada, e pelo menos 110 colunas. Ele abre sozinho só a partir de 144 colunas e, abaixo disso, aparece acima do prompt. Existe também `AbovePrompt` (uma faixa acima do prompt) e `$.ui.status`.
- **Ferramentas para o Claude:** `$.tool.register` no `session.start`. O Claude vê como `mcp__<plugin>__<nome>`, e as chamadas são tratadas no hook `tool.call`.
- **Arquivos:** `$.fs.read`, `write` e `list` usam a pasta da sessão. O limite é 4 MiB por arquivo, e a escrita **não é atômica**: duas sessões no mesmo projeto podem conflitar.
- **Contexto para o Claude:** é preciso reenviar a cada mensagem, no `prompt.submit` (`context`). Também existe `prompt.section`.
- **Eventos:**
  - existem `session.start`, `prompt.submit`, `turn.start`, `turn.complete` e `tool.call`, além dos hooks clássicos como `classic.Stop`;
  - **não existe** evento de "plano aprovado";
  - mods **não leem** a lista de tarefas nativa (`Ctrl+T`).
- **Git:** `$.process.run(['git', …])` funciona.
- **Limites:** cada hook tem até 10 segundos, e mods não têm sandbox.
- **Terminal do macOS:**
  - Shift+Enter não funciona sem configuração.
  - Option precisa ser ativado como Meta.
  - Selecionar texto exige `Fn`.
  - Nada disso bloqueia o projeto.
- **Subagentes:**
  - rodam em segundo plano enquanto a conversa continua;
  - o modelo é definido por chamada ou pelo campo `model:` do agente;
  - `/tasks` mostra as execuções, e o painel nativo deles fica no rodapé.

## Riscos (testar primeiro)

1. **O campo do painel aceita digitação enquanto o Claude trabalha?** Não está confirmado na documentação. Se não aceitar, o comando `/nota` cobre esse papel. Dá para testar já com o cc-todo instalado.
2. **O coordenador delega com consistência?** Sem bloqueio, isso depende só das instruções. É preciso medir se ele ainda executa tarefas longas sozinho. Se isso acontecer com frequência, a alternativa é bloquear edições no coordenador, mas isso fica para o Raph decidir depois.
3. **Estado dos subagentes no painel.** Pelo revisor, citando a documentação de mods: `turn.start` e `turn.complete` disparam para subagentes com `e.agentId`, e `tool.call` vê as chamadas deles. Além disso, o mod pode criar subagentes com `$.agent.spawn` e iniciar um turno com `$.prompt.submit` quando a sessão está parada. Isso permite que o próprio mod puxe a fila de tarefas. A confirmar na implementação.
4. **Duas sessões no mesmo projeto:** resolvido com o modo só leitura no segundo terminal.
5. **Modo autônomo:** o Mac precisa ficar acordado, as permissões precisam estar em modo auto, e o turno precisa terminar quando a lista acabar.

## Fases

1. **Caderno básico:**
   - arquivo e formato;
   - painel com objetivo, tarefas e backlog;
   - ferramentas do Claude para ler, adicionar e marcar;
   - `/nota`;
   - contexto em sessão nova;
   - `/fechar` com histórico.
2. **Foco e coordenador:** guarda de foco, delegação a subagentes com modelo, e estado dos subagentes no painel.
3. **Autônomo:** `/autonomo`, registro de decisões e revisão com ok e refazer.

## Fica a cargo do construtor

- Formato exato do markdown.
- Estrutura do código do mod.
- Como tratar conflitos de escrita.
- Textos das instruções enviadas ao Claude.
- Quanto reaproveitar do cc-todo.
- Testes.

## Onde fica

- **Código:** repositório git novo em `~/claude/caderno`, onde ficam os projetos do Raph.
- **Instalação:** marketplace local.

## Verificação

- Fluxo completo num projeto de teste: abrir sessão → definir objetivo → aprovar plano e ver as tarefas no painel → anotar durante um turno longo → subagente executando com o modelo visível → `/fechar` → abrir sessão nova e conferir que backlog e histórico chegaram.
- Testes do mod com o runner da documentação de mods.

## Resultado da Fase 1

**Verificado em 07/12/2026, sem interface (`claude -p`), na pasta `~/claude/caderno-teste`:**
- `/nota` grava no backlog, e o `.gitignore` ganha `CADERNO.md` e `caderno/`.
- O Claude usa as ferramentas do caderno: registra o objetivo com data e branch, adiciona tarefas e marca o andamento.
- `/fechar` funciona: o Claude escreve o resumo, o arquivo `caderno/sessoes/2026-12-07-testar-o-caderno.md` é criado, o histórico ganha uma linha e a tarefa pendente volta ao backlog.
- Defeito encontrado e corrigido: uma sessão encerrada mantinha a trava por 30 minutos, e a sessão seguinte abria só para leitura. Agora a trava é solta ao fim da sessão (saída, `/clear`, resume, fim de `-p`).

**Pendente, com o Raph numa sessão interativa:**
- O painel lateral: abrir, definir o objetivo, tarefas e ideias pelos campos.
- Risco 1: digitar no campo "Ideia" do painel e usar `/nota` enquanto o Claude trabalha.
- Dois terminais na mesma pasta: o segundo mostra 🔒 só leitura.
- Sessão nova: o Claude cita o backlog e a última sessão ao perguntar o objetivo.
