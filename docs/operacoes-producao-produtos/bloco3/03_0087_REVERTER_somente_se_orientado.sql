-- 0087 REVERSAO -- NAO EXECUTAR, a nao ser que eu oriente (ex.: erro grave antes da publicacao das telas).
-- Remove SOMENTE as 4 funcoes criadas pela 0087. Nao apaga dados: tudo o que as telas novas
-- gravaram fica nas tabelas de sempre (producao_registros, producao_expositor_lotes, produtos,
-- receitas, produtos_estoque, logs_auditoria), como gravacoes normais.
-- ATENCAO: com o frontend do Ciclo 1 publicado, a tela Hoje e a edicao em lote deixam de gravar.
BEGIN;
drop function if exists public.editar_produtos_lote(uuid[], jsonb, jsonb);
drop function if exists public.registrar_operacoes_producao(text, jsonb);
drop function if exists public.producao_estado_produto(uuid, date);
drop function if exists public.producao_operacao_hoje();
COMMIT;
