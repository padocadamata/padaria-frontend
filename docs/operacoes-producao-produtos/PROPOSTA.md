# Ciclo 1 — Otimizações Operacionais de Produção, Expositores e Produtos

> **CICLO 1 ENCERRADO (16/12/2026).** Blocos 1–4 concluídos; `0087` aplicada pelos proprietários; publicado em `d7961a2` (Vercel Production `y1ohtuWEzfo75gdMWafXF`).
>
> - **Versão:** 1.3, de 16/12/2026 (v1.2 = revisão final do Bloco 2; v1.1 = Bloco 2; v1.0 = proposta do Bloco 1).
> - **Regra permanente (§24.1):** nenhuma exposição pode ser encerrada, nem gerar vendas estimadas definitivas, sem o lançamento explícito e a confirmação das sobras.
> - **Registro da publicação:** §25.
> - **Onde está cada coisa:** §25 (publicação) e §24 (revisão final) prevalecem sobre o §23 (Bloco 2), que prevalece sobre as seções 1–22 (proposta do Bloco 1).
>
> **Itens do Plano Diretor:** PRD-05 (Frente A) e PRO-05 (Frente B), descritos em `docs/BACKLOG.md` v2.2.
>
> **Mockups**, nesta mesma pasta (abrir com duplo clique; funcionam sem internet e sem login):
> - `mockup-producao-central.html` (Frente A): 10 cenários;
> - `mockup-produtos-edicao-lote.html` (Frente B): 8 cenários.

---

## Resumo executivo

**Frente A — Produção e Expositores.** A rotina hoje está espalhada em dois modelos que não conversam:

- **o turno da tela Hoje:** iniciar, somar e fechar com a sobra;
- **os lotes da tela Expositores:** escolher o lançamento, digitar de novo a quantidade e retirar lote por lote.

Por isso a funcionária digita a mesma quantidade duas vezes e registra a sobra também duas vezes. Ela troca de tela e escolhe o produto duas vezes.

A proposta junta tudo em **uma lista única na tela Hoje**, com duas colunas digitáveis: **Sobras** e **Nova produção**. Um único botão, **Gravar**, executa tudo numa só transação.

O próprio sistema identifica o que fazer em cada linha:

| O que foi digitado na linha | Operação |
|---|---|
| Só nova produção, sem exposição aberta | registro e exposição |
| Só nova produção, com exposição aberta | reposição |
| Só sobras | encerramento |
| Sobras e nova produção | renovação |

As tabelas, as regras e os históricos atuais são **reaproveitados**. É necessária **uma única migration (`0087`)**, com uma RPC nova. Ela não cria tabela, coluna nem índice e não altera os objetos atuais.

**Frente B — Produtos em lote.** A proposta acrescenta à tabela atual de Produtos:

- seleção por caixas;
- seleção de "todos os resultados do filtro", com o alcance escrito;
- o botão "Editar selecionados".

A janela de edição coletiva tem 5 campos, todos iniciando em "Manter atual": **Seção, Categoria, Status, Participa de Produção e Controle de estoque**. A validação é integral antes de gravar, e a gravação é atômica. É necessária **uma RPC nova** na mesma migration `0087`.

**Redução de esforço** (seção 10):

| Rotina | Hoje | Proposta |
|---|---|---|
| Registrar e expor 10 produtos | cerca de 61 cliques, 20 quantidades digitadas e 2 telas | 10 quantidades e 1 clique |
| Encerrar exposições anteriores e registrar 10 novas produções | cerca de 85 cliques e 40 quantidades | 20 quantidades e 1 clique |
| Classificar 25 produtos | cerca de 100 cliques | cerca de 6 cliques |

---

## 1. Diagnóstico da estrutura e dos fluxos atuais

### 1.1 Frente A — Produção (tela Hoje)

**Tabela `producao_registros`** (migrations 0010/0011/0015/0017/0019/0031):
- **Um registro por produto, dia e turno.** A restrição `producao_registros_slot_unico (data, turno, receita_id)` garante isso, e o turno é `manha` ou `tarde`.
- **Situação:** `aberto`, `fechado` ou `reaberto`. A origem é `manual`, `historico` ou `retroativo`.
- **Campos:** `quantidade_produzida`, `quantidade_vendida`, `sobra_total`, `sobra_aproveitavel`, `perda_descarte`, `houve_falta` e `observacoes`.

**Fluxo atual** (`pages/producao.js`, `components/producao/TabelaHoje.js`, `CardTurno.js`, `turnoProducao.js`, `lib/producao/operacoesTurno.js`):
1. **"Iniciar produção":** `INSERT` com situação `aberto` (exige `producao.inserir`).
2. **"+ Adicionar produção":** RPC `adicionar_producao`, que soma ao mesmo registro (exige `producao.editar` e só funciona com o registro aberto). **A fornada individual não é preservada:** só o total fica gravado, sem auditoria por fornada.
3. **"Fechar turno":** `UPDATE` para `fechado` com a sobra total (aproveitável e perda são opcionais) e `vendida = produzida − sobra`. Há auditoria do tipo "fechou".
4. **Exceções:**
   - Gerenciar sobras (`gerenciar_sobras_producao_registro`);
   - Reabrir e "Corrigir e fechar" (`producao.cancelar`; registro de histórico só para o administrador);
   - Editar produção (`editar_producao_registro`);
   - Excluir registro (só o administrador);
   - Lançamento e complemento retroativos;
   - Marcador de falta.

**O que aparece na tela Hoje:**
- o Francês, fixo;
- os produtos que já têm registro hoje;
- os produtos adicionados por "+ Outro produto", que pede 2 cliques num select e não sobrevive a um recarregamento.

A lista de produtos possíveis vem de `receitas.ativo` + `controlado_producao` ("Tela Hoje") + `produtos.ativo`.

**Pendências de dias anteriores:** o `BannerPendencias` lista os registros `aberto`/`reaberto` com `data < hoje`. O widget `AtencaoProducao` do Dashboard usa o mesmo critério.

### 1.2 Frente A — Expositores

**Tabela `producao_expositor_lotes`** (migrations 0030, 0032 e 0049):
- **Relação:** um registro de produção pode ter vários lotes (1:N).
- **Campos:** `quantidade_enviada`, `data_entrada`, `prazo_dias_snapshot`, `data_prevista_retirada`, `quantidade_retirada`, `concluido_em`/`por` e `observacao`.

**Proteções no banco:**
- a soma enviada nunca passa da quantidade produzida: a trigger `producao_expositor_lotes_protecao` cuida do lado do lote, com trava da linha pai (0032), e a `producao_registros_expositor_integridade` cuida do lado da produção;
- a retirada fica entre 0 e a quantidade enviada;
- a conclusão é única e imutável;
- um registro `reaberto` não recebe lote novo.

**Funções:**
- `criar_lote_expositor`, `editar_lote_expositor`, `concluir_retirada_expositor`, `corrigir_lote_expositor_concluido` (com motivo e auditoria) e `excluir_lote_expositor`;
- view `producao_expositor_detalhado`: venda estimada = enviada − retirada, só para lote concluído.

**Permissões:** `producao_expositores.visualizar`, `.operar`, `.editar` e `.excluir`. Desde a 0053, o perfil `operacional` tem todas as permissões de Produção, exceto `producao.excluir`.

**Fluxo atual** (`pages/producao/expositores.js`):
1. Abrir a tela Expositores (outra página).
2. No card "Enviar produção ao expositor":
   - escolher o **lançamento** num select de até 300 registros dos últimos 60 dias;
   - conferir a data de entrada;
   - **digitar de novo a quantidade**;
   - clicar em "Criar lote".
3. **Retirada:** o painel "Retirar hoje" só mostra os lotes **atrasados ou que vencem hoje**. A funcionária digita a retirada **lote por lote** e clica em "Concluir" em cada um. Um lote que ainda não venceu **não tem retirada antecipada** na tela; uma renovação antes do prazo exige contornos.
4. **Consultas:** relatório de desempenho por produto e lista histórica paginada. A leitura é limitada a 1.000 lotes (PRD-03).

### 1.3 Frente A — Dependências

| Módulo | Usa | Efeito da proposta |
|---|---|---|
| Planejamento (`sugestaoProducao.js`) | registros `fechado` por produto, turno e dia da semana: vendida, sobra, classificação e `houve_falta` | **mesmo dado, mesma regra**. Os registros continuam sendo fechados com sobra e vendida. Ver seção 13 sobre a divisão entre turnos pelo PEPS. |
| Histórico de Produção | registros (todas as origens) | sem mudança |
| Dashboard (`AtencaoProducao`) | registros não fechados | o critério passa a considerar normal a exposição aberta dentro do prazo (seção 13) |
| Relatório de Expositores | lotes concluídos | sem mudança: as conclusões continuam por lote |
| BI / Importações G3 | não leem produção | sem impacto |
| Sacos Fechados / Estoque | não leem produção | sem impacto |

### 1.4 Frente B — Tabela de Produtos

Arquivo `pages/catalogo.js`, publicado no ciclo 0.

**Colunas da tabela no computador:** Produto, Status, Seção/Categoria, Unidade, Participa de (Produção e Estoque, somente leitura) e Menor preço (somente leitura). O código G3 e o código de barras aparecem só nos cartões do celular.

**Edição atual, uma linha por vez:**
- edição na própria linha de nome, códigos, seção, categoria, unidade e status. Usa as mesmas `validar`/`montarPayload` do cadastro e grava com `UPDATE produtos` (permissão `catalogo_produtos.editar`);
- **ao inativar** um produto em Produção, primeiro chama `desmarcar_produto_producao`;
- **Participa de Produção:** só no cadastro, com `marcar_produto_producao`/`desmarcar_produto_producao`, que exigem `catalogo_produtos.editar` **e** `produtos_producao.editar`;
- **Controle de estoque:** na aba Estoque, ou em lote na tela Produtos › Estoque com o botão "Controlar", pela RPC `salvar_estoque_lote` (0085). Ela já aceita lote, tem a regra "chave ausente = não mexer" e exige `estoque.configurar`.

**Lacuna de auditoria:** a edição direta de `produtos` **não registra auditoria** (não há trigger nem chamada de log). Produção e estoque registram.

**Seleção múltipla existente:**
- `DataTable` já aceita o atributo `selecao`, com seleção por chave, cabeçalho em estado parcial e caixa nos cartões;
- o padrão é usado em Produtos › Estoque e Solicitações;
- `lib/pedidos/solicitacoesLote.js` tem `estadoSelecaoTodos`.

## 2. Principais causas da complexidade operacional

1. **Dois modelos para o mesmo fato.** A sobra do expositor é a sobra da produção, mas é registrada duas vezes: no fechamento do turno e na retirada de cada lote. Não há ligação entre as duas.
2. **Quantidade digitada duas vezes.** O produzido vai na tela Hoje, e a mesma quantidade vai de novo no envio ao expositor.
3. **O produto é escolhido duas vezes** e por caminhos diferentes:
   - na tela Hoje, por "+ Outro produto", um select de 2 cliques que não persiste;
   - em Expositores, por um select de lançamentos, cada um com data, turno e produto.
