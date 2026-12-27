# Padoca da Mata — Backlog oficial e Plano Diretor de Desenvolvimento

> Documento versionado no repositório (desde o commit `01449a4`). Fonte única de
> pendências, evoluções e decisões de escopo. Atualizar este arquivo em vez de
> criar listas paralelas; cada item tem identificador permanente (nunca
> reutilizado, mesmo se o item for descartado ou concluído).

## 1. Identificação

| Campo | Valor |
|---|---|
| Sistema | Padoca da Mata — gestão interna (Next.js 14 + Supabase, publicado na Vercel) |
| Produção | `main` com a **manutenção 0089 publicada em `ce4328d`** (26/12/2026; Vercel Production buildId `HiMQynLjH0ZGfFoyMOFhx`), sobre a manutenção corretiva 0088 (`fdf14c0`, 23/12/2026), o ciclo 1 (`d7961a2`) e o ciclo 0 (`01449a4`, `e174ccc`). Domínio: padaria-frontend-mauve.vercel.app |
| Banco | migrations `0001`–`0089` aplicadas (`0089`, manutenção do ciclo 1, em 26/12/2026 pelos proprietários: PRE sem FALHA, linha 6 com 17 turnos legados (OPE-02), POS 5/5 OK ou INFO sem FALHA, linhas 3 e 4 idênticas à PRE, inclusive quantitativos e MD5; **não executar de novo**; `0088`, manutenção corretiva do ciclo 1, em 23/12/2026 pelos proprietários: PRE sem FALHA, auditoria complementar sem ocorrências, POS 5/5 OK ou INFO, linhas 3 e 4 idênticas; `0087` do ciclo 1 em 16/12/2026). **Próxima migration livre: `0090`** (nenhum trabalho em andamento, inclusive o ciclo 2, reservou outro número) |
| Versão deste documento | **2.8** — **manutenção 0089 concluída** (26/12/2026): `0089` aplicada pelos proprietários (PRE sem FALHA; POS 5/5 OK ou INFO; linhas 3 e 4 idênticas), homologação final 40/40 sobre a versão publicada e publicação em `ce4328d`; regularização das baguetes e dos 17 legados pela tela Hoje, pelos proprietários (OPE-02); INF-06 segue no ciclo 2 · 2.7 — 0089: PRE executada e legado analisado (26/12/2026): a PRE real não teve FALHA; a linha 6 mostrou 17 turnos já fechados com entrada aberta (11/12 a 15/12), que não impedem a 0089 e serão conferidos pela tela (OPE-02); trava ajustada para não barrar a correção desses turnos; falhas antigas das suítes 0085/0086 registradas para o ciclo 2 (INF-06) · 2.6 — **manutenção 0089 do ciclo 1 preparada** (26/12/2026): sobras e encerramento por entrada do expositor no ⋯ Detalhes (cartões por produção, computador e celular) e na tela Expositores; data real da retirada opcional, só na auditoria; trava de integridade (turno não fecha com entrada aberta); homologada localmente, aguardando o Bloco 3 e a publicação · 2.5 — **manutenção corretiva do ciclo 1 (0088) concluída** (23/12/2026): "Expor o que já foi produzido" com origem e data de entrada, permissões coerentes, fim do sucesso sem gravação, mensagem de sessão vencida; `0088` aplicada e publicada em `fdf14c0`; nova diretriz permanente 2.3 (testes de RLS com usuário autenticado); o ciclo 1 não foi reaberto · 2.4 — **ciclo 1 ENCERRADO** (16/12/2026): Bloco 3 aprovado (0087 aplicada), Bloco 4 publicado em `d7961a2`; PRD-05 e PRO-05 movidos para G; 37 itens ativos · 2.3 — **ciclo 1: revisão final do Bloco 2**: nova regra permanente (seção 2.2: encerramento só pelas sobras confirmadas), fechamento automático removido, nova fornada no mesmo turno depois de encerramento sem "Corrigir", `0087` definitiva e roteiro das funcionárias preparado · 2.2 — **ciclo 1: Bloco 1 aprovado** (6 decisões de negócio) e **Bloco 2 concluído** (desenvolvimento, testes e homologação local de PRD-05 e PRO-05; ajuste das novas produções em turnos encerrados; migration `0087` preparada, não aplicada); nova sugestão PRO-06 · **2.1** — **ciclo 1 (Otimizações Operacionais de Produção, Expositores e Produtos) em Bloco 1**: PRD-05 e PRO-05 incluídos, ciclos seguintes renumerados (2 Segurança/infraestrutura/cadastros, 3 Sacos, 4 Relatórios, 5 Folha), correção do palito preto registrada e retirada de OPE-01 · **2.0** — **ciclo 0 encerrado** (15/12/2026): Bloco 4 concluído, itens do ciclo 0 movidos para G, pendências operacionais em OPE-01, R4/R5 em PRO-04 e revisão integral · 1.9 — ciclo 0 publicado (`01449a4`); Bloco 4 em andamento (conferência operacional, R2 e ajustes pelas telas) · 1.8 — ciclo 0: **Bloco 3 encerrado** (0085/0086 aplicadas, R3 com 9 compras, validação final 18/18; PROPOSTA §27); aguarda autorização do Bloco 4 · 1.7 — rodada final de homologação (PROPOSTA §26) · 1.6 — ajustes consolidados da 1ª rodada de homologação (PROPOSTA §25) · 1.5 — ciclo 0 em homologação operacional (Scala: 130 liberado; EANs inativos de OVO/PASSATEMPO no R5; consultas 10–15 sem transferência de arquivos) · 1.4 — conclusão do Bloco 2 (conversão comprovada só com evidência; roteiro de homologação operacional) · 1.3 — validação final do Bloco 2 · 1.2 — ciclo 0 (Produtos, Ficha Técnica, Estoque, Unidades e Compras) **desenvolvido e homologado localmente (Bloco 2)**; aguarda Bloco 3 (migrations manuais, scripts de dados e publicação) |
| Atualizado em | 26/12/2026 (v2.8, v2.7 e v2.6) · 23/12/2026 (v2.5) · 16/12/2026 (v2.4) · 15/12/2026 (v2.3, v2.2, v2.1 e v2.0) · 08/12/2026 (v1.9) · 07/12/2026 (v1.8) · 06/12/2026 (v1.7 e v1.6) · 05/12/2026 (v1.5) · 04/12/2026 (v1.4 e v1.3) · 03/12/2026 (v1.2 e v1.1) · 25/11/2026 (v1.0) |
| Base do levantamento | memória do projeto (40 registros), código-fonte, 84 migrations, 148 commits, documentação em `docs/` e `homologacao/`, relatórios de homologação |

## 2. Diretriz permanente: simplicidade, desempenho e eficiência

O objetivo não é o sistema mais completo possível, e sim o mais eficiente e
adequado à realidade da Padoca: leve, rápido, intuitivo, confiável e fácil de
manter.

Toda proposta considera: necessidade operacional real; benefício efetivo para a
gestão; impacto em carregamento e uso (computador e celular); consumo adicional
de Supabase e Vercel; complexidade de implementação e manutenção;
reaproveitamento do que já existe; existência de solução mais simples; relação
esforço × benefício.

Evitar: tabelas, funções, RPCs, índices e migrations desnecessárias; bibliotecas
quando o existente basta; abstrações excessivas; consultas redundantes;
processamento desnecessário; automações/serviços sem necessidade comprovada;
excesso de botões, filtros, campos, telas e configurações; otimização prematura;
refatorar o que é estável por preferência técnica; repetir testes e homologações
sem necessidade.

Não significa reduzir segurança, integridade dos dados, confiabilidade das
informações nem os testes efetivamente necessários. Prioridade alta nunca é
atribuída só por "boa prática".

### 2.1 Diretriz permanente: metodologia de trabalho em 4 blocos (2026-12-02)

Cada frente é conduzida em quatro grandes blocos, sem microcomandos nem autorização individual por funcionalidade:

1. **Diagnóstico, planejamento técnico e proposta visual.**
2. **Desenvolvimento integral e homologação local.** Após a aprovação do bloco 1, há autorização abrangente para desenvolver, testar, corrigir e homologar localmente todo o escopo aprovado, com autonomia técnica.
3. **Aplicação manual das migrations e validação do banco de produção.** As migrations são aplicadas pela Padoca, com consultas PRE/POS de leitura.
4. **Publicação e encerramento.** Commit, push e deploy acontecem com a autorização do bloco.

### 2.2 Regra permanente: exposições e vendas estimadas (2026-12-15)

**Nenhuma exposição poderá ser encerrada nem gerar vendas estimadas definitivas sem o lançamento explícito e a confirmação das sobras.**

- Nada encerra uma exposição por conta própria: nem mudança de data ou de turno, nem abertura ou atualização de tela, nem feriados ou recessos, nem prazo vencido, nem nova produção sem sobras.
- Campo de sobras vazio = não informado. Zero sobras é uma informação registrada e confirmada.
- Atraso pode ser **sinalizado**, mas não encerrado.
- Qualquer consolidação interna dos turnos decorre só de sobras confirmadas, nunca da passagem do tempo.
- Vendas estimadas por diferença nunca se confundem com as vendas efetivas importadas do G3.

Origem: revisão final do Bloco 2 do ciclo 1 (seção 17; PROPOSTA do ciclo 1, §24).

### 2.3 Diretriz permanente: testes de permissão e RLS com usuário autenticado (2026-12-22)

**Testes de permissão e de RLS são feitos com usuários autenticados e permissões efetivas, não só como superusuário.**

- Nos testes de banco (PGlite), as operações rodam com `set role authenticated` (ou `anon`) e o `auth.uid()` do usuário de teste. Como superusuário, a RLS não vale, e os defeitos de permissão não aparecem.
- As exceções individuais (`usuario_permissoes`) são testadas uma a uma, além dos perfis padrão.
- Toda operação de gravação **grava ou falha com erro claro**. **Sucesso sem gravação** (RLS escondendo a linha sem erro) é defeito.
- Quando o frontend grava direto numa tabela, ele confere a linha devolvida.

Origem: manutenção corretiva do ciclo 1, migration `0088` (caso PÃO BAGUETE, `docs/operacoes-producao-produtos/manutencao-0088/LEIA-ME.md`). Modelo: `supabase/tests/0088_expor_producao_existente.test.mjs`.

