# Homologação local — Ciclo 1 (central da tela Hoje e Produtos em lote)

Roda as **telas reais** do sistema contra um banco PGlite em memória. O banco é montado com **todas as migrations reais (0001–0088)** e dados fictícios. RLS, gatilhos e funções do banco são os reais.

- **Não há conexão com o Supabase.**
- O repositório não é alterado: tudo acontece numa cópia temporária.
- O cliente falso e o emulador são os mesmos da homologação do ciclo 0 (`homologacao/produtos-estoque/overlay`).

## Como iniciar

```
node homologacao/operacoes-producao/preparar.mjs
```

1. A cópia vai para `%TEMP%\padoca-homologacao-ciclo1`, e a porta padrão é a **3921**.
2. Depois, dois cliques em `iniciar-homologacao.cmd`, na raiz da cópia. Na primeira vez ele compila.
3. Abrir **http://localhost:3921/homologacao** e escolher o usuário.

## Usuários fictícios

| Usuário | Perfil | Para conferir |
|---|---|---|
| Produção Teste (`…0d`) | operacional | a rotina da funcionária na central da tela Hoje |
| Admin Teste (`…0a`) | proprietario_admin | edição em lote de Produtos, com todos os campos |
| Produção Limitada (`…0e`) | operacional sem `producao_expositores.operar` e sem `producao.cancelar` | os bloqueios de permissão |
| Produção sem Ver Expositor (`…0f`) | operacional sem `producao_expositores.visualizar` (0088) | o aviso de permissão em "Expor o que já foi produzido" |
| Gestão Teste (`…0c`) | gestao | Produtos sem os campos de Produção/Estoque no lote; sem a tela Hoje |

## Dados fictícios (relativos ao dia de hoje)

**Exposições de dia anterior:**
- coxinha: manhã 20 + tarde 15, vence hoje;
- bolo de cenoura: há 2 dias;
- bolo de chocolate e brigadeiro: ontem.

**Hoje:**
- sonho: 20 expostos;
- esfiha: 24 expostos;
- rosca doce: 12 produzidos e 8 expostos (4 não expostos);
- pão francês: manhã 300, sem expositor.

**Caso PÃO BAGUETE (0088):** hoje−5 manhã 6, hoje−4 tarde 5 e hoje−1 tarde 7, tudo produzido e nada exposto.

**Sem produção:** pão de queijo, croissant, torta de frango e pão de forma.

**Produtos:**
- 51 no catálogo, com 12 salgados sem seção;
- saco de lixo 60L sem unidade-base, que impede o controle de estoque.

## Roteiro automatizado

Com o servidor no ar, rode:

```
node homologacao/operacoes-producao/roteiro.mjs http://localhost:3921 <pasta-das-capturas>
```

São 28 cenários (20 da tela Hoje, 4 de Produtos e, desde a 0088, C01–C04 do caso PÃO BAGUETE; A20 confere o Histórico durante uma nova fornada), em computador (1440 px) e celular (390 px). Entre eles, A18 confere pela rede que abrir, atualizar, trocar turno ou filtro não grava nada, e A19 confere que a seleção não muda o que é gravado. A rodada inteira leva mais de 10 minutos: rode em blocos com o 4º argumento (ex.: `A14,A15,A16`). Antes de iniciar, confirme que nenhum servidor antigo ocupa a porta 3921. Resultado na publicação (16/12/2026): 24/24.

Para cada um, o roteiro:
1. recria o banco;
2. digita e grava como a funcionária;
3. confere o resultado na tela;
4. grava uma captura e o `relatorio.json`.

**Redefinir os dados:** botão "Recriar banco" em `/homologacao`, ou reiniciar o servidor.
