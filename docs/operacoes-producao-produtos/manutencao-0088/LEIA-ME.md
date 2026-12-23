# Manutenção corretiva do Ciclo 1: 0088 ("Expor o que já foi produzido")

- **Ocorrência:** PÃO BAGUETE, 22/12/2026, na tela Hoje.
- **Escopo:** ajuste pontual do Ciclo 1, sem reabrir o ciclo. O Ciclo 2 não é afetado: o trabalho foi feito num worktree isolado, a partir do main publicado (`b6d1128`).
- **Solução:** aprovada pelos proprietários em 22/12/2026, inclusive os campos **Produção de origem** e **Entrada no expositor**.
- **Situação: CONCLUÍDA em 23/12/2026.**
  - `0088` aplicada pelos proprietários: PRE sem FALHA, auditoria complementar sem ocorrências, zero envios fantasmas, POS 5/5 OK ou INFO, linhas 3 e 4 idênticas.
  - Publicada em `fdf14c0` (Vercel Production buildId `FbalOGn-4tct7J8LP2IeX`).
  - **Não executar a 0088 de novo.** Próxima migration livre: `0089`.

## Diagnóstico

**1. Causa da mensagem "Nada foi gravado: você não tem permissão para esta operação."**

A pessoa tinha `producao_expositores.operar`, mas não tinha `producao_expositores.visualizar`. Nesse caso:

- a tela Hoje mostrava o botão só com base em `.operar`;
- o banco conferia só `.operar` antes de gravar;
- a gravação esbarrava na RLS de leitura das entradas do expositor, no `insert … returning` da `criar_lote_expositor`;
- o erro chegava como RLS genérica (42501), e a tela não dizia qual permissão faltava.

**1b. Revisão após a pré-auditoria (23/12/2026)**

A PRE de produção não mostrou nenhum usuário com `.operar` sem `.visualizar`, então a causa do item 1 não explica a tentativa de 22/12. A causa compatível é **sessão vencida**:
- quando o token de acesso vence e a renovação falha (aparelho parado ou rede instável), o `supabase-js` envia a chamada **sem login**;
- sem login, o banco recusa com `permission denied for function registrar_operacoes_producao` (42501);
- a tela traduzia isso como "você não tem permissão".

O comportamento foi confirmado no código da biblioteca e reproduzido no teste P4. A prova definitiva está nos logs do Supabase, e a linha 5 da `01b` dá um indício.

**Correção (só no frontend):** esse erro e o "JWT expired" agora mostram "sua sessão expirou… recarregue a página". O defeito do item 1 continua corrigido pela 0088.

**2. Quantidade "não exposta" incorreta**

Sem `.visualizar`, as entradas não são carregadas. A lista somava toda a produção como "não exposta", e o Dashboard afirmava "Produzido e não exposto".

**3. "Sucesso sem gravação"**

Sem `producao.editar`, a RLS de UPDATE esconde o registro, e a operação termina **sem erro e sem gravar**. A revisão encontrou 5 casos:

| Operação | Antes | Agora |
|---|---|---|
| Expor o já produzido (central, `FOR UPDATE`) | nada exposto, auditoria registrava "expôs N" | expõe (a operação exige só `.operar` e `.visualizar`); se faltar qualquer unidade, nada é gravado |
| `gerenciar_sobras_producao_registro` | terminava sem gravar | recusa: "requer a permissão producao.editar" |
| `completar_producao_retroativa` | terminava sem gravar | recusa: "requer a permissão producao.editar" |
| Fechar turno (UPDATE direto, `operacoesTurno.fecharTurno`) | "fechado" e auditoria registrada | confere a linha gravada; se não gravou, erro e nenhuma auditoria |
| Marcar falta (UPDATE direto, `MarcadorFalta`) | marcação aparente e auditoria | confere a linha gravada; se não gravou, erro e nenhuma auditoria |

Na tela, essas ações já ficam escondidas para quem não tem `producao.editar`. O problema aparecia com permissões alteradas depois do login, ou com exceções individuais de permissão.

Matriz completa: 19 operações de Produção e Expositores, cada uma como administrador, operacional e operacional sem cada uma de 8 permissões, com a RLS ligada. Depois das correções, não resta nenhum caso de sucesso sem gravação.

