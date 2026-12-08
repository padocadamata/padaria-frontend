# Homologação local — Produtos, Ficha Técnica, Estoque e Compras (Bloco 2)

Roda as **telas reais** do sistema contra um banco PGlite em memória, montado com **todas as migrations reais (0001–0086)** e dados fictícios. RLS, gatilhos e RPCs são os reais. **Não há conexão com o Supabase.** O repositório não é alterado: tudo acontece numa cópia temporária.

## Como iniciar

```
node homologacao/produtos-estoque/preparar.mjs --iniciar
```

- Destino padrão: `%TEMP%\padoca-homologacao-produtos`. Porta padrão: **3920**.
- Opções:
  - `[pasta-destino]`;
  - `--porta=NNNN`;
  - `--node-modules=<pasta>`: reaproveita, por junção, um `node_modules` já instalado, em vez de rodar `npm install`. Exemplo: `%TEMP%\padoca-homologacao-bi\node_modules`.
- Abra **http://localhost:3920/homologacao** e escolha o usuário fictício. A faixa laranja "HOMOLOGAÇÃO LOCAL" fica visível em todas as telas.

## Usuários fictícios

| Usuário | Perfil | O que deve ver |
|---|---|---|
| Admin Teste (`…0a`) | proprietario_admin | Tudo: Produtos, Estoque, Classificações, Ficha, Compras, Dashboard e Planejamento |
| Gestão (`…0c`) | sem Produtos/Pedidos | "Acesso negado" em Produtos, Estoque, Dashboard e Planejamento |
| Produção (`…0d`) | operacional | `/producao/produtos` redireciona para Produtos (só itens em produção, sem preços); Ficha editável; Dados gerais só leitura; Estoque e Dashboard negados |
| Conferente (`…0e`) | conferência de estoque | Estoque: confere e confirma, não configura |

## Roteiro sugerido

Roteiro operacional completo: `docs/produtos-estoque-compras/PROPOSTA.md` §24.5. Exemplos de regularização na semente fictícia (o R3 real é aplicado ao montar o banco):
- **LEITE INTEGRAL 1 L › Compras:** caixa lançada como litro (R$ 158) → **ambígua**, fora do menor preço;
- **COPO DESCARTÁVEL 200 ML › Compras:** compra antiga com unidade-base **(presumida)**;
- **PALITO DE CHOCOLATE › Compras:** compra em CX **comprovada** com evidência (nota fictícia).


1. **Produtos** (`/catalogo`): filtros, "Menor preço" (histórico inteiro + última compra), coluna "Participa de", paginação.
2. **Cadastro** (`/catalogo/<id>`): abas Dados gerais / Comercial / Ficha Técnica / Estoque / Compras.
   - **Compras:** resumo de preços (última compra, último comparável, menor do histórico).
   - **Lançar compra:** o fornecedor traz a apresentação habitual e o quadro calcula o equivalente e o custo/base.
3. **Estoque** (`/catalogo/estoque`):
   - digitar o atual: Enter passa para a próxima, ↑/↓ navegam, Esc desfaz;
   - ✓ confirma a mesma quantidade;
   - "Salvar alterações" grava; um conflito de concorrência aparece na barra;
   - selecionar itens e "Incluir em solicitação": avisos de solicitação pendente ou pedido aguardando, com "incluir mesmo assim".
4. **Pedidos › Solicitações:** as solicitações criadas em lote aparecem com os indicadores de preço.
5. **Pedidos › Dashboard** e **Planejamento:** períodos, gráficos, análise por produto (`?produto=`), matriz da semana, chips de dia no celular.
6. **Redefinir os dados:** reiniciar o servidor.

## Arquivos

- `preparar.mjs`: cria a cópia, aplica o overlay e, opcionalmente, inicia o `next dev`.
- `montar-banco.mjs`: aplica as migrations, os stubs de legado (inclui as colunas antigas de `receitas` que não têm migration) e a semente fictícia. Gera `banco.retrato`.
- `overlay/`: cliente Supabase falso, emulador PostgREST (`pages/api/homologacao.js`), página de escolha de usuário e middleware. **Só existe na cópia.**

## Modo leve (padrão)

`preparar.mjs` coloca `iniciar-homologacao.cmd` na raiz da cópia. Com dois cliques, ele compila (só se ainda não houver build) e inicia `next start -p 3920`, com até 1 GB de heap e sem recarregamento automático. Usa cerca de 100 MB, contra cerca de 1 GB do `next dev`. Iniciado fora do Claude Code, não é encerrado pelo controle de memória da sessão. Depois de alterar o código: apagar `.next` (ou rodar `npx next build`) e iniciar de novo.

Para conferir telas com volume próximo do real: `HOMOLOGACAO_VOLUME=150 node homologacao/produtos-estoque/montar-banco.mjs` na cópia (cria 150 produtos extras controlados) e reiniciar o servidor. Para voltar ao banco padrão, rodar o mesmo comando sem a variável.

## Rodada final (PROPOSTA §26)

Imagens das telas corrigidas nesta rodada e da análise detalhada de compras por produto: `homologacao/produtos-estoque/imagens-rodada-final/`.
