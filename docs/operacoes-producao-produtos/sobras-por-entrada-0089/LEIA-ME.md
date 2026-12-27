# Ciclo 1: Bloco 3, migration 0089 (sobras e encerramento por entrada)

> **EXECUTADA E APROVADA em 26/12/2026 pelos proprietários.**
> - 01 (PRE): nenhuma FALHA; PÃO BAGUETE conforme esperado; linha 6 com 17 turnos legados (11/12 a 15/12), conferidos depois pela tela (OPE-02).
> - 02 (0089): aplicada.
> - 03 (POS): 5/5 OK ou INFO, sem FALHA; linhas 3 e 4 idênticas às da PRE, inclusive quantitativos e MD5.
> - Frontend publicado em `ce4328d` (Vercel Production buildId `HiMQynLjH0ZGfFoyMOFhx`).
> - **Não executar de novo.** O 04 não deve ser usado sem orientação.
> - Próxima migration livre: `0090`.

## O que muda

A 0089 deixa lançar as sobras de **uma entrada do expositor** e encerrar só essa entrada, sem mexer nas demais. Isso vale no **⋯ Detalhes** da tela Hoje e na tela **Expositores**.

O turno só encerra quando:
- toda a produção dele estiver exposta;
- todas as entradas dele estiverem encerradas com sobras confirmadas.

As sobras do produto na lista da tela Hoje continuam como sempre: valem para todas as entradas abertas, distribuídas pelo PEPS.

A 0089 faz duas coisas no banco:
1. **Troca 1 função** (`registrar_operacoes_producao`), com a mesma assinatura e os mesmos acessos. Ela ganha o campo `sobras_entradas`, com a **data real da retirada** opcional por entrada.
2. **Cria 1 trava de integridade**: uma função de gatilho com o seu gatilho em `producao_registros`. Nenhum turno passa a "fechado" enquanto tiver entrada aberta no expositor, por nenhum caminho. Isso vale inclusive para quem não tem **Ver expositores** e, por isso, não enxerga as entradas abertas. É a regra da 0087 ("turno com entrada aberta não é consolidado") aplicada a todos os caminhos. Usuários não conseguem executar essa função diretamente. Única exceção: um turno que **já estava fechado** e é reaberto e fechado de novo na mesma operação (a correção de **Corrigir produção**) passa, para que os turnos legados continuem corrigíveis. Nenhum turno *passa* a fechado com entrada aberta.

**Data real da retirada:**
- é opcional e fica registrada só na auditoria, separada da data efetiva do lançamento;
- em branco, a auditoria registra "não informada": nada é presumido;
- quando informada, precisa ficar entre a entrada e hoje.

E **não** faz:
- não cria tabela, coluna, regra de acesso, permissão nem RPC;
- não altera nenhum dado;
- não amplia nenhum acesso. Quem lança sobras por entrada precisa das mesmas três permissões das sobras de sempre: **Ver expositores**, **Operar expositores** e **Editar produção**.

Tudo roda numa transação só: se algo falhar, nada fica aplicado.

## Ordem de execução (SQL Editor do Supabase)

| # | Arquivo | O que faz | Quando |
|---|---|---|---|
| 01 | `01_0089_PRE_auditoria.sql` | **Somente leitura.** Pré-requisito, retrato e situação atual do PÃO BAGUETE. | Antes da 02 |
| 02 | `02_0089_migration.sql` | Troca a função e cria a trava. Não mexe em dados. | Depois da conferência da 01 e da autorização |
| 03 | `03_0089_POS_auditoria.sql` | **Somente leitura.** Confirma a aplicação. | Logo após a 02 |
| 04 | `04_0089_REVERTER_somente_contingencia.sql` | Volta a função ao que era na 0088. | **Só se orientado**, em contingência |

## 01: pré-auditoria

**Esperado:** nenhuma linha com **FALHA**. Guarde o resultado: as linhas 3 e 4 serão comparadas com a 03.

| Linha | O que mostra |
|---|---|
| 1 | O que a 0089 usa já existe. Deve ser **OK**. |
| 2 | A 0088 está aplicada e a 0089 ainda não. Deve ser **OK**. |
| 3 | Quantitativos de referência: registros, entradas e permissões. |
| 4 | Retrato do banco: demais funções, tabelas, regras de acesso e gatilhos. |
| 5 | **Diagnóstico:** produções do PÃO BAGUETE ainda não encerradas, com as suas entradas. Esperado em 26/12: 17/12 manhã 6/6, 20/12 manhã 14/14, 21/12 tarde 7/7 e 23/12 manhã 6/6, todas abertas. |
| 6 | **Diagnóstico:** turnos **já fechados** que ainda têm entrada aberta. É legado do fluxo antigo: a 0089 não os altera e as correções desses turnos continuam possíveis. A PRE real de 26/12 mostrou **17 turnos, de 11/12 a 15/12**. Eles **não impedem** a 0089: a trava só age quando um turno *passa* a fechado. Ver "Regularização dos turnos legados" abaixo. |

Se a linha 5 mostrar algo diferente do esperado, envie o resultado antes de seguir. Nada é corrigido automaticamente.

## 03: pós-auditoria

