// Fonte única de verdade das permissões no FRONTEND — espelha o catálogo
// seedado em supabase/migrations/0001_perfis_e_permissoes.sql.
//
// Isso existe para nunca mais espalhar `if (perfil === 'admin')` ou
// `if (email === '...')` pelas páginas (Prompt 04, seção 7). Toda checagem
// de UI passa por hasPermissao(permissoes, codigo).
//
// A permissão REAL, que protege dado, é sempre a policy de RLS no banco
// (via public.has_permissao() lá do lado do Postgres) — isto aqui só
// controla o que a UI mostra/esconde. Esconder menu != segurança.

export const PERMISSOES = {
  DASHBOARD_VISUALIZAR: 'dashboard.visualizar',
  PERFIL_VISUALIZAR: 'perfil.visualizar',
  APARENCIA_EDITAR: 'aparencia.editar',
  FORNECEDORES_VISUALIZAR: 'fornecedores.visualizar',
  FORNECEDORES_INSERIR: 'fornecedores.inserir',
  FORNECEDORES_EDITAR: 'fornecedores.editar',
  FORNECEDORES_CANCELAR: 'fornecedores.cancelar',
  FORNECEDORES_EXCLUIR: 'fornecedores.excluir',
  PRODUCAO_VISUALIZAR: 'producao.visualizar',
  PRODUCAO_INSERIR: 'producao.inserir',
  PRODUCAO_EDITAR: 'producao.editar',
  PRODUCAO_CANCELAR: 'producao.cancelar',
  PRODUCAO_EXCLUIR: 'producao.excluir',
  // Migration 0019: correção estreita de quantidade_produzida (+ sobra/
  // venda) via editar_producao_registro, sem conceder reabertura nem
  // qualquer outra ação de producao.cancelar. Ver podeEditarProducaoRegistro
  // em pages/producao/historico.js.
  PRODUCAO_CORRIGIR: 'producao.corrigir',
  // Códigos novos (migration 0016). Historico.* é gate de TELA apenas — a
  // RLS real de producao_registros continua exigindo producao.visualizar/
  // producao.editar (Rota A, decisão de 2026-08-24). Planejamento.* e
  // produtos_producao.* já são a autorização real (RLS das tabelas
  // planejamento_producao/receitas/receita_ingredientes usa esses códigos
  // diretamente, sem depender de producao.*).
  HISTORICO_VISUALIZAR: 'historico.visualizar',
  HISTORICO_EDITAR: 'historico.editar',
  PLANEJAMENTO_VISUALIZAR: 'planejamento.visualizar',
  PLANEJAMENTO_EDITAR: 'planejamento.editar',
  PRODUTOS_PRODUCAO_VISUALIZAR: 'produtos_producao.visualizar',
  PRODUTOS_PRODUCAO_EDITAR: 'produtos_producao.editar',
  // Migration 0030 (Controle de Expositores): 4 codigos dedicados,
  // concedidos inicialmente so a proprietario_admin no banco. visualizar
  // = ver a aba Expositores; operar = criar/editar lote (pre-conclusao)
  // + concluir retirada (fluxo diario); editar = corrigir lote JA
  // concluido (mais restritiva, correcao administrativa); excluir =
  // exclusao definitiva de um lote, independente de status.
  PRODUCAO_EXPOSITORES_VISUALIZAR: 'producao_expositores.visualizar',
  PRODUCAO_EXPOSITORES_OPERAR: 'producao_expositores.operar',
  PRODUCAO_EXPOSITORES_EDITAR: 'producao_expositores.editar',
  PRODUCAO_EXPOSITORES_EXCLUIR: 'producao_expositores.excluir',
  USUARIOS_VISUALIZAR: 'usuarios.visualizar',
  USUARIOS_ADMINISTRAR: 'usuarios.administrar',
  PERMISSOES_ADMINISTRAR: 'permissoes.administrar',
  AUDITORIA_VISUALIZAR: 'auditoria.visualizar',
  CONFIGURACOES_ADMINISTRAR: 'configuracoes.administrar',
  FINANCEIRO_VISUALIZAR: 'financeiro.visualizar',
  // Migration 0022 (Fase A de Pedidos/Compras) semeou 5 códigos no banco;
  // migration 0025 acrescentou pedidos.excluir (exclusão definitiva,
  // somente aguardando_entrega, via excluir_pedido()). Os 6 já existiam
  // no banco -- esta rodada só passa a reconhecer editar/excluir no
  // frontend (edição de pedido e exclusão definitiva).
  PEDIDOS_VISUALIZAR: 'pedidos.visualizar',
  PEDIDOS_INSERIR: 'pedidos.inserir',
  PEDIDOS_EDITAR: 'pedidos.editar',
  PEDIDOS_RECEBER: 'pedidos.receber',
  PEDIDOS_CANCELAR: 'pedidos.cancelar',
  PEDIDOS_EXCLUIR: 'pedidos.excluir',
  // Migration 0027: desfaz atomicamente um recebimento (via
  // reabrir_recebimento_pedido()), devolvendo o pedido para
  // aguardando_entrega. Separada de pedidos.receber de proposito (mais
  // sensivel -- remove historico de compra ja gerado no Catalogo);
  // concedida inicialmente so a proprietario_admin no banco.
  PEDIDOS_REABRIR_RECEBIMENTO: 'pedidos.reabrir_recebimento',
  // Migrations 0023/0024 (Catálogo de Produtos): catálogo mestre de
  // public.produtos, distinto de "Produtos de Produção" (receitas).
  // Um único código de escrita cobre produtos, produto_fornecedores e
  // produtos_historico_compras (origem=manual) — mesmo padrão de
  // produtos_producao.*, sem granularidade extra sem necessidade.
  CATALOGO_PRODUTOS_VISUALIZAR: 'catalogo_produtos.visualizar',
  CATALOGO_PRODUTOS_EDITAR: 'catalogo_produtos.editar',
  // Migration 0029: exclusão definitiva de um produto do Catálogo (via
  // excluir_produto_catalogo()), SOMENTE quando não há nenhuma utilização
  // (cotações, pedido_itens, produto_fornecedores,
  // produtos_historico_compras, receita_ingredientes). Separada de
  // catalogo_produtos.editar de propósito (mais destrutiva — mesmo
  // raciocínio de pedidos.excluir vs. pedidos.editar); concedida
  // inicialmente só a proprietario_admin no banco.
  CATALOGO_PRODUTOS_EXCLUIR: 'catalogo_produtos.excluir',
  // Migration 0085 -- estoque gerencial para compras e inteligência de
  // compras. Concedidas no banco só a proprietario_admin.
  ESTOQUE_VISUALIZAR: 'estoque.visualizar',
  ESTOQUE_CONFERIR: 'estoque.conferir',
  ESTOQUE_CONFIGURAR: 'estoque.configurar',
  COMPRAS_ANALISAR: 'compras.analisar',
  // Migration 0038 (Agenda/Calendário, V1 compartilhada pela empresa —
  // sem atribuição individual). Concluir/reabrir/cancelar/alterar uma
  // ocorrência de série recorrente usa agenda.editar — nenhum código
  // dedicado para isso (mesmo raciocínio de producao.editar cobrir
  // "fechar turno").
  AGENDA_VISUALIZAR: 'agenda.visualizar',
  AGENDA_INSERIR: 'agenda.inserir',
  AGENDA_EDITAR: 'agenda.editar',
  AGENDA_EXCLUIR: 'agenda.excluir',
  // Migration 0043 (Solicitações internas de compra). Família TOTALMENTE independente de
  // PEDIDOS_* — um funcionário pode solicitar sem nunca ter acesso a
  // Pedidos, e vice-versa. .realizar cobre tanto "marcar realizada sem
  // pedido" quanto "vincular a um pedido recém-criado".
  PEDIDOS_SOLICITACOES_VISUALIZAR: 'pedidos_solicitacoes.visualizar',
  PEDIDOS_SOLICITACOES_INSERIR: 'pedidos_solicitacoes.inserir',
  PEDIDOS_SOLICITACOES_EDITAR: 'pedidos_solicitacoes.editar',
  PEDIDOS_SOLICITACOES_EXCLUIR: 'pedidos_solicitacoes.excluir',
  PEDIDOS_SOLICITACOES_REALIZAR: 'pedidos_solicitacoes.realizar',
  // Migration 0042 (Controle de Sacos Fechados, dentro de Produção): 3
  // códigos dedicados (mesmo padrão de producao_expositores.*, não
  // reaproveita producao.*), concedidos inicialmente só a
  // proprietario_admin no banco. visualizar = ver a aba/tela; operar =
  // registrar abertura de saco (registrar_abertura_saco); editar =
  // corrigir uma movimentação manual já registrada
  // (editar_movimentacao_saco).
  PRODUCAO_SACOS_VISUALIZAR: 'producao_sacos.visualizar',
  PRODUCAO_SACOS_OPERAR: 'producao_sacos.operar',
  PRODUCAO_SACOS_EDITAR: 'producao_sacos.editar',
  // Migration 0050: exclusão física de uma movimentação manual
  // (excluir_movimentacao_saco) -- código dedicado, não reaproveita
  // producao_sacos.editar (mais restritiva, remove o registro em vez de
  // só corrigir). Concedida inicialmente só a proprietario_admin no
  // banco, mesmo padrão das demais permissões desta frente.
  PRODUCAO_SACOS_EXCLUIR: 'producao_sacos.excluir',
  // Migration 0074: Ajuste de Estoque (registrar_ajuste_sacos) -- informa o
  // estoque físico correto e o banco grava a diferença como movimentação
  // própria, imutável e auditada. Código dedicado (mais sensível que
  // .operar/.editar). Concedida inicialmente só a proprietario_admin.
  PRODUCAO_SACOS_AJUSTAR: 'producao_sacos.ajustar',
  // Migration 0054 (Folha de Pagamento — Fase 1: Cadastro de
  // Funcionários). Só 3 códigos nesta fase — nada de Escala/Pagamentos/
  // FOPAG/Cartão Ponto ainda. .editar cobre também cargos, dependentes,
  // benefícios, ativar/inativar e vincular/desvincular usuário — nenhum
  // código adicional para essas subáreas (decisão desta rodada, evita
  // permissão que nada usaria ainda). Concedida inicialmente só a
  // proprietario_admin no banco.
  FUNCIONARIOS_VISUALIZAR: 'funcionarios.visualizar',
  FUNCIONARIOS_INSERIR: 'funcionarios.inserir',
  FUNCIONARIOS_EDITAR: 'funcionarios.editar',
  // Migration 0055 (Folha de Pagamento > Escala, V1 por data -- nunca
  // escala padrao recorrente, decisao revisada explicitamente apos a
  // Agenda ter sido descartada como precedente arquitetural). Uma unica
  // .editar cobre horarios/folgas/lote/copia e falta/atestado nesta V1
  // (decisao aprovada, nenhuma permissao separada para ocorrencia).
  // Concedida inicialmente so a proprietario_admin no banco.
  ESCALA_VISUALIZAR: 'escala.visualizar',
  ESCALA_EDITAR: 'escala.editar',
  // Migration 0061 (Folha de Pagamento > Tarefas). .editar cobre cadastro,
  // regras, grupos, nomes de F1/F2/F3, programar mês e ajustes de
  // ocorrência; .concluir é SÓ marcar/desmarcar conclusão (nunca edita
  // programação) -- separada para a evolução futura em que as próprias
  // funcionárias marcam. As três concedidas inicialmente só a
  // proprietario_admin no banco.
  TAREFAS_VISUALIZAR: 'tarefas.visualizar',
  TAREFAS_EDITAR: 'tarefas.editar',
  TAREFAS_CONCLUIR: 'tarefas.concluir',
  // Migrations 0065/0066 (Folha de Pagamento > Pagamentos). .visualizar
  // cobre ver pendencias/regras/historico; .editar cobre preferencia de
  // pagamento (unica tabela sem vigencia, mutavel livremente); .confirmar
  // cobre criar um pagamento (nao existe rascunho persistido -- o
  // pagamento ja nasce confirmado, ver folha_criar_pagamento_por_hora/
  // mensal); .cancelar cobre o estorno logico; .regras cobre cadastrar
  // valor/hora global, remuneracao-base mensal e forma de remuneracao por
  // funcionario (sempre por nova vigencia). As cinco concedidas
  // inicialmente so a proprietario_admin no banco.
  FOLHA_PAGAMENTOS_VISUALIZAR: 'folha_pagamentos.visualizar',
  FOLHA_PAGAMENTOS_EDITAR: 'folha_pagamentos.editar',
  FOLHA_PAGAMENTOS_CONFIRMAR: 'folha_pagamentos.confirmar',
  FOLHA_PAGAMENTOS_CANCELAR: 'folha_pagamentos.cancelar',
  FOLHA_PAGAMENTOS_REGRAS: 'folha_pagamentos.regras',
  // Migration 0077 (Folha de Pagamento > Comunicação -- documentos de RH).
  // visualizar = histórico, ficha do funcionário, modelos e dados da
  // empresa (somente leitura); emitir = gerar documento; cancelar =
  // cancelamento lógico com motivo; modelos = modelos + dados da empresa.
  // Independentes de funcionarios.* e folha_pagamentos.* (advertência não
  // fica visível para quem só vê o cadastro). Concedidas inicialmente só a
  // proprietario_admin no banco. Menu/rota entram na Etapa 2 (telas).
  FOLHA_DOCUMENTOS_VISUALIZAR: 'folha_documentos.visualizar',
  FOLHA_DOCUMENTOS_EMITIR: 'folha_documentos.emitir',
  FOLHA_DOCUMENTOS_CANCELAR: 'folha_documentos.cancelar',
  FOLHA_DOCUMENTOS_MODELOS: 'folha_documentos.modelos',
  // Migration 0078 (Folha de Pagamento > Cartão-Ponto). visualizar = cartão
  // do mês (previsto x realizado, atestados, totais em HORAS) e exportar;
  // lancar = abrir o cartão, lançar horários/ajustes/observações e
  // registrar/alterar/cancelar atestados; fechar = conferir e fechar;
  // reabrir = reabrir cartão fechado (motivo). Só TEMPO, nenhum valor:
  // independentes de folha_pagamentos.*. Concedidas inicialmente só a
  // proprietario_admin no banco.
  FOLHA_PONTO_VISUALIZAR: 'folha_ponto.visualizar',
  FOLHA_PONTO_LANCAR: 'folha_ponto.lancar',
  FOLHA_PONTO_FECHAR: 'folha_ponto.fechar',
  FOLHA_PONTO_REABRIR: 'folha_ponto.reabrir',
  // Migration 0069 (Clientes): .visualizar cobre lista, telefones e
  // produtos de interesse; .editar cobre cadastrar/editar, interesses e
  // ativar/inativar (sem exclusão física). Concedidas inicialmente só a
  // proprietario_admin no banco.
  CLIENTES_VISUALIZAR: 'clientes.visualizar',
  CLIENTES_EDITAR: 'clientes.editar',
  // Migration 0071 (Clientes > Encomendas): .visualizar cobre a lista, a
  // projeção na Agenda e o lembrete do Dashboard; .editar cobre registrar,
  // editar, concluir, cancelar e reabrir. Concedidas inicialmente só a
  // proprietario_admin no banco. Cadastro rápido de cliente dentro da
  // encomenda continua exigindo clientes.editar (mesma RPC de Clientes).
  ENCOMENDAS_VISUALIZAR: 'encomendas.visualizar',
  ENCOMENDAS_EDITAR: 'encomendas.editar',
  // Migration 0073 (Financeiro > Contas a Pagar). visualizar = tela + seção
  // Financeiro da compra; editar = lançar financeiro de compra, despesas
  // manuais, replanejar, categorias; pagar = confirmar pagamento (inclui o
  // pago no ato); cancelar = estornar pagamento e cancelar conta. Padrão no
  // banco: proprietario_admin (4) e financeiro_administrativo (sem cancelar).
  CONTAS_PAGAR_VISUALIZAR: 'contas_pagar.visualizar',
  CONTAS_PAGAR_EDITAR: 'contas_pagar.editar',
  CONTAS_PAGAR_PAGAR: 'contas_pagar.pagar',
  CONTAS_PAGAR_CANCELAR: 'contas_pagar.cancelar',
};