## 3. Módulos existentes

| Área | Telas / recursos | Situação |
|---|---|---|
| Dashboard | saudação, Favoritos, Acesso rápido (inclui BI p/ admin), widgets personalizáveis P/M/G (0075) | estável |
| Fornecedores | cadastro, documento (CPF/CNPJ), ativo/inativo | estável |
| Produtos (ciclo 0) | cadastro único com abas Dados gerais, Comercial (apresentações com composição e habitual), Compras (histórico inteiro, classificação das conversões), Estoque e Ficha Técnica; classificações (seção, categoria, tipo e grupo); busca por nome, código G3 e EAN; "Participa de" e menor preço; Estoque (mínimo, dias de compra, conferência); interesse de cliente e encomendável | estável (publicado em 01449a4); edição em lote na tabela principal publicada (PRO-05, ciclo 1, `d7961a2`) |
| Produção | Hoje (Produto × Turno), Histórico, Planejamento (com sugestão), Produtos de Produção (agora Produtos › Ficha Técnica, com redirecionamento), Expositores, Sacos Fechados (entrada, abertura, ajuste, saldo inicial, integração com recebimento) | estável; central operacional na tela Hoje (Produção + Expositores) publicada (PRD-05, ciclo 1, `d7961a2`); manutenção corretiva 0088 (`fdf14c0`): expor o já produzido com origem e data de entrada; Expositores como consulta e correções |
| Pedidos | Resumo, Pedidos por modalidade, compras presenciais, recebimento detalhado/reabertura (equivalente e custo por unidade-base), Solicitações (lote, histórico de compras), mensagem ao fornecedor, Dashboard de compras e Planejamento de Compras (ciclo 0, só para admin por padrão) | estável |
| Clientes | cadastro e interesses; Encomendas integradas à Agenda/Dashboard | estável |
| Agenda | calendário, tarefas/conclusão, aniversários e encomendas projetados | estável |
| Folha de Pagamento | Funcionários (cadastro, dependentes, benefícios, PIX, vínculo PJ), Escala (padrão, semanal, mensal, cobertura, PDF/Excel), Cartão-Ponto (apuração, atestados, PDF/Excel), Pagamentos (por hora/mensal, lançamentos, regularização histórica), Tarefas (calendário, impressão), Comunicação (documentos de RH, modelos, PDF/Word) | estável |
| Financeiro | Contas a Pagar (parcelas, baixas, categorias) | estável |
| Notificações | sino, painel, histórico (solicitações de compra) | estável |
| Administração | Usuários (criação, perfis, matriz de permissões individuais), Central de Importações G3, BI Gerencial (com exportação geral) | estável |
| Transversal | Design System, filtros persistidos por sessão, ordenação padronizada, exportação própria PDF/Excel (`lib/exportacao`), homologação local isolada (`homologacao/`) | estável |

## 4. Legenda dos campos

- **Categoria:** A correção necessária · B pendência aprovada · C melhoria técnica recomendada · D evolução futura já discutida · E nova sugestão (não aprovada) · F adiada/excluída · G concluída.
- **Necessidade:** Indispensável · Recomendável · Opcional · Dispensável.
- **Prioridade:** P1 alta (segurança/integridade/risco operacional) · P2 média · P3 baixa · P4 evolução futura.
- **Complexidade:** Baixa (horas, sem banco) · Média (1 ciclo curto, pode ter migration simples) · Alta (vários dias, banco + telas).
- Estimativas proporcionais ao conhecimento atual; "a investigar" quando não é possível concluir sem análise adicional.

**Nenhum item P1 foi identificado.** Não há exposição de dados comprovada: toda
página tem guarda própria e os dados são protegidos pelo RLS do banco, que exige
usuário ativo.

---

## 5. A — Correções necessárias

### CAD-01 — CNPJ alfanumérico recusado nos cadastros
- **Módulo:** Fornecedores; Funcionários (vínculo PJ) · **Categoria:** A · **Status:** identificado no código, sem ocorrência registrada · **Prioridade:** P2 · **Necessidade:** Recomendável (vira Indispensável no primeiro fornecedor/PJ com CNPJ novo)
- **Descrição:** a Receita Federal passou a emitir CNPJ alfanumérico (12 posições alfanuméricas + 2 dígitos verificadores) para novas inscrições a partir de jul/2026. Os cadastros removem tudo que não é dígito: um CNPJ alfanumérico é recusado (menos de 14 dígitos) ou, onde não há validação de tamanho, pode ser gravado sem as letras.
- **Origem / evidência:** auditoria. `components/fornecedores/FornecedorForm.js` (`apenasDigitos` + exige 14 dígitos); `lib/funcionarios/normalizacao.js` (`normalizarCnpj` remove não dígitos; `cnpjValido` numérico). Banco sem CHECK de formato em `fornecedores.documento` e no CNPJ de funcionários. O CNPJ da empresa em Documentos (`0077`, CHECK numérico) é o da própria Padoca: não precisa mudar.
- **Benefício:** cadastrar fornecedores e prestadores novos sem bloqueio nem dado errado. · **Desempenho:** nenhum impacto. · **Complexidade:** Baixa.
- **Dependências:** nenhuma. · **Migration:** não. · **Bibliotecas/serviços:** não.
- **Reaproveitamento:** mesmos formulários e funções de normalização; manter compatibilidade com os CNPJs numéricos já gravados.
- **Alternativa mais simples:** aceitar e guardar o texto normalizado (maiúsculas, sem máscara) com validação do DV alfanumérico só no frontend.
- **Recomendação:** implementar (ciclo 2). · **Conclusão:** cadastro aceita CNPJ numérico e alfanumérico válidos, recusa inválidos, exibe formatado; testes com exemplos oficiais.

### ESC-01 — Escala Semanal estoura 7 px a 1024 px de largura
- **Módulo:** Escalas · **Categoria:** A · **Status:** conhecido desde out/2026 (UX Rodada 2) · **Prioridade:** P3 · **Necessidade:** Opcional
- **Descrição:** a barra de filtros e ações da visão Semanal não quebra a 1024 px e gera 7 px de rolagem horizontal; a tentativa anterior de correção alterava o layout a 1366 px e foi revertida.
- **Origem / evidência:** memória "UX Rodada 2" (pendência conhecida, pré-existente).
- **Benefício:** acabamento em telas de 1024 px. · **Desempenho:** nenhum. · **Complexidade:** Baixa.
- **Dependências:** nenhuma. · **Migration:** não. · **Bibliotecas:** não.
- **Reaproveitamento:** CSS da própria tela. · **Alternativa:** aceitar como está (impacto mínimo).
- **Recomendação:** adiar; corrigir só junto de outro ajuste na Escala. · **Conclusão:** sem rolagem horizontal a 1024 px e layout idêntico em 1280/1366/1440.

## 6. B — Pendências anteriormente aprovadas (não concluídas)

> São conferências operacionais com a usuária, sem desenvolvimento. Ficam
> registradas para não serem esquecidas.

### VAL-01 — Conferência logada do Cartão-Ponto em produção
- **Módulo:** Controle de ponto · **Categoria:** B · **Status:** publicado em 6c7ec2a (04/11); smoke logado e contagem inicial das tabelas `folha_ponto_*` ficaram com a usuária · **Prioridade:** P3 · **Necessidade:** Recomendável
- **Descrição:** confirmar em produção abertura de cartão, lançamentos, atestado, conferir/fechar e PDF/Excel.
- **Origem / evidência:** memória cartao_ponto_0078. · **Benefício:** encerrar formalmente o módulo. · **Desempenho/Complexidade:** — / Baixa (só conferência).
- **Dependências / migration / serviços:** nenhuma. · **Recomendação:** fazer quando o cartão for usado de verdade. · **Conclusão:** usuária confirma o fluxo; registrar aqui.

### VAL-02 — Atualização automática da pendência nas Notificações
- **Módulo:** Central de Notificações · **Categoria:** B · **Status:** aprovado em produção, exceto este ponto ("validação pendente, não é defeito confirmado") · **Prioridade:** P3 · **Necessidade:** Recomendável
- **Descrição:** ao concluir ou excluir uma solicitação de compra, a notificação deve passar a "resolvida/descartada".
- **Origem / evidência:** memória central_notificacoes_0080. · **Complexidade:** Baixa (teste manual). · **Migration/serviços:** não.
- **Recomendação:** conferir no próximo uso real. · **Conclusão:** pendência muda de estado sozinha; se não mudar, abrir item A.

### VAL-03 — Escala para usuária só com `escala.visualizar` (celular)
- **Módulo:** Escalas · **Categoria:** B · **Status:** correção publicada (a0846e5); falta o teste da funcionária no celular (fechar/reabrir o app) · **Prioridade:** P3 · **Necessidade:** Opcional
- **Origem / evidência:** memória escala_permissao_0079. · **Complexidade:** Baixa. · **Recomendação:** conferir quando oportuno. · **Conclusão:** funcionária vê a escala no celular após reabrir o app.

### OPE-02 — Conferência das entradas legadas do expositor (PRE 0089, linha 6)
- **Módulo:** Produção / Expositores · **Categoria:** B · **Status:** aberto: 0089 aplicada e publicada em 26/12/2026 (`ce4328d`); falta a conferência dos 17 pelos proprietários, pela tela Hoje · **Prioridade:** P3 · **Necessidade:** Recomendável
- **Descrição:** a PRE real da 0089 (26/12/2026) encontrou **17 turnos já fechados com entrada ainda aberta no expositor**, todos de 11/12 a 15/12, anteriores à publicação do ciclo 1. Os turnos estão corretos e encerrados; só as entradas ficaram abertas. Cada entrada é conferida e lançada pela tela, por quem sabe o que aconteceu com ela. Nada é corrigido por SQL nem automaticamente.
- **Como:** Produção → Hoje → ⋯ Detalhes do produto. O cartão do turno aparece como "Encerrado · entrada aberta". Em **Lançar sobras**, informe as sobras da entrada e, se for conhecida, a data real da retirada. Também é possível pela tela Expositores. Passo a passo e cuidados no LEIA-ME da 0089, seção "Regularização dos turnos legados".
- **Efeito comprovado em teste:** só a entrada encerra. Produzido, vendidas, sobras, classificação e situação do turno não mudam, e Histórico, Planejamento e BI também não. Nenhuma produção é criada.
- **Cuidados:**
  - lançar antes das próximas sobras do mesmo produto na lista (PEPS), senão as entradas legadas são encerradas com o resto, normalmente 0;
  - não reabrir o turno antes de lançar a entrada;
  - se as sobras da entrada divergirem das do turno, o sistema não ajusta nada sozinho. Se o turno precisar mudar, use **Corrigir produção**, que continua disponível.
