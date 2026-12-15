# Produtos, Ficha Técnica, Estoque e Inteligência de Compras — Diagnóstico e Proposta

- **Versão:** 4.0, de 2026-12-15 (**ciclo 0 encerrado**).
  - **4.0:** Bloco 4 e ciclo 0 encerrados (§28.3 a §28.6).
    - Homologação em produção aprovada pelos proprietários.
    - Regularizações feitas pelas telas.
    - R2 dispensado.
    - Rodada 3 definitiva (3 SQLs somente leitura) com a auditoria final 27/27 OK/INFO.
    - Pendências operacionais separadas das melhorias futuras.
  - **3.9:** Bloco 4 em andamento: ciclo 0 publicado (commit `01449a4`, deploy Vercel conferido); rodada pós-publicação preparada (§28).
  - **3.8:** **Bloco 3 encerrado** (§27): 0085 e 0086 aplicadas, R3 gravado (9 compras), validação final 18/18. Pendências consolidadas e checklist do Bloco 4 (§27.6). Referências antigas às consultas 10–15 e às autorizações corrigidas.
  - **3.7:** Bloco 2 encerrado e Bloco 3 em execução. 0085 e 0086 aplicadas em produção pelos proprietários (07/12), com PRE/POS OK. Definições de 07/12: a Scala continua ativa com o 130; o EAN do Passatempo será trocado pela tela depois da publicação; os ovos ficam como estão; o R3 só marca com indício concreto (9 das 25 candidatas). Detalhes em REGULARIZACAO v1.7. A consolidação completa do Bloco 3 virá no relatório final.
  - **3.6:** rodada final de homologação (§26): apontamentos 31–37 (histórico de compras em Solicitações sem quebras, "Participa de" sem traço redundante, botão de conferência alinhado, exemplos obrigatórios de apresentação e de lançamento), validação funcional integrada, permissões na interface e no banco, PRE/POS revalidadas e sequência do Bloco 3 confirmada. Sem migration nova.
  - **3.5:** ajustes consolidados da primeira rodada de homologação visual (§25): padrão único de unidades na digitação e na gravação, telas compactas (Estoque, Classificações, cadastro do produto, Ficha Técnica, janelas de apresentação e de compra), Dashboard (filtros no padrão do BI, compras por fornecedor, tabela ordenável e paginada, "Entenda os indicadores"), Planejamento (necessidade × equivalência, cobertura por solicitações/pedidos em aberto, cabeçalho fixo da matriz). Sem migration nova.
  - **3.4:** MUSSARELA SCALA descontinuada (130 liberado pelo R5, sem passar ao Passatempo); EANs inativos de OVO/PASSATEMPO aplicados pelo R5 sozinho; consultas 10–15 sem transferência de arquivos (§21); homologação em modo leve (§24.5).
  - **3.3:** conversão comprovada **só com evidência objetiva** (R4); a coerência de preço vira apenas indício (R3 só tira compras ambíguas da comparação); unidade-base presumida em coluna própria; ordem R2 × R3 confirmada; conferência das telas por perfil; roteiro de homologação (§24.5).
  - **3.2:** validação final do Bloco 2 (§24): classificação das conversões, R3, fotografia da unidade-base nas compras antigas, sequência revisada dos Blocos 3 e 4 e relação única de pendências (§21 atualizada).
  - 3.1: registra o **Bloco 2 desenvolvido e homologado localmente** (§23), as definições cadastrais complementares dos proprietários e a nova regra única de preços (histórico inteiro).
  - 3.0: encerrou o Bloco 1 com os resultados reais das consultas 00 a 09 e incluiu unidades de medida e apresentações comerciais.
  - Até a 3.8: documento local, sem commit. Desde a 3.9: versionado no repositório.
- **Base de produção (definitiva do ciclo 0):**
  - Frontend: `origin/main` com o ciclo 0 publicado em `01449a4` e `e174ccc`; o fechamento documental vem em seguida (§28.6). Vercel Production: buildId `DEAcpCJX6x1xgnK0dPqi0`.
  - Banco: migrations `0001` a `0086` aplicadas (0085 e 0086 em 07/12/2026, pelos proprietários, com PRE/POS OK). Próxima livre: `0087`.
- **Situação:**
  - Bloco 1 aprovado (todas as telas, inclusive o Planejamento de Compras);
  - **Bloco 2 aprovado e encerrado (06/12/2026):** código, migrations, testes, regressão e homologação local (§23 a §26);
  - **Bloco 3 encerrado (07/12/2026):** migrations e regularização executadas pelos proprietários; nenhuma alteração direta pelo Claude (§27);
  - **Bloco 4 encerrado (15/12/2026):** publicado, homologado em produção pelos proprietários e auditado (§28).
  - **Ciclo 0 encerrado (15/12/2026).** O próximo ciclo do Plano Diretor depende de nova autorização.
- **Entregáveis desta pasta:**
  - `PROPOSTA.md`: este documento.
  - `consultas/`:
    - rodada 1 (`00` a `09`) e rodada 2 (`10` a `15`), executadas e analisadas pelos proprietários. Não são repetidas nem transferidas;
    - `LEIAME.md`;
    - tudo foi testado localmente.
  - `mockup.html`: as telas aprovadas.
  - `mockup_unidades.html`: só os ajustes de interface das novas definições de unidades e apresentações.
  - `consultas_diagnostico_SOMENTE_LEITURA.sql`: histórico, **não executar**.
  - **`regularizacao/`**: `REGULARIZACAO.md` (sequência definitiva, execuções e pendências) e os scripts `R1` a `R5`.
  - Execução do Bloco 3 (arquivos numerados e resultados): `G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\`.

---

## 0. Decisões consolidadas (Bloco 1)

| # | Decisão | Onde está detalhada |
|---|---|---|
| D1 | **Sacos Fechados:** o saldo vem do módulo Sacos, só para leitura, rotulado como **"sacos fechados"**. Ele não inclui sacos abertos e não é o estoque físico total. O mínimo é configurado em sacos. A solicitação usa a unidade exigida pela RPC atual (a unidade do produto, KG), convertendo pelo peso do saco já cadastrado. | §7.3 |
| D2 | **Inclusão em lote nas solicitações** por uma RPC **atômica**: tudo ou nada, com as mesmas regras e validações de `criar_solicitacao_pedido`. | §8 |
| D3 | **Dias preferenciais de compra** entram nesta frente. São manuais e ficam sempre separados da estimativa histórica. São editados no cadastro do produto e em lote na tabela de Estoque. Não haverá tela própria para eles. | §7.4, §10.3 |
| D4 | **Confirmação explícita de conferência**, por linha ou em lote. A data da conferência muda também quando a quantidade continua igual. Mudar só o mínimo não conta como conferência. | §7.2 |
| D5 | **Unidade de controle explícita** em todas as telas. Fica gravada junto com o estoque e é protegida contra mudanças posteriores da unidade-base ou da configuração de Sacos. Nenhum valor é reinterpretado em silêncio. | §9.1 |
| D6 | **Cadastro geral com todos os produtos consolidados**, inclusive os de classificação pendente. Os vínculos comprovados vêm primeiro; só os casos duvidosos vão para revisão manual. | §6 |
| D7 | **Separação efetiva de permissões** entre Ficha Técnica, dados comerciais, estoque e compras, no banco e na tela. | §3.4 |
| D8 | A **retirada da aba Produção › Produtos** acontece **dentro do mesmo Bloco 2** e da mesma publicação, depois da validação local. | §5 |
| D9 | **Frequência média semanal e intervalo mediano** são medidas distintas e aparecem separadas. | §10.1 |
| D10 | **Planejamento de Compras reformulado:** matriz semanal consolidada em cima e lista operacional embaixo, na mesma tela, sem estrutura nova no banco. | §10.3 |
| D11 | As **demais telas do mockup estão aprovadas visualmente**, só com os ajustes pontuais deste documento. Barra lateral, menu mobile e componentes oficiais continuam como estão. | §16 |
| D12 | ~~1 migration~~ → **2 migrations (0085 e 0086)**, sem nenhuma dependência nova. A separação tem justificativa de segurança: a 0086 altera o gatilho homologado do histórico de compras. | §9, §11 |
| D13 | **Unidades de medida e apresentações comerciais entram no escopo.** | §17 |
| D14 | **Unidade-base única = `produtos.unidade_medida`**, padronizada em UN, KG, G, L, ML ou M (outras só com justificativa). **Não haverá** segunda unidade-base paralela. | §17.2 |
| D15 | **Apresentação = configuração comercial que já existe** (`produto_fornecedores`), com a composição explícita (por exemplo "10 pacotes × 100 UN"). Não haverá cadastro paralelo de embalagens. | §17.3 |
| D16 | **Regularização histórica assistida, pontual e por grupos.** O valor original fica guardado. Valores financeiros, pedidos e Financeiro **nunca** são alterados. | §18 |
| D17 | **Janela de referência de 180 dias** para as estimativas do Planejamento. Os filtros de 30/60/90/180 dias e personalizado continuam. | §10.1 |
| D18 | **Inteligência gerencial de compras** (Dashboard e Análise) restrita aos administradores por padrão, por uma permissão nova. | §3.4 |
| D19 | **(v3.7, definitivo)** O código G3 130 = QUEIJO MUSSARELA - SCALA **não muda**: cadastro ativo, compras intactas, nada liberado. As vendas históricas do 130 descritas como Passatempo **não** são associadas à Scala (divergência documentada). ~~(v3.4) liberar o 130 pelo R5~~ (revogado em 07/12, depois que o R1 mostrou 2 compras da Scala). | §6 |
| D20 | **`produtos.estoque_minimo` (legado):** o aplicativo atual não lê essa coluna (conferido no código). Os valores existentes, se houver, podem ir para `produtos_estoque` mediante confirmação. A coluna fica preservada e sem uso operacional. | §9.1 |

---

## 1. Resumo executivo

1. **A unificação estrutural do cadastro já existe e está em produção.**
   - As migrations `0034`/`0035` criaram `receitas.catalogo_produto_id`, que é única, com FK para `produtos` e `ON DELETE RESTRICT`.
   - As mesmas migrations criaram as RPCs `marcar_produto_producao` e `desmarcar_produto_producao`.
   - Cada "Produto de Produção" já é a extensão 1:1 de um produto do Catálogo.
   - Levar a Ficha Técnica para dentro do cadastro **não exige migration**.
2. **Estoque gerencial:** uma tabela nova e pequena, `produtos_estoque`, 1:1 com `produtos`.
   - Não reutiliza `estoque_movimentacoes`, que é o livro-razão dos Sacos (§9.2).
3. **Dashboard e Planejamento:** sem migration.
   - Usam `produtos_historico_compras`, as solicitações, os pedidos e `produtos_estoque`.
   - Os cálculos são feitos no navegador sobre uma única carga.
   - Reaproveitam o `recharts` e os componentes do BI.
4. **Unidades e apresentações comerciais (novo no escopo):**
   - 38,5% do histórico de compras está sem fator, e há preços misturando caixa e pacote;
   - a solução reaproveita a configuração comercial que já existe, acrescentando a composição e a apresentação habitual;
   - o histórico ganha a fotografia da apresentação;
   - a regularização assistida corrige as compras antigas sem alterar valores financeiros (§17 e §18).
5. **Duas migrations:**
   - **`0085`:** estoque, solicitações em lote e 4 permissões novas;
   - **`0086`:** apresentações e regularização do histórico. Fica separada porque ajusta o gatilho homologado das compras.
   - Nenhuma dependência nova. Nenhuma tabela é removida e nenhum identificador muda.
6. **Não há impedimento para iniciar o Bloco 2** (§22). As decisões pendentes (§21) alimentam só os scripts de dados.

---

## 2. Diagnóstico — estruturas existentes

### 2.1 Mapa de relacionamentos (conferido nas migrations, no código e num banco local montado com as 84 migrations)

```
produtos (cadastro mestre; tabela legada sem CREATE TABLE próprio)
 ├─ secao_id → catalogo_secoes        ("Tipo" na tela)       0028
 ├─ categoria_id → catalogo_categorias                       0028
 ├─ codigo_g3 (texto, índice único lower(btrim))             0023
 ├─ codigo_barras (opcional), unidade_medida (texto livre)   0024
 ├─ disponivel_interesse_cliente / disponivel_encomenda       0069/0071
 │
 ├─ receitas  (EXTENSÃO DE PRODUÇÃO, 1:1)                     0012/0013/0034
 │    catalogo_produto_id UNIQUE → produtos.id (RESTRICT)
 │    tipo/grupo: colunas LEGADAS (sem migration de criação)  0036 cita
 │    ├─ producao_registros.receita_id      (histórico, Hoje)  0010
 │    │    └─ producao_expositor_lotes.producao_registro_id     0030
 │    ├─ planejamento_producao.receita_id                       0010
 │    └─ receita_ingredientes.receita_id → produto_id (sem UI)  0012
 │
 ├─ produto_fornecedores (configuração comercial por fornecedor) 0023
 │    ├─ unidade_comercial, apresentacao, quantidade_embalagem
 │    ├─ controla_sacos_fechados, peso_por_saco_kg               0042
 │    └─ sacos_fechados_movimentacoes.produto_fornecedor_id      0042+
 │         saldo = SUM(quantidade_sacos) POR CONFIGURAÇÃO (não por produto)
 ├─ produtos_historico_compras (compras EFETIVAS)                0023/0026/0037
 │    origem: manual | recebimento_pedido | compra_presencial
 │    pedido_item_id (único) → pedido_itens → pedidos
 │    fator_conversao_base, preco_unitario_base (gerado), unidade_base_no_momento
 ├─ pedido_itens.produto_id (snapshot de descrição e unidade)    0022/0026
 ├─ pedidos_solicitacoes.produto_id (pendente | realizada)       0043
 ├─ estoque_movimentacoes.produto_id (livro-razão; só Sacos)     0041
 └─ (G3) g3_venda_itens.numero → g3_vendas.numero (PK); .codigo sem FK
