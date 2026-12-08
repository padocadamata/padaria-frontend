import { useEffect } from 'react';
import { useRouter } from 'next/router';
import RequireAuth from '../../components/RequireAuth';
import { PERMISSOES } from '../../lib/auth/permissoes';

// Produção > Produtos saiu do menu da Produção (frente Produtos/Estoque/
// Compras): a Ficha Técnica vive agora no cadastro do produto (módulo
// Produtos > produto > Ficha Técnica). Este endereço continua existindo só
// para favoritos e links antigos: redireciona para a lista de Produtos já
// filtrada em "Em produção". A lista aceita Catálogo OU Produção > Produtos,
// então quem só tinha acesso à Produção continua encontrando as fichas.
export default function ProdutosProducaoRedirecionamento() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/catalogo?producao=sim');
  }, [router]);
  return (
    <RequireAuth permissao={[PERMISSOES.PRODUTOS_PRODUCAO_VISUALIZAR, PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR]}>
      <p role="status" style={{ padding: '24px' }}>
        Produtos de Produção agora ficam em Produtos (Ficha Técnica). Redirecionando…
      </p>
    </RequireAuth>
  );
}