- **Origem / evidência:** PRE 0089, linha 6 (26/12/2026); testes E11–E13 da 0089 e cenário D12 da homologação. · **Desempenho/Complexidade:** — / Baixa (só operação). **Migration:** não.
- **Conclusão:** linha 6 da PRE, rodada de novo como consulta, mostra `0`.

### OPE-01 — Regularizações cadastrais e comerciais remanescentes do ciclo 0
- **Módulo:** Produtos / Estoque / Compras · **Categoria:** B · **Status:** aberto, tratamento gradual durante a operação (definição dos proprietários, 13/12/2026) · **Prioridade:** P3 · **Necessidade:** Recomendável
- **Descrição:** configurações e revisões feitas pelas telas, sem SQL e sem regularização em massa:
  - **bobina térmica:** composição da caixa, quando conhecida;
  - **saco de lixo:** apresentação e composição. 30L, 40L e 60L ainda têm a base "PCTE";
  - **coxinha de frango e manteiga 5 KG:** revisão das compras históricas com a nota, sem classificação automática;
  - **demais itens:** apresentações habituais dos fornecedores, estoque mínimo e conferências;
  - **permissões novas:** concessão por usuário, pelos administradores;
  - **compras sem fator comprovado:** 442 da base e as novas, mais 17 candidatas sem indício (R1 caso 2). Só mudam com evidência (PRO-04).
- **Resolvido (v2.1):** a apresentação habitual do **PALITO CHOCOLATE PRETO** foi corrigida pelos proprietários em 15/12/2026, pela tela: unidade comercial **CX**, composição mantida em 1 × 2 KG e unidade-base KG. Não reabre auditorias nem regularizações do ciclo 0.
- **Origem / evidência:** PROPOSTA §28.5, REGULARIZACAO v2.0 §5 e auditoria final da Rodada 3 (27/27 OK/INFO).
- **Desempenho / Complexidade:** — / Baixa (só operação). **Migration:** não.
- **Recomendação:** conduzir no dia a dia, sem rodada de homologação. **Conclusão:** cada item configurado ou decidido; registrar aqui.

## 7. C — Melhorias técnicas recomendadas

### SEG-01 — Barreira de login no servidor para 5 grupos de rotas
- **Módulo:** Segurança · **Categoria:** C · **Status:** identificado (e citado por vocês) · **Prioridade:** P2 · **Necessidade:** Recomendável
- **Descrição:** `middleware.js` só barra visitante sem login em `/dashboard`, `/fornecedores`, `/producao`, `/perfil`, `/admin`, `/financeiro`, `/notificacoes`, `/importacoes` e `/bi`. Ficaram fora `/agenda`, `/catalogo`, `/clientes`, `/funcionarios` e `/pedidos`, que hoje entregam a "casca" da página e só então a guarda da página (RequireAuth + permissão) e o RLS bloqueiam. Não há vazamento de dados comprovado.
- **Origem / evidência:** auditoria + publicação de e40db85 (`/funcionarios` → 200 sem login). As 44 páginas têm guarda própria (conferido).
- **Benefício:** defesa em profundidade e comportamento uniforme (visitante vai direto ao login). · **Desempenho:** nenhum (o middleware já roda nessas rotas). · **Complexidade:** Baixa.
- **Dependências:** nenhuma. · **Migration:** não. · **Bibliotecas:** não.
- **Reaproveitamento:** acrescentar as 5 rotas à lista existente. · **Alternativa:** manter como está (seguro pelo RLS).
- **Recomendação:** implementar (ciclo 2). · **Conclusão:** as 5 rotas redirecionam visitante para o login (307), sem mudança para usuários logados.

### INF-01 — Variáveis de produção no ambiente Preview da Vercel
- **Módulo:** Infraestrutura · **Categoria:** C · **Status:** a conferir (configuração, sem código) · **Prioridade:** P2 · **Necessidade:** Recomendável
- **Descrição:** o repositório é público e as variáveis do Supabase estavam habilitadas também em Preview; enviar qualquer branch ao GitHub geraria um preview com acesso ao banco real. Hoje isso é evitado por disciplina (só `main` é enviado).
- **Origem / evidência:** memória cartao_ponto_0078 e central_notificacoes_0080 (decisão de ajustar a Vercel antes de enviar branches; não há registro de que foi feito).
- **Benefício:** elimina o risco de um preview acidental com dados reais. · **Desempenho:** nenhum. · **Complexidade:** Baixa (painel da Vercel, feito pela usuária).
- **Dependências:** nenhuma. · **Migration/bibliotecas:** não. · **Alternativa:** manter a regra de nunca enviar branches.
- **Recomendação:** conferir e, se for o caso, restringir as variáveis a Production (ciclo 2). · **Conclusão:** Preview sem as variáveis do banco real (ou previews desativados).

### INF-02 — Arquivo de lock das dependências
- **Módulo:** Infraestrutura · **Categoria:** C · **Status:** o repositório nunca versionou lock · **Prioridade:** P3 · **Necessidade:** Recomendável
- **Descrição:** sem `package-lock.json`, cada build da Vercel resolve as dependências indiretas na versão mais nova permitida; uma atualização de terceiros pode quebrar um deploy sem nenhuma mudança nossa.
- **Origem / evidência:** auditoria (BI, Central G3); nenhum lock em `git ls-files`.
- **Benefício:** builds reproduzíveis. · **Desempenho:** nenhum. · **Complexidade:** Baixa (gerar numa cópia limpa fora do Google Drive e versionar).
- **Dependências:** nenhuma. · **Migration:** não. · **Bibliotecas:** nenhuma nova (mesmas versões).
- **Alternativa:** fixar só as dependências críticas (já feito com recharts 2.15.4 e xlsx vendorizado).
- **Recomendação:** implementar (ciclo 2). · **Conclusão:** lock versionado; build da Vercel usa `npm ci`; nenhuma versão direta muda.

### INF-03 — Limpeza do ambiente de desenvolvimento
- **Módulo:** Infraestrutura · **Categoria:** C · **Status:** pendente de autorização (registrado em várias frentes) · **Prioridade:** P3 · **Necessidade:** Recomendável
- **Descrição:** 36 worktrees e 36 branches locais registrados; registros travados pelo Google Drive (folha-lancamentos, central-notificacoes); checkout principal 27 commits atrás de `origin/main` com 110 arquivos não rastreados (SQLs operacionais antigos); scratchpads de sessões antigas, alguns com cópia do `.env.local` real.
- **Origem / evidência:** `git worktree list`; memórias de cada frente ("cleanup pendente").
- **Benefício:** menos confusão e menos falhas do Git no Drive; remove cópias locais de credenciais. · **Desempenho:** nenhum no sistema. · **Complexidade:** Baixa (sem código), exige cuidado com o Drive.
- **Dependências:** autorização expressa (envolve excluir arquivos locais). · **Migration/bibliotecas:** não.
- **Alternativa:** limpar só as cópias de `.env.local` e os worktrees já publicados.
- **Recomendação:** executar em sessão própria, quando autorizado, preservando SQLs operacionais que vocês queiram arquivar. · **Conclusão:** só o checkout principal (atualizado) e os worktrees em uso; nenhuma cópia de credencial fora do lugar.

### INF-04 — Testes que dependem de arquivos fora do Git ou de quebra de linha
- **Módulo:** Testes · **Categoria:** C · **Status:** conhecido · **Prioridade:** P3 · **Necessidade:** Opcional
- **Descrição:** o teste da migration 0064 lê arquivos `_EXECUTAR` que só existem num worktree antigo; o teste de documentos (0077) falha quando o checkout grava a migration com CRLF. Em cópias limpas aparecem falhas falsas.
- **Origem / evidência:** memórias (contas_pagar, central_notificacoes, cartao_ponto). · **Complexidade:** Baixa.
- **Migration:** não. · **Alternativa:** pular o teste quando o arquivo não existe (como já faz `0084_validacao_producao`) e fixar `eol=lf` em `supabase/migrations` via `.gitattributes`.
- **Recomendação:** fazer junto de INF-02. · **Conclusão:** suíte completa verde numa cópia limpa.

### INF-06 — Falhas antigas nas suítes de teste 0085/0086
- **Módulo:** Testes · **Categoria:** C · **Status:** a investigar no **ciclo 2** · **Prioridade:** P3 · **Necessidade:** Recomendável
- **Descrição:**
  - `supabase/tests/0085_0086_produtos_estoque.test.mjs`: 2 de 13 falham ("fotografia da apresentação no INSERT…" e "compra de pedido continua imutável…");
  - `supabase/tests/0086_regularizacao_historico.test.mjs` não carrega: `lib/pedidos/indicadoresCompra.js` importa `lib/supabase/lerEmLotes` sem extensão (`ERR_MODULE_NOT_FOUND`).
- **Origem / evidência:** regressão da 0089 (26/12/2026). As mesmas falhas aparecem na base publicada `ca323cc`, sem a 0089: não vêm dela.
- **Hipóteses a conferir:** a suíte nova roda sem o carregador de imports da lib (`resolverImports.mjs`); as 2 falhas podem vir de migrations posteriores à 0086 (0087–0089) aplicadas por cima no ambiente de teste, ou de dados de teste. Nada indica defeito em produção.
- **Desempenho/Complexidade:** — / Baixa. **Migration:** não (provavelmente só testes).
- **Recomendação:** tratar com INF-04, no ciclo 2. · **Conclusão:** as duas suítes verdes numa cópia limpa.

