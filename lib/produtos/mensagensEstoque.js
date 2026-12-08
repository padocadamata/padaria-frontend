// Mensagens das RPCs de estoque e solicitações em lote (migration 0085):
// nunca mostrar error.message bruto -- só reconhecer os textos das próprias
// RPCs e devolver uma frase pronta.
export function mensagemErroEstoque(error) {
  const msg = error?.message || '';
  if (error?.code === '42501' || msg.includes('exige estoque.') || msg.includes('requer estoque.')) {
    return 'Você não tem permissão para esta alteração de estoque.';
  }
  if (msg.includes('informe o minimo e o atual na nova unidade')) return 'Ao trocar a unidade de conferência, informe o mínimo e o atual na nova unidade.';
  if (msg.includes('nao tem unidade-base')) return 'O produto não tem unidade-base: informe a unidade em Dados gerais antes de controlar o estoque.';
  if (msg.includes('negativo')) return 'Mínimo e atual não podem ser negativos.';
  if (msg.includes('Sacos Fechados')) return 'O saldo de sacos fechados vem do módulo Sacos e não é informado aqui.';
  if (msg.includes('500 linhas')) return 'Salve no máximo 500 produtos por vez.';
  if (msg.includes('requer sessao autenticada')) return 'Sua sessão expirou. Entre novamente.';
  console.error('Erro ao salvar estoque:', error);
  return 'Não foi possível salvar o estoque. Tente novamente ou avise um administrador.';
}

export function mensagemErroSolicitacoesLote(error) {
  const msg = error?.message || '';
  if (error?.code === '42501' || msg.includes('pedidos_solicitacoes.inserir')) return 'Você não tem permissão para criar solicitações.';
  const item = msg.match(/item (\d+)/);
  if (msg.includes('quantidade')) return `Quantidade inválida${item ? ` no item ${item[1]}` : ''}: informe um valor maior que zero.`;
  if (msg.includes('200 produtos')) return 'Inclua no máximo 200 produtos por vez.';
  if (msg.includes('nao encontrado')) return 'Um dos produtos não foi encontrado. Recarregue a página.';
  if (msg.includes('requer sessao autenticada')) return 'Sua sessão expirou. Entre novamente.';
  console.error('Erro ao criar solicitações em lote:', error);
  return 'Não foi possível criar as solicitações. Nada foi gravado — tente novamente.';
}