**4. Por que os testes do Ciclo 1 não pegaram**

Os testes rodavam como superusuário, que ignora a RLS. Daí a diretriz permanente abaixo.

**5. Quem não tem o problema**

Administrador e perfil operacional com as permissões padrão expõem normalmente, inclusive produção de dias anteriores.

**6. Ordem numa quantidade parcial (sem escolher a origem)**

Os turnos pendentes mais antigos saem primeiro, por data e depois turno, com a manhã antes da tarde. A entrada fica com a data de hoje.

## Solução

- **Produção de origem e Entrada no expositor:** campos novos em Detalhes, "Expor o que já foi produzido".
  - A data de entrada vai da data da produção até hoje e serve para regularização retroativa.
  - A produção não muda.
  - A auditoria registra cada exposição por turno, marcada como "regularização retroativa", com quem fez e quando.
- **Permissões:** o banco confere `producao_expositores.visualizar` junto com `.operar` (expor e sobras de expositor), com mensagem clara.
  - A tela não oferece o botão a quem não pode ver o expositor.
  - A lista mostra "Sem permissão para ver o expositor" em vez de uma quantidade inventada.
  - O Dashboard mostra "Pendente no expositor".
- **Sucesso sem gravação:** eliminado nos 5 casos da tabela.
- **Nenhum acesso foi ampliado:** quem era barrado continua barrado, agora com a razão explicada.
- **Regra permanente mantida:** expor nunca encerra nada. Só as sobras gravadas encerram.

**Proteção sem o `FOR UPDATE` (teste P7):**
- trava por produto e conferência do estado esperado: tela desatualizada e clique repetido não gravam;
- gatilho `producao_expositor_lotes_protecao` (`SECURITY DEFINER`): trava o turno e recusa enviado acima do produzido em qualquer caminho;
- se faltar qualquer unidade, a operação inteira é desfeita.

**A 0088 troca 3 funções e mais nada.** São elas: `registrar_operacoes_producao`; `gerenciar_sobras_producao_registro` e `completar_producao_retroativa`, estas duas só com a checagem de `producao.editar` no início. As assinaturas e os acessos são os mesmos. Nenhuma tabela, regra de acesso, permissão ou dado é alterado.

## Diretriz permanente (a partir de 22/12/2026)

**Testes de permissão e de RLS rodam com usuário autenticado e permissões efetivas, nunca só como superusuário.** Em PGlite:

1. `set role authenticated` (ou `anon`), com `auth.uid()` do usuário de teste;
2. exceções individuais (`usuario_permissoes`), uma por vez;
3. conferência de que **toda gravação ou falha com erro claro**: sucesso sem gravação conta como defeito.

O exemplo está em `supabase/tests/0088_expor_producao_existente.test.mjs` (`comoUsuario`).

## Bloco 3: execução manual (proprietários, no SQL Editor)

Os scripts definitivos estão em `G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\Manutenção Ciclo 1 - 0088`. A sequência é: 01 pré-auditoria e diagnóstico, 02 migration, 03 pós-auditoria, 04 reversão (só contingência). O LEIA-ME de lá traz os detalhes.

No repositório, os mesmos arquivos são:
- `01_0088_PRE_auditoria.sql`;
- `supabase/migrations/0088_expor_producao_existente.sql`;
- `02_0088_POS_auditoria.sql`;
- `03_0088_REVERTER_somente_se_orientado.sql`.

**Auditoria complementar `01b_0088_auditoria_complementar.sql` (somente leitura):** sessão e permissões de 22/12 e os 4 casos de sucesso sem gravação, cada um pelo rastro que deixou em `logs_auditoria`. O teste do Bloco 3 reproduz os 4 casos e confere que ela acusa cada um.

**Registros inconsistentes encontrados pela pré-auditoria** (linha 7, envios fantasmas) não são corrigidos automaticamente. Cada um recebe uma análise individual antes de qualquer regularização.

## Regularização do PÃO BAGUETE pela interface publicada (passo a passo definitivo)

Quem faz precisa ter, no perfil, **Ver expositores**, **Operar expositores** e **Editar produção**. O perfil de administrador tem as três.