### PRD-03 — Expositores lê no máximo 1.000 lotes
- **Módulo:** Expositores · **Categoria:** C · **Status:** dívida registrada no redesign; a investigar se o volume real se aproxima do limite · **Prioridade:** P3 · **Necessidade:** Opcional
- **Evidência:** `pages/producao/expositores.js` (`.limit(1000)`); o projeto já tem `lerEmLotes`. · **Complexidade:** Baixa. · **Migration:** não.
- **Recomendação:** só agir se o volume de lotes abertos/consultados se aproximar de 1.000. · **Conclusão:** leitura sem corte silencioso.

## 8. D — Evoluções futuras já discutidas

### Folha de pagamento e documentos

**FOL-01 — Pagamentos quinzenais**
- Folha · D · não implementado · **P2 se houver funcionária paga por quinzena hoje; senão P4** · Recomendável/Opcional (depende de confirmação)
- Preferência de pagamento só aceita diário, semanal ou mensal (`0065`, `periodicidade`); a memória registra "Quinzenal exige migration".
- Benefício: refletir a prática real de pagamento. · Desempenho: nenhum. · Complexidade: Média. · **Migration: sim (0087+).** · Sem bibliotecas.
- Reaproveita o motor de pagamentos mensal/por hora. Alternativa: tratar como mensal com dois pagamentos manuais.
- **Recomendação:** confirmar a necessidade operacional antes. · Conclusão: preferência quinzenal com datas previstas e pendência calculadas.

**FOL-02 — Pagamentos de prestadores PJ com nota fiscal**
- Folha · D · não implementado (vínculo PJ existe desde 0063; contas a pagar já guarda nº de NF) · P3 · Recomendável se houver PJ recorrente
- Registrar número/valor da NF emitida pelo PJ no pagamento (e, opcionalmente, conferir valor × NF).
- Complexidade: Média. **Migration: sim (coluna no pagamento).** Sem anexo de arquivo (ver DOC-01).
- Alternativa: usar a observação do pagamento. · **Recomendação:** avaliar junto de FOL-01. · Conclusão: pagamento PJ exige/aceita nº da NF e aparece no histórico.

**FOL-03 — Listar todas as competências mensais em aberto**
- Folha · D · não implementado (a RPC atual consulta uma competência por vez) · P4 · Opcional
- Exige RPC nova com data inicial definida pela usuária (não derivar no frontend). Migration: sim. · **Recomendação:** só se a consulta mês a mês incomodar no uso.

**DOC-01 — Anexar documento assinado (arquivo digitalizado)**
- Documentos · D · fora do MVP (a 0078 chegou a ser reservada para isso, mas foi usada pelo Cartão-Ponto) · P4 · Opcional
- Exige Supabase Storage (serviço novo, custo de armazenamento, regras de acesso). Complexidade: Média/Alta. Migration: sim.
- Alternativa mais simples: arquivar o papel assinado fisicamente e registrar só o status (DOC-02).
- **Recomendação:** adiar; começar por DOC-02.

**DOC-02 — Controle de assinatura e recusa do documento**
- Documentos · D · hoje só "emitido" e "cancelado" · P3 · Recomendável se houver documentos que exigem ciência (advertências etc.)
- Status "assinado em …" / "recusado em …" (com testemunhas, como na CLT), sem imagem de assinatura.
- Complexidade: Média. Migration: sim (status + data). Sem serviços.
- **Recomendação:** avaliar junto de FOL-01/FOL-02 (mesmo ciclo de folha). · Conclusão: documento mostra situação da assinatura e o PDF registra a recusa.

### Compras, fornecedores e catálogo

> PED-03, SAC-01 e PRD-01 foram concluídos no ciclo 0 e movidos para a seção G (v2.0).

**PRO-04 — Regularização do histórico por evidência (R4) e revisão do R5**
- Produtos / Compras · D · scripts R4 e R5 prontos e **não executados** · P4 · Opcional
- **R4:** dá fator às compras sem conversão, ou devolve compras ambíguas à comparação, só com evidência objetiva (nota, embalagem), por grupo decidido pelos proprietários.
- **R5:** precisa ser revisto antes de qualquer uso:
  - a auditoria exige `v_admin`, a mesma limitação que o R2 tinha;
  - a liberação automática do código 130 foi revogada: a Scala continua com ele.
- **Também aqui:** a divergência histórica do 130 (vendas antigas descritas como Passatempo) fica para uma decisão específica.
- Migration: não (scripts de dados executados pelos proprietários). Complexidade: Baixa/Média.
- **Recomendação:** só quando houver evidência ou decisão. · Conclusão: grupos decididos aplicados com simulação, gravação e auditoria.

**PED-02 — Número da NF nos pedidos recebidos**
- Pedidos · D · já existe em compra presencial e em contas a pagar · P3 · Opcional
- Registrar nº da NF no recebimento de pedidos regulares. Migration: sim (coluna). Complexidade: Baixa.
- **Recomendação:** só se vocês sentirem falta ao conferir notas.

**PED-01 — Importação de XML de NF-e**
- Pedidos · D · não implementado · P4 · Opcional
- Ler o XML para preencher itens/preços do recebimento. Complexidade: Alta (conciliação de itens do fornecedor × catálogo). Migration: sim. Sem biblioteca obrigatória (XML nativo do navegador).
- **Recomendação:** adiar; o volume de compras não justifica hoje. Reavaliar se o lançamento manual virar gargalo.

**CAT-01 — Custo de referência do produto com revisão individual**
- Catálogo · D · hoje o catálogo mostra último/menor preço, sem "custo oficial" · P4 · Opcional
- Sugerir novo custo a partir da última compra, com aceite item a item (nunca atualização automática em massa). Complexidade: Média. Migration: sim.
- **Recomendação:** só quando houver decisão de precificação (CAT-02).

**CAT-02 — Precificação e rentabilidade**
- Catálogo / BI · D · depende de CAT-01 e de G3-02 · P4 · Opcional
- Margem por produto (preço de venda G3 × custo de referência). Não usar custo/ganho do G3 (não confiável).
- **Recomendação:** adiar; reavaliar após CAT-01.

### Produção e Sacos Fechados

**SAC-02 — Consumo de sacos por período**
- Sacos Fechados · D · o consumo já é registrado como "abertura" · P3 · Opcional
- Totais e média de aberturas por semana/mês por produto (base para o mínimo do SAC-01). Migration: provavelmente não. Complexidade: Baixa.
- **Recomendação:** fazer junto de SAC-01.

**SAC-03 — Compra presencial movimentar sacos**
- Sacos / Pedidos · D · lacuna conhecida desde a 0074 · P3 · Recomendável se compras presenciais de farinha forem frequentes
- Hoje só o recebimento de pedido gera entrada de sacos. Migration: sim (ajuste na rotina da compra presencial, com guardas). Complexidade: Média.
- **Recomendação:** ciclo 3, se confirmada a frequência.

**PRD-02 — Demanda efetiva com sobra negativa (caso Francês 09/06)**
- Produção · D · "resolução explicitamente adiada"; a investigar se a sugestão atual já trata · P4 · Opcional
- **Recomendação:** investigar só se a sugestão do Planejamento parecer distorcida.

**PRD-04 — Produção e sobras × vendas do G3**
- Produção / BI · D · possível via `receitas.codigo_g3` · P4 · Opcional
- Comparar produzido/sobras com itens vendidos no G3. Complexidade: Média/Alta. Migration: provavelmente sim.
- **Recomendação:** adiar; depende da cobertura de códigos G3 nas receitas (G3-02).

### Exportações e relatórios

**REL-01 — Exportação PDF/Excel em Fornecedores, Produtos de Produção, Histórico e Planejamento**
- Exportações · D · registrado em 22/08/2026 como fase futura · P3 · Recomendável
- Respeitar os filtros da tela; PDF com cara de relatório e Excel tabular. Já existem exportações em BI, Escala, Cartão-Ponto, Documentos e Tarefas.
- Complexidade: Baixa/Média (reaproveita `lib/exportacao`). Migration: não. Sem bibliotecas novas.
- **Recomendação:** ciclo 4. · Conclusão: 4 telas com Excel/PDF fiéis aos filtros.

### Central de Importações G3 e BI

**G3-01 — Novos relatórios do G3**
- Importações · D · fase 1 cobre 3 layouts (FaturamGeral, Vendas_ProdCliente, Vendas_Periodo) · P4 · Opcional
- Cada layout novo exige análise do arquivo real e migration. **Recomendação:** só com pergunta gerencial concreta que os 3 atuais não respondam.

**G3-02 — Vínculo dos códigos G3 vendidos ao catálogo interno**
- Importações / Catálogo · D · `produtos.codigo_g3` e `receitas.codigo_g3` existem; cobertura a investigar · P4 · Opcional
- Base para PRD-04 e CAT-02. **Recomendação:** medir a cobertura (consulta de leitura) antes de decidir.

**NOT-01 — Notificações de divergências e pendências da Central G3**
- Notificações · D · previsto no requisito da Central; hoje só existe o tipo "solicitação criada" · P3 · Opcional
- Complexidade: Média. Migration: sim (emitir no banco). **Recomendação:** adiar; a Central já mostra pendências na própria tela e o uso é só do admin.

## 9. E — Novas sugestões (não aprovadas)

| ID | Módulo | Sugestão | Necessidade | Prioridade | Recomendação |
|---|---|---|---|---|---|
| G3-03 | Importações / BI | Aviso visual quando a última importação do G3 tiver mais de N dias (no BI/Dashboard do admin), sem serviço novo | Opcional | P3 | avaliar; o BI já mostra a data da última importação |
| FIN-01 | Financeiro | Exportação Excel de Contas a Pagar para a contabilidade | Opcional | P4 | só se houver demanda da contabilidade |
| FOL-05 | Folha | Relatório/exportação de Pagamentos realizados | Opcional | P4 | só se houver demanda |
| PRO-06 | Produtos | Auditoria (histórico de alterações) da edição INDIVIDUAL de Produtos: hoje só a edição em lote (PRO-05) registra quem mudou o quê. Achado do diagnóstico do ciclo 1 | Opcional | P4 | avaliar se surgir necessidade de rastrear alterações de cadastro; sem ampliar o ciclo 1 |
| SEG-03 | Segurança | Revisar a leitura aberta de `produtos` e `receitas` para qualquer usuário autenticado. É anterior ao ciclo 0 e afeta Clientes, Encomendas e Produção | Opcional | P3 | avaliar junto do ciclo 2, medindo o impacto nas telas que leem o catálogo |
| SEG-02 | Segurança | Encerrar sessões ativas ao desativar um usuário | Dispensável | — | não fazer: RLS e RequireAuth já bloqueiam usuário inativo |
| INF-05 | Testes | Testes automatizados do shell/menu inferior | Dispensável | — | não fazer: incidente do iPhone não reproduzível e código estável |