4. **Etapa "Iniciar"** que não corresponde à rotina, já que a produção é registrada quando já está pronta. O registro nasce "Em produção" e exige um "Fechar turno" separado.
5. **A retirada é feita lote por lote** e só para os lotes vencidos ou que vencem hoje. A funcionária precisa saber a que entrada pertence cada sobra, e não consegue encerrar antes do prazo.
6. **Tudo é feito uma operação por vez.** Não há gravação coletiva para produção, exposição nem sobras. Cada ação abre um modal ou linha própria e faz uma requisição própria.
7. **Pendências antigas mal enquadradas.** O banner trata como pendência qualquer registro aberto de dia anterior, inclusive a exposição normal de bolos com prazo de 3 dias.
8. **Frente B:** a classificação, a participação e o controle de estoque só podem ser mudados um produto por vez, e alguns só dentro do cadastro, com abertura de página e várias ações.

## 3. Proposta funcional recomendada — Produção e Expositores

### 3.1 Uma lista única na tela Hoje

**Uma linha por produto habilitado na tela Hoje.** Os produtos vêm de `receitas.controlado_producao`, e "+ Outro produto" deixa de existir.

**Colunas:**

| Coluna | Conteúdo |
|---|---|
| Seleção | caixa de seleção |
| Produto | tipo e "expositor N dias" |
| Produzido hoje | manhã · tarde |
| Em exposição | ver abaixo |
| **Sobras** | digitável |
| **Nova produção** | digitável; mostra o planejado do turno como dica, sem preencher |
| **Expor** | vem marcado nos produtos de expositor |
| Detalhes | botão ⋯ |

**Coluna Em exposição:**
- o total enviado às entradas ainda abertas, chamado "enviados", e nunca "saldo";
- a data "desde dd/mm" e o número de entradas;
- selos: *Dia anterior*, *Vence hoje* e *Atrasado* (pela data prevista de cada entrada);
- selo *N não expostos* quando houver produção ainda não enviada.

**Ordem da lista:** exposições de dias anteriores, depois as exposições abertas, depois o restante em ordem alfabética.

**Filtros mantidos:**
- busca por nome;
- Tipo de produto;
- Situação: em exposição, de dia anterior, não exposto, com produção hoje, sem produção hoje.

O antigo filtro por turno vira o campo **"Turno do registro"**, sugerido pelo horário e trocável. Ele define em qual turno a nova produção será registrada.

**Aviso de dias anteriores:** o banner de pendências vira uma faixa que só aparece quando há exposições de dias anteriores, com o link "Mostrar só estes".

**Barra de ações fixa:**
- resumo ao vivo: "3× Renovação · 2× Sobras";
- **Zero sobras**, que preenche 0 só nos selecionados com exposição aberta e sem valor digitado;
- **Limpar**;
- **Gravar** (atalho Ctrl+Enter).

**Seleção:**
- a caixa do cabeçalho seleciona **só os produtos exibidos pelo filtro**, e o alcance aparece escrito: "12 de 30 exibidos · 5 selecionados (2 fora do filtro atual)";
- digitar numa linha marca a caixa daquela linha automaticamente.

### 3.2 As três ações principais e como o sistema as reconhece

| O que foi digitado na linha | Operação | O que acontece ao gravar |
|---|---|---|
| Nova produção, sem exposição aberta | **Registrar e expor** | cria o registro do turno (ou soma ao registro aberto) e cria a entrada no expositor com a mesma quantidade |
| Nova produção, com exposição aberta | **Reposição** | soma ao turno e cria **nova** entrada; **não encerra** nada (ex.: 20 + 15 = 35 expostos) |
| Só sobras | **Registrar sobras** | encerra **todas** as entradas abertas do produto, distribuindo as sobras pelo PEPS (seção 7), e fecha os turnos de origem que ficaram completos |
| Sobras + nova produção | **Renovar** | faz o encerramento acima **e** o registro e exposição da nova produção, na mesma gravação |
| Nova produção com "Expor" desmarcado | **Só produção** | registra sem enviar; aparece "N não expostos" |

**Sobras:**
- **Vazio = não informado** e nada acontece;
- **0 = zero sobras confirmado**, mostrado em verde;
- nunca se presume zero.

O motivo da retirada não é pedido: a própria ação já é o registro de sobras.

**Produtos que não vão ao expositor**, como o Francês e o pão de forma:
- não têm a coluna Expor;
- a Nova produção registra ou soma ao turno;
- as Sobras fecham o **turno aberto mais antigo** daquele produto, exatamente como o "Fechar turno" atual, com sobra total e classificação opcional.

### 3.3 Operações complementares (no botão ⋯ de cada linha)

| Operação | Como fica |
|---|---|
| Produzir sem expor | desmarcar "Expor" na linha |
| Enviar depois o que já foi produzido | "Expor sem nova produção", com quantidade sugerida igual ao não exposto. **Não cria produção nova**: usa `criar_lote_expositor` sobre o registro existente |
| Enviar só parte | "Expor sem nova produção" com quantidade menor. Na linha principal, registrar sem expor e enviar a parte pelo ⋯ |
| Encerrar o turno sem expor o restante (ex.: unidades usadas em encomenda) | abre o modal atual de fechamento do turno, com a sobra pré-calculada e editável |
| Classificar sobras (aproveitável/perda), marcar falta, corrigir, reabrir e excluir | **os mesmos modais e permissões de hoje** |
| Editar, corrigir ou excluir uma entrada no expositor | continuam na tela Expositores (consulta e correções) |

### 3.4 Validações (no navegador e repetidas no banco)

- Quantidades inteiras ≥ 0. A nova produção precisa ser maior que 0.
- **Sobras de produto de expositor:** no máximo o total enviado às entradas abertas.
- **Sobras de produto sem expositor:** no máximo o produzido no turno aberto.
- **Turno já fechado:** nova produção num turno que **já estava encerrado antes** da gravação é recusada, com orientação para trocar o turno do registro. Numa renovação no mesmo turno, o turno não chega a fechar, porque o fechamento é avaliado no fim da gravação.
- **Qualquer erro impede a gravação inteira.** Nada é gravado, a linha fica destacada com a mensagem, e **os valores digitados permanecem**.

## 4. Unificar ou manter duas telas

**Recomendação: unificar a operação na tela Hoje e manter Expositores só como tela de consulta e correções.**

**Por que unificar:**
- todo o esforço repetido (causas 1 a 3 da seção 2) vem da separação;
- a funcionária pensa em **produto e quantidade**, não em "lançamento" nem em "lote";
- com a lista única, cada informação é digitada **uma vez**.

**Por que manter a rota Expositores, reduzida:**
- o relatório "Desempenho por produto" e a lista histórica de lotes são consultas gerenciais, não rotina;
- editar, corrigir com motivo ou excluir uma entrada são exceções com permissões próprias (`.editar` e `.excluir`), que não devem poluir a lista diária;
- manter a mesma rota **preserva favoritos, atalhos, links e permissões** sem redirecionamento.

**O que sai da tela Expositores:**
- o card "Enviar produção ao expositor";
- o painel "Retirar hoje", com a retirada lote a lote;
- os indicadores de topo.

Esses itens passam para a tela Hoje: os selos *Atrasado* e *Vence hoje* e a faixa de dias anteriores substituem o painel. O item continua no menu como **"Expositores"**, com o subtítulo "consulta, desempenho e correções".

**Alternativa considerada e não recomendada:** manter duas telas e só acrescentar o lote na tela Expositores. Isso conserva a dupla digitação e a dupla escolha do produto, que são justamente a queixa das funcionárias.

## 5. Proposta funcional recomendada — edição coletiva de Produtos

A tabela atual de Produtos é preservada integralmente: busca, filtros, ordenação, paginação, ações da linha e a edição individual na linha. O que se acrescenta:

**Na tabela:**
- coluna de caixas;
- caixa no cabeçalho, que seleciona **só a página atual**;
- **barra de seleção** acima da tabela: "N produtos selecionados (X nesta página · Y em outras páginas · Z fora do filtro atual)", com "Ver só os selecionados", **Limpar seleção** e **Editar selecionados (N)**.

**Selecionar todos os resultados do filtro:**
- quando a página inteira está marcada, aparece a oferta "Selecionar todos os N resultados do filtro (descrição do filtro)";
- a lista é **fixada no momento do clique**: produtos que passem a atender ao filtro depois **não entram**;
- a seleção **continua ao trocar de página ou de filtro**;
- **só é editado quem está selecionado.** Produtos selecionados que não aparecem no filtro atual são indicados e podem ser conferidos com "Ver só os selecionados".

**Janela "Editar N produtos selecionados":**
- uma única janela com 5 campos, todos iniciando em **Manter atual**;
- cada campo alterado mostra quantos produtos **realmente mudam** e quantos já estão assim;
- um **resumo** lista o que muda e diz "Demais informações: manter atual";
- o botão **"Aplicar a N produtos"** é a única confirmação, sem um segundo "tem certeza?".

**Depois de gravar:**
- a tabela é atualizada **mantendo filtros, ordenação e página**;
- a seleção é limpa;
- os produtos alterados ficam marcados até a próxima interação.

**Celular:**
- cartões com caixa grande;
- barra de seleção fixa embaixo;
- a janela de edição em tela cheia.

## 6. Campos editáveis em lote

São colunas que já existem na tabela principal; nenhuma coluna é acrescentada.

| Campo (coluna) | Opções | Regra |
|---|---|---|
| **Seção** (Seção/Categoria) | Manter atual · uma das seções cadastradas · **Remover seção** | só as classificações existentes; nenhuma é criada |
| **Categoria** (Seção/Categoria) | Manter atual · uma das categorias · **Remover categoria** | as categorias são independentes das seções (0028), igual à edição individual |
| **Status** | Manter atual · Ativo · Inativo | **inativar** um produto em Produção desmarca a Produção antes, a mesma consequência da edição individual. Bloqueia produto com exposição ou turno de produção aberto (seção 17) |
| **Participa de Produção** (Participa de) | Manter atual · Sim (ativar) · Não (desativar) | usa `marcar_produto_producao` e `desmarcar_produto_producao`. Ativar cria ou reativa a extensão mínima, como no cadastro. Desativar nunca apaga ficha nem registros. Produto inativo não pode ser ativado |
| **Controle de estoque** (Participa de) | Manter atual · Controlar · Não controlar | usa `salvar_estoque_lote` só com a chave `controlar`. **Não cria** contagem, saldo zero nem mínimo. Desativar mantém o histórico e as conferências. Produto sem unidade-base não pode passar a controlar |

## 7. Campos restritos à edição individual