**Antes de começar**
1. Recarregue a página (F5) e entre de novo se for pedido. Isso evita a sessão vencida de 22/12.
2. Abra **Produção → Hoje**. Na linha do **PÃO BAGUETE**, a coluna de exposição deve mostrar **18 não expostos** (6 + 5 + 7).

**Passo 1: 17/12, manhã**
1. Clique em **⋯** (Detalhes de PÃO BAGUETE).
2. Em **Expor o que já foi produzido**, campo **Produção de origem**, escolha **17/12 · Manhã — 6 não exposta(s)**.
3. Em **Quantidade**, digite **6**.
4. Em **Entrada no expositor**, informe **17/12/2026**. Aparece o aviso "Regularização retroativa…".
5. Clique em **Expor sem nova produção**.

Confirmação esperada: "PÃO BAGUETE: 6 unidade(s) já produzidas enviadas ao expositor. Nenhuma produção nova foi criada", com "6 do turno 17/12 · Manhã, entrada em 17/12 (regularização retroativa)".

**Passo 2: 18/12, tarde**

Repita o passo 1 com **18/12 · Tarde — 5 não exposta(s)**, quantidade **5** e entrada **18/12/2026**.

Confirmação esperada: "5 do turno 18/12 · Tarde, entrada em 18/12 (regularização retroativa)". A linha passa a mostrar **7 não expostos**, que são os de 21/12.

**Passo 3: conferência antes das sobras**

Abra **⋯** de novo e veja **Entradas no expositor**. Devem estar abertas **apenas** as duas entradas regularizadas: 17/12 com 6 e 18/12 com 5.

**Se houver outra entrada aberta** (por exemplo, baguetes expostas hoje), **não grave zero**. As sobras encerram todas as entradas abertas do produto, então nesse caso informe as sobras reais do expositor ou faça o passo 4 só depois de conferir o expositor.

**Passo 4: sobras zero, já que tudo foi vendido**
1. Na lista, na coluna **Sobras** do PÃO BAGUETE, digite **0**.
2. Clique em **Gravar**.

Confirmação esperada: "PÃO BAGUETE: zero sobras, 2 turnos encerrados".

**Resultado esperado** (confira em Detalhes ou no Histórico):

| Turno | Produzidas | Expostas | Situação | Vendidas | Sobras |
|---|---|---|---|---|---|
| 17/12 manhã | 6 | 6 (entrada 17/12) | encerrado | 6 | 0 |
| 18/12 tarde | 5 | 5 (entrada 18/12) | encerrado | 5 | 0 |
| 21/12 tarde | 7 | 0 | **aberto, inalterado** | | |

Nenhuma produção nova é criada. Na auditoria, cada exposição fica registrada com quem fez, quando, o turno de origem e a marcação "regularização retroativa registrada em 23/12/2026" (ou na data em que for feita).

**Se aparecer alguma mensagem de erro:** nada foi gravado. Anote o texto exato e não repita mais de uma vez.
- "sua sessão expirou…": recarregue a página, entre de novo e repita.
- Qualquer outra mensagem: envie o texto antes de tentar outra vez.

## Testes

- `supabase/tests/0088_expor_producao_existente.test.mjs`: 13/13, com a RLS ligada.
  - B1: cenário obrigatório da Baguete.
  - B2 a B5: ordem PEPS, origem escolhida, validações e turno encerrado.
  - P1 a P7: permissões, sessão sem login, concorrência sem o `FOR UPDATE` e a revisão de `producao.editar`.
  - Bloco 3: PRE, 01b (com os 4 casos reproduzidos), 0088, POS e reversão.
  - Contra a 0087, os testes da 0088 falham, o que prova os defeitos.
- `supabase/tests/0087_*.test.mjs`: 23/23 sobre a 0088.
- `lib/producao/__tests__/operacoesCentral.test.mjs`: 17/17.
- `lib/producao/__tests__/operacoesTurno.test.mjs`: 9/9, numa cópia limpa fora do Google Drive. A falha anterior era o `node_modules` do Drive, não o código.
- Homologação local (`homologacao/operacoes-producao/`): os 24 cenários do Ciclo 1 mais C01 a C04 (Baguete simulada e usuário "Produção sem Ver Expositor").