## 10. F — Adiadas ou excluídas do escopo

| ID | Item | Decisão | Origem |
|---|---|---|---|
| EST-01 | Estoque físico amplo, inventário e controle de validade (inclui importar estoque/validade do G3) | fora do escopo; não confundir com Sacos Fechados | decisões 2026-11-20/25 |
| PON-01 | Integração do Cartão-Ponto com Pagamentos (horas extras em R$) | excluída: cartão registra só TEMPO, nunca valor | decisão Cartão-Ponto (nov/2026) |
| BI-01 | Custos, margens e lucro no BI usando custo/ganho do G3 | excluída enquanto a fonte não for confiável (ver CAT-01/02) | decisões 0081/0083 |
| G3-04 | Guardar nome/CPF de clientes vindos do G3 | excluída por regra | regras da 0081 |
| NOT-02 | Notificações em tempo real (Realtime) | excluída: polling de 60 s com a aba visível | decisão 0080 |
| SHL-01 | Correção preventiva do menu inferior no iPhone | não corrigir; medir no momento se voltar | decisão 01/11/2026 |
| APR-01 | Aparência/cores personalizáveis por usuário | removida; identidade visual fixa | decisão 12/09/2026 |
| PON-02 | Tolerância, arredondamento, compensação e limite fixo de dias de atestado no ponto | recusados | decisões Cartão-Ponto |
| FOL-06 | Abatimento parcial de líquido negativo; pagamento parcial em Contas a Pagar | recusados | decisões 0073/0076 |
| ESC-02 | Remover `useAlturaGrade.js` e `lib/funcionarios/escalaAltura.js` (sem uso) | mantidos por decisão da usuária | 25/10/2026 |

### Itens considerados dispensáveis

| ID | Item | Motivo |
|---|---|---|
| DSH-01 | Dívidas da Rodada 3 (limite de 40 favoritos sem trava, widgets só após carregar a preferência, erro genérico ao favoritar em outra aba) | efeito raro e sem impacto operacional |
| SEG-02 | Encerrar sessões ao desativar usuário | já bloqueado por RLS e RequireAuth |
| INF-05 | Testes do shell/menu inferior | código estável; custo maior que o benefício |

## 11. G — Concluídas (retirar do backlog ativo)

Itens que aparecem como pendentes em registros antigos, mas foram implementados e publicados:

| Item (registro antigo) | Situação real | Evidência |
|---|---|---|
| Modelagem/migration de `producao_registros` ("draft, sem migration") | implementado | migrations 0010/0011 |
| Limpeza das 12 receitas inválidas ("0014 desenhada, não criada") | implementado | migration 0014 |
| Interface do Histórico de Produção ("próxima frente") | implementado | `pages/producao/historico.js` |
| Redesign Fase 2 da Produção ("sem commit") | publicado | 3f7c639 |
| Logo físico ("ainda pendente") | publicado | d7d832d (`public/branding/logo-padoca-offwhite.png`) |
| Código G3 em receitas | publicado | 0013 / 3a4f5a6 |
| Filtros persistidos Etapa 2 ("sem commit") | publicado | 50b79b0 |
| Cartão-Ponto ("sem commit") | publicado | 6c7ec2a (só VAL-01 pendente) |
| Bloqueio de falta/atestado em dia já pago ("dívida") | implementado | 0068 (gatilho e regra nas RPCs de pagamento) |
| Word dos documentos ("DOCX não decidido") | publicado | gerador próprio (d958bc7) |
| Sugestão de produção com média vendida | publicado | `lib/producao/sugestaoProducao.js` |
| Compras presenciais | publicado | 0037 / f524a30; edição corrigida na 0073 |
| Histórico de compras e menor preço | publicado | 214bb25, fea2878 |
| Criação de usuários + chave de serviço na Vercel | publicado e validado | bc77591 |
| Central de Importações G3 (incremental, sem duplicidade, histórico, reprocessamento, lacunas) | publicado | 6413eb2, 95667cf |
| BI Gerencial completo + exportação geral + acesso rápido | publicado e aprovado | 7baef66, 07e893b, e74ed77, e40db85 |
| Cobertura histórica do G3 (pré-operação, 24–25/07, dias parciais) | tratado nas regras do BI | 0083/0084 |
| Faltas, atestados e horas extras (tempo) | publicado | Escala (ocorrências) e Cartão-Ponto (apuração extra/faltante) |
| **PRO-01** Cadastro único (Produtos + Ficha Técnica, Classificações, Produção › Produtos redirecionado) | concluído em 15/12/2026 (ciclo 0) | `01449a4` |
| **PRO-02** Consolidação cadastral assistida com o G3 | concluído em 15/12/2026. EAN do Passatempo trocado pela tela; Scala mantém o 130. As conclusões opcionais e o R5 ficam em OPE-01 e PRO-04 | `01449a4` + Rodada 3 |
| **PRO-03** Unidades-base padronizadas, apresentações com composição e regularização assistida | concluído em 15/12/2026. 0086 aplicada; R3 com 9 compras; R2 dispensado (corrigido pelas telas); R4 em PRO-04 | `01449a4`, `e174ccc` |
| **EST-02** Estoque gerencial para compras | concluído em 15/12/2026 (0085) | `01449a4` |
| **PED-03** Inteligência de compras (Dashboard e Análise; regra única de preços) | concluído em 15/12/2026 (ciclo 0) | `01449a4` |
| **PED-04** Planejamento de Compras | concluído em 15/12/2026 (ciclo 0) | `01449a4` |
| **SAC-01** Estoque mínimo de sacos fechados | concluído em 15/12/2026 (mínimo em sacos no Estoque; saldo vindo de Sacos Fechados) | `01449a4` |
| **PRD-01** Busca por código G3 nos produtos | concluído em 15/12/2026 (busca por nome, código G3 e EAN) | `01449a4` |
| `ResumoPrecos.js` sem uso | removido | `01449a4` |
| **PRD-05** Central operacional de Produção e Expositores na tela Hoje (registro, exposição, reposição, sobras com PEPS, zero sobras e renovação numa gravação; encerramento só pelas sobras confirmadas) | concluído em 16/12/2026 (ciclo 1). 0087 aplicada; homologação 24/24; publicado e conferido em produção | `d7961a2` |
| **PRO-05** Edição em lote na tabela de Produtos (Seção, Categoria, Status, Participa de Produção, Controle de estoque) | concluído em 16/12/2026 (ciclo 1). Auditoria por produto e campo; PRO-06 segue como sugestão | `d7961a2` |
| **Manutenção corretiva 0088** (ciclo 1): "Expor o que já foi produzido" bloqueado no caso PÃO BAGUETE (22/12/2026) | concluída em 23/12/2026. `0088` aplicada (3 funções; PRE/POS e auditoria complementar sem ocorrências); publicada e conferida no build de produção; regularização da Baguete a cargo dos proprietários, pela interface publicada. Detalhes na seção 17 | `fdf14c0` |

Módulos inteiros concluídos e estáveis: ver seção 3.

## 12. Roadmap recomendado

> Proposta de ordem, não compromisso de implementar tudo. Cada ciclo é
> executado de uma vez (escopo único, um relatório).

| Ciclo | Conteúdo | Por quê | Banco | Esforço |
|---|---|---|---|---|
| **0 — Produtos, Ficha Técnica, Estoque, Unidades e Compras** (**ENCERRADO em 15/12/2026**: Blocos 1–4 concluídos; publicado em `01449a4`/`e174ccc`; remanescentes em OPE-01 e PRO-04) | PRO-01, PRO-02, PRO-03, EST-02, PED-03 (ampliado), PED-04, PRD-01, SAC-01 e reorganização do REL-01. Detalhes na seção 16. | cadastro único, preços confiáveis (38,5% do histórico sem fator), estoque para compras e planejamento | 2 migrations (`0085` estoque e solicitações; `0086` apresentações e regularização) + scripts de dados confirmados | alto |
| **1 — Otimizações Operacionais de Produção, Expositores e Produtos** (**ENCERRADO em 16/12/2026**: Blocos 1–4 concluídos; `0087` aplicada; publicado em `d7961a2`) | PRD-05 (Frente A: central operacional na tela Hoje) e PRO-05 (Frente B: edição em lote de Produtos). Detalhes na seção 17 | feedback das funcionárias: excesso de cliques, etapas e telas na rotina diária; manutenção do cadastro unificado | 1 migration aditiva (`0087`, 2 RPCs) | médio/alto |
| **2 — Segurança, infraestrutura e cadastros** (antigo ciclo 1) | SEG-01, CAD-01, INF-02, INF-04 (+ INF-01 pela usuária na Vercel) | baixo custo, elimina riscos reais e evita bloqueio futuro em cadastros | não | baixo |
| **3 — Sacos Fechados (remanescente)** (antigo ciclo 2) | SAC-02 (+ SAC-03 se confirmado); PED-03 e SAC-01 foram concluídos no ciclo 0 | benefício operacional direto usando dados que já existem | SAC-03, se aprovado | baixo/médio |
| **4 — Relatórios e exportações** (antigo ciclo 3) | REL-01 (Fornecedores, Histórico e Planejamento); PRD-01 foi concluído no ciclo 0 | pedido antigo; reaproveita a exportação existente | não | baixo/médio |
| **5 — Folha de pagamento e documentos (somente se confirmada a necessidade)** (antigo ciclo 4) | FOL-01, FOL-02, DOC-02 | depende da prática real de pagamento e de documentos | 1 migration | médio |
| Manutenção (a qualquer momento, sem desenvolvimento) | INF-03 (com autorização), VAL-01, VAL-02, VAL-03, OPE-01, OPE-02 (0089 publicada; conferência pela tela) | organização e encerramento formal | não | baixo |