| Campo | Por quê |
|---|---|
| Nome, código G3, código de barras (EAN) | identificam um único produto; os códigos têm unicidade e vínculo com o G3 (PRO-02) |
| **Unidade-base** | **não liberar em lote.** Mudar a unidade afeta a comparação de preços (compras antigas saem da comparação sem conversão comprovada), pede nova conferência do estoque e interfere nas apresentações com composição e nos sacos. A tela individual mostra um aviso específico por produto (ciclo 0); em lote, esse aviso seria perdido |
| Menor preço, último preço, fornecedor, datas de compra | derivados do histórico; nunca digitáveis |
| Abas Comercial, Ficha Técnica, Estoque (mínimo, conferência, unidade de controle, dias de compra) | campos internos por produto; a tela Estoque já tem as ações coletivas próprias, que continuam lá |
| Tipo e grupo de produção, "Tela Hoje", expositor e prazo | não são colunas da tabela principal (só filtros ou cadastro). **Decisão dos proprietários** (seção 21) |
| Exclusão | fora do escopo |

## 8. Mockup — Produção e Expositores

**Arquivo:** `docs/operacoes-producao-produtos/mockup-producao-central.html`.

**10 cenários:**
1. Registro e exposição de um produto.
2. Registro e exposição de vários produtos.
3. Reposição.
4. Sobras em lote.
5. Zero sobras.
6. Renovação de vários produtos.
7. Encerramento do dia anterior com PEPS.
8. Não exposto e envio posterior.
9. Produto que não vai ao expositor.
10. Computador e celular.

**Validação no Chrome headless:**
- todos os cenários executados, sem erro de script e sem rolagem horizontal;
- mensagens de erro conferidas: nada é gravado e os valores digitados permanecem.

## 9. Mockup — edição em lote de Produtos

**Arquivo:** `docs/operacoes-producao-produtos/mockup-produtos-edicao-lote.html`.

**8 cenários:**
1. Mesma classificação para vários produtos.
2. Ativar o estoque em vários.
3. Vários campos ao mesmo tempo.
4. Preservação dos campos não alterados.
5. Seleção com busca e filtros.
6. Seleção em várias páginas.
7. Alteração impedida por validação.
8. Computador e celular.

## 10. Comparação dos fluxos atual e proposto

**Como foi contado:** pelos fluxos atuais do código, no computador.

- **Clique:** botão, abrir um select ou escolher uma opção.
- **Digitação:** um campo de quantidade preenchido.
- **Hipóteses:**
  - o produto ainda não aparece na tela Hoje, o que exige "+ Outro produto" (2 cliques);
  - a quantidade inteira vai ao expositor;
  - há uma entrada por produto ao encerrar.
- **Na proposta:**
  - nos números abaixo, a navegação entre campos é feita com Enter;
  - o Gravar conta como 1 clique;
  - não há troca de tela.

| Atividade | Hoje: cliques | Hoje: digitações | Hoje: troca de tela | Proposta: cliques | Proposta: digitações | Proposta: troca de tela |
|---|---|---|---|---|---|---|
| Registrar e expor **1** produto | 7 (adicionar produto 2 + Iniciar 1 + menu Expositores 1 + lançamento 2 + Criar lote 1) | 2 (mesma quantidade 2×) | 1 | **1** | **1** | **0** |
| Registrar e expor **5** produtos | 31 | 10 | 1 | **1** | **5** | **0** |
| Registrar e expor **10** produtos | 61 | 20 | 1 | **1** | **10** | **0** |
| Registrar **1 reposição** | 5 (Adicionar 1 + menu 1 + lançamento 2 + Criar lote 1) | 2 | 1 | **1** | **1** | **0** |
| Encerrar **10** exposições | 21 (Concluir 10 + Fechar turno 10 + troca 1); só se todas estiverem vencidas | 20 (retirada 10 + sobra do turno 10) | 1 | **1** (com zero sobras: 2 cliques e nenhuma digitação) | **10** | **0** |
| Encerrar anteriores **e** registrar 10 novas produções | ≈ 85 | ≈ 40 | 2 | **1** | **20** | **0** |

**Celular:** a redução é ainda maior, porque cada modal atual exige rolagem e fechamento.

**Na proposta:**
- a funcionária **não precisa saber** a que entrada pertence a sobra;
- uma reposição não exige nada além da quantidade;
- uma renovação antes do vencimento passa a ser possível.

**Frente B** (alterar a classificação **ou** ativar o estoque):

| Quantidade | Hoje | Proposta |
|---|---|---|
| **10** produtos | 40 cliques (Editar, abrir select, escolher, Salvar, por produto). Pelo estoque: 10 aberturas de cadastro, aba e salvar, cerca de 50 | 4 a 6 cliques (filtrar ou marcar, Editar selecionados, escolher, Aplicar) |
| **25** produtos | cerca de 100 cliques, ou cerca de 125 pelo estoque | 4 a 6 cliques |
| **50** produtos | cerca de 200 cliques, ou cerca de 250 pelo estoque | 4 a 7 cliques |

**Observação:** "Controlar" em lote já existe em Produtos › Estoque. A proposta só o leva para a tabela principal, junto com os outros campos.

## 11. Regras de negócio propostas

**Registro da produção:**
1. **R1:** o registro é sempre de **produção concluída**. Não existe mais a etapa "Iniciar"; o registro nasce `aberto` porque a exposição ainda está em curso.
2. **R2:** cada gravação de nova produção **soma ao turno escolhido**, ou cria o turno se ele não existir, e grava uma **linha de auditoria por fornada**: produto, turno, quantidade, se foi exposta e quem registrou. As fornadas individuais ficam preservadas tanto na auditoria quanto em cada entrada do expositor.
3. **R3:** produção num turno que **já estava encerrado** é recusada. O caminho é trocar o turno do registro ou usar a correção, com as permissões atuais.
4. **R4:** **"Expor"** cria uma entrada no expositor com a mesma quantidade, a data de hoje e o prazo do produto, pela mesma regra e validação de `criar_lote_expositor`.

**Sobras e encerramento:**

5. **R5:** **sobras** encerram **todas** as entradas abertas do produto, com distribuição PEPS. A reposição nunca encerra nada.
6. **R6:** um turno de produto de expositor é **fechado automaticamente** no fim da gravação quando:
   - todas as suas entradas estão encerradas;
   - todo o produzido foi exposto.

   Os valores gravados são `sobra_total = Σ retiradas das suas entradas`, `quantidade_vendida = produzida − sobra_total`, e `sobra_aproveitavel`/`perda_descarte` ficam **vazios ("não classificada")**, como já acontece quando se fecha só com a sobra total.
7. **R7:** se o turno ainda tiver **produção não exposta**, ele **continua aberto** com o selo "N não expostos", até expor ou encerrar pelo ⋯.
8. **R8:** produto **sem expositor**: as sobras fecham o turno aberto mais antigo. A regra de cálculo é a atual.
9. **R9:** **vazio ≠ 0.** Zero só é gravado quando digitado ou quando a funcionária usa "Zero sobras".
10. **R10:** o encerramento pode ser no mesmo dia ou em qualquer dia seguinte. As vendas estimadas ficam **na data e no turno de produção** de cada registro, nunca na data em que a sobra foi registrada. A data efetiva de encerramento fica em `concluido_em`.

**Gravação:**

11. **R11:** a gravação é **tudo ou nada.** Todas as linhas vão numa chamada única, validada antes e gravada numa transação.
12. **R12:** **concorrência e reenvio.** Cada linha leva o estado que a tela viu:
    - as entradas abertas e a quantidade produzida do turno;
    - se outra pessoa gravou antes, ou se a mesma gravação chegou duas vezes, a linha é recusada com "Este produto foi atualizado por outra pessoa; confira" e a lista é recarregada;
    - isso impede a duplicidade sem tabela nova.
13. **R13:** **turno do registro.** O padrão é Manhã até 12h59 e Tarde a partir das 13h, com troca manual a qualquer momento. O horário de corte precisa da confirmação dos proprietários (seção 21).

**Dados atuais e históricos:**

14. **R14:** **transição.**
    - Registros e lotes atuais continuam válidos.
    - Se um lote aberto pertence a um turno **já fechado manualmente** (o que é possível hoje), as sobras encerram o lote, mas o turno fechado **não é alterado**.
    - Turnos abertos antigos de produtos de expositor sem lote são tratados como produtos sem expositor (R8).
15. **R15:** **nada retroativo.** Nenhum registro histórico é recalculado.

## 12. Lotes, PEPS e exposições de dias anteriores

**Distribuição PEPS ao registrar sobras:**
- as entradas abertas são ordenadas da mais antiga para a mais nova, pela data de entrada e pela hora de criação;
- as **sobras são atribuídas a partir da mais nova**, e as mais antigas ficam como vendidas por estimativa.

**Exemplo:**

| Entrada | Enviado | Sobras | Vendas estimadas |
|---|---|---|---|
| Lote 1 | 20 | 0 | 20 |
| Lote 2 | 15 | 3 | 12 |

Cada lote é concluído pela mesma regra de `concluir_retirada_expositor`. Os relatórios por lote continuam válidos e passam a ter **estimativa**, não contagem por lote.

**Por que PEPS:**
- reproduz a prática do expositor, em que o mais antigo fica na frente;
- mantém exato o total do produto (vendas = enviadas − sobras);
- é simples de explicar;
- não exige nenhuma coluna nova.

**Exposições de dias diferentes:**
- cada entrada mantém a sua data de entrada e a data prevista de retirada;
- cada turno mantém a sua data e o seu turno de produção;
- o encerramento no dia seguinte grava as sobras nos turnos de **ontem**.

**Excepcional:** se a distribuição automática não corresponder ao físico, há duas saídas sem desfazer nada:
- a correção por entrada que já existe (`corrigir_lote_expositor_concluido`, com motivo e auditoria);
- a correção do turno.

**Não se acrescenta identificação manual de lotes na rotina.**

**Alternativa mais simples, se os proprietários preferirem:** distribuição **proporcional** ao enviado. Ela é menos fiel à prática, mas não concentra a sobra no último turno. O efeito de cada opção sobre a sugestão está na seção 13.

## 13. Impactos nos demais módulos e indicadores

**Planejamento e sugestão:**
- **Totais:** continuam exatos por produto e por dia, porque os turnos são fechados com vendida e sobra.
- **Divisão entre manhã e tarde no mesmo encerramento:** pelo PEPS, a sobra vai primeiro para o turno mais recente. Isso pode marcar "escassez" (sobra < 5%) no turno antigo e penalizar o turno novo. Hoje essa divisão já é arbitrária, porque a funcionária digita a sobra de cada turno.
- **Recomendação:** aceitar e acompanhar na homologação. Se distorcer, há duas saídas:
  - a regra proporcional (seção 12);
  - ignorar o sinal de escassez nos turnos fechados por encerramento de expositor.

  As duas são alterações locais, sem mudança no banco.
- **Classificação da sobra:** fica "não classificada" (peso 0,25 na sugestão). Hoje é igual quando só se informa a sobra total. Se os proprietários quiserem considerar toda sobra retirada como perda (peso 0,5), é uma **decisão** (seção 21).

**Telas que consomem os dados:**