// Mapeia cada rota/item de menu para a permissão que ela exige. Adicionar
// um módulo novo no futuro é só adicionar uma linha aqui + seedar a
// permissão no banco — não exige mexer em RequireAuth nem no menu.
export const MODULOS = {
  dashboard: { rota: '/dashboard', label: '🏠 Início', permissao: PERMISSOES.DASHBOARD_VISUALIZAR },
  perfil: { rota: '/perfil', label: '👤 Perfil', permissao: PERMISSOES.PERFIL_VISUALIZAR },
  // 'aparencia' (rota /admin-aparencia) foi removida do catálogo em
  // 2026-09-12 -- aparência deixou de ser configurável pela interface
  // (ver lib/branding/tema.js). PERMISSOES.APARENCIA_EDITAR continua
  // existindo (código real, seedado no banco desde a migration 0001) só
  // não tem mais nenhuma tela/rota associada -- não removida do banco
  // nesta rodada por decisão explícita (nenhuma migration de limpeza).
  fornecedores: { rota: '/fornecedores', label: '🚚 Fornecedores', permissao: PERMISSOES.FORNECEDORES_VISUALIZAR },
  producao: { rota: '/producao', label: '🍞 Produção', permissao: PERMISSOES.PRODUCAO_VISUALIZAR },
  // permissao como ARRAY (auditoria da frente de Solicitações): o módulo
  // Pedidos deve aparecer para quem tem PELO MENOS UMA permissão que dê
  // acesso a alguma subárea visível (pedidos.visualizar -> aba Pedidos,
  // OU pedidos_solicitacoes.visualizar -> aba Solicitações) — nunca
  // dependência obrigatória de pedidos.visualizar. Ver moduloVisivel()
  // abaixo, que sabe ler tanto string quanto array — todo módulo além
  // deste continua com uma única string, sem nenhuma mudança de
  // comportamento para eles.
  pedidos: {
    rota: '/pedidos',
    label: '📦 Pedidos',
    permissao: [PERMISSOES.PEDIDOS_VISUALIZAR, PERMISSOES.PEDIDOS_SOLICITACOES_VISUALIZAR, PERMISSOES.COMPRAS_ANALISAR],
  },
  // Rótulo com "de Produtos" só aqui (menu "Opções") — na barra principal
  // (NavegacaoPrincipal.js) o rótulo é só "Catálogo", mais curto,
  // combinando com Dashboard/Fornecedores/Produção/Pedidos. Rota/label
  // deliberadamente distintos de "Produtos de Produção" (aba dentro de
  // Produção, na verdade public.receitas) — catálogos conceitualmente
  // diferentes, nomes que não podem se confundir.
  // Frente Produtos/Estoque/Compras (0085): o módulo passa a se chamar
  // "Produtos" (rota e chave inalteradas) e reúne o cadastro, a Ficha
  // Técnica (antes Produção > Produtos) e o Estoque. Qualquer uma das
  // permissões abre o módulo; cada aba/seção continua exigindo a sua.
  catalogo: {
    rota: '/catalogo',
    label: '🏷️ Produtos',
    permissao: [PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR, PERMISSOES.PRODUTOS_PRODUCAO_VISUALIZAR, PERMISSOES.ESTOQUE_VISUALIZAR],
  },
  usuarios: { rota: '/admin/usuarios', label: '👥 Usuários', permissao: PERMISSOES.USUARIOS_ADMINISTRAR },
  agenda: { rota: '/agenda', label: '📅 Agenda', permissao: PERMISSOES.AGENDA_VISUALIZAR },
  // Migration 0054, Fase 1. Rótulo já é o nome da ÁREA final ("Folha de
  // Pagamento"), não só do módulo atual ("Cadastro de Funcionários") --
  // a rota aponta para o único módulo funcional desta fase (/funcionarios),
  // mas o rótulo já reflete a área maior para não precisar renomear o
  // item de menu quando Escala/Pagamentos/FOPAG/Cartão Ponto chegarem
  // (eles crescem como sub-rotas dentro de /funcionarios/*, com uma
  // navegação interna própria — mesmo padrão já usado por Produção,
  // ver components/producao/NavegacaoProducao.js).
  // permissao como ARRAY (mesmo raciocinio de MODULOS.pedidos, auditoria da
  // frente Escala): a Folha de Pagamento agora tem 2 sub-areas (Funcionarios
  // e Escala, migration 0055) -- o item de menu deve aparecer para quem tem
  // PELO MENOS UMA das duas, nunca dependencia obrigatoria de
  // funcionarios.visualizar (um usuario so-de-escala nao pode ficar sem
  // acesso ao menu). Ver moduloVisivel() abaixo.
  // Migrations 0065/0066 acrescentam Pagamentos como 4a sub-area -- mesmo
  // raciocinio de array ja usado para Escala/Tarefas (qualquer uma das
  // permissoes basta para o item de menu aparecer).
  // Migration 0071: Encomendas é sub-área de Clientes -- qualquer uma das
  // duas permissões basta para o item de menu aparecer (mesmo raciocínio de
  // array de Pedidos/Folha).
  clientes: { rota: '/clientes', label: '🤝 Clientes', permissao: [PERMISSOES.CLIENTES_VISUALIZAR, PERMISSOES.ENCOMENDAS_VISUALIZAR] },
  funcionarios: {
    rota: '/funcionarios',
    label: '🧑‍🍳 Folha de Pagamento',
    // Migration 0077: Comunicação (documentos de RH) -- mesma regra de
    // array; folha_documentos.cancelar sozinho não abre a área (cancelar
    // acontece na tela do documento, que exige visualizar).
    // Migration 0078: Cartão-Ponto -- folha_ponto.visualizar basta (as
    // demais ações acontecem dentro do cartão, que exige visualizar).
    permissao: [
      PERMISSOES.FUNCIONARIOS_VISUALIZAR, PERMISSOES.ESCALA_VISUALIZAR, PERMISSOES.TAREFAS_VISUALIZAR, PERMISSOES.FOLHA_PAGAMENTOS_VISUALIZAR,
      PERMISSOES.FOLHA_DOCUMENTOS_VISUALIZAR, PERMISSOES.FOLHA_DOCUMENTOS_EMITIR, PERMISSOES.FOLHA_DOCUMENTOS_MODELOS,
      PERMISSOES.FOLHA_PONTO_VISUALIZAR,
    ],
  },
  // Migration 0073. Área "Financeiro"; por enquanto só a sub-área Contas a
  // Pagar (/financeiro/contas-pagar). financeiro.visualizar (0001, reservada)
  // continua sem uso -- a área é liberada pelos códigos da sub-área, mesmo
  // padrão da Folha.
  financeiro: { rota: '/financeiro', label: '💰 Financeiro', permissao: [PERMISSOES.CONTAS_PAGAR_VISUALIZAR] },
};