- **Ciclo 0:** encerrado em 15/12/2026. As regularizações remanescentes seguem na operação (OPE-01).
- **Ciclo 1:** encerrado em 16/12/2026 (publicado em `d7961a2`). A avaliação de usabilidade pelos proprietários acontece no uso prático e não impede o encerramento técnico. Regra permanente da seção 2.2 vale para todos os ciclos seguintes.
- **Ciclo 2 (próximo):** segurança, infraestrutura e cadastros (CAD-01 e SEG-01 em especial), incluindo a investigação das falhas antigas das suítes 0085/0086 (INF-06). **Não iniciado**: aguarda orientação dos proprietários.
- **Ciclo 3:** reduzido a SAC-02 e SAC-03 (PED-03 e SAC-01 concluídos no ciclo 0), sem benefício comprovado agora.
- **Ciclo 4:** do REL-01 ficam Fornecedores, Histórico e Planejamento (PRD-01 concluído no ciclo 0).
- **Vale a pena:** ciclos 2, 3 e 4.
- **Pode aguardar:** ciclo 5 e todos os P4 (PRO-04, G3-01, G3-02, NOT-01, PRD-02, PRD-04, CAT-01, CAT-02, DOC-01, PED-01, PED-02, FOL-03, ESC-01, PRD-03, G3-03).
- **Não recomendado no cenário atual:** itens das tabelas F e "dispensáveis".

## 13. Quantitativos (itens ativos A–E)

**Ciclo 0 (encerrado em 15/12/2026):** PRO-01, PRO-02, PRO-03, EST-02, PED-03, PED-04, SAC-01 e PRD-01 foram para G. No mesmo encerramento, entraram OPE-01 (B), PRO-04 (D) e SEG-03 (E, sugestão registrada no ciclo 0).

**Ciclo 1 (v2.1):** entraram PRD-05 e PRO-05 (D, P2). Nenhum item saiu: a correção do palito preto foi só um subitem de OPE-01.

**Ciclo 1 (v2.2):** entrou PRO-06 (E, P4: auditoria da edição individual de Produtos).

**Ciclo 1 (v2.4, encerrado em 16/12/2026):** PRD-05 e PRO-05 foram para G.

**Manutenção 0089 (v2.7):** entraram OPE-02 (B, conferência das 17 entradas legadas) e INF-06 (C, falhas antigas das suítes 0085/0086, ciclo 2).

**Manutenção 0089 (v2.8, concluída em 26/12/2026):** nenhum item entrou ou saiu. OPE-02 e INF-06 seguem ativos.

**Por categoria:** A 2 · B 5 · C 7 · D 18 · E 7 → **39 itens ativos**. Além deles: 10 adiados ou excluídos em F; 1 dispensável fora das categorias ativas (DSH-01); e, em G, 18 registros antigos confirmados como concluídos, mais os 8 do ciclo 0 e os 2 do ciclo 1.

**Por prioridade (A–E):** P1 0 · P2 4 (CAD-01, SEG-01, INF-01, FOL-01*) · P3 20 · P4 13 · sem prioridade 2 (dispensáveis SEG-02 e INF-05). *FOL-01 é P2 só se houver pagamento quinzenal hoje.

**Por módulo (A–E):**

| Módulo | Itens |
|---|---|
| Segurança / Infraestrutura / Testes | SEG-01, SEG-02, SEG-03, INF-01, INF-02, INF-03, INF-04, INF-05, INF-06 (9) |
| Cadastros (Fornecedores, Funcionários) | CAD-01 (1) |
| Escalas / Ponto | ESC-01, VAL-01, VAL-03 (3) |
| Folha / Documentos | FOL-01, FOL-02, FOL-03, FOL-05, DOC-01, DOC-02 (6) |
| Compras / Catálogo / Financeiro | PED-01, PED-02, CAT-01, CAT-02, FIN-01 (5) |
| Produtos / Estoque / Compras (remanescentes do ciclo 0 e ciclo 1) | OPE-01, PRO-04, PRO-06 (3) |
| Produção / Expositores / Sacos | OPE-02, PRD-02, PRD-03, PRD-04, SAC-02, SAC-03 (6) |
| Exportações | REL-01 (1) |
| Notificações | VAL-02, NOT-01 (2) |
| Importações G3 / BI | G3-01, G3-02, G3-03 (3) |
| Dashboard, Agenda, Clientes, Encomendas | nenhum item ativo |

## 14. Controle de status

| ID | Categoria | Prioridade | Status | Ciclo | Concluído em | Commit |
|---|---|---|---|---|---|---|
| PRD-05 | D | P2 | **concluído** (G) | 1 | 16/12/2026 | `d7961a2` |
| PRO-05 | D | P2 | **concluído** (G) | 1 | 16/12/2026 | `d7961a2` |
| CAD-01 | A | P2 | aberto | 2 | | |
| SEG-01 | C | P2 | aberto | 2 | | |
| INF-01 | C | P2 | a conferir (usuária) | 2 | | |
| INF-02 | C | P3 | aberto | 2 | | |
| INF-04 | C | P3 | aberto | 2 | | |
| INF-06 | C | P3 | a investigar (falhas antigas das suítes 0085/0086) | 2 | | |
| PRO-01, PRO-02, PRO-03, EST-02, PED-04 | ciclo 0 → G | P2 | **concluído** (homologado em produção, auditoria final 27/27) | 0 | 15/12/2026 | `01449a4` (+ `e174ccc`) |
| PED-03 | D → G | P2 | **concluído** no ciclo 0 | 0 | 15/12/2026 | `01449a4` |
| SAC-01 | D → G | P2 | **concluído** no ciclo 0 | 0 | 15/12/2026 | `01449a4` |
| OPE-01 | B | P3 | aberto (operação gradual; palito preto resolvido em 15/12/2026) | manutenção | | |
| OPE-02 | B | P3 | aberto: 0089 publicada; conferência pela tela (17 entradas legadas, 11/12 a 15/12) | manutenção | | |
| PRO-04 | D | P4 | aguardando evidência ou decisão | — | | |
| SAC-02 | D | P3 | aberto | 3 | | |
| SAC-03 | D | P3 | depende de confirmação | 3 | | |
| REL-01 | D | P3 | aberto (reorganizado pelo ciclo 0: faltam Fornecedores, Histórico e Planejamento) | 4 | | |
| PRD-01 | D → G | P3 | **concluído** no ciclo 0 | 0 | 15/12/2026 | `01449a4` |
| FOL-01 | D | P2/P4 | depende de confirmação | 5 | | |
| FOL-02 | D | P3 | depende de confirmação | 5 | | |
| DOC-02 | D | P3 | depende de confirmação | 5 | | |
| INF-03 | C | P3 | aguarda autorização | manutenção | | |
| VAL-01 | B | P3 | com a usuária | manutenção | | |
| VAL-02 | B | P3 | com a usuária | manutenção | | |
| VAL-03 | B | P3 | com a usuária | manutenção | | |
| ESC-01 | A | P3 | adiado | — | | |
| PRD-03 | C | P3 | a investigar (com PRD-05, deixa de afetar a tela Hoje; segue só na consulta de Expositores) | — | | |
| FOL-03, DOC-01, PED-01, PED-02, CAT-01, CAT-02, PRD-02, PRD-04, G3-01, G3-02, NOT-01 | D | P3/P4 | aguardando decisão | — | | |
| G3-03, FIN-01, FOL-05, SEG-03, PRO-06 | E | P3/P4 | sugestão | — | | |

**Regras de manutenção deste documento:** ao concluir, preencher data e
commit e mover o item para a seção G; ao descartar, mover para F com o motivo;
itens novos recebem o próximo número do prefixo do módulo; nenhuma pendência
fica fora deste arquivo.

## 15. Limitações e divergências do levantamento

- Registros antigos divergentes (corrigidos acima pela evidência mais recente):
  "logo pendente" × logo publicado; "Redesign Fase 2 sem commit" × 3f7c639;
  "producao_registros sem migration" × 0010; "limpeza 0014 não criada" × 0014;
  "Histórico próxima frente" × tela existente; "Filtros Etapa 2 / Cartão-Ponto
  sem commit" × publicados; "falta/atestado em dia pago não bloqueado" × 0068;
  "0078 reservada para anexos" × 0078 usada pelo Cartão-Ponto.
- No levantamento original (v1.0), o banco de produção não foi consultado:
  volumes e aplicação das migrations antigas foram inferidos do repositório e
  da memória. No ciclo 0, os dados reais vieram das consultas 00–15 e das
  auditorias do Bloco 3, todas executadas pelos proprietários.
- PRD-02 e PRD-03 dependem de investigação (comportamento da sugestão e volume
  real de lotes).
- A necessidade de FOL-01, FOL-02, SAC-03 e DOC-02 depende da prática atual da
  Padoca (a confirmar com vocês).

## 16. Ciclo 0 — Produtos, Ficha Técnica, Estoque, Unidades e Compras (ENCERRADO em 15/12/2026)

