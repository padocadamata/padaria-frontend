# Regularização cadastral e histórica — sequência definitiva e execução (Blocos 2, 3 e 4)

- **Versão:** 2.0, de 2026-12-15 (**ciclo 0 encerrado**).
  - **2.0:** Bloco 4 e ciclo 0 encerrados.
    - **Homologação em produção** aprovada pelos proprietários.
    - **Regularizações feitas pelas telas:**
      - EAN do Passatempo trocado no mesmo cadastro;
      - palito com a apresentação 1 × 2 KG e base KG;
      - Bacon, Café Utam e Granulado Melken com a unidade-base GR → G, corrigidos à mão antes do R2.
    - **R2 formalmente dispensado:** o diagnóstico, pelo mesmo critério do R2, encontrou 0 produtos a normalizar, e não há auditoria `normalizou_grafia`. O histórico desses 3 produtos (12 compras) mantém "GR" como unidade da época, e as comparações tratam GR e G como a mesma unidade.
    - **Rodada 3 definitiva** (3 SQLs somente leitura, 15/12/2026): diagnóstico do R2, R1 e auditoria final 27/27 OK/INFO (§4).
    - Os arquivos anteriores da Rodada 3 estão preservados em `substituidos - NAO EXECUTAR/`.
  - **1.9:** ciclo 0 publicado (commit `01449a4`).
    - **Correção do R2:** a auditoria (`logs_auditoria`) exige um usuário autenticado, e o SQL Editor não tem sessão, então o R2 abortaria sem gravar nada (falha segura). Ele passou a preencher `v_admin` como o R3. Validado num banco local com o `auth.uid()` igual ao do Supabase; teste 19/19.
    - O R5 tem a mesma limitação (anotada para uma revisão futura; não é executado).
    - Rodada única pós-publicação preparada em `Bloco 3 - Banco de Dados\Rodada 3 - Pos-publicacao (Bloco 4)`: conferência operacional, permissões, R2 (3 produtos), ajustes pelas telas, R1 e validação final.
  - **1.8:** encerramento do Bloco 3 (§4).
    - Rodada 2 executada pelos proprietários: simulação do R3 = 9; gravação: 1.148 registradas e 9 inconsistentes.
    - O R1 posterior difere do anterior **só** pela saída das 9 compras (BDJ ALUM 5, R$ 789,49; CREME CONFEITEIRO 4, R$ 536,43).
    - Validação final 18/18 OK/INFO.
    - Pendências consolidadas (§5); checklist do Bloco 4 em PROPOSTA §27.6.
  - **1.7:** definições dos proprietários de 07/12/2026, antes da Rodada 2:
    - **Mussarela Scala:** continua ativa e com o código G3 130, que corresponde a ela hoje no G3; as compras ficam intactas. Fica **revogada** a liberação automática do 130 pelo R5. A divergência com as vendas históricas do 130 descritas como "BISC PASSATEMPO CHOCOLATE" fica documentada, sem associar essas vendas à Scala.
    - **Passatempo Chocolate:** autorizada a troca do EAN do cadastro existente de 7891000457368 para 7891000241356, mantendo ID, histórico e vínculos. Será feita **pela tela, depois da publicação** (checklist do Bloco 4, item 9), sem SQL.
    - **Ovos:** cadastros mantidos; os EANs ativos já estão corretos.
    - **R3 v1.3:** dispersão de preço sozinha não classifica. O R3 só marca produtos listados em `_r3_indicios` com indício concreto de incompatibilidade na conversão (a razão entre os preços coincide com a embalagem descrita no nome ou na unidade).
      - Das 25 candidatas da Rodada 1, entram 9 compras de 2 produtos (R$ 1.325,92): BDJ ALUM, razão 10,03 com "PT 10 UN" e 5,00 pacotes; CREME CONFEITEIRO, razão 6,00 com "CX 6KG".
      - As outras 16 (9 produtos) ficam pendentes, sem classificação. Em COXINHA e MANTEIGA 5 KG, as compras que destoam parecem ser as que **não** foram sinalizadas (preço de caixa ou de pote lançado por UN/KG): revisar pelas telas ou com evidência (R4).
      - Teste de regularização ajustado: 19/19 junto com o 0085/0086.
    - **R4 e R5:** não executados no Bloco 3.
  - **1.6:** conferência técnica do Bloco 3.
    - **Arquivos idênticos:** os arquivos definitivos da 0085/0086 e as PRE/POS batem por md5 com os homologados.
    - **Compatibilidade:** o frontend publicado (`e40db85`) não lê `conversao_status`. Depois do R3 ele continua comparando como hoje (janela de 3 meses, inclusive com as compras marcadas como ambíguas), sem regressão e sem alterar valores. A classificação só passa a valer na tela com a publicação (Bloco 4). Única interação: editar no frontend antigo um lançamento manual marcado como ambíguo devolve-o a "registrado"; a nova execução do R3 no Bloco 4 (já prevista) recupera essa marcação. Por isso a sequência não muda.
    - **Scripts R2–R5:** passaram a ter a trava `v_gravar` (falsa por padrão) no lugar do BEGIN…ROLLBACK.
      - Motivo: o SQL Editor do Supabase só mostra o resultado da última instrução, então a simulação terminada em ROLLBACK aparecia como "Success. No rows returned", sem o resumo para conferir.
      - Agora a simulação para com a mensagem "SIMULACAO -- nada foi gravado" e o resumo, e nada fica gravado: o editor executa o arquivo inteiro numa transação só.
      - Com `v_gravar = true`, o arquivo grava tudo junto e mostra o resumo.
      - A lógica e as guardas não mudaram; o teste de regularização foi ajustado e passa 18/18 junto com o 0085/0086.
    - **Pasta de execução:** `G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\`, com as cópias numeradas por rodada.
    - **Rodada 1 executada pelos proprietários (07/12/2026):**
      - 0085 e 0086 aplicadas; PRE e POS só com OK/INFO, retratos idênticos e quantitativos iguais (659 produtos, 1.157 compras, R$ 152.016,44, 442 sem fator, 54 configurações).
      - R1: 25 compras ambíguas (11 produtos, R$ 4.204,94) para o R3; 3 grafias (GR → G) para o R2; 442 compras sem conversão (219 produtos).
      - R5 sem nada aplicável. Ovos: não há cadastro com os EANs inativos. Passatempo: o único cadastro tem o EAN inativo e nenhum tem o ativo. Mussarela Scala: 2 compras no histórico, então a guarda aborta. Decisões devolvidas aos proprietários.
    - **Rodada 2 preparada:** R3 (simulação → gravação), novo R1, consulta de apoio Scala/Passatempo e validação final.
  - **1.5:** rodada final do Bloco 2 (PROPOSTA §26.3). Sem mudança nos scripts. PRE/POS 0085 e 0086 revalidadas em sequência, sem FALHA; R1–R5 testados de novo (terminam em ROLLBACK por padrão). Sequência confirmada: Bloco 3 = 0085 → 0086 → R1 → R3 → R4 → R5; Bloco 4 = publicação → R2 → cadastros pelas telas → R1 de novo.
  - **1.4:** as telas passam a gravar unidades no padrão único (maiúsculas; GR → G, kg → KG…), inclusive apresentações e lançamentos novos. O R2 continua necessário só para os registros **já existentes**, e nada antigo é reescrito pelas telas (PROPOSTA §25.1).
  - **1.3:** MUSSARELA SCALA descontinuada: código 130 **liberado** (R5, automático, com guarda de dependências); o 130 não passa ao Passatempo. EANs **inativos** de OVO BRANCO, OVO VERMELHO e PASSATEMPO confirmados: o R5 inativa esses cadastros sozinho. Os CSVs das consultas 10–15 deixam de ser pedidos (§5).
  - **1.2:** conversão **comprovada só com evidência objetiva** da unidade e da apresentação daquela compra (R4); a coerência de preço passa a ser apenas indício, usado para tirar compras ambíguas da comparação (R3) e para apoiar decisões (R1); unidade-base presumida em coluna própria; ordem R2 × R3 confirmada.
  - **1.1:** R3 passa a exigir coerência de preço além da unidade; classificação das conversões (`conversao_status`); anotação da unidade-base nas compras antigas (0086); sequência revisada (§4); pendências reduzidas ao que não foi decidido (§5).
  - 1.0: proposta inicial.
- **Situação final (15/12/2026):**
  - 0085 e 0086 aplicadas em produção, com PRE/POS OK.
  - R1 executado três vezes.
  - R3 gravado: 9 compras fora da comparação, valores intactos e preservados até o encerramento.
  - R2 dispensado: corrigido pelas telas.
  - R4 e R5 **não executados**: dependem de evidência ou de decisão futura.
  - Arquivos executados e resultados: `G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\` (Rodadas 1, 2 e 3, cada uma com `resultados/`).
- **Pré-requisito dos scripts:** 0085 e 0086 aplicadas (cumprido em 07/12/2026).
- **Consultas 10–15:** executadas e analisadas pelos proprietários. Não são repetidas nem transferidas: os scripts encontram os candidatos sozinhos no momento da execução e só gravam o que tem evidência ou decisão expressa.

## 1. Princípios aplicados (definições dos proprietários)

1. IDs e relacionamentos preservados: nada é fundido, excluído ou recriado.
2. Originais preservados: na primeira regularização de uma compra, `fator_original` e `unidade_comercial_original` guardam o valor anterior. Também ficam registrados motivo, autor, data e auditoria por linha.
3. Comprovado e ambíguo ficam separados. Nem a unidade igual à base nem a coerência de preço comprovam conversão: há compras com o preço da caixa inteira e outras com o preço do pacote ou da unidade. **Conversão comprovada exige evidência objetiva** da unidade e da apresentação daquela compra (nota, embalagem…), informada pelos proprietários no R4 e gravada em cada compra. Nenhum script atribui fator automaticamente.
   - Cada compra fica classificada (`conversao_status`): vazio = registrada no lançamento; **comprovada** = com evidência (R4); **inconsistente** (na tela, "ambígua") = fora de toda comparação de preço, com valores e fator preservados e a compra visível no histórico.
   - A coerência de preço (mediana do produto) é só **indício**: serve para tirar da comparação as compras que destoam (R3, reversível pelo R4 com evidência) e para apoiar as decisões (R1).
   - A unidade-base presumida das compras antigas fica em coluna própria (`unidade_base_presumida`), identificável na tela como "(presumida)".
   - A última compra e o último fornecedor aparecem sempre, mesmo sem conversão confiável. O menor preço considera todo o histórico comparável.
4. Nunca associar só por semelhança de nome. Nunca usar só a diferença de preço como prova de fator.
5. Vendas importadas do G3 nunca são alteradas. Falta de venda não é inatividade.
6. Não criar duplicidades. R5 aborta se o código ou o nome já existir.
7. `produtos.estoque_minimo` legado (os 658 valores são zero) **não** é tratado como mínimo configurado e não migra. O controle novo começa vazio, sem quantidade presumida e sem ativação automática.

## 2. Casos e tratamento

| # | Caso | Evidência | Tratamento | Script |
|---|---|---|---|---|
| 1 | Grafia da unidade-base (GR→G, kg→KG, LT→L, UND→UN…) | Mesmo significado, só a escrita muda | **Autorizado.** Normaliza `produtos.unidade_medida` existente (cadastros novos e editados já saem no padrão pelas telas). O histórico mantém a grafia da época, e a regra de preços trata grafias equivalentes como iguais (ajuste feito em `normalizarUnidade`, com teste). | R2 |
| 2 | Compras sem fator (inclusive com unidade igual à base) | Unidade igual e preço coerente são só **indício** (R1, caso 6) | Continuam "sem conversão", visíveis, fora da comparação. Recebem fator só pelo R4, com evidência objetiva. | R1 / R4 |
| 2a | **(R3 v1.3: só com indício concreto em `_r3_indicios`; executado em 07/12, 9 compras de 2 produtos)** Compras **já com fator** cujo preço-base destoa das demais do produto (ex.: caixa lançada como UN), ou de produto sem padrão | Indício: fora de [mediana ÷ 3, mediana × 3] do produto | `conversao_status = inconsistente` (tela: "ambígua"). Fator, quantidade e preço preservados; sai do menor preço e do último comparável; continua no histórico e na última compra. Volta à comparação pelo R4, com evidência. | R3 / R4 |
| 2b | Compras antigas (anteriores à 0026) sem a unidade-base anotada | As telas já assumiam a unidade atual | A 0086 grava a unidade atual em `unidade_base_presumida` (o original NULL fica intacto), com auditoria por compra, **antes** de qualquer troca de base. Na tela: "(presumida)". | 0086 |
| 3 | Bobina térmica | Compra em CX com várias UN; quantidade por caixa **a confirmar** | Unidade-base → UN no cadastro. Apresentação CX **sem fator** por fornecedor. Compras antigas em CX ficam "outra unidade"/"não comparável" até haver a quantidade. | Tela (Bloco 4) |
| 4 | Palito de chocolate | 1 CX = 2 KG | Apresentação CX = 2 KG (composição) nos fornecedores. Histórico: fator 2 **só nas compras com evidência** (R4, `comprovar`). | Tela (Bloco 4) + R4 |
| 5 | Saco de lixo | Apresentação PCT, quantidade não presumida | Apresentação PCT sem fator. Histórico sem fator continua "não comparável". | Tela (Bloco 4) |
| 6 | Código G3 34 | PÃO DE QUEIJO COQUETEL ≠ PÃO DE QUEIJO RECHEADO | **Nenhuma associação** pelo código 34. R5 tem uma guarda que bloqueia vincular 34 a "RECHEADO". | R5 (guarda) |
| 7 | Código 130 | **Revisto em 07/12 (v1.7): a Scala continua ativa com o 130, o R5 não libera nada.** Texto original: **QUEIJO MUSSARELA - SCALA:** descontinuado, inativo no G3, sem compras no aplicativo. O 130 pode ser liberado. O 130 aparece no histórico associado ao Passatempo, mas **não** é o código vigente dele. | O R5 **libera** o 130 (código → nulo) e inativa o cadastro da Scala, **sozinho**. Guarda: aborta se houver compra ou ficha técnica ligada. Auditoria com o valor anterior (reversível). O 130 **não** é atribuído ao Passatempo. Vendas importadas e BI inalterados. R1 caso 9 mostra as dependências. | R5 (automático) |
| 8 | OVO BRANCO / OVO VERMELHO / PASSATEMPO CHOCOLATE | **07/12 (v1.7): ovos já com o EAN ativo, nada a fazer; Passatempo: EAN trocado pela tela no Bloco 4; R5 não executado.** EANs **ativos**: 7897624400025, 7897624400063, 7891000241356. **Inativos**: 7897372300226, 7897372300523, 7891000457368 | O R5 inativa **sozinho** os cadastros com EAN inativo, só se existir o cadastro com o EAN ativo do mesmo item. Histórico e vínculos preservados (só `ativo = false`). Outros cadastros do item: só informativo (R1 caso 8). | R5 (automático) |
| 9 | Códigos G3 divergentes (consulta 13) | Ver §3 | Vínculo mantido até decisão | R5 (se confirmado) |
| 10 | Códigos sem vínculo (276) | Consulta 14 | Ações 3/4 confirmadas → `_vinculos`; ação 5 marcada → `_cadastros` (sem unidade, seção ou categoria) | R5 |
| 11 | `estoque_minimo` legado | Todos zero | Ignorado. R1 (caso 5) confirma que continua zero. | — |
| 12 | Grupos A2/B1/B2/B3/C (consulta 11) | Coerência de preço só **apoia** a decisão, não prova | Decisão por grupo dos proprietários | R4 |

## 3. Códigos G3 divergentes — hipótese de códigos internos antigos

A consulta 13 compara cada descrição de venda de um código já vinculado com o nome do produto. Uma divergência pode ter três causas, que a proposta trata separadamente:

| Hipótese | Sinal na consulta 13 | Tratamento proposto |
|---|---|---|
| **a) Reutilização do código no G3** | Descrições de mercadorias diferentes em **períodos disjuntos** (ex.: 130) | Manter o vínculo atual. Registrar o período. O BI futuro (G3-02/PRD-04) considera a validade do código. |
| **b) Código interno usado antes no aplicativo, sem correspondência real no G3** | Nenhuma venda com descrição coerente **em período algum**. O código só aparece com outra mercadoria. | Não trocar o código automaticamente. Proposta: os proprietários confirmam o código real do G3. Se não houver, o código é **retirado** (vira nulo) por uma linha específica do R5, a ser incluída só após a confirmação. O histórico de vendas não muda. |
| **c) Grafia ou abreviação diferente** | Similaridade parcial (0,34–0,6), mesma mercadoria | Nada a fazer (vínculo OK) |

A distinção entre (a) e (b) depende do período por descrição (consulta 13, já analisada pelos proprietários). Sem decisão expressa, nenhum código é alterado. O 130 é o caso (a): continua na Scala, e as vendas antigas descritas como Passatempo não são associadas a ela (D19).

## 4. Sequência definitiva e execução (Blocos 3 e 4)

Só o R2 e os ajustes de cadastro dependem das telas novas. O restante foi concluído no Bloco 3, compatível com o frontend publicado.

**Bloco 3 — executado pelos proprietários (07/12/2026), encerrado:**

| # | Etapa | Resultado |
|---|---|---|
| 1 | PRE 0085 → `0085_produtos_estoque` → POS 0085 | OK. Retrato idêntico; 659 produtos, 48 solicitações, 102 permissões individuais; 133 permissões por perfil (129 + 4 novas, só para o admin) |
| 2 | PRE 0086 → `0086_apresentacoes_comerciais` → POS 0086 | OK. Proteção do histórico idêntica à homologada; nenhum dado alterado; 1.157 compras, R$ 152.016,44, 442 sem fator, 54 configurações; 0 bases presumidas |
| 3 | R1 (Rodada 1) | 25 candidatas ao R3 (11 produtos); 3 grafias GR para o R2; 442 compras sem conversão (219 produtos); `estoque_minimo` legado = 0 |
| 4 | R3 v1.3: simulação → gravação | 9 compras com indício concreto (BDJ ALUM: razão 10,03 com "PT 10 UN" e 5,00 pacotes; CREME CONFEITEIRO: razão 6,00 com "CX 6KG"), no valor de R$ 1.325,92. Classificação: 1.148 registradas e 9 inconsistentes. Nenhum fator, unidade, quantidade ou valor alterado |
| 5 | R1 (Rodada 2) | Igual ao da Rodada 1, menos as linhas das 9 compras |
| 6 | Validação final | 18/18 OK/INFO: totais e valores do histórico iguais; 0 alterações de fator ou unidade; 9 registros de auditoria; produtos, permissões e configurações inalterados; estoque vazio até a publicação |
| — | R4 | Não executado (nenhum grupo com evidência objetiva) |
| — | R5 | Não executado. Sem nada aplicável: ovos corretos; Passatempo pela tela; Scala mantém o 130. Rever o preenchimento automático antes de qualquer uso futuro |

Mecanismo usado: trava `v_gravar` (simulação aborta com o resumo; o SQL Editor executa o arquivo inteiro numa transação só).

**Bloco 4 — executado (08 a 15/12/2026), encerrado:**

| # | Etapa | Resultado |
|---|---|---|
| 7 | Commit, push e deploy | `01449a4` (ciclo 0) e `e174ccc` (correção do R2 + documentos) em `main`, publicados na Vercel (Production) |
| 8 | R2 | **Dispensado.** Os 3 produtos (BACON FRIMESA FATIADO, CAFÉ UTAM TRADICIONAL 500G, GRANULADO GRANULE M AMARGO MELKEN 400G) foram corrigidos para G pelas telas. Diagnóstico com o mesmo critério do R2: 0 produtos restantes. Histórico preservado: 12 compras, R$ 1.105,08, unidade da época "GR" |
| 9 | Telas | Passatempo: EAN 7891000241356 no **mesmo** cadastro (ID `61656596…`, 2 compras preservadas; nenhum duplicado; EAN antigo em nenhum cadastro). Palito branco e preto: base KG, apresentação 1 × 2 KG habitual; compras antigas como estão. Estoque: 1 produto com controle e conferido. 56 apresentações (2 com composição, 2 habituais) |
| 10 | R1 (Rodada 3) | Sem linhas de grafia. 10 produtos (17 compras) candidatos sem indício: os 9 da Rodada 2 e mais DESMOLDANTE FORMA 5L (compra de 05/08, que passou a destoar com as compras novas). Sem classificação: ficam pendentes. Sem conversão: 227 linhas por produto e unidade (eram 222), pelo crescimento normal |
| 11 | Auditoria final | **27/27 OK/INFO.** Base auditada da Rodada 2 idêntica: 1.157 compras, R$ 152.016,44, 442 sem fator, 0 editadas, 659 produtos. R3: 9 compras, R$ 1.325,92. 0 fatores alterados; 0 comprovadas; R2 sem auditoria. Scala ativa com o 130, único cadastro. Permissões: as 4 novas só com `proprietario_admin`; 133 por perfil; 0 concessões individuais das novas; 102 individuais. Crescimento legítimo: 51 compras novas (R$ 8.069,11: 34 de recebimento de pedido e 17 presenciais) e 7 produtos novos |

**Achado na Rodada 3, para corrigir pela tela:** no PALITO CHOCOLATE PRETO, a apresentação habitual ficou com a unidade comercial **KG** e a composição 1 × 2 KG (no branco está correta, em **CX**). Nenhuma compra antiga é afetada. Mas numa compra nova nessa apresentação, "1 KG" seria convertido em 2 KG. A correção é trocar, na aba Comercial, a unidade da apresentação para **CX**, antes da próxima compra do palito preto.

Texto original do planejamento do Bloco 4, mantido como referência:
7. Commit, push e deploy.
8. `R2_normalizar_grafias_EXECUTAR.sql`. **Depende da publicação:** a tela publicada hoje compara unidades pelo texto e acusaria "troca de unidade" (GR × G) nas compras antigas; a nova trata grafias equivalentes como iguais.
   - **R3 antes do R2 é seguro:** o R3 trata as grafias equivalentes por conta própria, então não depende do R2. Testado: R3 → R2 → R3 não gera nenhuma marcação nova.
   - **Nova execução do R3:** recomendada (não obrigatória) depois do R2, das trocas de unidade-base nas telas (item 9) e periodicamente após novas compras. É idempotente: só avalia compras ainda não classificadas.
9. Nas telas novas (checklist completo em PROPOSTA §27.6): bobina (base UN, CX sem quantidade), palito (CX = 2 KG), saco de lixo (PCT), **EAN do PASSATEMPO CHOCOLATE (7891000457368 → 7891000241356, mesmo cadastro)**, revisão das compras de COXINHA e MANTEIGA 5 KG, apresentações habituais, configuração do Estoque e permissões dos usuários reais.
10. Rodar de novo o R1 para medir o que continua não comparável. Isso é esperado e aparece na tela.

## 5. Decisões efetivamente pendentes

Já decidido (não pedir de novo): código 34 (COQUETEL ≠ RECHEADO); MUSSARELA SCALA ativa com o 130 (revisto em 07/12); EAN do Passatempo trocado pela tela; EANs ativos e inativos de OVO BRANCO, OVO VERMELHO e PASSATEMPO CHOCOLATE; palito 1 CX = 2 KG; bobina em CX com várias UN; saco de lixo em PCT; GR → G; menor preço sobre todo o histórico comparável; `estoque_minimo` legado não migra.

Ficam abertos como **pendências operacionais** (definição dos proprietários de 13/12/2026). São tratados aos poucos, conforme novas compras e informações, e não impediram o encerramento do ciclo 0. Sem decisão, nada muda: o histórico continua visível, fora da comparação. Não há classificações automáticas nem exclusões baseadas só em suspeita estatística. R4 e R5 não rodam automaticamente.

0. **Palito preto:** trocar a unidade da apresentação habitual de KG para CX (achado da Rodada 3, §4).
1. **Bobina:** quantas UN por caixa, quando souberem.
1a. **Saco de lixo:** apresentação e composição. Três cadastros (30L, 40L e 60L) ainda usam "PCTE" como unidade-base; o 100L usa PCT.
1b. **Apresentações habituais** dos demais fornecedores, **estoque mínimo** e **conferências**: configuração gradual pelas telas.
1c. **Permissões novas:** só o administrador as tem. Os administradores concedem por usuário, conforme a necessidade.
2. **Palito e outros grupos de compras antigas:** só voltam à comparação com evidência objetiva da compra (R4). Se não houver, ficam como estão.
3. **Conclusões das consultas 10, 13 e 14** (bases em embalagem, códigos divergentes, códigos sem vínculo): opcionais. Basta a conclusão em texto (produto e decisão); a aplicação vai pelas telas ou por um R5 revisto.
4. **17 compras candidatas sem indício concreto** (10 produtos, R1 caso 2; eram 16 em 9, mais DESMOLDANTE FORMA 5L): continuam registradas e comparáveis. Só mudam com evidência (R4) ou correção pelas telas.
5. **COXINHA DE FRANGO COM REQUEIJAO e MANTEIGA 5 KG:** as compras que destoam parecem ser as **não** sinalizadas (preço de caixa ou de pote lançado por UN/KG). Os proprietários decidiram manter o tratamento atual e revisar com a nota, durante a operação.
5a. **Compras sem fator comprovado:** 442 da base, mais 17 novas. Ganham fator só com evidência (R4, por grupo).
5b. **R5:** revisar antes de qualquer uso futuro. Tem a mesma limitação de auditoria que o R2 tinha (precisa de `v_admin`), e a liberação automática do 130 foi revogada.
6. **Código 130:** divergência documentada (vendas antigas descritas como Passatempo). Nenhuma ação: considerar no BI futuro (G3-02 / PRD-04).