// Barra horizontal principal (components/NavegacaoPrincipal.js) — subconjunto
// de MODULOS, deliberadamente sem perfil/aparencia/usuarios (esses só ficam
// no menu "Opções"). Preparado para crescer: Catálogo de Produtos e
// Cotações (futuros) só precisam de uma linha aqui + a entrada
// correspondente em MODULOS, quando existirem — nenhuma página precisa ser
// tocada de novo.
export const ITENS_NAVEGACAO_PRINCIPAL = ['dashboard', 'fornecedores', 'producao', 'pedidos', 'catalogo', 'clientes', 'agenda', 'funcionarios', 'financeiro'];

export function hasPermissao(permissoesUsuario, codigo) {
  if (!permissoesUsuario) return false;
  return permissoesUsuario.has(codigo);
}

// Generalização pequena e retrocompatível (auditoria da frente de
// Solicitações, ver MODULOS.pedidos acima): decide se um item de
// MODULOS/ITENS_MENU deve aparecer, aceitando `modulo.permissao` como
// uma única string (todo módulo existente, comportamento IDÊNTICO a
// antes) OU como array de códigos, exigindo só QUALQUER UM deles
// (`some`, não `every`) — nunca dependência obrigatória de um código
// específico. Usada por NavegacaoPrincipal.js e MenuOpcoes.js no lugar
// de chamar hasPermissao(permissoes, modulo.permissao) diretamente.
export function moduloVisivel(permissoesUsuario, modulo) {
  const codigos = Array.isArray(modulo.permissao) ? modulo.permissao : [modulo.permissao];
  return codigos.some((codigo) => hasPermissao(permissoesUsuario, codigo));
}

// Só para UX (ex.: mostrar/esconder o botão de reabrir um registro de
// produção com origem='historico', que a trigger producao_registros_protecao
// exige is_admin() no banco). Nunca autoriza nada sozinho — a checagem que
// importa é sempre a do Postgres.
export function isAdmin(perfilUsuario) {
  return !!perfilUsuario && perfilUsuario.ativo === true && perfilUsuario.perfil === 'proprietario_admin';
}