> **Situação (v2.0, 15/12/2026):** **ciclo 0 encerrado.** Blocos 1 a 4 concluídos:
> - publicado em `01449a4` e `e174ccc`;
> - homologação em produção aprovada pelos proprietários;
> - auditoria final 27/27 OK/INFO;
> - itens movidos para G;
> - remanescentes em OPE-01 (operação) e PRO-04 (R4/R5).
>
> Detalhes:
> - `docs/produtos-estoque-compras/PROPOSTA.md` (v4.0: §23–§26 = Bloco 2; §27 = Bloco 3; §28 = Bloco 4 e encerramento);
> - `docs/produtos-estoque-compras/regularizacao/` (`REGULARIZACAO.md` v2.0: sequência definitiva, execuções e pendências; scripts R1–R5);
> - execução no banco: `G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\` (Rodadas 1, 2 e 3, com `resultados/`);
> - homologação local: `homologacao/produtos-estoque/README.md`;
> - consultas em `consultas/`: rodadas 1 (00–09) e 2 (10–15) executadas e analisadas pelos proprietários; não são repetidas;
> - telas aprovadas em `mockup.html` e complemento de unidades em `mockup_unidades.html`.

- **Situação real no Bloco 3 (07/12):** 659 produtos; 1.157 compras (R$ 152.016,44), 442 sem fator; 54 configurações comerciais; 69 fichas; 9 compras ambíguas (R3).
- **Diagnóstico real** (fotografia de 02 e 03/12):
  - 658 produtos e 69 receitas, todas vinculadas ao cadastro;
  - 407 códigos G3: 131 vinculados e 276 sem vínculo;
  - 1.147 linhas de histórico de compras, 442 delas sem fator (38,5%);
  - 7 produtos com sacos de pesos diferentes;
  - 115 produtos com histórico suficiente em 180 dias.
- **Itens do ciclo 0:**

| ID | Item | Situação |
|---|---|---|
| PRO-01 | Cadastro único: módulo Produtos com a Ficha Técnica, Classificações e retirada de Produção › Produtos | **concluído** (15/12/2026) |
| PRO-02 | Consolidação cadastral assistida com o G3 (vínculos, divergências como o código 130, ausentes confirmados) | **concluído:** nada aplicado por SQL (R5 sem objeto). EAN do Passatempo trocado pela tela, no mesmo cadastro. A Scala mantém o 130. As conclusões opcionais estão em OPE-01 e PRO-04 |
| PRO-03 | **Unidades-base padronizadas, apresentações comerciais com composição, fotografia no histórico e regularização assistida do histórico de compras** | **concluído:** 0086 aplicada; R3 com 9 compras; R2 dispensado (3 produtos corrigidos pelas telas); R4 em PRO-04 |
| EST-02 | Estoque gerencial para compras: conferência, mínimo, unidade de conferência, solicitações em lote | **concluído** (0085; primeiro produto já controlado e conferido) |
| PED-03 | Inteligência de compras: Dashboard e Análise, restritos a administradores por padrão; **regra única de preços (histórico inteiro)** | **concluído** |
| PED-04 | Planejamento de Compras: matriz semanal e lista operacional, janela de 180 dias | **concluído** |

- **Efeito sobre itens existentes** (efetivado na v2.0):
  - PRD-01 e SAC-01 concluídos;
  - REL-01 é reorganizado;
  - G3-02 fica parcial;
  - SAC-02, SAC-03, CAT-01, CAT-02 e PRD-04 seguem pendentes;
  - EST-01 segue excluído.
- **Nova sugestão (E), não aprovada** (registrada na tabela E na v2.0):
  - **SEG-03:** revisar a leitura aberta de `produtos` e `receitas` para qualquer usuário autenticado.
  - O comportamento é anterior a esta frente e afeta Clientes, Encomendas e Produção.
  - O ID SEG-02 já pertence a outro item, e IDs não são reutilizados.
- **Limitação registrada:** o BI agrupa as vendas por código G3. Se um código foi reutilizado (hipótese do 130), a série desse código soma mercadorias diferentes. Não há mudança no BI nesta frente. Deve ser considerado em G3-02 e PRD-04.
- **Limpeza feita:** `components/catalogo/ResumoPrecos.js`, sem uso (substituído por `IndicadoresCompra`), foi removido em `01449a4`.
- **Achado da v1.2, causa confirmada na v1.3:** a suíte `lib/documentos` tem 1 teste falhando ("mesma tabela de acentos do nome do modelo"). A falha é anterior ao ciclo 0, com código idêntico a `origin/main`. A causa é a da INF-04: a cópia local da 0077 está com CRLF e o teste procura `\n`. Não corrigir nesta frente.
- **v2.0: Bloco 4 e ciclo 0 encerrados** (PROPOSTA §28, REGULARIZACAO v2.0):
  - **Publicação:** `01449a4` (97 arquivos) e `e174ccc` (correção do R2 + documentos), avanço direto em `main`; Vercel Production buildId `DEAcpCJX6x1xgnK0dPqi0`.
  - **Homologação em produção:** aprovada pelos proprietários (13/12).
  - **Regularizações pelas telas:**
    - EAN do Passatempo, no mesmo cadastro;
    - palito com 1 × 2 KG;
    - Bacon, Café Utam e Granulado Melken GR → G; **R2 dispensado** (diagnóstico = 0).
  - **Rodada 3 definitiva** (somente leitura, 15/12): diagnóstico do R2 5/5, R1 e auditoria final **27/27 OK/INFO**.
    - Base auditada idêntica: 1.157 compras, R$ 152.016,44, 442 sem fator, 659 produtos.
    - R3: 9 compras, R$ 1.325,92.
    - Permissões novas só com o admin.
    - Crescimento legítimo: 51 compras e 7 produtos.
  - **Achado:** apresentação habitual do palito preto em KG com 1 × 2 KG, a corrigir pela tela (OPE-01). **Corrigida pelos proprietários em 15/12/2026** (CX, 1 × 2 KG, base KG; v2.1).
  - **Banco:** sem alteração estrutural no Bloco 4; próxima migration livre `0087`.
- **v1.8: Bloco 3 encerrado** (PROPOSTA §27, REGULARIZACAO v1.8):
  - 0085 e 0086 aplicadas pelos proprietários (PRE/POS OK, retratos idênticos);
  - R3 v1.3, só com indício concreto: 9 compras de BDJ ALUM e CREME CONFEITEIRO (R$ 1.325,92), sem alterar valores, fatores ou unidades; as outras 16 candidatas ficam pendentes;
  - R4 e R5 não executados; a Scala mantém o 130; o EAN do Passatempo será trocado pela tela;
  - validação final 18/18; pendências e checklist do Bloco 4 em PROPOSTA §27.5–§27.6.
- **v1.7: rodada final de homologação** (PROPOSTA §26), sem migration nova:
  - Solicitações: histórico de compras legível (a linha caiu de 1.059 px para 130 px de altura em 1280); a observação passou para baixo do produto na tabela;
  - Produtos: "Participa de" sem traço redundante; Estoque: botão de conferência sempre na mesma posição;
  - exemplos obrigatórios de apresentação (6 UN, 1.000 UN, 6 KG, 25 KG) e de lançamento (4 × R$ 79,14 = R$ 316,56; 100 KG; R$ 3,1656/KG) testados; o quadro de cálculo deixou de mostrar "R$ 0,00" com o preço vazio;
  - Ficha Técnica: campos idênticos ao cadastro antigo; desmarcar "Em produção" preserva ficha, ingredientes e registros (teste no banco local);
  - permissões conferidas na interface e no banco; nenhum perfil existente muda com a 0085;
  - PRE/POS 0085/0086 revalidadas em sequência; sequência do Bloco 3 confirmada (PROPOSTA §26.3).
- **v1.6: ajustes consolidados da 1ª rodada de homologação** (PROPOSTA §25), sem migration nova:
  - padrão único de unidades na digitação e na gravação, compatível com apresentações antigas (R2 continua só para o legado);
  - Estoque sem rolagem horizontal em 1280/1366/1440 px; Classificações, Dados gerais, Ficha Técnica e janelas de apresentação/compra compactadas;
  - Dashboard: filtros no padrão do BI, compras por fornecedor, tabela ordenável e paginada, "Entenda os indicadores";
  - Planejamento: necessidade × equivalência e cabeçalho fixo da matriz;
  - Estoque e Planejamento: cobertura da necessidade por solicitações/pedidos em aberto, na mesma unidade, sem converter unidades.
- **v1.3: validação final do Bloco 2** (detalhes em PROPOSTA §24 e REGULARIZACAO v1.1):
  - classificação das conversões no histórico (`conversao_status` na 0086): registrada · **comprovada (só com evidência objetiva, R4)** · inconsistente/"ambígua" (fora das comparações, valores preservados) — ajustado na v1.4;
  - R3 v1.2: **nunca atribui fator nem comprova**; só tira da comparação as compras com fator cujo preço destoa das demais do produto (indício). Unidade igual e preço coerente são apenas indícios (R1);
  - a 0086 grava a unidade-base presumida das compras antigas em coluna própria (`unidade_base_presumida`), identificável na tela, com auditoria, antes de qualquer troca de base;
  - R3 não depende do R2 (pode rodar antes da publicação); repetir depois do R2 é recomendado, não obrigatório;
  - resultados originais das consultas 10–15: não são mais necessários (v1.5);
  - cadastro do produto lê o histórico inteiro em lotes;
  - **sequência:** Bloco 3 = 0085/0086 + R1, R3, R4, R5 (compatíveis com o frontend publicado); Bloco 4 = publicação, depois R2 (depende das telas novas) e os ajustes de cadastro nas telas (bobina, palito, saco de lixo, habituais, Estoque, permissões reais);
  - novo teste `supabase/tests/0086_regularizacao_historico.test.mjs` (4/4) e variável `PADOCA_EXTRAS_DEPOIS` para rodar suítes antigas com as migrations novas por cima.

## 17. Ciclo 1 — Otimizações Operacionais de Produção, Expositores e Produtos (ENCERRADO em 16/12/2026)

> **Situação (v2.4, 16/12/2026): ENCERRADO.** Blocos 1–4 concluídos. **Bloco 3** (pelos proprietários): PRE 8/8 e POS 9/9 só OK/INFO; 4 funções SECURITY INVOKER, executáveis por authenticated e não por anon; PRE 3/6/7/8 = POS 6/7/8/9 (todos os md5 idênticos); quantitativos preservados (1.297 registros de produção, 1 turno aberto, 0 reabertos, 981 entradas no expositor, 20 abertas, 666 produtos, 74 receitas/62 de expositor, 44 produtos_estoque, 87 permissões, 133 por perfil, 102 individuais, das quais 12 nas permissões usadas pela 0087, respeitadas sem alteração). **Bloco 4:** homologação 24/24, commit `d7961a2`, Vercel Production buildId `y1ohtuWEzfo75gdMWafXF`. Usabilidade avaliada pelos proprietários no uso prático. Roteiro das funcionárias: `docs/operacoes-producao-produtos/roteiro-funcionarias.html`.
>
> Detalhes: `docs/operacoes-producao-produtos/PROPOSTA.md` (v1.2; §24 = revisão final), `mockup-producao-central.html` (10 cenários) e `mockup-produtos-edicao-lote.html` (8 cenários).

**Origem:** feedback das funcionárias da Padoca sobre a quantidade de cliques, etapas e telas para registrar produção, expor e retirar; e a manutenção do cadastro unificado de produtos. Antecipado aos ciclos previstos anteriormente, que foram renumerados (IDs preservados).

| ID | Frente | Aprovado como necessidade operacional | Depende de aprovação técnica e visual |
|---|---|---|---|
| PRD-05 | A — Simplificação de Produção e Expositores | lista única na tela Hoje; registrar e expor, reposição, sobras (com zero confirmado) e renovação, individuais e em lote; registro direto da produção concluída | RPC `registrar_operacoes_producao` (0087), PEPS na distribuição das sobras, consolidação do turno só na gravação das sobras (sem fechamento automático), Expositores como consulta e correções |
| PRO-05 | B — Edição em lote de Produtos | seleção múltipla (página, filtro inteiro, entre páginas) e edição coletiva com "Manter atual" | campos Seção, Categoria, Status, Participa de Produção e Controle de estoque; RPC `editar_produtos_lote` (0087) com auditoria; unidade-base fora do lote |

- **Banco previsto:** 1 migration aditiva (`0087`, 2 RPCs `SECURITY INVOKER`), sem tabela, coluna, índice ou permissão nova. Bloco 3 só para aplicá-la, com PRE/POS.
- **Decisões aprovadas (15/12/2026):** (1) sobras distribuídas pelo PEPS, do mais novo para o mais antigo (estimativa operacional, não identificação física); (2) sobras "não classificadas", sem mudar a sugestão de Produção; (3) troca sugerida de turno às 13h, com alteração manual; (4) Expositores no menu para consulta, desempenho e correções; (5) Tipo e Grupo fora da edição em lote; (6) inativação bloqueada com exposição aberta. Vendas estimadas nunca são confundidas com as vendas do G3.
- **Ajuste do Bloco 2:** nova produção no mesmo turno depois de encerramentos, sem trocar o turno (PROPOSTA §24.2).
- **Revisão final do Bloco 2:**
  - regra permanente da seção 2.2;
  - fechamento automático e chamada automática da tela Hoje removidos;
  - seleção só para o Zero sobras, com a barra mostrando quantas linhas preenchidas serão gravadas e quantas estão fora do filtro;
  - concorrência conferida também contra as funções excepcionais;
  - PRE com perfis × permissões;
  - roteiro de 1 página para as funcionárias (`roteiro-funcionarias.html`), a entregar no Bloco 4 (PROPOSTA §24).
- **Bloco 2 (detalhes em PROPOSTA §23 e §24):** banco 22/22 testes da `0087`, incluindo os cenários A–E dos proprietários e PRE/POS/reversão; homologação nas telas reais: 13 de 23 cenários executados na revisão, todos OK (os 10 restantes, incluindo os novos A18/A19, interrompidos por falta de memória do computador; repetir antes do Bloco 4); build de produção sem erros; regressão sem nova falha.
- **Preservado:** Histórico, Planejamento e sugestão, Sacos Fechados, Fichas Técnicas, cadastro unificado, Estoque, Classificações, apresentações, compras, Solicitações, Pedidos, Dashboard e Planejamento de Compras, G3, BI, permissões e auditorias. Nenhuma decisão do ciclo 0 foi reaberta.

### 17.1 Manutenção corretiva 0088 (23/12/2026)

Ajuste pontual do ciclo 1, sem reabrir o ciclo. Detalhes: `docs/operacoes-producao-produtos/manutencao-0088/LEIA-ME.md`.

- **Ocorrência (22/12/2026):** em Hoje > Detalhes > "Expor o que já foi produzido", a exposição das baguetes de 17/12 (6) e 18/12 (5) falhou com "você não tem permissão para esta operação".
- **Causas tratadas:**
  - operar o expositor sem a permissão de vê-lo esbarrava na RLS;
  - sessão vencida aparecia como falta de permissão (causa provável da ocorrência: a PRE de produção não mostrou nenhum usuário com operar sem visualizar);
  - sem `producao.editar`, 5 operações terminavam sem erro e sem gravar;
  - sem ver o expositor, a lista e o Dashboard inventavam a quantidade "não exposta".
- **Solução:** origem e data de entrada no expositor (regularização retroativa auditada por turno); permissões coerentes na tela e no banco, sem ampliar acessos; conferência de gravação nas atualizações diretas; mensagem de sessão vencida.
- **Banco:** `0088` troca 3 funções (`registrar_operacoes_producao`, `gerenciar_sobras_producao_registro`, `completar_producao_retroativa`). Aplicada em 23/12/2026 pelos proprietários: PRE sem FALHA, auditoria complementar sem ocorrências nos 4 casos, zero envios fantasmas, POS 5/5, retrato idêntico.
- **Publicação:** `fdf14c0` (Vercel Production buildId `FbalOGn-4tct7J8LP2IeX`).
- **Testes:** 0088 13/13 e 0087 23/23, com RLS e usuário autenticado; lib 26/26; homologação local 28/28; build de produção sem erros.
- **Regularização do PÃO BAGUETE:** a cargo dos proprietários, pela interface publicada, sem alteração direta no banco (passo a passo no LEIA-ME da manutenção). O turno de 21/12 (7) permanece inalterado.

### 17.2 Manutenção 0089: sobras e encerramento por entrada (26/12/2026, CONCLUÍDA: aplicada e publicada)

Ajuste do ciclo 1, sem reabrir o ciclo. Detalhes: `docs/operacoes-producao-produtos/sobras-por-entrada-0089/LEIA-ME.md`.

- **Necessidade:** depois da 0088, o PÃO BAGUETE ficou com 4 produções abertas e todas expostas (17/12 manhã 6, 20/12 manhã 14, 21/12 tarde 7, 23/12 manhã 6; 33 unidades). As sobras da lista da tela Hoje encerram todas as entradas abertas do produto (PEPS); faltava regularizar cada produção sem mexer nas outras.
- **Tela Hoje:** a lista principal não mudou (produção, exposição e sobras consolidadas com PEPS).
- **⋯ Detalhes:** um cartão por produção (dia e turno), igual no computador e no celular, com produzido, exposto, não exposto e as entradas no expositor. Em cada cartão:
  - **Lançar sobras** de uma entrada, com venda estimada e aviso antes de confirmar se o turno vai encerrar; data real da retirada opcional;
  - **Expor N não expostas**, parcial ou retroativo, sem criar produção;
  - Editar, Corrigir e Excluir a entrada; falta; Classificar sobras; Corrigir produção; Reabrir, conforme as permissões de sempre.
- **Expositores:** ação **Lançar sobras** nas entradas abertas, com o mesmo formulário e a mesma gravação.
- **Regras:**
  - o turno só encerra quando toda a produção dele está exposta e todas as suas entradas estão encerradas;
  - vazio ≠ zero;
  - nenhum encerramento automático;
  - uma entrada não interfere nas outras;
  - datas de produção e de entrada preservadas;
  - a data real da retirada, quando informada, fica na auditoria, separada da data efetiva do lançamento; quando não informada, fica "não informada".
- **Banco (`0089`):**
  - troca `registrar_operacoes_producao` (campo `sobras_entradas`), com os mesmos acessos;
  - cria a trava `producao_registros_fechar_sem_entrada_aberta`, que impede fechar turno com entrada aberta por qualquer caminho, inclusive por quem não vê o expositor. Exceção estreita: um turno que já estava fechado e é reaberto e fechado de novo na mesma operação ("Corrigir produção") passa, para que os turnos legados continuem corrigíveis;
  - o resultado das sobras por entrada informa `turno_ja_encerrado`, para a tela dizer que o turno legado não muda;
  - sem tabela, coluna, permissão ou RPC nova.
- **PRE real (26/12/2026):** sem FALHA; PÃO BAGUETE conforme esperado; linha 6 com **17 turnos já fechados com entrada aberta** (11/12 a 15/12, anteriores ao ciclo 1). Eles não impedem a 0089. Na análise:
  - lançar as sobras de uma entrada legada encerra só a entrada; o turno, o Histórico, o Planejamento e o BI não mudam;
  - "Corrigir produção" desses turnos era barrada pela trava, porque reabre e fecha na mesma operação. Corrigido com a exceção acima;
  - a tela dizia "o turno continua aberto" para um turno já encerrado. Corrigido: o cartão mostra "Encerrado · entrada aberta" com orientação, a confirmação avisa que vendidas e sobras do turno não mudam, e "Reabrir" só aparece depois de lançar a entrada. Reabrir antes faria a consolidação recalcular o turno;
  - a conferência dos 17 virou OPE-02. A PRE não mudou (mesmo MD5); mudaram a 02 e a 03.
- **Testes (versão final, a publicada):**
  - banco, com RLS e usuário autenticado: 0089 14/14 (E11–E13 do legado), 0088 13/13, 0087 23/23, 0074 17/17, 0083 31/31, 0084 21/21. O teste do dado legado da 0087 passou a montar o turno antigo como já existente, porque a trava recusa criar esse estado;
  - lib 38/38 (operacoesCentral, linhasHoje e operacoesTurno), numa cópia limpa;
  - homologação nas telas reais: **40/40**, em 4 lotes seguidos no mesmo servidor (mesma ordem e mesmo estado da rodada completa), com D12 do legado;
  - build de produção sem erros;
  - as falhas de 0085/0086 já existiam na base `ca323cc` e não têm relação com a 0089 (INF-06, ciclo 2).
- **Banco aplicado (Bloco 3, 26/12/2026):** os proprietários executaram 01, 02 e 03. PRE sem FALHA; POS 5/5 OK ou INFO, sem FALHA; linhas 3 e 4 idênticas às da PRE, inclusive quantitativos e MD5. Scripts em `G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\Ciclo 1 - 0089 sobras por entrada\`. **Não executar de novo**; o 04 só com orientação.
- **Publicação (Bloco 4):** `ce4328d` em `main` (Vercel Production buildId `HiMQynLjH0ZGfFoyMOFhx`).
- **Regularização operacional, pelos proprietários, na tela Hoje (nada pelo banco):**
  - PÃO BAGUETE: ⋯ Detalhes → **Lançar sobras** em cada entrada, uma produção por vez (passo a passo no LEIA-ME);
  - 17 turnos legados (OPE-02): cartões "Encerrado · entrada aberta"; lançar antes das próximas sobras do mesmo produto na lista e sem reabrir o turno antes;
  - roteiro das funcionárias atualizado (itens 7 e 8).
- **Próxima migration livre:** `0090`.