| Tela | Efeito |
|---|---|
| Histórico | sem mudança. O registro pode ficar `aberto` por mais tempo (exposição de 2 a 3 dias), como já acontece |
| Dashboard (`AtencaoProducao`) | passa a apontar só o que exige ação: exposições **atrasadas** e turnos sem expositor abertos de dias anteriores. É a mesma regra da faixa da tela Hoje |
| Expositores (consulta) | mesmos dados. As entradas abertas continuam visíveis e corrigíveis |

**Vendas:**
- vendas estimadas da Produção e vendas efetivas do G3 continuam separadas;
- nenhuma tela as soma;
- a comparação continua no item PRD-04.

**Permissões:** nenhuma é ampliada. Os detalhes estão na seção 16.

**Desempenho:**
- a tela Hoje passa a ler as **entradas abertas** (consulta com o índice parcial `producao_expositor_lotes_pendentes_idx`, que já existe) em vez de 1.000 lotes;
- os registros abertos e os de hoje continuam sendo lidos;
- uma gravação = **1 requisição**, contra 2 a 4 por produto hoje.

## 14. Alterações técnicas necessárias (Bloco 2)

### Frente A

**Tela:**
- `pages/producao.js` passa a mostrar a lista única. `TabelaHoje`/`CardTurno` são substituídos por uma lista com cartões, que reaproveita `DataTable` (seleção e cartões no celular), `FilterBar` e `Badge`;
- o `BannerPendencias` vira a faixa de dias anteriores;
- saem "Iniciar" e "+ Outro produto".

**Biblioteca:**
- `lib/producao/operacoesCentral.js` (funções puras e testadas): identificar a operação da linha, validar, distribuir pelo PEPS, montar o pedido da RPC e traduzir as mensagens;
- reaproveita `validarQuantidadePositiva`, `calcularFechamento` e `mensagensExpositor`.

**Modais reaproveitados:** Gerenciar sobras, Reabrir/Corrigir, Editar produção, Excluir, Retroativo e Marcador de falta.

**Tela Expositores:**
- retirar o card de criação, o painel de retirada e os indicadores;
- incluir o subtítulo;
- relatório, lista histórica e correções ficam como estão.

**Dashboard:** ajuste do critério do `AtencaoProducao`.

### Frente B

**`pages/catalogo.js`:**
- atributo `selecao` no `DataTable`;
- barra de seleção;
- oferta "todos do filtro", com a lista fixada;
- modal `EditarProdutosLoteModal` (novo);
- atualização local após gravar.

**`lib/produtos/edicaoLote.js`** (puro e testado): montar alterações, contar quantos mudam, gerar o resumo e traduzir os erros.

**Sem mudanças** na edição individual, nas abas do cadastro nem na tela Estoque.

### Comum

- **Reaproveitar** `estadoSelecaoTodos` (já está em `lib/pedidos/solicitacoesLote.js`); se servir às duas frentes, mover para `lib/selecao/` sem alterar o comportamento.
- **Nenhuma biblioteca nova** e nenhum serviço novo.

## 15. Migrations

**Uma única migration: `0087_operacoes_producao_produtos_lote.sql`**. É aditiva: não cria tabela, coluna, índice nem permissão e não altera os objetos atuais.

### Função 1: `registrar_operacoes_producao(p_data date, p_turno text, p_itens jsonb) returns jsonb`

- **Segurança:** `SECURITY INVOKER`. As políticas de acesso e as triggers atuais continuam valendo, e não há como contornar permissão.
- **Entrada:** cada item traz `receita_id`, `sobras` (nulo = não informado), `producao`, `expor` e o **estado esperado** (ids das entradas abertas e produzido do turno).
- **Ordem, numa transação:**
  1. valida tudo;
  2. trava as linhas com `FOR UPDATE`, sempre na mesma ordem, para evitar deadlock;
  3. sobras com PEPS (conclusão como em `concluir_retirada_expositor`);
  4. produção (`INSERT` ou a soma do `adicionar_producao`);
  5. entrada no expositor (mesma validação de `criar_lote_expositor`);
  6. fechamento dos turnos completos;
  7. auditoria por fornada e por encerramento.
- **Limite:** 200 itens.
- **Retorno:** resumo por produto.

**Por que é necessária:** sem ela, uma renovação de 10 produtos faria cerca de 40 chamadas separadas pelo navegador. Uma falha no meio deixaria a gravação incompleta (exposição encerrada sem a nova, ou produção sem o expositor), e haveria duplicidade em reenvios. Atomicidade e "tudo ou nada" só existem no banco.

### Função 2: `editar_produtos_lote(p_ids uuid[], p_alteracoes jsonb) returns jsonb`

- **Segurança:** `SECURITY INVOKER`.
- **Validação integral primeiro.** Devolve a lista de impedimentos sem gravar nada.
- **Depois aplica, na ordem:**
  1. desmarca a Produção de quem será inativado;
  2. `UPDATE produtos` (seção, categoria, status) numa só instrução;
  3. `marcar_produto_producao`/`desmarcar_produto_producao`;
  4. `salvar_estoque_lote` só com `controlar`;
  5. **uma linha de auditoria por produto e por campo alterado.**
- **Limite:** 500 produtos.

**Por que é necessária:** atomicidade entre três tabelas (`produtos`, `receitas`, `produtos_estoque`) e auditoria individual. A alternativa sem migration (várias chamadas pelo navegador) seria parcial em caso de falha e sem auditoria.

### O que não é necessário

- Tabela de controle de duplicidade: a R12 usa o estado esperado.
- Novos índices: os parciais atuais bastam.
- Novas permissões.
- Alterações nas triggers.

**Bloco 3:** existirá, só para aplicar a `0087`, com as consultas PRE/POS de leitura e o teste de ida e volta. Não há script de dados.

## 16. Permissões, segurança e auditoria

**Nenhuma permissão nova** e nenhuma ampliação automática.

**Permissões por operação combinada:**
- a RPC confere, **por item e antes de gravar**, cada permissão envolvida;
- a falta de qualquer uma recusa a gravação inteira, com a mensagem de qual falta;
- como as funções são `SECURITY INVOKER`, as políticas de acesso e as triggers aplicam as mesmas regras **mesmo que a tela seja contornada**.

| Operação | Permissões exigidas |
|---|---|
| Criar o turno | `producao.inserir` |
| Somar ao turno | `producao.editar` |
| Expor | `producao_expositores.operar` |
| Registrar sobras de expositor | `.operar` + `producao.editar` (para fechar o turno) |
| Sobras sem expositor | `producao.editar` |
| Renovar | a soma das permissões acima |

**Tela:**
- botões e colunas aparecem conforme as permissões;
- sem `producao_expositores.operar`, a coluna Expor fica desabilitada e as sobras de produtos de expositor também.

**Frente B, por campo:**

| Campo | Permissões exigidas |
|---|---|
| Seção, categoria e status | `catalogo_produtos.editar` |
| Produção | também `produtos_producao.editar` |
| Estoque | também `estoque.configurar` |

Sem a permissão, o campo não aparece no modal, e a RPC recusa do mesmo jeito.

**Auditoria:**
- **Frente A:** auditoria por fornada e por encerramento. Os lotes já guardam quem criou e quem concluiu.
- **Frente B:** passa a ter auditoria por produto e por campo na edição em lote. A edição individual de `produtos` continua sem log, como é hoje; isso fica registrado como observação, **não** é ampliado nesta frente.

**Duplo clique:**
- o botão fica desabilitado durante a gravação;
- a R12 recusa o reenvio.

**Concorrência:**
- travas de linha;
- conferência do estado esperado;
- a trava da linha pai da 0032.

## 17. Integridade dos cadastros (Frente B)

A edição em lote respeita as mesmas regras da individual e não contorna nenhuma validação:

**Inativar:**
- desmarca a Produção, como já acontece na edição individual;
- **impede** produto com exposição ou turno de Produção aberto. Senão ele sumiria da tela Hoje com a exposição pendente. É uma regra mais estrita só no lote, com mensagem para registrar as sobras antes;
- não mexe em histórico, estoque, apresentações nem sacos.

**Produção e estoque:**
- **Ativar a Produção:** recusa produto inativo e o conflito de código G3, como o `marcar_produto_producao` já faz.
- **Ativar o estoque:** recusa produto sem unidade-base. Nunca cria contagem, saldo zero nem mínimo.
- **Desativar estoque ou Produção:** nada é apagado.

**Unidade-base:** fora do lote (seção 7).

**Concorrência:**
- as alterações são do tipo "definir valor", com trava de linha;
- o estoque usa a conferência de versão que já existe em `salvar_estoque_lote`; um conflito vira impedimento identificado.

**Impedimento:**
- lista o produto e o motivo;
- **nada é gravado**;
- a seleção e as escolhas permanecem;
- o botão "Tirar estes da seleção e continuar" resolve sem perder nada.

## 18. Estratégia de testes e homologação (Bloco 2)

**Regras puras** (`node --test`, padrão atual):
- identificação da operação de cada linha;
- validações;
- PEPS (lotes de dias diferentes, sobra 0, sobra igual ao total);
- contagem "quantos mudam";
- resumo do lote.

**Banco** (PGlite, como no ciclo 0; o node_modules de teste precisa ser recriado, porque a cópia anterior foi removida no encerramento do ciclo 0). Cada RPC será testada para:
- permissões: cada combinação faltante recusa tudo;
- tudo ou nada: uma linha inválida no meio não grava nenhuma;
- reenvio e concorrência: estado esperado divergente;
- turno já fechado;
- renovação no mesmo turno;
- não exposto;
- dia anterior;
- preservação dos campos com "manter";
- inativação bloqueada;
- estoque sem unidade;
- auditoria gravada.

**Regressão:**
- suítes atuais de `lib/producao` e `lib/produtos`;
- sugestão de Produção com turnos fechados pela nova RPC;
- Histórico, Expositores (consulta) e edição individual.

**Desempenho:**
- gravação de 50 itens (Produção) e de 500 produtos (lote), medindo o tempo da RPC;
- carregamento da tela Hoje com cerca de 80 produtos.

**Homologação local** (`homologacao/`, banco isolado):
- os mesmos 10 + 8 cenários dos mockups, em computador e celular;
- conferência da redução de cliques da seção 10.

## 19. Atualização do Plano Diretor

**`docs/BACKLOG.md` → v2.1:**
- Ciclo 1 renumerado e itens novos **PRD-05** e **PRO-05**;
- ciclos seguintes renumerados (2 Segurança, infraestrutura e cadastros; 3 Sacos; 4 Relatórios; 5 Folha);
- correção do palito preto registrada e retirada de OPE-01;
- quantitativos e referências revistos.