```

### 2.2 RLS em vigor (conferida no banco local)

| Tabela | Leitura | Escrita |
|---|---|---|
| `produtos` | **qualquer usuário autenticado** | `catalogo_produtos.editar` |
| `receitas` (Ficha) | **qualquer usuário autenticado** | `produtos_producao.editar` |
| `catalogo_secoes` / `catalogo_categorias` | `catalogo_produtos.visualizar` | `catalogo_produtos.editar` |
| `produto_fornecedores` | `catalogo_produtos.visualizar` | `catalogo_produtos.editar` |
| `produtos_historico_compras` | `catalogo_produtos.visualizar` | manual: `catalogo_produtos.editar` |
| `pedidos_solicitacoes` | `pedidos_solicitacoes.visualizar` | só por RPC |
| `sacos_fechados_movimentacoes` | `producao_sacos.visualizar` | só por RPC |

**Consequências para a separação de permissões (D7):**
- Preços, fornecedores, compras, solicitações e sacos **já são protegidos no banco**. Esconder na tela é só uma camada a mais.
- **Ponto de atenção, anterior a esta frente:** `produtos` e `receitas` podem ser lidos por qualquer usuário autenticado.
  - Hoje `produtos` não guarda preço de compra nas colunas usadas pelo sistema. O arquivo de consulta `00` mostra se colunas legadas, como `preco_custo`, `preco_venda` e `estoque_minimo`, existem e têm valores.
  - Esta frente não amplia essa leitura e **não altera permissões existentes**. Restringir a leitura de `produtos` ou `receitas` seria uma mudança à parte, com impacto em Clientes, Encomendas e Produção. Fica registrada como item de backlog.
- O estoque fica em **tabela própria**, com RLS própria. Quem só confere estoque não lê compras nem edita o cadastro.

### 2.3 Inventário completo de Produtos de Produção (`/producao/produtos`) — tudo preservado

| Item | Onde está | Regra |
|---|---|---|
| Nome, Código G3 | `produtos` (só leitura na Ficha) | Identidade do cadastro |
| Tipo / Grupo | `receitas.tipo` / `receitas.grupo` (listas de `producao_tipos`/`producao_grupos`) | Listas fechadas (0036) |
| Descrição | `receitas.descricao` | Texto livre |
| Temperatura, cocção, fermentação natural e climática | colunas de `receitas` | Número; vazio vira NULL |
| Rendimento: quantidade e unidade de saída | `rendimento_quantidade`, `unidade_medida_saida` | As duas juntas (CHECK 23514) |
| Exibir na Tela Hoje | `controlado_producao` | — |
| Controlar expositor e **prazo no expositor (dias)** | `controlar_expositor`, `prazo_expositor_dias` | O prazo é obrigatório quando o controle está marcado; desmarcar limpa o prazo |
| Situação | `receitas.ativo` e `produtos.ativo` | Ativo só com os dois ativos |
| Filtros da listagem | Busca, Status, **Tela Hoje**, **Tipo de Produção**, **Grupo** (persistidos) | **Mantidos** na listagem de Produtos (§4) |
| Gerenciar Tipo/Grupo | `GerenciarClassificacoesProducaoModal` | Passa para a aba Classificações |
| `receita_ingredientes` | tabela sem tela | Preservada, fora do escopo |

### 2.4 Resultados reais das consultas 00–09 (fotografia de 2026-12-02/03)

São uma fotografia do diagnóstico. A operação continua, então não servem de valor fixo para validações futuras.

| Área | Números | Leitura para a frente |
|---|---|---|
| **Cadastro** | 658 produtos, todos ativos. 176 com código G3 (27%). 225 com código de barras. 71 para encomenda, 254 para interesse de clientes. Nenhum nome repetido após a normalização. 2 sem unidade. 1 sem categoria e 1 sem seção. | O cadastro está limpo. A falta de vínculo com o G3 é o ponto principal. |
| **Produção** | 69 receitas (68 ativas), **todas vinculadas**, sem divergência de nome ou código. 1.125 registros. 181 planejamentos (5 futuros). **36 lotes de expositor em aberto.** 62 com expositor, 61 na Tela Hoje. | Confirma que a Ficha vai para o cadastro sem reconstrução. O aviso ao desmarcar "Em produção" vai ser usado de verdade (36 lotes). |
| **G3** | 407 códigos vendidos: **131 vinculados** e **276 sem vínculo**. 45 produtos com código sem venda importada. 62 códigos sem venda em 90 dias. 3 descrições com mais de um código. 14.800 vendas com itens. | A igualdade de código **não garante** a correspondência histórica (caso 130). |
| **Compras** | 244 pedidos (237 recebidos, 6 aguardando, 1 cancelado). 60 presenciais. 453 produtos comprados. 1.147 linhas de histórico e 1.136 eventos. **442 linhas sem fator (38,5%).** 9 com unidade-base histórica diferente. 1 item com unidade recebida diferente. 8 pares repetidos no mesmo pedido. 1 item sem produto. | **A regularização de unidades e conversões é condição para preços confiáveis** (§17 e §18). |
| **Sacos** | 54 configurações ativas, em 44 produtos: 35 com uma configuração, 2 com várias de mesmo peso, **7 com pesos diferentes**. | Nenhuma conversão genérica saco → KG nos 7 casos (§7.3). |
| **Solicitações** | 49 (10 pendentes, 39 realizadas). Todas com produto. Nenhum produto com mais de uma pendente. | O aviso de duplicidade cobre o cenário. |
| **Histórico suficiente** (≥ 3 datas) | 18 produtos em 30 dias, 50 em 60, 85 em 90, **115 em 180**, 129 no histórico completo | A janela de 180 dias equilibra cobertura e atualidade (D17). |
| **Permissões** | 2 administradores e 2 operacionais ativos. Os operacionais têm concessões e negações individuais diferentes. | As permissões efetivas ficam preservadas. As novas permissões são concedidas só aos administradores. |

**Verificações no código, feitas nesta etapa:**
- `produtos.estoque_minimo` aparece só num comentário de `DadosProdutoForm.js`. **Nenhuma tela lê ou grava essa coluna.**
- O BI (`bi_produtos`, 0083) **agrupa as vendas pelo código G3** e mostra a descrição mais recente, sem ligação com `produtos`.
  - Por isso a divergência do código 130 não afeta o cadastro.
  - Na série do BI, porém, o código 130 soma as vendas das duas mercadorias, se ele foi reutilizado.
  - Isso é uma limitação conhecida, registrada aqui, sem mudança no BI.
- O gatilho `produtos_historico_compras_protecao` (0026) **bloqueia qualquer UPDATE em compras que não sejam manuais**, mesmo no SQL Editor. Corrigir o fator de compras vindas de pedidos exige um caminho próprio e auditado (§18.3).
- `produto_fornecedores` **já permite várias configurações** para o mesmo produto e fornecedor (sem UNIQUE, de propósito, desde a 0023).
  - `quantidade_embalagem` já é o **fator final** para a unidade-base.
  - Os RPCs de pedido, recebimento e compra presencial **já validam** que o fator informado bate com a configuração.

---

## 3. Centralização do cadastro e da Ficha Técnica

### 3.1 Princípio

- Não haverá tabela nova nem fusão física.
- A tela `/catalogo/[id]` ganha a subaba **Ficha Técnica**, com o mesmo formulário de `receitas`: os mesmos campos, as mesmas validações e a regra de "nunca criar, sempre atualizar".

### 3.2 Configurações independentes

| Configuração | Armazenamento |
|---|---|
| **Em produção** | `receitas.ativo`, via `marcar_`/`desmarcar_produto_producao`. O checkbox atual é só renomeado. |
| Exibir na Tela Hoje | `receitas.controlado_producao`, dentro da Ficha |
| **Controlar estoque** | `produtos_estoque.controlar`, novo |

### 3.3 Desmarcar "Em produção"

- Nada é apagado: Ficha Técnica, registros, planejamento e expositores ficam preservados.
- Antes de confirmar, aparece um aviso com as contagens de **planejamentos futuros** e **lotes de expositor em aberto** (consulta `07`).
- A desmarcação não é bloqueada.
- O lote aberto continua em Expositores até ser concluído.
- **A confirmar no Bloco 2, com teste:** como Hoje e Planejamento exibem uma extensão inativa que ainda tem planejamento futuro.

### 3.4 Cadastro individual e permissões (D7)

| Subaba | Conteúdo | Ver | Editar |
|---|---|---|---|
| **Dados gerais** | nome, códigos, seção, categoria, unidade, ativo, Em produção, Controlar estoque | `catalogo_produtos.visualizar` (com só Produção: leitura de nome, código G3 e unidade) | `catalogo_produtos.editar` |
| **Comercial** | interesse/encomenda, fornecedores, Sacos | `catalogo_produtos.visualizar` (RLS) | `catalogo_produtos.editar` |
| **Ficha Técnica** | formulário da extensão | `produtos_producao.visualizar` | `produtos_producao.editar` (RLS de `receitas`) |
| **Estoque** | controlar, unidade de controle, mínimo, atual, conferência, dias de compra | `estoque.visualizar` (RLS) | `estoque.conferir` / `estoque.configurar` (trigger) |
| **Compras** | resumo de preços, histórico, lançamento manual | `catalogo_produtos.visualizar` (RLS) | `catalogo_produtos.editar` |

- **Rotas:**
  - `/catalogo` e `/catalogo/[id]` passam a abrir com **`catalogo_produtos.visualizar` OU `produtos_producao.visualizar`**.
  - Para quem tem só a permissão da Produção, a listagem abre já filtrada em "Em produção". Ela mostra só nome, código G3, unidade e os filtros de Produção, sem preço, estoque nem colunas comerciais.
  - Essa listagem lê só `produtos` e `receitas`, que essas pessoas já podem ler hoje. Nada é ampliado.
- **Seção e categoria** exigem `catalogo_produtos.visualizar` (RLS). Para quem tem só Produção, aparecem como "—".
- **Inconsistência do redirecionamento, resolvida:** hoje `/producao/produtos` exige só a permissão da Produção, e `/catalogo` exige a do Catálogo.
  - Com a regra "OU" acima, o redirecionamento `/producao/produtos` → `/catalogo?producao=sim` funciona para os dois públicos.
  - A guarda da página e o item de menu passam a usar a mesma regra.
- **Quem só confere estoque** (`estoque.visualizar` + `estoque.conferir`, sem Catálogo):
  - acessa `/catalogo/estoque` diretamente;
  - o item de menu "Produtos" aparece para essa pessoa só com a aba Estoque;
  - vê nome, unidade, mínimo, atual e situação;
  - **não vê** preços, fornecedores nem histórico, porque a RLS desses dados exige Catálogo.
- **Sacos na tabela de Estoque:** o saldo exige `producao_sacos.visualizar` (RLS). Sem essa permissão, a linha mostra "saldo de sacos sem acesso" e nenhum número.
- **Avisos de duplicidade na solicitação:**
  - a RPC de lote devolve, para cada item, quantas solicitações pendentes e quantos pedidos em aberto já existem, só as contagens e as quantidades;
  - assim o aviso funciona mesmo para quem não pode listar solicitações, sem expor mais nada.
- A consulta `09` mostra quantos usuários de cada perfil estão em cada cenário. Mostra só contagens, sem dados pessoais.
- **Inteligência gerencial de compras (D18):**
  - **Dashboard e Análise individual** exigem a nova permissão `compras.analisar`, concedida na migration **só a proprietário/admin**. Os demais perfis só a recebem por concessão expressa na tela de Usuários.
  - Também continua valendo a RLS do histórico (`catalogo_produtos.visualizar`).
  - O **Planejamento de Compras** é operacional e não mostra preços. Proposta: exige `pedidos_solicitacoes.visualizar`. Os indicadores de estoque aparecem só com `estoque.visualizar`. **A confirmar pelos proprietários** (§21).
- **Permissões existentes:** todas as concessões e negações individuais ficam intactas. Nenhuma permissão existente é alterada.

---

## 4. Módulo Produtos (renomeação do Catálogo)

- **Só o rótulo muda** (`lib/nav/navegacao.js`, títulos e textos).
- A chave `catalogo`, as rotas `/catalogo...` e os códigos de permissão continuam iguais.
- Barra lateral e menu mobile seguem o padrão oficial, sem mudança de estrutura.

| Aba | Rota | Permissão |
|---|---|---|
| Produtos | `/catalogo` | `catalogo_produtos.visualizar` OU `produtos_producao.visualizar` |
| Estoque | `/catalogo/estoque` (nova) | `estoque.visualizar` |
| Classificações | `/catalogo/classificacoes` (nova) | Seções/Categorias: Catálogo; Tipos/Grupos: Produção (cada bloco com sua permissão) |

**Listagem consolidada:**
- **Todos os produtos do cadastro**, inclusive os de classificação pendente. "Sem seção" e "Sem categoria" viram opções de filtro (D6).
- Busca por nome, código G3 e código de barras. Essa busca já existe e resolve o PRD-01.
- **Filtros:**
  - Situação, Tipo, Categoria;
  - **Em produção**, **Controla estoque**;
  - **Tipo de Produção**, **Grupo** e **Tela Hoje**, que vêm de Produção › Produtos e aparecem só para quem vê Fichas.
  - Todos são persistidos.
- Coluna de participação (Produção, Estoque) e a situação do estoque, esta só com `estoque.visualizar`.
- Seletor de 10/20/50/100 por página.

---

## 5. Reorganização da Produção (D8)

| Antes | Depois (mesma publicação do Bloco 2) |
|---|---|
| Hoje · Histórico · Planejamento · **Produtos** · Expositores · Sacos Fechados | Hoje · Histórico · Planejamento · Expositores · Sacos Fechados |

- **Durante o Bloco 2 (homologação local):**
  1. a nova estrutura é construída e validada;
  2. em seguida, a aba sai de `subitensDoModulo('producao')`;
  3. `/producao/produtos` passa a redirecionar para `/catalogo?producao=sim`.
  - Não existe ciclo separado.
- **Favoritos e atalhos:**
  - são resolvidos pela chave;
  - o favorito "Produção › Produtos" é **mapeado para "Produtos"**, para não sumir em silêncio;
  - links antigos continuam funcionando pelo redirecionamento.
  - O comportamento de `lib/favoritos` será conferido e testado no Bloco 2.
- **Atalho contextual:** o nome do produto em Hoje, Planejamento e Histórico abre a Ficha Técnica para quem tem `produtos_producao.visualizar`.

---

## 6. Consolidação cadastral e códigos G3 (D6, D19)

### 6.1 Identificadores distintos (nunca confundir)

| Identificador | Onde está | Observação |
|---|---|---|
| **Código interno G3** | `produtos.codigo_g3` e `g3_venda_itens.codigo` | É a chave de vínculo atual. Pode ter sido **reutilizado** ao longo do tempo (hipótese do código 130). |
| **Código de barras** (EAN) | `produtos.codigo_barras` | Identifica a **apresentação** fabricada (por exemplo, dois EANs de OVO BRANCO). Não aparece nas vendas importadas. |
| **Referência comercial** | cadastro do G3 (por exemplo OVOBR1/OVOBR2) | Não está importada. |
| **Descrição histórica da venda** | `g3_venda_itens.descricao` | Fotografia do texto no momento da venda |
| **Cadastro atual** | `produtos` | A fonte para o aplicativo |

### 6.2 Conferências dos proprietários (fatos registrados)

- **OVO BRANCO:** EAN 7897624400025 ativo (ref. OVOBR2); EAN 7897372300226 inativo (ref. OVOBR1).
- **OVO VERMELHO:** EAN 7897624400063 ativo (ref. OVOVE2); EAN 7897372300523 inativo (ref. OVOVE1).
- **BISC PASSATEMPO CHOCOLATE:**
  - EAN 7891000241356 comercializado; EAN 7891000457368 inativo;
  - não há hoje um Passatempo com o código interno 130.
- **QUEIJO MUSSARELA - SCALA:** **v3.7: continua ativa com o 130 (ver D19); o texto a seguir, da v3.4, foi revogado.** Descontinuado, inativo no G3, sem compras no aplicativo. O código 130 **é liberado** (R5: código → nulo e cadastro inativo; aborta se houver compra ou ficha ligada). Não é preciso preservar o 130 no cadastro da Scala.
- **Código 130 × Passatempo:** o 130 aparece no histórico associado ao Passatempo, mas **não** é tratado como o código vigente dele. Nada é atribuído automaticamente.
- **Ponto a investigar:** a descrição BISC PASSATEMPO CHOCOLATE aparece no histórico importado do código 130.
  - Hipótese a confirmar: o código foi reutilizado.
  - A consulta `13` mostra o período de cada descrição, mas **não prova** a reutilização.

As conferências estabelecem a situação **atual** de EANs e referências. **Não comprovam** qual código interno histórico correspondia a cada EAN.

### 6.3 Classes e ações (consulta `14`)

| Ação | Critério | Tratamento |
|---|---|---|
| **1 vínculo OK** | Código igual e descrições coerentes com o nome | Nada a fazer |
| **2 vínculo a revisar** | Código igual, mas alguma descrição histórica não combina com o nome (consulta `13`) | Vínculo **mantido**. Divergência registrada. Os proprietários confirmam se houve reutilização. |
| **3 vincular (inequívoca)** | Sem vínculo; descrição única igual ao nome de exatamente 1 produto sem código | Aplicada **numa única confirmação da lista** |
| **4 revisar (possível)** | Há candidato com dúvida | Revisão manual |
| **5 cadastrar?** | Nenhum candidato e venda nos últimos 180 dias | Provável produto ausente. Só é incluído se marcado pelos proprietários. |
| **6 confirmar situação** | Nenhum candidato e sem venda há mais de 180 dias | Histórico. **Não** é cadastrado nem inativado automaticamente. |

**Regras:**
- **Os 276 códigos sem vínculo não viram produtos automaticamente.**
- Nada de fundir IDs, excluir, ou inativar por falta de venda.
- Todo o histórico importado é preservado, inclusive o anterior à inauguração.
- **Inativação operacional** (por exemplo, a apresentação inativa de OVO) só acontece com a confirmação de que deixou de ser comercializada. Usa `produtos.ativo = false`, que preserva todo o histórico.
- Unidade de venda **nunca** é inferida das quantidades do G3. Um produto novo vindo do G3 entra **sem unidade confirmada** e com classificação pendente. Não participa do Estoque até ser revisado.
- Produtos com Ficha Técnica entram na mesma análise (coluna `tem_ficha` na consulta `13`).
- Os 45 produtos com código sem venda importada são listados na consulta `15`, caso `f`: código errado, produto não vendido ou vendido com outro código.

### 6.4 Incorporação dos ausentes dentro desta frente

- **Aplicação:** um script de dados revisado, executado pelos proprietários no **Bloco 3**, com PRE e POS.
- **O que o script faz:**
  - grava `codigo_g3` nos vínculos confirmados (ações 3 e 4 confirmadas);
  - insere os produtos marcados como "cadastrar", com nome igual à descrição mais recente, o código G3, sem unidade, sem seção e sem categoria;
  - inativa operacionalmente só os itens confirmados.
- **Não é migration de estrutura.** Também não existe tela permanente de consolidação.

### 6.5 Efeito no BI

- O BI agrupa por código G3. A possível reutilização do 130 junta, na série desse código, vendas de mercadorias diferentes no período anterior. **O BI não é alterado nesta frente.**
- A divergência fica registrada para futuras integrações BI × cadastro (G3-02, PRD-04), que deverão considerar o **período de validade** do código.

### 6.6 Quantitativos

- **Rodada 1:** os números estão na §2.4. A contagem por classe de correspondência sai da consulta `14` (rodada 2).
- **Rodada 2 (`10` a `15`):** gera as listas para decisão, já agrupadas para reduzir a revisão manual.

---

## 7. Subaba Estoque (`/catalogo/estoque`)

### 7.1 Colunas

| Coluna | Origem |
|---|---|
| Seleção, Produto (com tipo, categoria e dias de compra em linha secundária) | `produtos` + `produtos_estoque` |
| **Unidade de controle** | `produtos_estoque.unidade_controle`, gravada (D5) |
| Mínimo, Atual | `produtos_estoque` (editáveis) |
| Necessidade | `max(mínimo − atual, 0)`, só com os dois informados e com a unidade de controle válida |
| Situação | Sem conferência · Abaixo do mínimo · No limite (≤ mínimo × 1,2) · OK · Sem mínimo · **Unidade alterada — revisar** |
| Em aberto | solicitação pendente e pedido aguardando entrega |
| Conferido em | `conferido_em`, com o botão **✓ Confirmar conferência** |

### 7.2 Edição, conferência e concorrência

- **Valores vazios:** vazio é diferente de 0. NULL significa "não informado" ou "não conferido". Um produto recém-incluído aparece como **Sem conferência**, nunca como falta.
- **Conferência (D4):**
  - **confirmada** quando o *atual* é editado ou quando se clica **✓**, por linha ou em lote, mesmo que o número continue igual;
  - **mudar só o mínimo** não altera `conferido_em`; altera apenas `minimo_atualizado_em`.
  - As datas são gravadas pelo trigger, nunca pelo cliente.
- **Alterações pendentes:**
  - edições e confirmações ficam em estado local, identificadas pelo `produto_id`, e **não se perdem** ao filtrar, paginar ou navegar pelo teclado;
  - as seleções também persistem entre páginas e filtros;
  - o contador mostra quantas alterações e conferências estão pendentes;
  - o navegador avisa antes de sair com alterações não salvas.
- **Gravação:** **um único "Salvar"** envia tudo em uma requisição, pela RPC `salvar_estoque_lote(jsonb)` incluída na 0085 (ver §9.1).
- **Alterações de outro usuário:**
  - cada linha leva o `atualizado_em` lido na carga;
  - se a linha mudou no banco depois disso, **essa linha não é gravada** e volta com o aviso "alterada por outra pessoa, recarregue";
  - as outras linhas seguem normalmente;
  - é a solução mais simples possível: compara a data, sem bloqueio e sem tabela extra.
- **Teclado:** Enter e as setas mudam de linha na mesma coluna, Tab passa à próxima célula, Esc desfaz.
- **Celular:** cartões, campo numérico grande e a barra "Salvar (n)" fixa acima do menu inferior.

### 7.3 Sacos Fechados (D1)

- O saldo vem da soma de `sacos_fechados_movimentacoes` **por configuração** (`produto_fornecedores`).
- **Quando o produto tem exatamente um peso de saco** entre as configurações ativas com sacos, e o produto está em KG:
  - o atual mostra o **saldo de sacos fechados**, só leitura, com o texto "não inclui sacos abertos";
  - o mínimo é editável **em sacos**;
  - a necessidade em sacos (mínimo − saldo) vira a sugestão em **KG**, calculada como necessidade × peso do saco cadastrado. KG é a unidade gravada pela RPC atual.
- **Pesos diferentes** (por exemplo 25 kg e 50 kg; **são 7 produtos hoje**): o saldo aparece por configuração, **sem sugestão automática**. A pessoa informa a quantidade.
- O produto com sacos **não tem confirmação de conferência** nesta tabela, porque a fonte do saldo continua sendo o módulo Sacos.
- O peso do saco usado na configuração do mínimo fica gravado (`peso_saco_kg_controle`). Se o cadastro de Sacos mudar depois, a linha é marcada para revisão (D5).
- Isso cobre o **SAC-01** sem segunda estrutura.

### 7.3a Unidade de conferência (D13)

- O estoque pode ser conferido na **unidade-base** ou numa **apresentação fechada** (por exemplo, "pacote com 100 UN").
- A escolha fica gravada em `produtos_estoque.unidade_controle` + `fator_controle` (unidades-base por unidade de conferência).
- A necessidade é convertida para a unidade da solicitação (a unidade-base): necessidade × `fator_controle`.
- **Mudar a composição ou a unidade depois** coloca a linha em "Unidade alterada — revisar" e pede uma nova conferência. Nada é reinterpretado em silêncio.
- Mínimo e atual desconhecidos **nunca** viram zero.

### 7.4 Dias de compra (D3)

- São editados no **cadastro do produto** (subaba Estoque, com chips de seg a dom) e **em lote** na tabela de Estoque (botão "Dias de compra" para as linhas selecionadas).
- A seção permanente que ficava embaixo do Planejamento foi retirada.

---

## 8. Inclusão em solicitação (D2)

1. A pessoa seleciona produtos na tabela de Estoque ou na lista do Planejamento e clica em **"Incluir em solicitação"**.
2. **Se houver alterações de estoque não salvas**, o modal avisa e oferece **"Salvar e continuar"**, para que a sugestão use os valores conferidos.
3. Cada linha do modal mostra a unidade da solicitação, a sugestão (só com conversão inequívoca) e a quantidade editável. Produtos acima do mínimo também podem ser incluídos.
4. Os avisos de solicitação pendente ou pedido em aberto não bloqueiam e têm a opção "incluir mesmo assim".
5. **RPC `criar_solicitacoes_pedido_lote(p_itens jsonb, p_data date, p_observacao text)`:**
   - é SECURITY DEFINER e exige `pedidos_solicitacoes.inserir`;
   - valida **no banco** cada quantidade (> 0) e cada produto existente;
   - para cada item chama a `criar_solicitacao_pedido` atual, com as mesmas validações e o mesmo snapshot de unidade;
   - roda em **uma transação**: se algum item falhar, nada é gravado e a resposta indica o item com problema;
   - limite de itens por chamada, por exemplo 200;
   - devolve as solicitações criadas e, por item, as contagens de duplicidade já existentes.
6. O fluxo atual de Solicitações e Pedidos **não muda**. Nada movimenta estoque automaticamente.

---

## 9. Armazenamento do estoque

### 9.1 Migration 0085 — estoque e solicitações

```
public.produtos_estoque
  produto_id             uuid PK → produtos(id) ON DELETE RESTRICT
  controlar              boolean not null default false
  unidade_controle       text not null        -- snapshot: unidade-base, 'saco' ou apresentação de conferência
  fator_controle         numeric(12,4) not null default 1  -- unidades-base por unidade de controle
  peso_saco_kg_controle  numeric(10,3) null   -- só quando unidade_controle='saco'
  estoque_minimo         numeric(12,3) null check (>= 0)   -- NULL = não informado
  estoque_atual          numeric(12,3) null check (>= 0)   -- NULL = não conferido
  conferido_em / conferido_por               -- trigger: muda ao editar o atual OU confirmar
  minimo_atualizado_em                        -- trigger: muda só com o mínimo
  dias_compra            smallint[] null      -- 1=seg … 7=dom, manual
  atualizado_em / atualizado_por              -- trigger (base do controle de concorrência)
