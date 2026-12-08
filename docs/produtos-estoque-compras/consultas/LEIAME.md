# Consultas de diagnóstico — somente leitura

Frente Produtos, Ficha Técnica, Estoque e Compras · revisão 3 (2026-12-03)

> **Rodada 1 (00–09): executada pelos proprietários em 2026-12-02/03.** Resultados consolidados na PROPOSTA v3.0 §2.4.
> **Rodada 2 (10–15): nova, a executar** — gera diretamente as listas de decisão (unidades, histórico agrupado A/B/C, linhas atípicas, vínculos G3 divergentes, ação por código, pendências pontuais).

## Como executar

1. Abra o SQL Editor do Supabase (projeto de produção).
2. Abra um arquivo, cole o conteúdo inteiro e clique em **Run**.
3. Exporte o resultado em CSV (ou copie a tabela) e envie de volta.
4. Repita na ordem abaixo.

Cada arquivo tem **uma única instrução `SELECT`**: o editor mostra o resultado inteiro e nada fica escondido. Nenhum arquivo:
- escreve dados;
- abre ou depende de transação;
- cria tabelas temporárias ou funções.

Os arquivos podem ser rodados em qualquer ordem e repetidos sem risco. A ordem sugerida só facilita a leitura.

**Comece pelo 00.** Se ele mostrar alguma linha `FALTA`, pare e envie só esse resultado: algum arquivo seguinte falharia.

## Arquivos

| # | Arquivo | Finalidade | Resultado esperado |
|---|---|---|---|
| 00 | `00_preverificacao_estrutura.sql` | Confere se todas as tabelas e colunas usadas existem no banco real e lista colunas legadas de `produtos`/`receitas` | 1 linha `OK (resumo)`, nenhuma `FALTA`; linhas `EXTRA` são informativas |
| 01 | `01_quadro_resumo.sql` | Quadro geral de contagens (produtos, produção, G3, compras, histórico por janela de 30/60/90/180 dias, fornecedores e sacos, solicitações, cruzamento de fontes) | ~85 linhas `bloco · indicador · valor` |
| 02 | `02_unidades_em_uso.sql` | Cada grafia de unidade em cada origem, com a forma normalizada | 1 linha por origem e grafia |
| 03 | `03_conversoes_e_sacos_fechados.sql` | Configurações de fornecedor (embalagem, sacos, peso, saldo de sacos) e fatores do histórico, com a classificação da conversão | 1 linha por configuração + 1 por unidade de compra sem configuração |
| 04 | `04_nomes_repetidos_cadastro.sql` | Produtos com nome igual ou parecido, com ID e uso em cada fonte | 1 linha por produto em grupo repetido |
| 05 | `05_consolidacao_fontes.sql` | Classifica códigos G3, itens de pedido, solicitações e receitas sem produto em: vinculado · inequívoca · possível · revisão manual | 1 linha por código G3 ou descrição livre |
| 06 | `06_g3_codigos_e_descricoes.sql` | Códigos G3 com várias descrições e descrições com vários códigos, por variante | 1 linha por variante |
| 07 | `07_producao_extensoes_dependencias.sql` | Cada Ficha Técnica com IDs, todos os campos e as dependências (planejamento futuro, lotes de expositor em aberto) | 1 linha por receita |
| 08 | `08_eventos_compra_por_produto.sql` | Por produto (agrupado pelo ID): linhas, pedidos, eventos, datas, intervalo mediano, frequência semanal, suficiência por janela e variação de preço | 1 linha por produto já comprado |
| 09 | `09_permissoes_efetivas.sql` | Permissões efetivas por perfil (perfil, concessões e negações individuais vigentes) e cenários da frente, **só com contagens** | Linhas `A matriz` e `B cenarios` |

## Validação local

Os 10 arquivos foram executados localmente em um PostgreSQL embutido (PGlite):
- o banco foi montado com as migrations reais 0001 a 0084 e tinha só dados fictícios;
- cada arquivo rodou dentro de uma transação somente leitura;
- foi verificado que cada um tem uma única instrução, sem nenhum comando de escrita e sem `LIMIT`;
- os resultados conferiram com o esperado para os casos difíceis: código com duas descrições, nomes iguais com e sem acento, produto repetido no mesmo pedido, lançamentos manuais, compra sem fator, sacos com pesos diferentes, venda G3 com itens ausentes, negação individual de permissão, concessão vencida e usuário inativo.