**Cópias de consulta:**
- `G:\Meu Drive\Sistema\Plano Diretor - consulta\` atualizada (BACKLOG e esta proposta);
- LEIA-ME da pasta revisto.

## 20. Arquivos produzidos e acesso aos mockups

| Arquivo | Conteúdo |
|---|---|
| `docs/operacoes-producao-produtos/PROPOSTA.md` | esta proposta |
| `docs/operacoes-producao-produtos/mockup-producao-central.html` | mockup da Frente A |
| `docs/operacoes-producao-produtos/mockup-produtos-edicao-lote.html` | mockup da Frente B |
| `docs/BACKLOG.md` | Plano Diretor v2.1 |
| `G:\Meu Drive\Sistema\Plano Diretor - consulta\` | cópias para consulta |

**Como abrir os mockups:** duplo clique no arquivo, ou arrastar para o Chrome.

- À direita fica o roteiro de cenários.
- No topo:
  - o botão **Computador/Celular**;
  - **Recomeçar dados**.
- Nada é gravado em lugar nenhum.

## 21. Decisões que dependem dos proprietários

As recomendações estão em negrito. Nenhuma delas bloqueia o início do Bloco 2: se não houver resposta, o Bloco 2 segue com a recomendação.

1. **Distribuição das sobras:** **PEPS (recomendado)** ou proporcional.
2. **Sobras retiradas:** **ficar "não classificadas" como hoje (recomendado)** ou contar automaticamente como perda/descarte, o que muda o peso na sugestão de Produção.
3. **Horário de corte do turno do registro:** **13h (recomendado)**; pode ser trocado na tela.
4. **Tela Expositores:** **manter como consulta, desempenho e correções (recomendado)** ou tirá-la do menu e deixar o acesso só pelos Detalhes.
5. **Tipo e grupo de produção na edição em lote:** **não incluir agora (recomendado)**, porque não são colunas da tabela. Podem entrar sem coluna nova, se quiserem.
6. **Inativar em lote produto com exposição aberta:** **bloquear (recomendado)**.

## 22. Riscos, limitações e alternativas

| Item | Avaliação |
|---|---|
| PEPS é estimativa | a divisão por turno ou por entrada não é contagem física. O total por produto é exato. A correção por entrada continua disponível |
| Sinal de escassez na sugestão | pode aparecer em turnos antigos fechados pelo PEPS. Acompanhar na homologação, com alternativa local sem banco (seção 13) |
| Hábito das funcionárias | troca "Iniciar/Fechar" por "Sobras/Nova produção". Os rótulos da operação na própria linha e o resumo na barra reduzem o erro. Vale um roteiro curto de 1 página no Bloco 4 |
| Turno já fechado | produção tardia num turno encerrado é recusada com orientação. É raro, porque o fechamento só ocorre com as sobras |
| Lotes e turnos atuais | regras de transição R14. Nada histórico é recalculado |
| PRD-03 (limite de 1.000 lotes) | some da tela Hoje (só as entradas abertas). Continua na consulta de Expositores, sem urgência |
| Auditoria da edição individual de produtos | segue inexistente. Fica observado, fora do escopo (diretriz de não ampliar) |
| Alternativa mínima (sem migration) | só a interface, com chamadas sequenciais. Rejeitada: perde a atomicidade e reintroduz o risco de duplicidade |

---

## 23. Bloco 2 — desenvolvimento, testes e homologação local (15/12/2026)

### 23.1 Aprovação e decisões

As propostas técnica, funcional e visual foram aprovadas, sem nova rodada de mockups. As 6 recomendações da §21 foram aprovadas:

1. PEPS: as sobras ficam nas entradas mais novas. É estimativa operacional, não identificação física.
2. Sobras "não classificadas": a sugestão de Produção não muda.
3. Troca sugerida de turno às 13h, com alteração manual.
4. Expositores no menu, para consulta, desempenho e correções.
5. Tipo e Grupo fora da edição em lote.
6. Inativação bloqueada com exposição aberta.

Vendas estimadas (por diferença) nunca são somadas nem confundidas com as vendas do G3.

### 23.2 Ajuste: novas produções em turnos encerrados

> **Substituído pelo §24.** O fechamento automático descrito abaixo **foi removido** na revisão final; a consolidação agora só acontece na gravação das sobras (§24.1), e a limitação do turno fechado manualmente deixou de existir (§24.2). Mantido só como registro.

**Pedido:** registrar nova produção no **mesmo turno** depois de encerrar a exposição anterior, sem trocar o turno artificialmente. Exemplo: 07h, 20 sonhos; 10h, zero sobras; 11h, mais 15.

**Restrição:** o banco tem um registro por produto, dia e turno (`producao_registros_slot_unico`), e o turno fechado só aceita mudança de produção com permissão de correção.

**Solução adotada, a mais simples e sem mudança estrutural:**

| Situação | Comportamento |
|---|---|
| Produto de expositor | O turno de **hoje não é fechado no próprio dia**. As sobras encerram as **entradas**, e o turno continua aberto, recebendo novas produções do mesmo turno: a quantidade é somada e cada fornada ganha uma entrada nova. O turno fecha **automaticamente a partir do dia seguinte**, quando todas as entradas estão encerradas e tudo foi exposto: sobra = soma das retiradas e vendida = produzida − sobra. O fechamento acontece na primeira gravação, ou ao abrir a tela Hoje se houver turnos prontos. |
| Produto sem expositor | As sobras fecham o turno, como hoje. Nova produção no mesmo turno já fechado **reabre** o turno: usa a mesma função de reabertura de sempre, com auditoria e permissão `producao.cancelar`, que o perfil operacional tem. A produção é somada e as sobras seguintes informam o **total do turno**, fechando-o de novo. A tela mostra "Aguardando sobras do turno" e a sobra anterior como dica. |

**Garantias (comprovadas nos testes de banco):**
- a data e o turno reais são preservados;
- os encerramentos, sobras e vendas estimadas anteriores **não mudam**, e nenhuma exposição encerrada é reaberta;
- nada é duplicado: produzido = soma exposta;
- cada fornada fica identificável, por entrada e por auditoria "registrou_producao".

**Efeito nos indicadores:** o Histórico e a sugestão de Produção continuam lendo turnos **fechados**. O turno de expositor do dia passa a fechar no dia seguinte, o que não altera a sugestão, porque ela usa dias anteriores.

**Limitação remanescente (rara):** se um turno de expositor de hoje tiver sido fechado **manualmente** (modal excepcional ou fluxo antigo), nova produção nesse turno é recusada com a orientação "Detalhes › Corrigir produção". Entrada nova em turno reaberto é bloqueada desde a 0032.

### 23.3 O que foi implementado

**Frente A — central da tela Hoje (`pages/producao.js`):**
- **Lista e filtros:**
  - lista única por produto habilitado na tela Hoje;
  - busca, Tipo, Situação (filtros persistidos `producao.central`);
  - "Turno do registro" sugerido pelo horário;
  - faixa de pendências de dias anteriores com "Mostrar só estes".
- **Colunas e operações:**
  - colunas **Sobras**, **Nova produção** e **Expor**;
  - rótulo da operação na própria linha: Registro e exposição, Reposição, Renovação, Sobras, Zero sobras, Só produção;
  - resumo ao vivo na barra fixa, com Zero sobras (só selecionados sem valor), Limpar e **Gravar** (Ctrl+Enter);
  - Enter / Shift+Enter navegam na coluna;
  - caixas de seleção, com o alcance da seleção escrito.
- **Gravação:**
  - uma chamada a `registrar_operacoes_producao`;
  - em erro, nada é gravado, as linhas são destacadas e os valores permanecem;
  - em concorrência, a lista é recarregada mantendo o digitado.
- **"⋯ Detalhes" (`components/producao/DetalhesProdutoHoje.js`):**
  - turnos com situação, sobras e marcador de falta;
  - entradas com sobras e venda estimada (PEPS);
  - "Expor sem nova produção";
  - operações excepcionais pelos **modais de sempre**: fechar com classificação, corrigir e fechar, classificar sobras, corrigir produção, reabrir.
- **Expositores (`pages/producao/expositores.js`):** saíram o card de envio, o painel "Retirar hoje", a retirada lote a lote e os indicadores. Ficaram a lista, os filtros, o relatório de desempenho e edição, correção e exclusão. Os favoritos e a rota não mudam.
- **Dashboard (`AtencaoProducao`):** só aparece o que exige ação: em correção, turno sem expositor de dia anterior, exposição atrasada, produção de dia anterior não exposta. A exposição no prazo e o próprio dia não aparecem mais. O link leva à tela Hoje.
- **Removidos (sem uso):** `TabelaHoje`, `CardTurno`, `SeletorOutroProduto`, `BannerPendencias` e os estilos deles. Os modais e as funções de turno foram mantidos.

**Frente B — edição em lote (`pages/catalogo.js`, `components/produtos/EditarProdutosLoteModal.js`, `lib/produtos/edicaoLote.js`):**
- **Seleção:**
  - caixas na tabela (a do cabeçalho marca só a página);
  - seleção que persiste entre páginas e filtros, com uma fotografia do produto;
  - barra "N selecionados (X nesta página · Y em outras páginas · Z fora do filtro atual)", "Ver só os selecionados" e "Limpar seleção";
  - oferta "Selecionar todos os N resultados", com a lista fixada no clique.
- **Janela de edição:**
  - 5 campos em "Manter atual" (Produção e Estoque só para quem tem a permissão);
  - "N mudam · M já estão assim" por campo e resumo com "Demais informações: manter atual";
  - **Aplicar** como única confirmação.
- **Impedimentos:** listados por produto, nada é gravado, e "Tirar estes da seleção e continuar" reabre com as mesmas escolhas.
- **Depois de gravar:** filtros, ordenação e página mantidos.

**Banco — `0087_operacoes_producao_produtos_lote.sql`:** 4 funções, todas `SECURITY INVOKER`.
- **`registrar_operacoes_producao(text, jsonb)`:**
  - validação integral, com todos os erros juntos;
  - trava por produto (`pg_advisory_xact_lock`, em ordem) e conferência do **estado esperado dentro da transação**, depois da trava;
  - sobras com PEPS via `concluir_retirada_expositor`;
  - produção (insert/soma; reabertura sem expositor via `reabrir_producao_registro`);
  - exposição via `criar_lote_expositor`;
  - envio posterior;
  - fechamento automático;
  - auditoria.
- **`editar_produtos_lote(uuid[], jsonb, jsonb)`:**
  - travas `FOR UPDATE`;
  - impedimentos sem gravar nada;
  - `desmarcar/marcar_produto_producao`, `salvar_estoque_lote` (só `controlar`);
  - auditoria por produto e campo;
  - recusa unidade-base e identificadores.
- **`producao_estado_produto(uuid, date)`:** o mesmo texto que a tela monta (concorrência e reenvio, sem tabela nova).
- **`producao_operacao_hoje()`:** data de São Paulo.

**Sem nova tabela, coluna, índice, permissão, regra de acesso ou gatilho.**

### 23.4 Testes e resultados

| Conjunto | Resultado |
|---|---|
| Banco: `supabase/tests/0087_operacoes_producao_produtos_lote.test.mjs` (PGlite, cadeia real 0001–0087, ambiente novo `ambiente_producao.mjs`) | **20/20.** Cobre: registrar e expor 1 e vários; reposição; sobras e zero com PEPS; **mesmo turno após encerramento e renovações repetidas**; renovação múltipla; dia anterior com PEPS entre turnos; não exposto e envio posterior; sem expositor (reabertura e novo total); **atomicidade** (linha inválida no meio, nada gravado); **reenvio e concorrência** (o mesmo pedido 2× grava 1×; tela antiga recusada); **permissões** (limitado, operacional, gestão; nada ampliado); turno fechado manualmente; fechamento automático; **desempenho** (50 produtos: 0,17 s / 50 renovações: 0,21 s); lote de Produtos (classificação, vários campos, remover, campos preservados, auditoria, estoque sem contagem/mínimo, desativar preserva conferência, impedimentos sem gravar nada, Produção e inativação, conflito de G3, concorrência, permissões por campo, campos proibidos, 500 produtos × 3 campos em ~1,1 s); **Bloco 3** (PRE sem FALHA, POS sem FALHA, retrato/dados/quantitativos idênticos, reversão limpa) |
| Regras puras: `lib/producao/__tests__/operacoesCentral.test.mjs` e `lib/produtos/__tests__/edicaoLote.test.mjs` | **15/15** |
| Regressão (todas as suítes `lib/*`) | 746/778 na cópia de homologação. As falhas são **idênticas às do `main` atual** numa cópia limpa: `mock.module` sem a opção experimental do Node, arquivo `vendor` fora da cópia parcial e acentos/CRLF (INF-04). A cópia nova tem uma falha a menos. As falhas de middleware só aparecem com o overlay da homologação. **Nenhuma regressão nova.** |
| Build de produção (`next build`) | **compilado sem erros nem avisos.** `/producao` 13,3 kB (142 kB total), `/catalogo` 13,7 kB (146 kB), `/dashboard` 14,4 kB |
| Homologação nas telas reais (`homologacao/operacoes-producao`, roteiro automatizado, 1440 px e 390 px) | **21/21** (§23.5) |

### 23.5 Homologação nas telas reais (computador e celular)

**Ambiente:**
- `homologacao/operacoes-producao/`: cópia temporária em `%TEMP%\padoca-homologacao-ciclo1`, rodando o **build de produção** (`next start`, porta 3921) contra o banco PGlite com as migrations 0001–0087 e dados fictícios.
- Roteiro automatizado: `roteiro.mjs`, no Chrome headless, a 1440 px e 390 px. Ele digita, usa Enter e Ctrl+Enter e grava como a funcionária.
- Capturas e `relatorio.json`: em `homologacao/operacoes-producao/capturas/`.

**Resultado final: 21/21 cenários OK**, sem erro de JavaScript e sem rolagem horizontal.

| Cenário | Conferido |
|---|---|
| A01 | lista única com 12 produtos e faixa de pendências de dias anteriores |
| A02 | registrar e expor 1 produto: 1 quantidade e 1 clique |
| A03 | vários produtos: Enter desce na coluna e Ctrl+Enter grava os 3 numa operação |
| A04 | reposição: 20 + 15 = 35 enviados, 2 entradas, nada encerrado |
| A05 | sobras em lote (3 produtos) |
| A06 | Zero sobras só nos selecionados; o não selecionado continua vazio ("não informado") |
| A07 | renovação de 3 produtos numa gravação |
| A08 | dia anterior com PEPS: manhã 20 vendidas; tarde 12 vendidas e 3 sobras; os dois turnos de ontem encerrados |
| A09 | "4 não expostos" e envio posterior, sem produção nova |
| A10 | sem expositor: encerrar, nova produção no mesmo turno e novo encerramento |
| A11 | **ajuste do mesmo turno**: 20 sonhos, zero sobras e mais 15 na manhã (produzido 35) |
| A12 | erro: nada gravado, valores mantidos, tudo ou nada |
| A13 | usuária limitada: Expor e sobras do expositor bloqueados; produção sem expor permitida |
| A14/A15 | celular: cartões, barra fixa, renovação gravada |
| A16 | Expositores só com consulta, desempenho e correções |
| A17 | Dashboard sem falsas pendências |
| B01 | 12 produtos sem seção → Salgados numa confirmação |
| B02 | estoque com impedimento (sem unidade-base): nada gravado; "Tirar este" mantém a escolha e grava |
| B03 | seleção entre páginas e oferta de "todos os resultados" |
| B04 | celular |

**Defeitos encontrados na homologação e corrigidos** (todos do próprio Bloco 2):
1. A tela Expositores quebrava ao abrir: sobrou uma referência à retirada removida. Foi corrigido, e todos os arquivos alterados passaram por uma checagem estática de referências indefinidas (Babel), que deu zero.
2. No celular, o "Turno do registro" ficava escondido em "Filtros" recolhidos. Agora fica sempre visível acima da lista, porque é um controle da operação e não um filtro.
3. Os Detalhes de um produto encerrado não mostravam a distribuição das sobras. Agora carregam, ao abrir, os turnos e as entradas dos últimos 7 dias do produto (uma consulta, só sob demanda).

### 23.6 Comparação final de eficiência (recontada sobre as telas implementadas)

**Categorias contadas** (computador; celular, a mesma lógica):

| Categoria | O que conta |
|---|---|
| **Ação** | clique que executa: Iniciar, Adicionar, Criar lote, Concluir, Fechar turno, Gravar, Aplicar |
| **Seleção de produto** | escolher o produto ou o lançamento: abrir o select e escolher, ou marcar uma caixa |
| **Posicionamento** | clicar num campo para digitar. Na central, só o primeiro: Enter desce na coluna, Tab passa para a próxima coluna |
| **Digitação** | campos de quantidade preenchidos |
| **Troca de tela** | ir de Hoje para Expositores (ida) |

**Hipóteses:**
- **Hoje:** o produto ainda não estava na tela Hoje ("+ Outro produto": abrir e escolher), toda a produção vai ao expositor e há uma entrada por produto.
- **Encerramento no fluxo antigo:** só era possível com a entrada vencida ou vencendo hoje.

**Frente A:**

| Atividade | Fluxo | Ação | Seleção | Posicionamento | Digitação | Troca de tela |
|---|---|---|---|---|---|---|
| Registrar e expor 1 produto | antes | 2 | 4 | 2 | 2 (a mesma quantidade 2×) | 1 |
| | **agora** | **1** | **0** | **1** | **1** | **0** |
| Registrar e expor 5 | antes | 10 | 20 | 10 | 10 | 1 |
| | **agora** | **1** | **0** | **1** | **5** | **0** |
| Registrar e expor 10 | antes | 20 | 40 | 20 | 20 | 1 |
| | **agora** | **1** | **0** | **1** | **10** | **0** |
| Reposição (1 produto já exposto) | antes | 2 | 2 | 2 | 2 | 1 |
| | **agora** | **1** | **0** | **1** | **1** | **0** |
| Encerrar 10 exposições | antes | 20 (Concluir + Fechar turno) | 0 | 20 | 20 (retirada + sobra do turno) | 1 |
| | **agora** | **1** | **0** | **1** | **10** | **0** |
| Encerrar 10 com zero sobras | antes | 20 | 0 | 20 | 20 | 1 |
| | **agora** | **2** (Zero sobras + Gravar) | **1 a 10** (caixa do cabeçalho com filtro, ou uma a uma) | **0** | **0** | **0** |
| Encerrar anteriores **e** registrar 10 novas produções | antes | 40 | 40 | 40 | 40 | 2 |
| | **agora** | **1** | **0** | **1** | **20** | **0** |

Na central, a funcionária não precisa saber a que entrada pertencem as sobras. Uma entrada com 2 lotes **dobrava** a ação e a digitação do encerramento no fluxo antigo; na central, não muda nada.

**Frente B:**

| Alterar | Fluxo | 10 produtos | 25 produtos | 50 produtos |
|---|---|---|---|---|
| Seção ou categoria | antes (edição na linha: Editar, abrir e escolher, Salvar) | 40 cliques | 100 | 200 |
| | **agora** | 5 (marcar a página, Editar, abrir e escolher o campo, Aplicar) | 6 (+ "selecionar todos do filtro") | 6 |
| Controle de estoque | antes (cadastro: abrir, aba, marcar, salvar, voltar; ou a tela Estoque) | ~50 + 20 trocas de tela | ~125 + 50 trocas | ~250 + 100 trocas |
| | **agora** | 5 | 6 | 6 |

- Em todos os casos, "agora" não exige digitação nem troca de tela.
- Com o filtro certo, a seleção é a caixa do cabeçalho mais "selecionar todos".
- A tela Produtos › Estoque já tinha "Controlar" em lote. A novidade é fazer isso na tabela principal, junto com os outros campos.

### 23.7 Riscos e limitações remanescentes

> **Atualizado no §24.6.** As linhas "Turno de expositor fecha no dia seguinte", "Turno de expositor de hoje fechado manualmente" e "Transição na publicação" não valem mais.

| Item | Situação |
|---|---|
| PEPS é estimativa | O total do produto é exato. A divisão por entrada ou turno é estimada, como foi aprovado. A correção por entrada continua em Expositores. |
| Turno de expositor fecha no dia seguinte | O turno de hoje aparece "aberto" no Histórico até a próxima gravação a partir do dia seguinte, ou até a tela Hoje ser aberta. A sugestão de Produção não muda, porque usa dias anteriores. |
| Turno de expositor de hoje fechado manualmente | Nova produção é recusada com orientação (Detalhes › Corrigir produção). É raro: só pelo modal excepcional ou pelo fluxo antigo. |
| Sem expositor, depois do encerramento | Exige `producao.cancelar` para reabrir o turno. O perfil operacional tem essa permissão. Sem ela, a mensagem explica. |
| Retirada lote a lote | Saiu da tela Expositores, como foi aprovado. As sobras passam a ser registradas na central. A correção de entrada encerrada e a exclusão continuam lá. |
| Transição na publicação | Turnos de expositor de dias anteriores já concluídos fecham automaticamente na primeira abertura da tela Hoje ou na primeira gravação. A PRE informa quantos são (linha 4). |
| Auditoria da edição individual de Produtos | Continua inexistente e foi registrada como melhoria futura (BACKLOG PRO-06), sem ampliar este ciclo. |
| Hábito das funcionárias | A rotina "Iniciar / Fechar turno" deixa de existir. O rótulo da operação aparece na linha e na barra, e recomenda-se um roteiro de 1 página na publicação (Bloco 4). |
| Testes de regressão do projeto | As falhas existentes são anteriores a este ciclo e idênticas no `main` (INF-04). Não foram corrigidas aqui. |

### 23.8 Bloco 3 — execução da 0087 (pelos proprietários, com autorização)

> **Substituído pelo §24.5** (a PRE passou a ter 8 linhas e a POS 9; compara-se também a linha de perfis).

A pasta é `G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\Ciclo 1 - 0087\`. As fontes ficam em `docs/operacoes-producao-produtos/bloco3/`.

1. `01_0087_PRE_auditoria.sql`: só leitura. Esperado: só OK ou INFO. Salvar em `resultados/01.csv`.
2. `02_0087_migration.sql`: cópia idêntica da migration, conferida por md5. Esperado: "Success. No rows returned".
3. `03_0087_POS_auditoria.sql`: só leitura. Esperado: só OK ou INFO, e as linhas 6, 7 e 8 iguais às linhas 3, 6 e 7 da PRE. Salvar em `resultados/03.csv`.
4. `04_REVERTER_NAO_EXECUTAR_sem_orientacao.sql`: remove só as 4 funções. **Só com orientação.**

**Em divergência:** FALHA na PRE → não rodar a migration. Erro na migration → nada fica pela metade (transação única); salvar o erro e avisar. FALHA ou retratos diferentes na POS → salvar o CSV e não publicar.

A 0087 é compatível com o frontend publicado hoje: nenhuma tela atual usa as funções novas. Por isso, o Bloco 3 pode ser feito antes do Bloco 4.

### 23.9 Prontidão para publicação

As duas frentes estão **prontas para o Bloco 3 e, depois, para o Bloco 4**, por quatro motivos:
- as regras de negócio estão comprovadas no banco real local, com a cadeia 0001–0087;
- as telas foram homologadas em computador e celular;
- o build está sem erros;
- não houve regressão.

A publicação deve seguir a ordem **0087 aplicada e conferida (POS) → publicação do frontend → validação em produção** com os proprietários, usando os mesmos cenários da homologação. Recomendação no Bloco 4: acompanhar o primeiro dia de uso real da tela Hoje, quando acontece a transição dos turnos de dias anteriores.

## 24. Revisão final do Bloco 2 (15/12/2026)

Os proprietários aprovaram as funcionalidades e a proposta visual das duas frentes e dispensaram uma nova homologação visual. Pediram os ajustes abaixo. A Frente B (PRO-05) foi aprovada sem alterações.

### 24.1 Regra permanente: encerramento só pelas sobras confirmadas

> **Nenhuma exposição pode ser encerrada nem gerar vendas estimadas definitivas sem o lançamento explícito e a confirmação das sobras.**

**O que mudou:**
- **Removido** o fechamento automático do Bloco 2. Ele fechava, ao abrir a tela Hoje, os turnos de expositor de dias anteriores com as entradas encerradas.
- **Removida** a chamada automática ao banco na abertura da tela.

**O que nada encerra:** mudança de data, mudança de turno, abertura ou atualização da página, troca de filtro, feriados ou recessos, prazo vencido e nova produção sem sobras. Agora, só os botões **Gravar** e **Expor sem nova produção** chamam o banco.

**Vazio e zero:** vazio continua sendo "não informado", e **0** é "zero sobras confirmado". O botão **Zero sobras** só preenche os campos; o encerramento acontece no **Gravar**, sem etapa adicional de fechamento.

**Dois conceitos distintos:**

| Conceito | Quando acontece | Efeito |
|---|---|---|
| **Encerramento da exposição** (entrada no expositor) | Só quando as sobras do produto são informadas e gravadas | Grava a sobra confirmada de cada entrada (PEPS) e a data efetiva em `concluido_em` |
| **Consolidação do turno** (`producao_registros`) | Na **mesma gravação** das sobras, para cada turno do produto que ficou com **todas** as entradas encerradas e **todo** o produzido exposto | sobra do turno = soma das sobras **confirmadas** das suas entradas; vendida = produzida − sobra; classificação anterior preservada se couber; data e turno de **origem** mantidos; auditoria "consolidado pelas sobras confirmadas em <data>" |

**O que nunca é consolidado:**
- turno com entrada aberta;
- turno com produção ainda não exposta;
- turno importado do histórico.

Exposições vencidas aparecem como "Exposição atrasada" no Dashboard e com o selo de atraso na tela Hoje, mas **continuam abertas**.

**Os cinco cenários dos proprietários** (comprovados no teste de banco "Cenários A–E"):

| Cenário | Resultado no banco |
|---|---|
| A — sobras no dia seguinte | Na terça, a exposição de segunda continua aberta. Com 4 sobras gravadas, ela é encerrada e o turno de **segunda** fica com 4 sobras e 26 vendas |
| B — renovação | Uma gravação: segunda consolidada (4 sobras, 26 vendas); terça com produção de 25 e entrada nova de 25 aberta; datas de entrada 14/12 e 15/12 preservadas |
| C — reposição | 20 + 15: duas entradas abertas, sem sobras, sem venda e com o turno aberto |
| D — zero confirmado | Só depois do Gravar com 0: turno fechado, com 0 de sobra e 20 de venda |
| E — recesso de 10 dias | A entrada continua aberta e sem venda em todos os dias. Com 3 sobras gravadas no dia 30, o turno do dia **20** fica com 3 sobras e 5 vendas |

### 24.2 Novas produções no mesmo turno (limitação removida)

**Solução**, a mais simples e sem mudança estrutural: reaproveita a **reabertura de turno que já existe** (`reabrir_producao_registro`, auditada).

| Situação | Comportamento |
|---|---|
| Turno ainda aberto (entradas abertas ou não) | A nova fornada soma ao turno e ganha entrada própria. Nada é encerrado |
| Turno já consolidado pelas sobras, ou fechado manualmente | A gravação **reabre** o turno (auditoria "Nova fornada no mesmo turno, depois do encerramento"), soma a produção e cria a nova entrada. As sobras e vendas já confirmadas ficam nas entradas encerradas e **não mudam**. A nova entrada fica aberta, e o turno, sem venda nova presumida, até as próximas sobras. Essas sobras consolidam o turno pelo total |
| Produto sem expositor | Igual ao Bloco 2: a nova fornada reabre e soma, e as sobras seguintes informam o total do turno |

**Exemplo 07h / 10h / 11h:** 20 sonhos; zero sobras (turno consolidado: 20 vendas); mais 15 no **mesmo turno da manhã** (turno reaberto, produzido 35, entrada nova de 15). Com sobras de 3, o turno fica com 35 produzidos, 3 sobras e 32 vendas, e a entrada das 07h continua 20 / 0 / 20.

**Detalhe técnico:** a entrada nova de um turno reaberto pela nova fornada é criada pela própria central. `criar_lote_expositor` recusa turno reaberto, um bloqueio pensado para correções em andamento. A central faz a mesma inserção, com os mesmos valores e o mesmo prazo. Continuam valendo:
- a RLS (`producao_expositores.operar`);
- o gatilho que impede enviar mais do que o produzido, com o turno travado.

Isso só acontece para o turno de **hoje**.

**Permissão:** reabrir exige `producao.cancelar`. Os perfis operacional e administrador têm (o operacional desde a 0053). Sem essa permissão, a mensagem explica e nada é gravado.

**Telas:**
- No Detalhes, o turno reaberto com entrada aberta aparece como **"Aberto · nova fornada"**, e não como "Em correção".
- O Dashboard trata esse turno como operação normal.
- No Histórico, ele aparece com a situação "Reaberto" até as sobras da nova fornada.

### 24.3 Histórico, Dashboard e Planejamento

| Ponto | Situação |
|---|---|
| Sobras e vendas ligadas à origem | As sobras ficam na entrada, e a consolidação, no turno de **produção** (data e turno originais), nunca no dia do lançamento |
| Data efetiva do lançamento | Fica em `concluido_em` de cada entrada e na auditoria da consolidação ("confirmadas em <data>") |
| Exposições abertas | Nunca contam como venda. O turno só tem venda depois da consolidação, e o Planejamento só lê turnos **fechados** |
| Parcialmente exposto ou não exposto | Não é consolidado. Aparece como "não expostos" na tela e "Produzido e não exposto" no Dashboard quando é de dia anterior |
| Dentro do prazo | Não é pendência no Dashboard |
| Vencidas | Sinalizadas ("Exposição atrasada"), mas continuam abertas |
| PEPS | Estimativa operacional; o total do produto é exato |
| G3 | As vendas estimadas por diferença continuam separadas das vendas importadas do G3: nenhuma tabela ou relatório do G3 é tocado |
| Classificações de sobra | Preservadas na consolidação quando cabem no novo total |
| Regras do Planejamento | Inalteradas: continua lendo só turnos fechados |

**Legado:** um turno de dia anterior com as entradas encerradas pelo fluxo antigo **não é fechado sozinho**.
- As próximas sobras gravadas do produto o consolidam, porque o resultado sai de sobras já confirmadas.
- Também dá para encerrá-lo pelo Detalhes.
- O Dashboard mostra "Sobras registradas · turno a fechar".

### 24.4 Revisão de segurança operacional

| Pedido | Resultado |
|---|---|
| Compatibilidade com os perfis reais | A PRE ganhou a linha 8, que mostra perfil por perfil as permissões usadas e quantas exceções individuais existem. Pelas migrations, o operacional tem tudo o que a rotina usa (desde a 0053). Um perfil sem `producao_expositores.operar` não expõe nem registra sobras de expositor, como já acontecia na tela Expositores, e a tela desabilita esses campos. A 0087 não concede nem retira nada |
| Seleção na tela Hoje | **Ajustado.** Digitar não marca mais a linha, e a seleção serve só para o **Zero sobras**. A barra diz "Ao gravar (N produtos preenchidos, selecionados ou não)" e avisa quantas linhas preenchidas estão **fora do filtro**. Cada linha preenchida mostra o rótulo da operação. A ajuda da lista explica que "Gravar envia toda linha preenchida" |
| Turno, filtro e atualização | Não gravam nada (homologação A18: nenhuma chamada de gravação na rede). Trocar o turno só muda onde a próxima produção será registrada |
| Concorrência com as funções excepcionais | O "retrato" que a tela envia passou a incluir a quantidade de cada entrada aberta. Teste novo: editar a entrada, encerrar a entrada por fora, e fechar e reabrir o turno por fora entre a leitura e a gravação. As três vezes, a central recusa e não grava nada. Duas centrais com a mesma leitura: a segunda é recusada, sem duplicar |
| Atomicidade | Inalterada: validação completa antes de gravar e uma transação única (teste A10) |
| PRE e POS | A linha "Dados" ficou mais completa: data, turno, classificação e falta dos turnos; datas e encerramento das entradas. Foi acrescentada a linha de perfis. O teste do Bloco 3 tem um turno legado aberto e comprova que aplicar a 0087 não o fecha |

### 24.5 Bloco 3 — versão definitiva

A pasta é `G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\Ciclo 1 - 0087\`, e o LEIA-ME foi reescrito. Os arquivos são cópias idênticas das versões testadas, conferidas byte a byte.

| Ordem | Arquivo | Esperado |
|---|---|---|
| 1 | `01_0087_PRE_auditoria.sql` | 8 linhas, só OK ou INFO → `resultados/01.csv` |
| 2 | `02_0087_migration.sql` | "Success. No rows returned" |
| 3 | `03_0087_POS_auditoria.sql` | 9 linhas, só OK ou INFO. As linhas **6, 7, 8 e 9** devem ser idênticas às linhas **3, 6, 7 e 8** da PRE → `resultados/03.csv` |
| — | `04_REVERTER_NAO_EXECUTAR_sem_orientacao.sql` | Só com orientação: remove as 4 funções, sem apagar dados |

Rodar de preferência fora do horário de lançamentos, para que a linha "Dados" não mude por uso normal entre a PRE e a POS.

### 24.6 Testes da revisão

| Conjunto | Resultado |
|---|---|
| Banco (`0087_operacoes_producao_produtos_lote.test.mjs`, cadeia real 0001–0087) | **22/22**. Novos ou refeitos: Cenários A–E; mudança de data por vários dias com lista vazia e produção de outro produto (nada muda); consolidação só pelas sobras; nova fornada após consolidação e após fechamento manual; permissões; concorrência com as funções excepcionais; Bloco 3 com turno legado |
| Regras puras (central e lote) | **17/17**, com casos novos: vazio × zero, exposição de vários dias sem venda presumida, turno reaberto e critérios do Dashboard |
| Referências indefinidas (arquivos alterados) | nenhuma |
| Build de produção | sem erros e sem avisos (`/producao` 13,2 kB; `/catalogo` 13,7 kB) |
| Homologação nas telas reais | **13 de 23 executados, 13 OK** (A01–A13, computador, build de produção): registro, reposição, sobras e zero, renovação, dia anterior com PEPS, envio posterior, sem expositor no mesmo turno, nova fornada após encerramento, erro preservando valores, permissão limitada. **Pendentes por falta de memória do computador** (servidor e roteiro interrompidos pelo sistema): A14–A15 celular, A16 Expositores, A17 Dashboard, **A18 abrir/atualizar sem gravar**, **A19 seleção e filtro**, B01–B04 Produtos. A18 e A19 são os cenários novos; o comportamento deles está coberto pelos testes de banco (A14, nada muda com lista vazia) e pela remoção da chamada automática no código |

### 24.7 Limitações remanescentes

| Item | Situação |
|---|---|
| PEPS | Estimativa operacional, como foi aprovado |
| Nova fornada depois do encerramento | Exige `producao.cancelar`, que o operacional e o administrador têm. No Histórico, o turno aparece "Reaberto" até as sobras da nova fornada |
| Turnos legados de dias anteriores | Não fecham sozinhos (por regra). Consolidam-se com as próximas sobras do produto, ou pelo Detalhes. Aparecem no Dashboard |
| Fechamento manual com produção não exposta, seguido de nova fornada | O turno fica reaberto até ser encerrado pelo Detalhes, porque a parte não exposta impede a consolidação automática. É raro |
| Auditoria da edição individual de Produtos | Continua como PRO-06, sem implementação neste ciclo |

### 24.8 Roteiro para as funcionárias (Bloco 4)

`docs/operacoes-producao-produtos/roteiro-funcionarias.html` tem uma página A4 para imprimir ou abrir no celular. Ele cobre:
- registro de produção;
- reposição;
- sobras;
- renovação;
- zero sobras;
- gravação coletiva.

Será entregue na publicação.

## 25. Bloco 3 e Bloco 4 — aplicação, publicação e encerramento (16/12/2026)

### 25.1 Bloco 3 (executado pelos proprietários)

- **PRE:** 8 de 8 verificações com OK ou INFO.
- **Migration 0087:** aplicada com sucesso.
- **POS:** 9 de 9 verificações com OK ou INFO.
  - As 4 funções novas estão instaladas, todas SECURITY INVOKER.
  - Podem ser executadas por authenticated e não por anon.
- **Comparação PRE × POS:** todas as linhas comparadas são idênticas (PRE 3 = POS 6, PRE 6 = POS 7, PRE 7 = POS 8, PRE 8 = POS 9), com todos os md5 iguais.

**Quantitativos preservados:**

| Item | Quantidade |
|---|---|
| Registros de produção | 1.297 |
| Turnos abertos | 1 |
| Turnos reabertos | 0 |
| Entradas no expositor | 981 (20 abertas) |
| Produtos | 666 |
| Receitas | 74 (62 de expositor) |
| Registros de `produtos_estoque` | 44 |
| Permissões | 87 |
| Permissões por perfil | 133 |
| Permissões individuais | 102 |

**Permissões:** o perfil operacional tem tudo o que a nova rotina usa, inclusive `producao.cancelar`. Há **12 exceções individuais** nas permissões usadas pela 0087.
- Tanto o banco (`has_permissao`) quanto a tela (`useAuth`, mesma ordem de resolução da 0016) as respeitam.
- Nenhuma permissão foi alterada.

**Identidade da migration:** o arquivo aplicado (`02_0087_migration.sql`) e o do repositório têm o mesmo conteúdo. A diferença está só na quebra de linha CRLF/LF que o Git normaliza: o md5 sem `\r` é igual nos dois (`5e7dd169…`).

### 25.2 Homologação complementar (antes da publicação)

Os 10 cenários pendentes e o novo A20 foram executados em blocos sequenciais, com um único servidor e o Chrome encerrado ao fim de cada bloco. **Todos deram OK.**

| Cenários | O que conferem |
|---|---|
| A14 e A15 | Celular: preenchimento e gravação |
| A16 | Expositores: só consulta, desempenho e correções |
| A17 | Dashboard: só o que exige ação |
| A18 | Abrir, atualizar duas vezes, trocar turno e filtro, e abrir e fechar o Detalhes não gera **nenhuma** chamada de gravação na rede. A prova de que a captura funciona: no A19, uma gravação real aparece como exatamente 1 chamada |
| A19 | Seleção e filtros (ver §25.3, item 3.4) |
| A20 (novo) | Histórico durante uma nova fornada |
| B01 a B04 | Produtos em lote, no computador e no celular |
| A06 | Regressão específica do Zero sobras, porque a seleção mudou |

**Resultado definitivo: 24 de 24 cenários OK.**
- 13 na revisão anterior e 11 nesta rodada;
- mais a regressão do A06.

**Incidente de ambiente:** um servidor de homologação da véspera continuava vivo na porta 3921 e servia o build antigo. Ele foi identificado, encerrado e a rodada foi repetida. Não era defeito do sistema.

### 25.3 Pontos de atenção

| Ponto | Resultado |
|---|---|
| 3.1 Regra de encerramento | Confirmada. Não existe nenhum código de fechamento por data ou abertura de tela: a palavra `turnos_fechados` não aparece em nenhum bundle publicado. Os testes de banco A14 e A–E e a homologação A18 comprovam isso |
| 3.2 Indicadores na nova fornada | O turno reaberto mantém as sobras e vendas já confirmadas, que não são apagadas nem duplicadas (teste "Ajuste"). **Correção feita:** o Histórico mostrava "% Venda" calculado sobre uma produção ainda pendente. Agora, para turno não fechado, mostra "N (parcial)" no Vendido e deixa o % em branco (homologação A20). O Dashboard trata a nova fornada como operação normal. O Planejamento lê só turnos fechados: o turno reaberto sai da média só até as sobras da nova fornada serem lançadas, e isso não afeta a sugestão do dia, que usa semanas anteriores. Mantido assim por ser o mais simples e seguro: nunca mistura resultado confirmado com quantidade pendente |
| 3.3 Exposições legadas (20 abertas) | Teste de banco "Legado" e teste puro novos. As entradas abertas de turnos já fechados aparecem na central com o aviso "Dia anterior" e continuam abertas até as sobras. A nova produção e a reposição funcionam ao lado delas, e as sobras gravadas as encerram pelo PEPS. **O turno antigo fechado não muda**: nem sobra, nem venda, nem produção, sem nada retroativo nem duplicado. Nenhuma regularização em massa foi feita |
| 3.4 Seleção × gravação | Digitar não marca a linha. A barra diz "Ao gravar (N produtos preenchidos, selecionados ou não)" e destaca "N fora do filtro". **Novo:** ao desmarcar uma linha preenchida, aparece o aviso "<produto> continua preenchido e SERÁ gravado. A seleção serve só para o Zero sobras; para não gravar esta linha, apague os valores." Não há confirmação adicional (homologação A19) |
| 3.5 Permissões e segurança | As 12 exceções individuais valem igualmente no banco e na tela, e nada foi ampliado. A atomicidade, a concorrência (inclusive com as funções excepcionais), a auditoria e a proteção contra gravação duplicada estão cobertas pelos testes de banco (23 de 23) |

### 25.4 Testes finais

| Conjunto | Resultado |
|---|---|
| Banco (cadeia real 0001–0087) | **23 de 23** (o teste "Legado" é novo) |
| Regras puras | **18 de 18** |
| Regressão das regras de Produção | **31 de 31** (na cópia com dependências completas) |
| Referências indefinidas | nenhuma |
| Build de produção | sem erros nem avisos (`/producao` 13,3 kB; `/producao/historico` 8,86 kB; `/catalogo` 13,7 kB) |

### 25.5 Publicação

- **Staging seletivo:** 41 arquivos do ciclo 1, sem capturas, dados de homologação, credenciais nem arquivos de outras frentes.
- **Commit:** `d7961a2`, enviado a `main` sem force push.
- **Vercel:** status "success" no deploy `9tJ9HbNJUqvtGzVV6c3NARdWMRKj`; Production buildId `y1ohtuWEzfo75gdMWafXF`.

**Verificações em produção, sem login e sem criar dados:**
- As rotas `/producao`, `/producao/historico`, `/producao/expositores`, `/producao/planejamento`, `/producao/sacos`, `/dashboard`, `/financeiro` e `/catalogo` estão no manifest do build publicado.
- As rotas protegidas respondem 307 para o login, como antes. `/catalogo` responde 200, como antes: é a lacuna já registrada em SEG-01.
- Os bundles publicados contêm as funções novas (`registrar_operacoes_producao` em `/producao`, `editar_produtos_lote` em `/catalogo`), o texto "selecionados ou não" e o "(parcial)" do Histórico.

**Conferência logada:** a validação com login é feita pelos proprietários no uso real. Por regra, o Claude não digita senhas e não cria lançamentos fictícios em produção.

### 25.6 Limitações e pendências operacionais

- **PEPS:** é estimativa operacional, como foi aprovado.
- **Nova fornada depois de um encerramento:** exige `producao.cancelar`.
  - O perfil operacional tem essa permissão, mas as 12 exceções individuais podem retirá-la de alguém.
  - Nesse caso, a tela explica o motivo e nada é gravado.
  - Enquanto as sobras da nova fornada não são lançadas, o Histórico mostra o turno como "Reaberto", com o vendido parcial.
- **Turnos legados:** continuam sem fechamento automático, pela regra. As 20 entradas abertas são encerradas com as próximas sobras dos produtos.
- **Conferência com login e usabilidade:** ficam com os proprietários, no uso prático. Isso não impede o encerramento técnico.
- **PRO-06** (auditoria da edição individual de Produtos): continua como melhoria futura.

### 25.7 Roteiro das funcionárias

O caminho definitivo é `docs/operacoes-producao-produtos/roteiro-funcionarias.html`, versionado em `d7961a2`.

Há uma cópia para imprimir em `G:\Meu Drive\Sistema\Plano Diretor - consulta\Ciclo 1 - roteiro das funcionarias.html`. É uma página A4, que também abre no celular.

### 25.8 Situação final

**PRD-05 e PRO-05 estão concluídos** e foram movidos para G no BACKLOG v2.4. O **Ciclo 1 está encerrado**. O Ciclo 2 não foi iniciado e aguarda orientação.