**Esperado:** nenhuma **FALHA**. As linhas 3 e 4 devem ser **idênticas** às linhas 3 e 4 da 01, inclusive os MD5.

| Linha | O que confere |
|---|---|
| 1 | A função nova está no lugar, com as correções da 0088 preservadas, a data real da retirada e o aviso de turno já encerrado (legado). |
| 2 | Mesma assinatura e mesmos acessos: quem tem login executa, quem não tem não executa; SECURITY INVOKER. |
| 3 e 4 | Quantitativos e retrato idênticos aos da 01 (o retrato não inclui os dois objetos da 0089). |
| 5 | Trava ativa: a função de gatilho existe, não é executável por usuários e o gatilho está ligado. |

Depois da 03, publica-se o frontend (Bloco 4). A regularização das baguetes é feita depois, pela tela.

## 04: reversão (somente contingência)

Remove a trava e recria a função exatamente como estava na 0088. Não toca em dados.

**Não executar sem orientação.** Se a reversão for usada, o frontend da 0089 precisa voltar junto: sem a 0089, o botão "Lançar sobras" recebe erro e nada grava.

## Regularização das baguetes pela tela (depois da publicação)

1. Abra **Produção → Hoje → ⋯** do PÃO BAGUETE. Cada produção aparece num cartão com as suas entradas.
2. No cartão **17/12 · Manhã**, clique em **Lançar sobras** e digite as sobras dessa entrada (**0** se tudo foi vendido).
3. Se souber o dia em que as baguetes foram retiradas, informe em **Data real da retirada**. Se não souber, deixe em branco.
4. Clique em **Confirmar sobras e encerrar entrada**. Só a entrada de 17/12 é encerrada, junto com o turno de 17/12. As outras 27 unidades continuam no expositor.
5. Repita nas demais produções quando as sobras de cada uma forem conhecidas. Se um turno tiver mais de uma entrada, ele só encerra com a última.
6. Campo vazio não encerra nada: vazio não é zero.

Ou, quando todas as baguetes do expositor forem conferidas de uma vez, use a coluna **Sobras** da lista, como sempre (PEPS).

## Regularização dos turnos legados (PRE linha 6, depois da publicação)

São turnos encerrados antes do Ciclo 1 cuja entrada no expositor ficou aberta. Na PRE de 26/12 eram 17, de 11/12 a 15/12. Nada é corrigido automaticamente: cada entrada é conferida e lançada por quem sabe o que aconteceu com ela.

**O que acontece ao lançar as sobras de uma entrada legada:**
- só a entrada é encerrada no expositor, com as sobras informadas e a venda estimada dela;
- o turno **não muda**: produzido, vendidas, sobras, aproveitáveis, perdas e situação "Encerrado" ficam exatamente como estavam;
- Histórico, Planejamento e BI leem os números do turno, então também não mudam;
- nenhuma produção é criada ou duplicada;
- a auditoria registra a entrada, as sobras, a data real da retirada (ou "não informada") e a data do lançamento.

**Passo a passo:**
1. Abra **Produção → Hoje → ⋯** do produto. O cartão do turno legado aparece como **"Encerrado · entrada aberta"**, com uma orientação.
2. Na entrada aberta, clique em **Lançar sobras** e digite as sobras dessa entrada (**0** se tudo foi vendido). Se o dia da retirada for conhecido, informe em **Data real da retirada**; se não, deixe em branco.
3. A tela avisa que o turno já está encerrado e mostra as vendidas e as sobras dele, que não mudam. Clique em **Confirmar sobras e encerrar entrada**.
4. Se o turno tiver mais de uma entrada aberta, repita em cada uma. O cartão passa a **"Encerrado"** quando a última for lançada.
5. Também é possível pela tela **Expositores → Lançar sobras**, com o mesmo efeito.

**Se as sobras da entrada forem diferentes das sobras já registradas no turno:**
- O sistema aceita e não ajusta nada sozinho: a entrada fica com o que foi informado, e o turno com o que já tinha.
- Se o valor certo for o do turno, não há mais nada a fazer.
- Se o valor certo for o da entrada e o turno precisar refletir isso, primeiro lance a entrada. Depois use **Corrigir produção** no próprio cartão (ou no Histórico) para ajustar vendidas e sobras do turno, com motivo; e, se for o caso, **Classificar sobras**. O turno continua encerrado.

**Cuidados:**
- **Não reabra** um turno legado antes de lançar as sobras da entrada. Se ele estiver reaberto quando a entrada for encerrada, o sistema o fecha de novo e recalcula vendidas e sobras pelas sobras das entradas, desfazendo os números anteriores e a classificação. Por isso, no Detalhes, **Reabrir** só aparece depois que a entrada for lançada.
- Lance as entradas legadas **antes** das próximas sobras do produto na coluna **Sobras** da lista. Pelo PEPS, as sobras da lista vão para as entradas mais novas, e as legadas que restarem seriam encerradas com o resto, normalmente 0, como se tudo tivesse sido vendido. O turno legado continua sem mudança, mas a entrada perderia o valor conferido.
- É preciso ter **Ver expositores**, **Operar expositores** e **Editar produção**. Sem **Ver expositores**, as entradas não aparecem e nada pode ser lançado.