O banco de produção não foi acessado.

## Divergências encontradas entre as migrations e as consultas

- **Estruturas legadas sem migration de criação.** `receitas.tipo`/`receitas.grupo` e a tabela `cotacoes` existem no banco real, mas nenhuma migration as cria (as migrations 0033 e 0036 só as citam). Os arquivos não dependem de `cotacoes`. O arquivo 00 confirma `tipo`/`grupo`.
- **Colunas antigas da tabela `produtos`.** O banco de teste traz colunas antigas presumidas (`secao`, `categoria`, `preco_custo`, `preco_venda`, `estoque_minimo`). O arquivo 00 mostra, como `EXTRA`, quais delas existem de fato. Se `produtos.estoque_minimo` existir e tiver valores, isso precisa ser tratado no bloco 2: esses valores **não serão reaproveitados em silêncio**.
- **Relação G3.** `g3_venda_itens.numero` → `g3_vendas.numero` (chave primária). Vendas com `itens_estado = 'ausente'` são ignoradas.
- **Bloco 8 da versão anterior.** Agrupava por nome e unidade. Agora agrupa pelo ID do produto.
- **Bloco 5 da versão anterior.** A subconsulta por nome usava um agregado dentro de uma subconsulta correlacionada. Foi reescrita com CTEs e passou a cobrir todas as fontes.
- **Arquivo consolidado anterior.** `../consultas_diagnostico_SOMENTE_LEITURA.sql` foi **substituído** por estes arquivos e não deve ser executado.

## Rodada 2 — listas de decisão (10 a 15)

Mesmas regras da rodada 1: uma instrução `SELECT` por arquivo, somente leitura, sem `LIMIT`. Podem ser rodados em qualquer ordem. Para enviar, exportem cada resultado em CSV.

| # | Arquivo | Finalidade | Resultado esperado |
|---|---|---|---|
| 10 | `10_unidades_base_revisao.sql` | Produtos cuja unidade-base está fora do padrão (UN, KG, G, L, ML, M). Classes: grafia, apresentação, outra, sem unidade. Mostra o impacto em compras, fornecedores, sacos, solicitações, encomendas e ficha. | 1 linha por produto fora do padrão |
| 11 | `11_historico_grupos_conversao.sql` | Histórico de compras agrupado por produto, fornecedor, unidade comercial e configuração, com a classe sugerida OK / A1 / A2 / B1 / B2 / B3 / C. Uma confirmação resolve o grupo inteiro. | 1 linha por grupo |
| 12 | `12_historico_linhas_atipicas.sql` | Linha a linha só dos produtos com preços dispersos, separando as compras em patamar "alto" e "baixo" (caixa × pacote). Cobre mini donuts, bandeja D10FS, cosme casadinho e bandeja BR01. | Linhas dos grupos atípicos |
| 13 | `13_g3_vinculos_divergentes.sql` | Códigos G3 já vinculados cuja descrição histórica não combina com o nome do produto (caso do código 130), com o período de cada descrição. Inclui produtos com ficha técnica. | 1 linha por descrição de código divergente |
| 14 | `14_consolidacao_acoes.sql` | Ação recomendada por código G3: vínculo OK, vínculo a revisar, vincular, revisar, cadastrar? ou confirmar situação | 1 linha por código G3 vendido |
| 15 | `15_pendencias_pontuais_e_legado.sql` | `produtos.estoque_minimo` legado, as 9 linhas com unidade-base diferente, o item com unidade recebida diferente da pedida, os 8 pares repetidos no mesmo pedido, o item sem produto e os 45 produtos com código G3 sem venda importada | Formato `caso · id · produto · detalhe · valor` |

**Validação local:** os 16 arquivos (00 a 15) rodaram no PGlite, montado com as 84 migrations reais e dados fictícios, e todas as conferências passaram. Para a rodada 2, os dados fictícios incluíram:
- um código reaproveitado, como o 130;
- caixa e pacote lançados com o mesmo nome de unidade;
- compras com a mesma unidade comercial e unidade-base, e compras sem fator num grupo que tem fator;
- uma unidade com grafia diferente ("kg") e uma embalagem usada como unidade-base ("CX");
- o campo legado `estoque_minimo`.