```

- **Unidade de controle (D5):**
  - é gravada ao ativar o controle: `produtos.unidade_medida` ou `'saco'`;
  - se a unidade do produto ou o peso do saco mudarem depois, a tela compara com a gravada e mostra **"Unidade alterada — revisar"**;
  - nesse estado, a necessidade e a sugestão ficam suspensas;
  - a pessoa confirma a nova unidade com uma nova conferência;
  - **nada é convertido automaticamente**.
- **RPCs:**
  - `salvar_estoque_lote(p_linhas jsonb)` faz várias linhas em uma requisição, cada uma com o `atualizado_em` esperado. A confirmação sem alteração vai como `confirmar: true`.
  - `criar_solicitacoes_pedido_lote(...)`, descrita no §8.
- **RLS:** leitura com `estoque.visualizar`; sem escrita direta. A escrita passa pelo RPC.
- **Trigger e RPC:**
  - checagem por coluna: atual e confirmação exigem `estoque.conferir`; controlar, mínimo e dias exigem `estoque.configurar`;
  - gravação das datas;
  - auditoria em `logs_auditoria`.
- **Permissões novas:** `estoque.visualizar`, `estoque.conferir`, `estoque.configurar` e **`compras.analisar`** (D18). Na migration, são concedidas só ao perfil proprietário/admin.
- **Dados legados:** se o arquivo `00` mostrar `produtos.estoque_minimo` com valores, eles **não são migrados em silêncio**. Vocês decidem no Bloco 2 se aproveitam esses valores, e de que forma.

### 9.1a Migration 0086 — apresentações comerciais e regularização histórica

**`produto_fornecedores`** (a configuração comercial que já existe):
- `composicao_qtd numeric null` · `composicao_conteudo numeric null` · `composicao_unidade text null`;
  - exemplo: 10 × 100 UN, ou 12 × 500 G;
- `habitual boolean not null default false`, com índice único parcial: no máximo **1 habitual por produto e fornecedor**;
- check: quando a composição está completa e a unidade converte (UN↔UN, G↔KG, ML↔L), `quantidade_embalagem` = qtd × conteúdo × conversão;
- `quantidade_embalagem` **continua sendo o fator final**. Por isso as validações dos RPCs de pedido, recebimento e compra presencial **não mudam**.

**`produtos_historico_compras`:**
- `apresentacao_descricao text null`: fotografia da apresentação e da composição, preenchida pelo **gatilho de INSERT** a partir da configuração (`produto_fornecedor_id`). Nunca vem do cliente.
- `fator_original numeric null` · `unidade_comercial_original text null` · `unidade_base_regularizada text null` · `regularizado_em` · `regularizado_por` · `regularizacao_motivo`: preservação e rastreabilidade da regularização.
- **Gatilho de proteção:** continua bloqueando a edição de compras de pedido. A **única** exceção é o RPC de regularização (marcador local da transação), e só para `fator_conversao_base`, `unidade_comercial` e `unidade_base_regularizada`.
- **Nunca** podem ser alterados: quantidade, preço, total, data, fornecedor, pedido.

**RPC `regularizar_historico_compras(p_itens jsonb)`:**
- só proprietário/admin;
- valida os valores, guarda os originais, grava em `logs_auditoria` e devolve o resumo.

**Por que separar da 0085:**
- a 0086 mexe no gatilho homologado do fluxo de compras;
- com migrations separadas, o PRE/POS e a reversão são independentes;
- a 0085 pode ser aplicada e validada antes.

### 9.2 Por que não usar o que já existe

| Opção | Motivo para não usar |
|---|---|
| Colunas em `produtos` | Exigiria `catalogo_produtos.editar` para conferir, além de mexer em RPCs homologadas e na leitura aberta de `produtos` |
| `estoque_movimentacoes` | É o livro-razão dos Sacos. Uma contagem manual mudaria os saldos e criaria o "estoque completo", que está excluído (EST-01). |
| localStorage / planilha | Não é compartilhado nem auditável |

---

## 10. Dashboard de Pedidos e Planejamento de Compras

- **Permissão:**
  - Dashboard e Análise: `compras.analisar`, mais `catalogo_produtos.visualizar` por causa da RLS do histórico.
  - Planejamento: `pedidos_solicitacoes.visualizar`, a confirmar (§21).
- **Indicadores de estoque:** aparecem só com `estoque.visualizar`.
- **Fonte:** uma carga paginada de `produtos_historico_compras` no período, mais as solicitações pendentes, os pedidos aguardando e `produtos_estoque`.
- **Planejamento:** usa **os mesmos dados**, carregados uma vez e compartilhados pelas abas Dashboard e Planejamento, sem consulta duplicada.
- Não há tabela de agregação, rotina automática nem dependência nova.

### 10.1 Definições (exibidas na tela) — D9

| Conceito | Regra |
|---|---|
| **Pedido/compra** | Um pedido ou compra presencial inteiro, com todos os produtos. Lançamentos manuais são contados à parte. |
| **Evento de compra** | Um por (produto, pedido) + um por lançamento manual. Linhas repetidas do mesmo produto no mesmo pedido são somadas. |
| **Frequência média semanal** | datas distintas com compra no período ÷ (dias do período ÷ 7) |
| **Intervalo mediano** | mediana dos dias entre datas distintas consecutivas |
| **Próxima compra estimada** | última compra + intervalo mediano. Fica **vencida** quando a data passou sem nova compra. |
| **Histórico insuficiente** | menos de **3 datas distintas** na janela, sem estimativa |
| **Janela das estimativas** | **180 dias** por padrão no Planejamento (D17). O intervalo mediano é calculado **dentro da janela efetiva**. |
| **Última compra × último preço comparável** | São exibidos separados. Um preço antigo comparável **nunca** aparece como se fosse o da compra mais recente. |
| **Preço comparável** | `preco_unitario_base`, só com fator registrado e a mesma unidade-base do cadastro atual |
| **Variação vs anterior** | preço-base do último evento ÷ preço-base do evento anterior − 1 |
| **Variação vs média de 90 dias** | último preço-base ÷ (total gasto ÷ quantidade total na unidade-base nos últimos 90 dias, contados a partir de hoje) − 1. É uma média **ponderada pela quantidade**. |
| **Menor preço** | menor preço-base no período, com fornecedor e data |
| Quantidade | `quantidade_comercial × fator_conversao_base`. Sem fator, a soma é feita só entre compras com a mesma unidade comercial e aparece separada. |
| Cancelados e aguardando | não são compra |

- O G3 **nunca** é usado como compra.
- Todas essas fórmulas foram validadas localmente na consulta `08`.

### 10.2 Dashboard

- **Indicadores separados em dois grupos:**
  - **No período filtrado:** valor comprado, pedidos e compras, eventos, produtos com aumento de preço;
  - **Situação atual:** abaixo do mínimo, solicitações pendentes, pedidos aguardando, compras estimadas para os próximos 7 dias e estimativas vencidas.
- **Gráficos:** compras por semana e por dia da semana.
- **Tabela por produto:**
  - eventos, frequência média semanal, intervalo mediano, próxima estimada (com a data da última compra), último preço com o menor (fornecedor e data), variação vs anterior e vs média de 90 dias;
  - **ordenação** por mais comprados, maiores aumentos, maiores reduções ou maior intervalo sem compra.
- **Filtros:**
  - períodos de 30/60/90/180 dias ou personalizado;
  - produto, tipo, categoria, fornecedor e modalidade;
  - persistidos.
- **Análise individual:**
  - os mesmos indicadores, separados em período e situação atual;
  - quantidade por compra;
  - preço por fornecedor;
  - comparação entre fornecedores;
  - **preserva o contexto dos filtros** na ida e na volta (parâmetros na URL).

### 10.3 Planejamento de Compras (D10) — reformulado

**Parte superior — matriz semanal:**
- **Estrutura:**
  - produtos nas linhas, segunda a domingo nas colunas, com as datas;
  - navegação entre semanas e "Semana atual";
  - destaque discreto para o dia atual.
- **Indicadores e controles:**
  - quatro indicadores no topo: previstos na semana, abaixo do mínimo (com quantos estão sem dia definido), já solicitados ou aguardando, estimativas vencidas;
  - busca e filtros de Tipo, Categoria e Situação, compartilhados com a lista de baixo.
- **Células:** marcadores compactos com **letra e cor**, nunca só cor, e legenda:
  - **P** = dia preferencial;
  - **E** = estimada pelo histórico;
  - **E!** = estimativa vencida, mostrada no dia atual;
  - **S** = solicitação em aberto;
  - **A** = pedido aguardando, na data prevista de entrega;
  - **▼** = compra programada para o dia e produto já abaixo do mínimo.
  - Várias condições aparecem juntas na mesma célula, **sem repetir o produto**.
- **Estoque atual separado da programação:** a coluna **"Estoque agora"** mostra a situação atual do estoque. Ela **não cria data de compra**.
  - Um produto abaixo do mínimo sem dia definido **não recebe data fictícia**.
  - Esse produto aparece em **"Abaixo do mínimo sem dia"**, acessível pelo indicador, pela nota da matriz e pelo seletor de dias no celular.
- **Seleção de dia:** clicar em um dia, no cabeçalho ou em uma célula, atualiza a lista de baixo.

**Parte inferior — lista operacional:**
- **Conteúdo:** os produtos relacionados ao dia selecionado, **uma linha por produto** mesmo com vários motivos.
- **Colunas:**
  - seleção individual e múltipla, nome, **unidade**, mínimo e atual (com "não inf." e "não conf." diferentes de 0);
  - **quantidade a solicitar**, editável, com a sugestão só quando a conversão é inequívoca;
  - frequência histórica (média semanal e intervalo mediano), **motivo**, solicitações e pedidos em aberto.
- **Ações:**
  - "＋ Adicionar outro produto", para incluir produtos fora do planejamento ou acima do mínimo;
  - "Incluir em solicitação (n)", que usa **efetivamente os produtos selecionados**, com o mesmo modal e a mesma RPC do §8.
- **Estimativas vencidas** aparecem no dia atual com o motivo "vencida em dd/mm sem compra".

**Celular:**
- A lista operacional tem prioridade.
- A matriz fica recolhida, com o botão "Ver semana completa", e é substituída por um seletor horizontal de dias (com contagem de produtos), mais o item "Sem dia".
- A página nunca rola na horizontal.

**Restrições mantidas:**
- não há estrutura nova no banco;
- nada é criado, solicitado ou notificado automaticamente;
- os dias preferenciais saem da tela de Planejamento (§7.4).

---

## 11. Impactos

| Tema | Impacto |
|---|---|
| **Permissões** | 3 códigos novos. As rotas de Produtos abrem com Catálogo OU Produção. Nenhum acesso comercial ou de estoque vem com a permissão de Produção. **Nenhuma permissão existente é alterada.** |
| **Rotas** | Novas: `/catalogo/estoque`, `/catalogo/classificacoes`, `/pedidos/dashboard`, `/pedidos/planejamento`. `/producao/produtos` vira redirecionamento no Bloco 2. Nenhuma rota é removida. |
| **Favoritos e atalhos** | As chaves não mudam. O favorito antigo de Produção › Produtos é mapeado. |
| **Desempenho** | Cargas únicas e pequenas, com filtros no cliente. Estoque grava em uma requisição. Dashboard e Planejamento compartilham a mesma carga. Gráficos com import dinâmico. Nada roda em segundo plano. |
| **Dependências** | Nenhuma nova. |
| **Unidades e apresentações** | Ver a matriz de fluxos impactados (§17.5). |
| **Migrations** | **2.** `0085`: `produtos_estoque`, gatilho, RLS, 4 permissões, RPCs de lote do estoque e das solicitações. `0086`: composição e "habitual" nas configurações, fotografia e colunas de regularização no histórico, ajuste do gatilho, RPC de regularização. Nenhuma tabela nova além de `produtos_estoque`. |

---

## 12. Alternativas consideradas

| Alternativa | Avaliação |
|---|---|
| Laço na RPC atual em vez da RPC de lote | Descartada (D2): perde a atomicidade |
| Gravar o estoque por `upsert` direto (sem RPC) | Mais simples, mas não verifica o `atualizado_em` por linha nem a permissão por coluna com mensagem clara. A RPC fina resolve as duas coisas na mesma migration. |
| Mínimo por configuração de fornecedor (sacos) | Exigiria uma estrutura por configuração. Descartada: mínimo por produto, com conversão só quando inequívoca. |
| Planejamento em colunas por dia, com cartões | Reprovada visualmente (D10) |
| Dashboard por RPC no banco | Desnecessário com o volume atual |

---

## 13. Riscos e limitações

1. **Unidades em texto livre e compras sem fator:** ficam fora das comparações, e a tela mostra quantas ficaram de fora.
2. **Pouco histórico:** "histórico insuficiente" vai aparecer muito no início. A consulta `08` mede isso por janela.
3. **Cobertura de código G3 baixa:** depende das classes da consulta `05` e da revisão.
4. **Colunas legadas** (`produtos.estoque_minimo`, preços) e a **leitura aberta** de `produtos`/`receitas`: a consulta `00` confirma a situação. A restrição dessa leitura fica como item de backlog separado.
5. **Comportamento de Hoje e Planejamento com extensão desmarcada:** vai ser testado no Bloco 2.
6. **Consultas validadas localmente**, com as migrations reais e dados fictícios. O banco real pode ter divergências legadas, e a consulta `00` existe para detectá-las antes das demais.
7. **Adoção:** o estoque só tem valor com conferência regular. Recomenda-se começar com poucos produtos marcados.

---

## 14. Execução — metodologia de 4 blocos

| Bloco | Conteúdo |
|---|---|
| **1 — concluído com esta versão** | Diagnóstico, proposta, mockup e consultas testadas |
| **2 — desenvolvimento e homologação local integral** | Ordem técnica interna: (a) Produtos, Ficha, Classificações e permissões das rotas; (b) 0085 local: Estoque, conferência, dias e solicitações em lote; (c) 0086 local: apresentações, composição, lançamento com cálculo, histórico com fotografia, último × comparável; (d) Dashboard, Análise e Planejamento (180 dias); (e) retirada da aba Produção › Produtos, redirecionamento e favoritos; (f) scripts de dados (normalização de grafias, vínculos G3, cadastro dos ausentes confirmados, regularização histórica confirmada) montados a partir dos CSVs da rodada 2; (g) testes, regressão, segurança e homologação. **Sem autorizações por etapa.** |
| **3 — aplicação manual** | Ordem: PRE, 0085, POS, PRE, 0086, POS (com o frontend atual ainda no ar, que é compatível, ver §19). Depois, os scripts de dados aprovados, cada um com PRE/POS. |
| **4 — publicação e encerramento** | Commit, push, deploy e conferência em produção |

Antes do Bloco 2 **não há impedimento** (§22). As respostas da §21 alimentam os scripts de dados da etapa 2(f) e podem chegar durante o desenvolvimento.

---

## 15. Relação com o `docs/BACKLOG.md`

| Item | Situação proposta |
|---|---|
| **PED-03** Inteligência de compras | Contemplado (Dashboard, análise e Planejamento) |
| **PRD-01** Busca por código G3 | Contemplado (listagem única, que já busca por código) |
| **SAC-01** Mínimo de sacos | Contemplado (D1) |
| **REL-01** Exportações | Reorganizado: a exportação de Produtos de Produção passa a ser a da listagem de Produtos |
| **G3-02** Vínculo de códigos G3 | Parcial: classes 1 a 4 e aplicação das inequívocas após conferência |
| **SAC-02 / SAC-03** | Pendentes, avaliados nesta frente (§21) |
| **CAT-01 / CAT-02** | Pendentes, fora do escopo |
| **PRD-04** | Pendente (melhora com o G3-02) |
| **EST-01** | **Continua excluído** |

- **Itens novos:**
  - PRO-01 (cadastro único com Ficha);
  - PRO-02 (consolidação assistida);
  - EST-02 (estoque gerencial para compras);
  - PED-04 (planejamento de compras);
  - **PRO-03 (unidades-base, apresentações comerciais e regularização do histórico de compras)**.
- **Item de backlog novo:** SEG-03, revisão da leitura aberta de `produtos`/`receitas`. Fora desta frente.
- **Roadmap:** esta frente é o **ciclo 0**.
- Nada foi marcado como concluído.

---

## 16. Proposta visual

`mockup.html` abre direto no navegador, sem servidor, com os tokens oficiais e dados fictícios.

| Tela | Situação |
|---|---|
| 1–2 Produtos (listagem) | Aprovada. Ajuste: filtros de Produção (Tipo de Produção, Grupo, Tela Hoje) e nota de acesso só com Produção. |
| 3 Cadastro individual | Aprovada. Ajuste: subaba Estoque com unidade explícita, ✓ Confirmar conferência e dias preferenciais editáveis. |
| 4 Ficha Técnica | Aprovada. Ajuste: campo Prazo no expositor (dias). |
| 5 Produção reorganizada | Aprovada. Ajuste: texto da transição no mesmo Bloco 2 e regra de acesso "OU". |
| 6 Estoque | Aprovada. Ajustes: unidade de controle explícita, sacos fechados sem sacos abertos, pesos diferentes sem sugestão, unidade alterada, ✓ por linha e em lote, dias de compra em lote, aviso de concorrência. |
| 7 Inclusão em solicitação | Aprovada. Ajustes: aviso de alterações não salvas com "Salvar e continuar", conversão sacos → KG, gravação tudo ou nada. |
| 8 Dashboard | Aprovado. Ajustes: indicadores do período separados dos atuais, pedidos × eventos, variações, menor preço com fornecedor e data, ordenação. |
| 9 Análise individual | Aprovada. Ajustes: frequência média semanal × intervalo mediano, variações e preservação dos filtros. |
| **10 Planejamento de Compras** | **Reformulado:** matriz semanal + lista operacional. **Aprovado (Bloco 1).** |
| Classificações | Aprovada, sem mudança |

**Complemento visual (`mockup_unidades.html`).** São só os ajustes ligados às novas definições, no mesmo padrão visual:

| Tela | Conteúdo |
|---|---|
| U1 | Dados gerais: unidade-base em lista padrão e aviso para unidade que é embalagem |
| U2 | Comercial: apresentações por fornecedor, com composição, "habitual" e equivalência. É a lista atual de configurações. |
| U3 | Nova apresentação: composição "contém N × conteúdo unidade", com o fator calculado e a **fórmula visível** |
| U4 | Lançamento de compra: apresentação habitual preenchida, preço **por apresentação** e quadro com quantidade, preço, total, equivalente e custo por unidade-base. Com composição indefinida, a compra entra sem conversão. |
| U5 | Histórico: apresentação registrada na compra, "não comparável", "regularizado", última compra × último preço comparável |
| U6 | Estoque: conferência na unidade-base ou em pacote fechado, com a conversão para a solicitação |

O mockup é estático. A implementação usará os componentes oficiais (`DataTable`, `FilterBar`, `SubNav`, `Card`, `Badge`, `Button`, `Modal`, `Paginacao`) e os gráficos do BI.


---

## 17. Unidades de medida e apresentações comerciais (D13–D15)

### 17.1 Conceitos e onde ficam

| Conceito | Onde fica | Novo? |
|---|---|---|
| Unidade-base do produto | `produtos.unidade_medida`, padronizada (§17.2) | não |
| Unidade comercial de compra | `produto_fornecedores.unidade_comercial` / `historico.unidade_comercial` | não |
| Apresentação comercial (Caixa, Pacote, Fardo…) | `produto_fornecedores.apresentacao` | não |
| Composição (N itens × conteúdo + unidade) | `produto_fornecedores.composicao_qtd/_conteudo/_unidade` | **sim (0086)** |
| Fator de conversão final | `produto_fornecedores.quantidade_embalagem` (já é o fator) | não |
| Apresentação habitual | `produto_fornecedores.habitual` | **sim (0086)** |
| Quantidade adquirida | `historico.quantidade_comercial` | não |
| Preço por apresentação | `historico.preco_unitario_comercial` | não |
| Valor total | quantidade × preço (já calculado) | não |
| Custo equivalente na base | `historico.preco_unitario_base` (coluna gerada) | não |
| Fotografia da apresentação na compra | `historico.apresentacao_descricao` | **sim (0086)** |
| Unidade de conferência do estoque | `produtos_estoque.unidade_controle` + `fator_controle` | **sim (0085)** |

### 17.2 Unidade-base padronizada (D14)

- **Lista padrão:** UN, KG, G, L, ML, M. Outra unidade só com justificativa operacional, registrada.
- **Grafias** ("kg", "Kg ", "und") são normalizadas por script, sem mudar o sentido. A consulta `10` lista cada caso, classe "grafia".
- **Embalagem usada como unidade-base** (CX, PCT, FD, DZ…; classe "apresentação"):
  - os proprietários decidem, produto a produto, a nova base e a composição;
  - a troca só acontece **sem encomenda nem solicitação pendente nessa unidade**, ou com confirmação expressa, porque essas quantidades usam a unidade atual (a consulta `10` mostra os usos);
  - as compras antigas passam a ser comparáveis **só com conversão comprovada** (§18).
- **Não haverá uma segunda unidade-base paralela.**
  - Ela criaria dois mecanismos de conversão potencialmente divergentes, o que vocês pediram para evitar.
  - O histórico já tem `unidade_base_no_momento` como fotografia, e a regularização registra a base usada (`unidade_base_regularizada`).

### 17.3 Apresentações e composição (D15)

- **A apresentação é a configuração comercial que já existe**, que o mesmo fornecedor pode ter várias (já suportado).
- **Composição em um nível**, suficiente para os casos reais: "**contém** N × **conteúdo** unidade". Exemplos:
  - pacote com 100 UN = 100 × 1 UN = **100 UN**;
  - caixa com 10 pacotes de 100 = 10 × 100 UN = **1.000 UN**;
  - caixa com 12 pacotes de 500 G (base KG) = 12 × 500 G = **6 KG**;
  - saco de 25 KG = 1 × 25 KG = **25 KG**;
  - fardo com 6 refrigerantes = 6 × 1 UN = **6 UN**;
  - bandeja com 30 ovos = 30 × 1 UN = **30 UN**.
- **Conversões fixas e conhecidas:** G↔KG e ML↔L (×1000), e a mesma unidade. Nada além disso.
- **Unidades incompatíveis** (por exemplo, base KG e conteúdo em UN sem peso): **não há fator**. A compra continua permitida, mas não entra nas comparações.
- **A fórmula aparece sempre** (por exemplo "1 caixa = 10 × 100 UN = 1.000 UN"), para que a pessoa entenda como o fator foi obtido.
- **"Pacote" de fornecedores diferentes nunca é presumido igual.** Cada configuração tem a própria composição.
- **Diferença de apresentação não gera produto duplicado.** Produtos de fato distintos (com código próprio, vendidos separadamente) continuam separados.

### 17.4 Lançamento simples (U4)

- Fornecedor escolhido → **apresentação habitual** já selecionada (ou a última usada).
- O campo de preço diz **"Preço por pacote/caixa/…"**, com o nome da apresentação.
- Antes de confirmar, aparecem: quantidade comercial, preço por apresentação, total, equivalente na base e custo na base.
- **Composição indefinida ou mais de uma possibilidade sem escolha:** nenhuma conversão automática. A compra fica sem fator e "não comparável".
- O mesmo bloco de cálculo é usado no pedido, no recebimento, na compra presencial e no lançamento manual (componente único).
  - O lançamento manual passa a enviar `produto_fornecedor_id`. O comentário antigo de `LancarCompraForm.js` ("sem vínculo") está desatualizado desde a 0042/0051.

### 17.5 Fluxos impactados

| Fluxo | Mudança |
|---|---|
| Cadastro › Dados gerais | Lista padrão de unidade-base (U1) |
| Cadastro › Comercial | Composição e "habitual" na configuração atual (U2/U3) |
| Pedido com entrega / compra presencial / recebimento | Seleção explícita da apresentação (hoje é deduzida pelo texto da unidade) e quadro de cálculo. Os RPCs não mudam: recebem `produto_fornecedor_id` e o fator, que já validam. |
| Lançamento manual | Mesmo bloco de cálculo. Grava `produto_fornecedor_id`. |
| Solicitações | Unidade = base (sem mudança). A sugestão converte pelo `fator_controle`. |
| Histórico, último e menor preço, sugestões no pedido, comparação entre fornecedores | Já usam `preco_unitario_base`. **Passam a melhorar sozinhos** com a regularização (§18). Último × comparável aparecem separados. |
| Estoque | Unidade de conferência (U6) |
| Sacos Fechados | Sem mudança (o peso por saco continua na configuração) |
| Dashboard e Planejamento | Só `preco_unitario_base` comparável |
| Produção / Encomendas / Clientes | Usam a unidade do produto só para exibição. A normalização de grafia não muda o sentido. Troca de base com encomendas exige confirmação (§17.2). |

---

## 18. Regularização do histórico de compras (D16)

### 18.1 Classes (consultas `11` e `12`)

| Classe | Significado | Aplicação |
|---|---|---|
| **A1** | Unidade comercial = unidade-base (histórica e atual): fator 1 **comprovado pela unidade** | Lote, com uma confirmação única |
| **A2** | Linhas sem fator num grupo com **um único** fator registrado e preços coerentes (máx/mín ≤ 1,3) | Lote, com uma confirmação única |
| **B1** | Configuração com fator, sem fator nas linhas, preços coerentes | Os proprietários confirmam se a configuração **valia na data** |
| **B2** | Preços em dois patamares (máx/mín > 1,8): caixa × pacote | Os proprietários indicam, **por patamar**, a apresentação e a composição |
| **B3** | Fatores diferentes no mesmo grupo | Os proprietários indicam o correto |
| **C** | Sem evidência | Fica sem fator: serve para frequência, datas e valores, **não** para comparação de preço |

- **Fator ausente nunca é presumido igual a 1.**
- A configuração **atual** nunca é aplicada a compras antigas sem evidência de que valia na data.
- O trabalho é **por grupo** (produto × fornecedor × unidade × configuração), e não pelas 1.147 linhas.
- Casos citados (mini donuts, bandeja D10FS, cosme casadinho, bandeja BR01): aparecem na consulta `12`, com cada linha marcada como "alta" ou "baixa".
- **Quantidades** resolvíveis por evidência (A) e dependentes de confirmação (B/C): saem da consulta `11`, ainda não executada (§21, item 1).

### 18.2 Integridade

- **Três correções diferentes, nunca misturadas:**
  1. **interpretação da unidade/apresentação** (`unidade_comercial`);
  2. **fator de conversão** (`fator_conversao_base`);
  3. **erro no valor financeiro**.
- As correções 1 e 2 entram pela regularização.
- **Um erro financeiro efetivo é apresentado separadamente** para decisão. **Nunca** é alterado automaticamente, nem os pedidos recebidos ou o Financeiro.
- **O original fica preservado** nas colunas `*_original` e em `logs_auditoria`.
- A tela mostra o selo "regularizado" e o motivo (U5).

### 18.3 Mecanismo (pontual, sem ferramenta permanente)

1. Os proprietários enviam os CSVs das consultas `11`, `12` e `15`.
2. Eu monto a **lista de confirmações agrupadas**: uma linha por grupo, com a sugestão.
3. Os proprietários confirmam.
4. Eu gero o **script de regularização**, que chama `regularizar_historico_compras(jsonb)` com os grupos confirmados.
5. O script é executado no Bloco 3, com PRE/POS.

- **Não existe tela permanente de regularização.** No futuro, os lançamentos já nascem certos (§17.4).
- **As 9 linhas com unidade-base histórica diferente:**
  - a fotografia `unidade_base_no_momento` continua imutável;
  - quando houver conversão comprovada para a base atual, a regularização grava o fator relativo a ela e registra `unidade_base_regularizada`.
- **Outras pendências pontuais (consulta `15`):**
  - **8 pares repetidos no mesmo pedido:** não são erro por si só, porque os eventos somam as linhas. São revisados só se houver lançamento em dobro.
  - **1 item sem produto:** vincular ou manter.
  - **1 item com unidade recebida diferente da pedida:** conferir o fator.

---

## 19. Compatibilidade com o ambiente publicado

- **Banco novo com o frontend atual:**
  - 0085 e 0086 só **acrescentam** colunas que aceitam vazio ou têm valor padrão, mais uma tabela e RPCs novos;
  - as assinaturas dos RPCs atuais não mudam;
  - o gatilho de INSERT só acrescenta a fotografia;
  - o caminho de UPDATE normal continua igual.
  - **Conclusão:** o frontend publicado continua funcionando com as migrations aplicadas antes do deploy.
- **Frontend novo com o banco antigo:** não é suportado. Por isso a ordem do Bloco 3 é migrations → deploy.
- **Scripts de dados** (grafias, vínculos G3, ausentes, regularização): são compatíveis com os dois frontends e rodam depois do deploy.
- **Reversão:** voltar o frontend é seguro com o banco novo. As migrations têm o bloco de reversão documentado.

---

## 20. Critérios de aceitação e testes do Bloco 2

1. **Banco:** testes PGlite (padrão do repositório) para 0085/0086, cobrindo:
   - RLS e permissões por coluna;
   - concorrência por `atualizado_em`;
   - lote atômico das solicitações (falha no meio não grava nada);
   - conferência com a mesma quantidade atualiza a data, e só o mínimo não atualiza;
   - NULL ≠ 0;
   - fotografia da apresentação no INSERT;
   - gatilho bloqueia edição de compra de pedido fora da regularização;
   - regularização preserva os originais e nunca muda quantidade, preço ou data;
   - check da composição × fator;
   - no máximo 1 habitual.
2. **Compatibilidade:** os testes atuais de pedidos, recebimento, compra presencial e sacos passam sem mudança, com as migrations aplicadas.
3. **Cálculos:** testes unitários de:
   - eventos × pedidos × datas;
   - frequência semanal;
   - intervalo mediano na janela;
   - mínimo de 3 datas;
   - variações (anterior e média ponderada de 90 dias);
   - último × comparável;
   - conversões G/KG e ML/L;
   - sacos com um peso e com pesos diferentes;
   - `fator_controle`.
4. **Permissões:** usuário só de Produção acessa e edita a Ficha sem ver preço ou estoque. Usuário só de estoque confere sem dados comerciais. `compras.analisar` controla o Dashboard. As negações individuais são respeitadas.
5. **Navegação:** `/producao/produtos` redireciona, o favorito antigo é mapeado e os links contextuais da Ficha funcionam.
6. **Telas:** conferência visual em computador e celular, sem rolagem horizontal da página. Teclado, seleção e paginação preservam as edições.
7. **Regressão:** `npm run build`, lint e as suítes existentes.
8. **Scripts de produção:** PRE/POS de leitura para cada migration e cada script de dados, testados no PGlite.

---

## 21. Decisões que ainda dependem dos proprietários (relação única, v3.8)

> **v4.0:** esta relação foi substituída pela de pendências operacionais e decisões futuras do encerramento (§28.5). Ela fica abaixo como registro histórico.

Já decidido e **não** é pedido de novo: código 34 (COQUETEL ≠ RECHEADO); MUSSARELA SCALA ativa com o 130 (v3.7); EANs de OVO BRANCO e OVO VERMELHO já corretos; EAN do PASSATEMPO CHOCOLATE trocado pela tela depois da publicação (7891000457368 → 7891000241356, mesmo cadastro); R3 só com indício concreto, não só pela dispersão de preço; palito 1 CX = 2 KG; bobina em CX com várias UN; saco de lixo em PCT sem presumir composição; GR → G; menor preço sobre todo o histórico comparável; `estoque_minimo` legado não migra; permissões do Dashboard/Planejamento; SAC-02/SAC-03 fora desta frente.

**Consultas 10–15:** executadas e analisadas pelos proprietários; não são repetidas nem transferidas.

| # | Pendência (nenhuma bloqueia o Bloco 4) | Sem decisão |
|---|---|---|
| 1 | **Bobina:** quantas UN por caixa, quando souberem. | Compras em CX ficam visíveis e "não comparáveis" |
| 2 | **Compras antigas sem conversão comprovada** (palito em CX e outras): só voltam à comparação com evidência objetiva da compra (R4). | Ficam visíveis, fora do menor preço |
| 3 | **Conclusões já tiradas das consultas 10, 13 e 14** (bases em embalagem, códigos divergentes, códigos sem vínculo): opcionais. Basta a conclusão em texto (produto e decisão); a aplicação vai pelas telas. | Nada muda nos vínculos e cadastros |
| 4 | **16 compras candidatas sem indício concreto** (9 produtos; §27.5): só com evidência (R4) ou correção pelas telas. | Continuam registradas, como hoje |

---

## 22. Impedimentos para iniciar o Bloco 2

**Não há impedimento real para iniciar o Bloco 2.**

- Toda a estrutura (0085, 0086), as telas, os cálculos, as permissões e a retirada da aba podem ser desenvolvidos e homologados com os dados atuais.
- As decisões da §21 alimentam **apenas** os scripts de dados (consolidação G3, normalização de grafias, regularização histórica e mínimo legado). Podem chegar durante o Bloco 2, sem pará-lo.
- **Risco a acompanhar:** se a consulta `11` mostrar muitos grupos B2/C, parte do histórico continua "não comparável" depois da regularização. Isso é esperado e aparece na tela. Não impede o uso.

---

## 23. Bloco 2 — implementação e homologação local (v3.1)

### 23.1 Definições complementares dos proprietários (registradas)

- PÃO DE QUEIJO COQUETEL ≠ PÃO DE QUEIJO RECHEADO: **não associar pelo código G3 34** (guarda no R5).
- Bobina térmica: base **UN**, apresentação **CX**, quantidade por caixa **não presumida**.
- Palito de chocolate: base **KG**, CX com **fator 2**, aplicado ao histórico só onde houver evidência (R4).
- Saco de lixo: apresentação **PCTE**, quantidade não presumida.
- Normalizar **GR → G** está autorizado (R2).
- Originais sempre preservados. Só se regulariza com evidência suficiente e rastreabilidade completa.
- `produtos.estoque_minimo`: os 658 valores são zero, não são mínimos configurados e não migram. O controle novo começa vazio e sem ativação automática.

### 23.2 Indicadores de preço — causa e correção

- **Causa** de produtos com compras aparecerem sem menor preço em Solicitações e Produtos:
  - a regra antiga olhava só **3 meses**;
  - e descartava compras **sem fator** (38,5% do histórico).
- **Regra única nova** (`lib/pedidos/indicadoresCompra.js`), usada em Solicitações (lista e formulário), Produtos (lista e aba Compras, que inclui o histórico), Pedidos e Compras Presenciais (formulário do pedido, por item), Dashboard e Planejamento. O recebimento mostra o quadro de cálculo, não os indicadores:
  - **Última compra:** data, fornecedor e preço pago **com a apresentação**. Aparece mesmo sem conversão confiável, com o aviso "sem conversão confiável".
  - **Último preço comparável** na unidade-base: só aparece separado quando difere da última compra.
  - **Menor preço comparável do histórico inteiro** (sem janela), com fornecedor e data.
- **Fontes:** só compras efetivas, isto é, `produtos_historico_compras` (manual/presencial e recebimento). Nunca solicitação, pedido não recebido ou preço de venda do G3.
- **Comparável:** tem preço-base, e a unidade-base da compra (regularizada → fotografia → atual) é a atual. **Grafias equivalentes contam como a mesma unidade** (GR = G), para que o R2 não tire compras da comparação.
- **Leitura:** em lote (blocos de IDs + `lerEmLotes`), sem consulta por produto. Fornecedores são resolvidos em lote.
- **Dashboard:** os indicadores do período continuam, rotulados como "no período", separados dos do histórico inteiro.

### 23.3 O que foi entregue

| Área | Entrega |
|---|---|
| Cadastro único | Módulo **Produtos** (`/catalogo`) com subabas Produtos · Estoque · Classificações. O cadastro individual tem as abas Dados gerais · Comercial · **Ficha Técnica** (formulário de produção embutido) · Estoque · Compras, cada uma com a sua permissão. **Produção › Produtos saiu do menu.** A rota antiga redireciona para `/catalogo?producao=sim`, e o favorito antigo é migrado. |
| Unidades e apresentações | Seleção da unidade-base com avisos de grafia e fora do padrão. Composição por fornecedor ("1 caixa = 10 × 100 UN = 1.000 UN"), apresentação habitual e quadro de cálculo no lançamento de compra, na compra presencial e no recebimento. Cada compra guarda a fotografia da apresentação. |
| Regularização histórica | RPC `regularizar_historico_compras` (só admin, motivo obrigatório, original preservado, auditoria) e scripts R1–R5 (`regularizacao/`) |
| Estoque | Tela de conferência com edição em células, teclado, ✓ conferência, ações em lote, dias de compra, KPIs, filtros persistidos, concorrência (`atualizado_em`) e alerta de saída. Sacos Fechados: saldo lido do módulo existente, sem duplicar. |
| Solicitações | Individual (fluxo atual) e **em lote** a partir do Estoque e do Planejamento, tudo-ou-nada, com avisos de pendência e "incluir mesmo assim" |
| Dashboard de compras | Períodos, KPIs (período × atual), gráficos do BI, tabela por produto e análise por produto |
| Planejamento semanal | Matriz da semana, chips de dia no celular, lista operacional e marcadores P/E/E!/S/A/▼ |
| Permissões | `estoque.visualizar/conferir/configurar` e `compras.analisar`, só para proprietario_admin, e incluídas na **matriz de Gerenciar Acessos** (grupo Produtos e grupo Pedidos) |

### 23.4 Mudanças técnicas e justificativas

- **0085:** 1 tabela (`produtos_estoque`), 2 RPCs (`salvar_estoque_lote`, `criar_solicitacoes_pedido_lote`) e 4 permissões.
  - A tabela separada evita mexer em `produtos`, usada em todo o sistema. RLS só de leitura; a escrita passa pela RPC, que aplica permissão por campo, concorrência e auditoria.
  - A RPC em lote reaproveita `criar_solicitacao_pedido` (0043), sem duplicar regra.
- **0086:**
  - colunas de composição e habitual em `produto_fornecedores`;
  - fotografia e regularização em `produtos_historico_compras`;
  - gatilho de composição e substituição do gatilho de proteção (0026);
  - 2 funções auxiliares e a RPC de regularização;
  - 1 índice único parcial (um habitual por produto e fornecedor) e nenhuma tabela nova.
- **Sem dependências novas.** Gráficos reaproveitam o BI (recharts já instalado). Os componentes são os existentes (DataTable, FilterBar, SubNav, Modal…).
- **Legado descoberto:** `receitas.temp_forno_celsius`, `tempo_coccao_minutos`, `tempo_fermentacao_*`, `tipo` e `grupo` existem em produção **sem migration**. A homologação recria essas colunas como stub. Nada muda em produção.

### 23.5 Testes, regressão e homologação

- Migrations: `supabase/tests/0085_0086_produtos_estoque.test.mjs` com **13/13**.
- Regressão das migrations aplicando 0085/0086 por cima: 0073 com 39/39 e 0074 com 17/17.
  - Um teste da 0073 falhou uma vez por falha de inicialização do PGlite (memória).
  - Repetido isolado, **passou**.
- Bibliotecas: 58 suítes, **784 testes** na rodada final: 755 passam, 28 são ignorados por desenho (paridade opcional) e **1 falha**.
  - A falha é de **Documentos (0077)** e é **anterior a esta frente**: `lib/documentos` e a 0077 são idênticos a `origin/main`.
  - Na primeira rodada, a matriz de permissões também falhava: as 4 permissões novas estavam fora da matriz de Gerenciar Acessos. **Corrigido**, e a suíte passa.
- Build de produção (`next build`) **OK**. Lint: o projeto não tem configuração de ESLint.
- PRE/POS 0085/0086: validadas no PGlite, sem FALHA e com retrato idêntico antes e depois.
- R1–R5: validados no PGlite.
  - Modo ROLLBACK não grava.
  - R3 respeita a base padrão.
  - R4 aplica só os grupos informados.
  - Guardas do R5 abortam tudo.
- **Homologação local** (telas reais + banco com 0001–0086):
  - 4 perfis: admin, gestão, produção e conferente;
  - 1400 px e 390 px (sem rolagem horizontal, depois do ajuste no Planejamento);
  - fluxos gravando de verdade: conferência e salvar estoque, solicitações em lote com aviso, lançamento de compra com apresentação habitual e quadro de cálculo.

### 23.6 Desempenho e complexidade

- **Leituras:** em lote, sem N+1. O histórico de compras é lido uma vez por tela (blocos de IDs).
- **Dashboard:** é a página mais pesada (327 kB no primeiro carregamento), porque carrega os gráficos do BI, que já são usados no BI Gerencial.
- **Escrita do Estoque:** uma chamada por salvamento (até 500 linhas).
- **Nenhum job, gatilho de agendamento ou notificação automática.**

---

## 24. Validação final do Bloco 2 (v3.2)

### 24.1 Segurança da regularização histórica

**Problema apontado pelos proprietários:** há compras em que se registrou o preço da caixa inteira e outras com o preço do pacote ou da unidade. Unidade comercial igual à unidade-base, sozinha, não prova fator 1.

| Garantia pedida | Como ficou |
|---|---|
| Ambíguas não contaminam o menor preço | `conversao_status = 'inconsistente'` (na tela, **"ambígua"**): a compra sai do menor preço, do último comparável e dos eventos comparáveis do Dashboard e do Planejamento. Preço zero (bonificação) também nunca é comparável. |
| Comprovada só com evidência objetiva | **comprovada** = evidência objetiva da unidade e da apresentação daquela compra (nota, embalagem…), informada pelos proprietários no R4; a evidência fica gravada em cada compra. A RPC recusa "comprovada" sem evidência. Nenhum script atribui fator automaticamente: unidade igual à base e preço coerente são só indícios. |
| Valores originais preservados | Quantidade, preço, data, fornecedor e pedido nunca mudam (gatilho). Na 1ª regularização, fator e unidade originais ficam guardados. Auditoria por linha. |
| Ambíguas visíveis, fora da comparação | Continuam no histórico, com etiqueta e contagem "fora da comparação" |
| Última compra e último fornecedor sempre identificados | A última compra não depende de conversão (teste dedicado e conferido na tela) |
| Menor preço sem limite de tempo | Histórico inteiro comparável (sem janela) |
| Unidade-base presumida identificável | Coluna própria `unidade_base_presumida` (o original NULL fica intacto); tela mostra "(presumida)"; R1 lista (caso 7); auditoria por compra |

**R3 v1.2 (simples e auditável, só protege):**
- Compras com fator, na base atual, preço-base > 0 e ainda não classificadas: com 2 ou mais por produto, calcula a mediana.
- Destoa = fora de [mediana ÷ 3, mediana × 3]. Se a maioria destoa, o produto não tem padrão e todas saem da comparação.
- Resultado: `inconsistente` ("ambígua"). Fator e valores intactos. **Nunca atribui fator e nunca comprova.**
- O R1 mostra exatamente o que o R3 fará (caso 2) e apresenta os indícios das compras sem fator (caso 6) só como apoio às decisões.
- Pode ser repetido sem efeito duplicado. O R4 devolve uma compra à comparação, com evidência.

**Estrutura:** nenhuma tabela nova. Na 0086, as colunas `conversao_status` e `unidade_base_presumida`, além das que já existiam.

**Leitura integral:** o cadastro do produto lê o histórico e as movimentações de sacos em lotes (antes, uma única consulta podia ser cortada em 1000 linhas). A mesma leitura alimenta a tabela e os indicadores, sem segunda consulta.

### 24.2 Compatibilidade com o frontend publicado (`origin/main`)

- 0085 e 0086 **não alteram** nenhuma função usada pelo frontend publicado: criar/receber/reabrir pedido, compra presencial (registrar/editar), solicitações e Sacos Fechados. A POS confere por md5 que as demais funções e policies ficaram idênticas.
- Gatilho de proteção do histórico: os formulários publicados de lançamento manual (sem `produto_fornecedor_id`) e de configuração comercial (sem composição/habitual) continuam aceitos. A correção manual de um lançamento só volta a classificação para "registrada".
- Enquanto o frontend antigo estiver no ar, ele continua usando a regra antiga (3 meses), sem conhecer a classificação. Não há regressão em relação a hoje.
- **Única dependência real das telas novas:** o R2 (GR → G). A tela publicada compara unidades pelo texto e acusaria "troca de unidade" nas compras antigas. Por isso o R2 fica para depois da publicação.

### 24.3 Sequência revisada

> Execução real e sequência definitiva: §27. R4 e R5 não foram executados.

| Bloco | Operação | Depende das telas novas? |
|---|---|---|
| 3 | PRE → 0085 → POS; PRE → 0086 → POS | Não (compatíveis com o publicado) |
| 3 | R1 (guardar) → R3 (só tira ambíguas da comparação) → R4 (só grupos com evidência) → R5 (só listas confirmadas) | Não (só RPC/SQL) |
| 4 | Commit, push e deploy (com autorização expressa) | — |
| 4 | R2 (grafias) | **Sim** (comparação por grafia equivalente). O R3 não depende do R2 (trata as grafias sozinho; testado R3 → R2 → R3 sem nenhuma marcação nova). Repetir o R3 depois do R2 e das trocas de base é recomendado, não obrigatório. |
| 4 | Telas: bobina (base UN, CX sem quantidade), palito (CX = 2 KG), saco de lixo (PCT), apresentações habituais, Estoque, permissões dos usuários reais | **Sim** (aba Comercial e Estoque novas) |
| 4 | R1 de novo para medir o que ficou não comparável | Não |

### 24.4 Testes desta validação (atualizados na v3.3)

- `supabase/tests/0086_regularizacao_historico.test.mjs`, 4/4:
  - "comprovada" exige evidência (gravada na compra); só a RPC classifica; a base presumida é imutável e nunca nasce em compra nova;
  - R3: só marca ambíguas, nunca grava fator (zero auditorias de fator), todos os valores intactos, R1 = R3, idempotente, R3 → R2 → R3 sem marcações novas;
  - R4: sem evidência aborta; com evidência comprova (palito 1 CX = 2 KG) e devolve uma ambígua à comparação;
  - scripts terminam em ROLLBACK; os vazios não gravam;
  - base presumida em coluna própria, original NULL intacto, auditada; troca de base posterior deixa a compra fora da comparação.
- `0085_0086_produtos_estoque.test.mjs`: 13/13. Indicadores de compra: 8/8.
- **Repetidos depois de liberar memória** (só os 4 que tinham falhado):
  - 0073 com 0085/0086 por cima: as duas guardas que tinham falhado por falta de memória **passaram**;
  - 0074: as duas guardas que reaplicam a 0074 **passaram** na montagem própria delas. Com a montagem por cima, o teste parte de um banco onde a 0074 já existe, o que torna a guarda inaplicável. Não é regressão.
- PRE/POS 0086 com os md5 novos (proteção `8d3a2932ac522f4b84c942a18f70e5c2`, regularização `ecb62ac3d961f0fb19d45408b8baea26`): sem FALHA e com retrato idêntico, validadas no PGlite.
- **Telas por perfil** (Chrome headless sobre a homologação, 1400 px, sem rolagem horizontal):
  - Admin: Produtos, Estoque, Dashboard, Planejamento, Solicitações e cadastro completo; `/producao/produtos` redireciona para Produtos;
  - Gestão: "Acesso negado" em Produtos, Estoque, Dashboard, Planejamento e cadastro;
  - Produção: Produtos só com Ficha Técnica e Dados gerais, sem preços; Estoque e Dashboard negados;
  - Conferente: Estoque sem dados comerciais; Dashboard negado; cadastro sem Compras.
  - Aba Compras (admin): compra ambígua do leite fora da comparação (o menor preço continua R$ 4,40/L); "(presumida)" no copo; "comprovada" no palito.
- Falha de Documentos (0077) e os 28 ignorados: como na v3.2 (anterior a esta frente / opcionais).

### 24.5 Roteiro de homologação operacional

Endereço: **http://localhost:3920/homologacao** (escolha o usuário fictício; faixa laranja "HOMOLOGAÇÃO LOCAL").

1. **Admin › Produtos:** filtros, coluna "Menor preço", filtro "Em produção".
2. **Admin › LEITE INTEGRAL 1 L › Compras:** a compra de R$ 158 por "1 L" (caixa lançada como litro) aparece como **ambígua**; "Fora da comparação: 1 ambígua"; o menor preço e o último comparável não usam essa compra; a última compra continua identificada.
3. **Admin › COPO DESCARTÁVEL 200 ML › Compras:** compra antiga com "200 UN **(presumida)**"; a última compra (pacote do mercado sem composição) aparece "sem conversão confiável", com fornecedor e preço pago.
4. **Admin › PALITO DE CHOCOLATE › Compras:** compra em CX **comprovada** (passe o mouse: evidência "NF fictícia 1234: caixa com 2 KG"); apresentação "Caixa 2 kg · 1 x 2 KG".
5. **Admin › Lançar compra:** escolher o fornecedor; a apresentação habitual vem preenchida e o quadro calcula o equivalente e o custo por base.
6. **Admin › Estoque:** digitar o atual (Enter, ↑/↓, Esc), ✓ para confirmar, "Salvar alterações"; selecionar itens → "Incluir em solicitação" (avisos de pendência).
7. **Admin › Pedidos:** Solicitações (indicadores por item), Dashboard (períodos e análise por produto) e Planejamento (matriz da semana; no celular, chips de dia).
8. **Produção:** `/producao/produtos` leva a Produtos; só Ficha Técnica e Dados gerais (somente leitura), sem preços; Estoque negado.
9. **Conferente:** Estoque confere e confirma, sem configurar mínimos e sem dados comerciais.
10. **Gestão:** "Acesso negado" em Produtos, Estoque, Dashboard e Planejamento.
11. **Celular:** repetir 2, 6 e 7 com a janela estreita (390 px).

**Modo leve (v3.4):** a homologação roda compilada (`next build` + `next start`, cerca de 100 MB de memória, contra cerca de 1 GB do modo de desenvolvimento) e fora do Claude Code, para não ser encerrada por falta de memória. As alterações feitas durante a avaliação ficam na memória do servidor. Para voltar aos dados iniciais, ou se o computador for reiniciado: encerrar o servidor anterior (se aberto) e dar dois cliques em `C:\Users\letic\AppData\Local\Temp\padoca-homologacao-produtos\iniciar-homologacao.cmd`.

---

## 25. Ajustes consolidados da homologação — rodada 1 (v3.5)

Sem migration, RPC, tabela ou dependência nova. Nenhum valor histórico ou financeiro é alterado. Todas as regras anteriores (menor preço de todo o histórico, conversão só com evidência, permissões) continuam iguais.

### 25.1 Padrão único de unidades (Ajuste 01)

- **Regra** (`lib/produtos/apresentacoes.js`):
  - na digitação, a unidade vira maiúscula e perde espaços à esquerda e repetidos (`digitarUnidade`);
  - na gravação, também perde os espaços das pontas e o ponto final, e as grafias equivalentes viram o padrão: kg/Kg → KG, GR → G, LT → L, UND → UN (`normalizarCodigoUnidade`);
  - unidades fora do mapa (CX, PCT, FD, SC…) só mudam de caixa e espaços: nenhuma equivalência de quantidade é presumida.
- **Onde se aplica:**
  - unidade-base: seletor padronizado (já existia);
  - unidade comercial da apresentação, com a composição em seletor;
  - unidade do lançamento manual de compra;
  - unidades do pedido com entrega, da compra presencial e do recebimento;
  - unidade de controle do Estoque;
  - unidade de saída da Ficha Técnica: seletor em maiúsculas; valores antigos como "kg" e "un" aparecem e são gravados no padrão ao salvar.
- **Compatibilidade:** o banco confere a unidade com a configuração comercial pelo texto, sem diferenciar maiúsculas. Por isso, quando a compra usa uma apresentação antiga gravada com grafia equivalente (ex.: "GR"), vale o texto cadastrado (`unidadeParaGravar`). A apresentação antiga só muda pela regularização autorizada (R2, Bloco 4). Nada é reescrito em silêncio.

### 25.2 Telas

| Ajuste | Situação |
|---|---|
| 02 Estoque sem rolagem horizontal | Feito. Colunas reorganizadas, campos numéricos menores, quebra de linha em "Conferido" e "Em aberto". **Medido sem rolagem em 1280, 1366 e 1440 px com o menu aberto.** |
| 03 / 06 Títulos | "Estoque" e "Classificações" (também no título da aba do navegador). |
| 04 / 27 Indicadores | Mais compactos em Estoque, Dashboard e Planejamento. As explicações foram para a dica do cartão. |
| 05 Cards de Classificações | Mesma altura, lista de etiquetas com rolagem interna e botão alinhado embaixo. |
| 07 Gerenciar tipos e grupos | Mesmo padrão da janela de seções e categorias: 720 px, duas colunas, inclusão no topo, ícones de renomear e inativar/reativar, contagem de produtos e "×" no canto. Regras inalteradas. |
| 08 / 09 / 10 Dados gerais | Opções em duas colunas, checkboxes do design system (inclusive "Em produção") e textos mais curtos. |
| 11 Nomenclatura | "Nova apresentação", "Nova apresentação comercial", "Mostrar apresentações inativas" e mensagens relacionadas. |
| 12 Janela de apresentação | 860 px com três colunas: fornecedor, unidade e apresentação; composição numa linha (embalagens × conteúdo × unidade); equivalência na unidade-base; código e observação; opções. |
| 13 Fator | Calculado sozinho quando a composição converte para a base: fardo 6 × 1 UN = 6 UN; caixa 10 × 100 UN = 1.000 UN; caixa 12 × 500 G = 6 KG em base KG. O conteúdo em branco vale 1. Fator divergente numa apresentação antiga aparece em aviso antes de salvar, e o banco recusa divergências. Sem conversão, a apresentação fica descritiva e o fator é opcional. |
| 14 Sacos fechados | A opção só aparece com unidade-base KG. Apresentação antiga incompatível que já controla sacos continua visível, com o alerta, e os saldos não mudam. |
| 15 / 16 / 17 / 18 Ficha Técnica | Botões, campos, seletores e checkboxes do design system. "Identidade" saiu do cadastro (nome e G3 estão no cabeçalho, também para Produção) e fica só na janela avulsa. Parâmetros e rendimento numa linha. Unidade de saída em maiúsculas. Todos os campos e regras preservados. |
| 19 Lançar compra | 860 px e três colunas. Resumo dos valores na horizontal e orientações curtas. |
| 20 Apresentações na compra | Conferido: a habitual vem selecionada, é possível escolher outra e unidade e fator vêm da apresentação (unidade travada para não divergir), com equivalente, total e custo-base calculados. "Outra / não cadastrada" não cria apresentação. **Novo:** na compra presencial, os itens novos também já vêm com a habitual do fornecedor; o que foi digitado nunca é trocado. As fotografias continuam gravadas pelo banco. |
| 21 Solicitações | Rótulos por extenso, não só ícones: "MENOR PREÇO" (por unidade-base, fornecedor, data) e "ÚLTIMA COMPRA" (preço pago pela apresentação, fornecedor, data). Vale em todas as listas compactas. |
| 22 Filtros do Dashboard | Padrão do BI de vendas: campos compactos, chips de período e, no celular, o botão "Filtros". O filtro de fornecedor passou a listar **todos** os fornecedores com compra; antes, listava só os que apareciam nos indicadores. |
| 23 Nomes dos indicadores | "Total em compras", "Compras por produto (eventos)", "Produtos previstos para compra (próx. 7 dias)" e "Situação atual". |
| 24 Análises previstas | Conferidas: evolução de preços, comparação entre fornecedores, evolução de quantidades, frequência e intervalos já existiam. **Concluídas agora:** "Compras por fornecedor" (cartão com valor, participação, compras e produtos), "Produtos mais comprados" (coluna Total ordenável) e "Quantidade média" na tabela (só compras com conversão, sem somar unidades diferentes). |
| 25 Tabela de frequência e preços | Último comparável e menor do histórico em colunas próprias, com fornecedor e data. Todas as colunas ordenáveis, paginação com "por página" e legenda Período × Histórico completo × Janela fixa. Os filtros se mantêm ao abrir a análise do produto. |
| 26 Explicações | Viraram a seção recolhível "Entenda os indicadores". |
| 28 Matriz semanal | Cabeçalho fixo durante a rolagem e linhas mais baixas. O dia selecionado tem o cabeçalho preenchido e o dia atual, a faixa e "· hoje". **Testado com 185 produtos.** |
| 29 Lista do dia | Colunas "Controle" (unidade de controle e unidade da solicitação), Mín., Atual e "Necessidade", com a equivalência quando é inequívoca. Exemplo: 2 sacos = 50 KG. Sem conversão: "sem equivalência confiável". |
| 30 Duplicidades | Abaixo. |

### 25.3 Proteção contra duplicidades (Ajuste 30)

- **Regra** (`coberturaNecessidade`, em `lib/produtos/estoque.js`), usada no Estoque e no Planejamento:
  - a necessidade física (mínimo − atual) é preservada;
  - solicitações pendentes e pedidos aguardando entrega só são somados quando estão na **mesma unidade** da solicitação, com grafias equivalentes aceitas;
  - outras unidades aparecem como "em outra unidade (não convertida)";
  - pedido aguardando não conta como estoque.
- **Exemplo dos OVOS:** mínimo 90, atual 40 → necessidade 50. Com 60 UN pendentes aparece "cobre a necessidade", a sugestão fica vazia e a lista mostra "coberta: 60 UN em aberto". Se a cobertura for parcial, a sugestão é só o que falta.
- **Incluir mesmo assim:** a janela de inclusão continua exigindo "incluir mesmo assim" para produtos com solicitação ou pedido em aberto. É o mesmo fluxo e a mesma RPC; não há fluxo paralelo.
- **Sem contagem dupla:** solicitação convertida em pedido deixa de ser "pendente" no banco, então a mesma demanda nunca é contada duas vezes.

### 25.4 Testes desta rodada

- **Novos testes de regra:**
  - padrão de unidades e compatibilidade com apresentações antigas;
  - cobertura da necessidade (exemplo dos OVOS, cobertura parcial, outra unidade, grafia equivalente);
  - compras por fornecedor.
- **Conferência visual real:**
  - Chrome sem janela, build de produção da homologação;
  - Estoque, Classificações, Solicitações, Dashboard, Planejamento e as abas do produto em 1280 × 720, 1366 × 768 e 1440 × 900, com o menu aberto, e em 390 px;
  - janelas de apresentação, de compra e de tipos e grupos em 1280 e 1366;
  - medido por script se há rolagem horizontal da página e dentro das tabelas.
- **Volume:** banco de homologação montado com 150 produtos extras (`HOMOLOGACAO_VOLUME=150`, só para a conferência). O banco entregue é o padrão.

### 25.5 Roteiro de avaliação desta rodada

Mesmo endereço: http://localhost:3920/homologacao (Admin, salvo indicação).

1. **Produtos › Estoque** em 1280/1366 px:
   - a última coluna ("Conferido" com ✓) aparece inteira;
   - OVOS (mínimo 90, atual 40, 60 UN pendentes) mostra "cobre a necessidade";
   - selecionar OVOS e "Incluir em solicitação": sem sugestão, com o aviso e "incluir mesmo assim".
2. **Produtos › Classificações:**
   - os dois cards ficam da mesma altura;
   - "Gerenciar tipos e grupos" abre a janela nova.
3. **Produto › Dados gerais:** opções em duas colunas.
4. **Produto › Comercial:** "Nova apresentação" abre a janela larga.
   - No PALITO (base KG), composição 1 × 2 KG mostra "2 KG (calculado)".
   - No REFRIGERANTE (base UN), "Controlar sacos fechados" não aparece.
   - Digitar "cx" vira "CX".
5. **Produto › Compras › Lançar compra** (OVOS): escolher MERCADO B; a habitual vem selecionada, com unidade e fator preenchidos.
6. **Produto em produção › Ficha Técnica** (PÃO FRANCÊS): padrão visual novo, sem "Identidade", unidade de saída "UN".
7. **Pedidos › Solicitações:** coluna Histórico com "MENOR PREÇO" e "ÚLTIMA COMPRA".
8. **Pedidos › Dashboard:**
   - filtros compactos e nomes novos;
   - cartão "Compras por fornecedor";
   - ordenar a tabela pelos títulos e trocar "por página";
   - abrir "Entenda os indicadores".
9. **Pedidos › Planejamento:**
   - dia atual × dia selecionado;
   - FARINHA DE TRIGO na quinta: mínimo 6, atual 4, necessidade "2 sacos = 50 KG" e sugestão de 50 KG;
   - OVOS na terça: necessidade 50 UN e "coberta: 60 UN em aberto".
10. **Celular (390 px):** repetir 1, 4 e 9.

---

## 26. Rodada final de homologação (v3.6)

Estrutura visual aprovada pelos proprietários (janelas de apresentação e de compra, Ficha Técnica, Dashboard com três gráficos, tabela de frequência e preços, matriz semanal, lista operacional). Esta rodada corrigiu apenas os apontamentos 31–37, sem redesenho. Nenhuma migration, tabela, RPC ou dependência nova.

### 26.1 Apontamentos 31–37

| # | Situação | O que mudou |
|---|---|---|
| 31 Solicitações › Histórico | Corrigido | Em 1280 px a linha tinha 1.059 px de altura (valores e datas quebrados letra a letra); agora tem 130 px. Rótulos numa coluna própria do tamanho do maior rótulo; preço e data nunca quebram no meio; fornecedor só entre palavras. Na tabela, a Observação passou para baixo do produto (2 linhas no máximo, texto completo no tooltip), liberando largura para o histórico. Nos cartões (celular) o histórico ocupa a largura inteira. Menor preço e última compra continuam rotulados por extenso. |
| 32 Produtos › Participa de | Corrigido | Traço só quando nenhuma condição existe. "Em produção" e "Estoque" aparecem juntos, empilhados e no tamanho do texto, sem traço ao lado. |
| 33 Estoque › Conferido | Corrigido | O botão ✓ fica sempre na mesma posição (medido: mesma coordenada em todas as linhas, em 1280/1366/1440). Linhas sem botão (saco fechado, sem permissão) reservam o espaço; data ao lado. Edição e seleção em lote inalteradas. |
| 34 Unidades | Confirmado | Padrão da §25.1. Normalização de grafia não troca unidade-base, não mexe em quantidade, preço ou fator. Configurações antigas gravadas com grafia antiga continuam sendo respeitadas até o R2 (Bloco 4). |
| 35 Apresentações | Confirmado e testado | Fardo 6 × 1 UN = 6 UN; caixa 10 × 100 UN = 1.000 UN; caixa 12 × 500 G = 6 KG (base KG); saco 1 × 25 KG = 25 KG. Fator manual só sem composição detalhada; divergência é recusada pelo banco (0086) e avisada na tela; sem informação, a compra fica "sem conversão". |
| 36 Lançamento de compras | Confirmado e corrigido | Ao escolher o fornecedor, as apresentações dele aparecem e a habitual vem selecionada, com unidade e fator travados (outra apresentação ou "Outra / não cadastrada" para compra excepcional). Exemplo conferido na tela: 4 SC × R$ 79,14 = **R$ 316,56**, **100 KG**, **R$ 3,1656/KG**. Correção: com o preço ainda vazio, o quadro mostrava "R$ 0,00"; agora mostra "—". A fotografia da compra continua sendo gravada pelo banco. |
| 37 Ficha Técnica | Confirmado | Mesmos 12 campos do antigo cadastro de Produtos de Produção (descrição, tipo, grupo, rendimento e unidade de saída, temperatura, cocção, fermentações, Tela Hoje, Expositores e prazo). Unidade de saída independente da unidade-base (PÃO FRANCÊS: base KG, saída UN). Teste no banco local: desmarcar "Em produção" só desativa a receita; ficha, ingredientes e registros de produção ficam intactos e voltam iguais ao remarcar. Produção, Conferente e Gestão não conseguem desmarcar. |

### 26.2 Validação funcional integrada

- **Histórico e preços:** regra única (`lib/pedidos/indicadoresCompra.js`) em Produtos, Solicitações, Pedidos, Compras e Dashboard. A última compra aparece mesmo sem conversão. O menor preço e o último comparável usam todo o histórico, sem limite de período ou paginação, e excluem conversões ambíguas ou não comprovadas. Valores originais nunca são alterados.
- **Dashboard:** clicar no produto abre a análise detalhada (indicadores do período, situação atual pelo histórico completo, gráficos de quantidade e de preço por fornecedor, comparação entre fornecedores). Filtros, ordenação e paginação conferidos. Período, histórico completo e janela fixa de 90 dias rotulados separadamente. Compras efetivas contadas uma vez por produto em cada pedido.
- **Estoque e Planejamento:**
  - conferência individual e em lote;
  - "não conferido" é diferente de zero;
  - alterações simultâneas são recusadas linha a linha;
  - a unidade de conferência é convertida para a unidade da solicitação só com equivalência conhecida;
  - sacos fechados continuam controlados em Sacos Fechados, sem duplicar o controle;
  - solicitações e pedidos já existentes são identificados;
  - quando a necessidade está coberta, a quantidade não é sugerida;
  - uma solicitação adicional só é criada com confirmação expressa;
  - entregas futuras não contam como estoque atual;
  - nada cria pedido, solicitação ou notificação sozinho.
  Tudo isso coberto pelos testes 0085/0086 e conferido na tela.
- **Permissões:**
  - Interface (build compilado):
    - Produção vê Produtos e a Ficha, sem Estoque, Solicitações, Dashboard nem Planejamento;
    - Conferente vê Produtos e o Estoque, sem Pedidos;
    - Gestão (perfil sem concessões individuais) não vê Produtos nem Pedidos, exatamente como antes. A 0085 não altera nenhum perfil existente; só concede as permissões novas ao proprietario_admin.
  - Banco: RLS e RPCs testadas nas suítes 0085/0086 e no teste de desmarcar Produção.

### 26.3 Preparação do Bloco 3 (sem execução)

> Executado em 07/12/2026: ver §27.

Sequência confirmada, sem mudança em relação à §24.3:

1. Bloco 3, compatível com o frontend publicado:
   - `0085_pre_auditoria` → `0085_produtos_estoque` → `0085_pos_auditoria`;
   - `0086_pre_auditoria` → `0086_apresentacoes_comerciais` → `0086_pos_auditoria`;
   - R1 (guardar o resultado) → R3 → R4 (só grupos com evidência objetiva) → R5 (listas já confirmadas).
2. Bloco 4: commit, push e deploy; depois R2 (grafias, depende das telas novas), cadastros pelas telas (bobina, palito, saco de lixo, habituais, Estoque, permissões reais) e R1 de novo.

Revalidação local desta rodada: PRE/POS 0085 e 0086 em sequência sem nenhuma FALHA; suítes 0085/0086 e de regularização (R1–R5, terminando em ROLLBACK por padrão) 18/18. Os arquivos `_EXECUTAR` da raiz são idênticos às migrations (teste automático). Coerência estatística de preço segue só como indício (R3 tira da comparação; nunca comprova nem atribui fator).

### 26.4 Testes desta rodada

- Regras (`lib/**/__tests__`, bateria completa): 767 testes. 736 passam e 25 são ignorados por desenho.
  - 4 arquivos falham só por exigirem `--experimental-test-module-mocks`; com o parâmetro, 26 de 26 passam.
  - 2 falhas antigas, fora desta frente: a tabela de acentos dos Documentos de RH (0077) e o pacote `xlsx` ausente na pasta de trabalho, que não tem `node_modules`.
- Banco: 0085/0086 + regularização 18/18; PRE/POS 0085/0086 sem falha; desmarcar/remarcar Produção preservando a ficha.
- Build de produção sem erros.
- Telas em 1280/1366/1440 e 390 px: sem rolagem horizontal. Antes, a lista de Produtos tinha 15 px de rolagem em 1280; foi corrigida. No celular, só as abas e os dias rolam, como antes.

### 26.5 Roteiro breve

1. Pedidos › Solicitações (1280 px e celular): histórico em poucas linhas, sem palavras partidas.
2. Produtos: coluna "Participa de" sem traço ao lado de "Estoque" ou "Em produção".
3. Produtos › Estoque: botões ✓ alinhados.
4. FARINHA › Compras › Lançar compra › MOINHO A: 4 sacos a 79,14 → R$ 316,56, 100 KG, R$ 3,1656/KG.
5. Pedidos › Dashboard › clicar em OVOS: análise detalhada.

---

## 27. Bloco 3 — execução em produção e encerramento (v3.8)

Os proprietários executaram tudo no SQL Editor do Supabase, em 07/12/2026. O Claude preparou os arquivos e conferiu os resultados, sem executar nada em produção. Arquivos e resultados: `G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\` (`Rodada 1` e `Rodada 2`, cada uma com `LEIA-ME.md` e `resultados/`).

### 27.1 Conferência técnica prévia

- **Arquivos idênticos:** as migrations 0085/0086 e as PRE/POS executadas são idênticas, por md5, às homologadas.
- **Compatibilidade com o frontend publicado (`e40db85`):**
  - nenhuma função usada por Pedidos, Recebimento, Compras presenciais, Solicitações ou Sacos foi alterada;
  - a RPC de lote da 0085 é nova;
  - o frontend publicado não lê `conversao_status`: depois do R3, continua comparando como antes, sem regressão. A classificação só passa a valer na tela com a publicação. Única interação: editar no frontend antigo um lançamento manual marcado como ambíguo devolve-o a "registrado". O R1 do Bloco 4 mostra qualquer caso, e o R3 pode ser repetido.
- **Scripts R2–R5:** trocado o BEGIN…ROLLBACK pela trava `v_gravar`.
  - Motivo: o SQL Editor só mostra o resultado da última instrução, então o resumo da simulação nunca apareceria.
  - Agora a simulação aborta com o resumo e nada fica gravado; a gravação grava tudo junto.
- **R3 v1.3 (definição dos proprietários):** a dispersão de preço sozinha não classifica. O R3 só age sobre produtos listados com indício concreto de incompatibilidade na conversão.

### 27.2 Rodada 1 — migrations e levantamento

| Etapa | Resultado |
|---|---|
| PRE 0085 | OK/INFO; 0085 ainda não aplicada; 659 produtos, 48 solicitações, 129 permissões por perfil, 102 individuais |
| POS 0085 | OK; retrato idêntico ao da PRE (337 funções, 105 tabelas, 194 policies); tabela de estoque vazia; 4 permissões novas só para o admin (133) |
| PRE 0086 | OK; proteção do histórico idêntica à homologada; nenhuma compra ligada a configuração de outro produto |
| POS 0086 | OK; md5 das funções = homologadas; nenhum dado alterado; 1.157 compras, R$ 152.016,44, 442 sem fator, 54 configurações; retrato idêntico |
| R1 | 25 candidatas ao R3 (11 produtos); 3 grafias GR (BACON FRIMESA, CAFÉ UTAM, GRANULADO MELKEN) para o R2; 442 compras sem conversão em 219 produtos; bobina, palito e saco de lixo listados para as telas; código 34 só no COQUETEL; `estoque_minimo` legado = 0; caso 8 (EANs) e caso 9 (130) para as decisões abaixo |

**Decisões dos proprietários com base no R1 (07/12):**
- Mussarela Scala continua ativa com o 130 (D19; tem 2 compras);
- EAN do Passatempo trocado pela tela no Bloco 4;
- ovos mantidos (EANs ativos corretos);
- R4 e R5 não executados.

### 27.3 Rodada 2 — R3 e validação

- **Revisão das 25 candidatas:** só 9 têm indício concreto (a razão entre os preços coincide com a embalagem descrita):
  - **BDJ ALUM D10FS 650 C/TAMPA** (5 compras, R$ 789,49): unidade "PT 10 UN"; mediana ÷ menor = 10,03; maior ÷ mediana = 5,00;
  - **CREME CONFEITEIRO PRONTO - CX 6KG** (4 compras, R$ 536,43): maior ÷ menor = 6,00.
- **Simulação:** "R3 retiraria 9 compra(s)", conforme esperado.
- **Gravação:** 1.148 registradas (442 sem fator) e 9 inconsistentes (0 sem fator).
- **Identidade das 9:** o R1 posterior tem 258 linhas contra 260 antes. A diferença são exatamente as linhas das duas compras acima (9 compras, R$ 1.325,92 = valor das inconsistentes na validação). O restante é idêntico, inclusive as 442 sem conversão.

### 27.4 Validação final do banco de produção

| Verificação | Esperado | Encontrado |
|---|---|---|
| Compras no histórico / soma dos valores originais | 1.157 / R$ 152.016,44 | idênticos |
| Compras sem fator | 442 | 442 |
| Inconsistentes (R3) / valor preservado | 9 / R$ 1.325,92 | 9 / R$ 1.325,92 |
| Regularizadas com fator ou unidade alterados | 0 | 0 |
| Comprovadas (R4) | 0 | 0 |
| Auditoria: classificações / alterações de fator ou unidade | 9 / 0 | 9 / 0 |
| Produtos (nenhum criado, excluído ou inativado) | 659 | 659 (todos ativos) |
| Permissões por perfil / individuais | 133 / 102 | 133 / 102 |
| Estoque (vazio até a publicação) / configurações comerciais | 0 / 54 | 0 / 54 |
| Produção: fichas / registros; Contas a pagar: títulos / parcelas | informativo | 69 / 1.173; 106 / 117 |

**Conclusão:**
- valores, quantidades, fatores, unidades, históricos de compras e de produção, dados financeiros, permissões e estruturas existentes estão preservados;
- não há impedimento para o Bloco 4.

### 27.5 Pendências consolidadas (tratadas depois, sem bloquear o Bloco 4)

| # | Pendência | Onde / como |
|---|---|---|
| 1 | Grafias GR → G em 3 produtos | R2, depois da publicação (Bloco 4) |
| 2 | EAN do PASSATEMPO CHOCOLATE (7891000457368 → 7891000241356, mesmo cadastro) | Tela do produto (Bloco 4) |
| 3 | Bobina (base UN, CX sem quantidade), palito (CX = 2 KG), saco de lixo (PCT) | Telas (Bloco 4) |
| 4 | COXINHA DE FRANGO COM REQUEIJAO e MANTEIGA 5 KG: as compras que destoam parecem ser as não sinalizadas (caixa ou pote lançado por UN/KG) | Revisão pelas telas (Bloco 4) |
| 5 | 16 compras candidatas sem indício concreto (BR01 BANDEJA, COCO FLOCOS, COSME CASADINHO, COXINHA, MANTEIGA, MINI DONUTS, PÃO FRANCÊS, PAPEL HIG ROLÃO, TOALHA INTERFOLHA) | Continuam registradas; só com evidência (R4) |
| 6 | 442 compras sem conversão (219 produtos) | Visíveis, fora da comparação; recebem fator só com evidência |
| 7 | Quantidade por caixa da bobina; conclusões opcionais das consultas 10, 13 e 14 | Decisão dos proprietários (§21) |
| 8 | Código 130: vendas antigas descritas como Passatempo, código vigente da Scala | Documentado; considerar no BI futuro (G3-02/PRD-04) |
| 9 | R5: o preenchimento automático (EANs e 130) ficou sem objeto | Rever antes de qualquer uso futuro |

### 27.6 Checklist do Bloco 4 (proposta de execução integral)

**A. Preparação da publicação (Claude, local)**
1. Conferir que `origin/main` continua em `e40db85`; se mudou, integrar antes.
2. Remover o componente sem uso `ResumoPrecos.js` (substituído por `IndicadoresCompra`).
3. Build de produção e suítes desta frente (0085/0086, regularização, regras de Produtos/Pedidos).
4. Commit seletivo, sem `git add .`:
   - entram código, migrations 0085/0086 (já aplicadas), testes, `docs/BACKLOG.md`, `docs/produtos-estoque-compras/` e `homologacao/produtos-estoque/` (sem as imagens);
   - não entram os `_EXECUTAR`/auditorias da raiz, as capturas do BI nem arquivos de outras frentes;
   - depois, push para `main` e deploy na Vercel, com o status conferido.

**B. Validação em produção (proprietários, com o roteiro)**

5. Telas, logado, no computador e no celular:
   - Produtos: lista, cadastro, Comercial, Compras e Ficha Técnica;
   - Estoque e Classificações;
   - Pedidos: Solicitações, novo pedido, recebimento, compra presencial, Dashboard (com a análise por produto) e Planejamento;
   - Produção: Hoje, Expositores e Sacos Fechados.
6. BDJ ALUM e CREME CONFEITEIRO aparecem com compras "ambíguas", fora do menor preço; demais produtos sem mudança indevida.

**C. Permissões reais**

7. Conceder por usuário as permissões novas:
   - `estoque.visualizar` e `estoque.conferir` para quem confere;
   - `estoque.configurar` e `compras.analisar` só para quem precisa.
   Conferir que Produção vê a Ficha sem preços e que os perfis existentes continuam com os mesmos acessos.

**D. R2 (depois da publicação)**

8. Pasta `Bloco 4`: simulação do R2 (esperado: 3 produtos, GR → G) e depois a gravação. O R3 só é repetido se surgir produto com indício concreto.

**E. Ajustes pelas telas novas**

9. Fazer pelas telas:
   - bobina (base UN, apresentação CX sem fator);
   - palito (apresentação CX = 2 KG por composição);
   - saco de lixo (PCT sem fator);
   - EAN do Passatempo;
   - revisão de COXINHA e MANTEIGA 5 KG;
   - apresentações habituais dos principais fornecedores;
   - configuração do Estoque: produtos controlados, unidade, mínimo, atual e dias de compra.

**F. Conferências finais e encerramento**

10. R1 de novo (só leitura) e validação final (totais, valores e auditoria).
11. Encerramento:
    - BACKLOG: itens do ciclo 0 para "Concluídas", com data e commit;
    - PROPOSTA e REGULARIZACAO encerradas; cópias do Plano Diretor e memória do projeto atualizadas;
    - limpeza: servidor de homologação 3920, cópia temporária e worktree, se autorizada.

---

## 28. Bloco 4 — publicação e encerramento (v3.9; encerrado na v4.0)

### 28.1 Publicação

- **Base:** `origin/main` = `e40db85`, igual à versão publicada antes; nenhuma alteração concorrente.
- **Componente removido:** `ResumoPrecos.js` (sem nenhuma referência no código).
- **Build de produção:** OK.
- **Testes de regras:** 792 no total: 762 aprovados, 28 ignorados por desenho e 2 falhas antigas, fora da frente (tabela de acentos da 0077; pacote `xlsx` ausente na pasta de trabalho).
- **Testes de banco:** 0085/0086 e regularização 19/19.
- **Commit seletivo `01449a4`:** 97 arquivos (65 novos, 31 alterados, 1 removido).
  - Entraram código, migrations, testes, documentação, consultas, scripts R1–R5 e a pasta de homologação (sem imagens).
  - Ficaram fora as capturas e mockups, os `_EXECUTAR` da raiz e os arquivos de outras frentes.
- **Push:** `e40db85..01449a4` para `main`, avanço direto, sem force.
- **Deploy da Vercel:** conferido pelo manifesto publicado (buildId `TgA2Rfe4yhrhZCvPkuSP5`). As rotas novas e as antigas respondem; `/producao/produtos` redireciona.

### 28.2 Rodada pós-publicação (proprietários)

Pasta `G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\Rodada 3 - Pos-publicacao (Bloco 4)\`, com `LEIA-ME.md`:
- A. conferência operacional (roteiro completo);
- B. permissões, com as novas só no admin e nada concedido automaticamente;
- C. R2 (3 produtos GR → G), simulação e gravação;
- D. ajustes pelas telas: EAN do Passatempo, bobina, palito, saco de lixo, revisão de coxinha e manteiga, apresentações habituais e primeira configuração e conferência do Estoque;
- E. R1 e validação final.

- **R2 corrigido antes da entrega:** passou a preencher o usuário da auditoria (REGULARIZACAO v1.9).
- **Validação com usuário logado:** feita pelos proprietários. A extensão do navegador não está conectada, e o Claude não digita senhas.
- **Revisão (v4.0):** as partes A, B e D foram encerradas pela aprovação dos proprietários (13/12/2026). A parte C (R2) foi substituída pelo diagnóstico (§28.3), e a parte E pela sequência definitiva.

### 28.3 Regularizações e sequência definitiva (v4.0)

**Regularizações feitas pelos proprietários pelas telas (sem SQL):**
- **Passatempo Chocolate:** EAN 7891000241356 no mesmo cadastro (ID, histórico e vínculos preservados).
- **Palito de chocolate (branco e preto):** base KG e apresentação 1 × 2 KG, habitual.
- **Bacon Frimesa Fatiado, Café Utam 500G e Granulado Melken 400G:** unidade-base GR → G, antes do R2.

**R2 formalmente dispensado:** o diagnóstico, pelo mesmo critério do R2, encontrou 0 produtos a normalizar. As 12 compras desses produtos mantêm "GR" como unidade da época, e as comparações tratam GR e G como iguais. O script fica no repositório como referência.

**Sequência definitiva da Rodada 3** (15/12/2026; somente leitura; arquivos anteriores preservados em `substituidos - NAO EXECUTAR/`):

| Arquivo | Resultado |
|---|---|
| `01_R2_diagnostico` | 5/5 OK/INFO: 0 a normalizar; 3 produtos em G; 0 auditorias `normalizou_grafia` |
| `02_R1_candidatos` | Sem grafias. 10 produtos (17 compras) candidatos sem indício: os 9 anteriores e mais DESMOLDANTE FORMA 5L, sem classificação. Passatempo com o EAN ativo. Scala com o 130. `estoque_minimo` legado: 0 de 666 |
| `03_validacao_final` | **27/27 OK/INFO** (detalhe em REGULARIZACAO v2.0, §4) |

O crescimento legítimo (51 compras e 7 produtos desde a Rodada 2) foi separado da base auditada, que ficou idêntica: 1.157 compras, R$ 152.016,44, 442 sem fator, 0 editadas e 659 produtos.

**Achado:** a apresentação habitual do **palito preto** ficou com a unidade **KG** e a composição 1 × 2 KG; o branco está correto, em CX. Nenhuma compra é afetada hoje. A correção pela tela (unidade CX) entrou como a primeira pendência operacional.

### 28.4 Entregue e aprovado no ciclo 0

- **Produtos (PRO-01, PRO-02, PRO-03):**
  - cadastro único com Produtos e Ficha Técnica unificados;
  - lista com filtros, ordenação e paginação, "Participa de" e "Menor preço";
  - abas Dados gerais, Comercial, Compras, Estoque e Ficha Técnica;
  - classificações (seções, categorias, tipos e grupos);
  - Produção › Produtos redireciona para a lista filtrada.
- **Unidades e apresentações comerciais (D13–D15):**
  - padrão único de unidades;
  - apresentações por fornecedor com composição e fator calculado;
  - apresentação habitual pré-selecionada em pedidos e compras.
- **Histórico e inteligência de compras (PED-03):**
  - histórico completo com o preço original;
  - menor preço sobre todo o histórico comparável;
  - última compra sempre visível;
  - classificação das conversões (registrada, ambígua, comprovada);
  - indicadores em Solicitações e Pedidos;
  - recebimento com equivalente e custo por unidade-base;
  - Dashboard de compras com análise por produto e por fornecedor.
- **Estoque (EST-02):** controle opcional por produto, com mínimo, dias de compra e conferência ("não conferido" ≠ zero).
- **Planejamento de Compras (PED-04):** necessidade a partir do estoque, matriz da semana e lista do dia.
- **Mínimo de sacos fechados (SAC-01):** mínimo em sacos no Estoque. O saldo continua vindo de Sacos Fechados, que segue como controle próprio da farinha.
- **Busca por código G3 (PRD-01):** a lista de Produtos busca também pelo código G3.
- **Permissões:**
  - `estoque.visualizar`, `estoque.conferir`, `estoque.configurar` e `compras.analisar` só com o administrador;
  - concessão por usuário, sem nada automático.
- **Banco:**
  - `0085_produtos_estoque` e `0086_apresentacoes_comerciais`, aplicadas e auditadas;
  - R3 (9 compras ambíguas fora da comparação, valores intactos).

### 28.5 Pendências operacionais e melhorias futuras

**Pendências operacionais.** São tratadas aos poucos, pelas telas, durante a operação. Não impedem o encerramento:
1. **Palito preto:** unidade da apresentação habitual, de KG para CX (antes da próxima compra).
2. **Bobina térmica:** composição da caixa.
3. **Saco de lixo:**
   - apresentação e composição;
   - 30L, 40L e 60L ainda com a base "PCTE".
4. **Coxinha de frango e Manteiga 5 KG:** revisão das compras históricas com a nota. Sem classificação automática.
5. **Demais apresentações habituais**, **estoque mínimo** e **conferências.**
6. **Compras sem fator comprovado:**
   - 442 da base, mais as novas;
   - 17 candidatas sem indício;
   - só com evidência (R4).
7. **Permissões novas:** concedidas aos poucos pelos administradores.

**Decisões futuras específicas (sem ação agora):**
- **Mussarela Scala e código 130:** divergência histórica documentada (vendas antigas descritas como Passatempo).
- **R4 e R5:** não executados. O R5 precisa ser revisto antes de qualquer uso (auditoria com `v_admin`; liberação do 130 revogada).

**Melhorias futuras do sistema** (BACKLOG, fora do ciclo 0):
- ligação de vendas do G3 a produtos no BI (G3-02 / PRD-04), considerando a validade dos códigos;
- exportação PDF/Excel nas telas de Produtos;
- demais itens de PRD, EST e PED dos próximos ciclos do Plano Diretor.

### 28.6 Encerramento

- **Git:**
  - `01449a4` (ciclo 0) e `e174ccc` (correção do R2 + documentos), em `main` por avanço direto, sem force;
  - o commit documental de encerramento vem em seguida (registrado no BACKLOG).
- **Vercel Production:** buildId `DEAcpCJX6x1xgnK0dPqi0` (deploy do `e174ccc`). O commit documental não muda telas.
- **Supabase:**
  - migrations `0001` a `0086`; próxima livre `0087`;
  - nenhuma alteração estrutural no Bloco 4;
  - nenhum SQL executado pelo Claude.
- **Homologação local:** servidor desligado e cópias temporárias da frente removidas. Os materiais oficiais, auditorias, scripts e resultados ficam preservados (repositório e `G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\`).
- **Ciclo 0 encerrado em 15/12/2026.** O próximo ciclo depende de nova autorização dos proprietários.
