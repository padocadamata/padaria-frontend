import PageShell from '../shell/PageShell';
import PageHeader from '../ui/PageHeader';
import ProdutosSubNav from './ProdutosSubNav';

// Moldura comum das telas do módulo Produtos: shell, abas internas e
// cabeçalho. O conteúdo entra como children.
export default function PaginaProdutos({ ativo, titulo = 'Produtos', subtitulo, acoes, children }) {
  return (
    <PageShell titulo={titulo}>
      <ProdutosSubNav ativo={ativo} />
      <PageHeader titulo={titulo} subtitulo={subtitulo} acoes={acoes} />
      {children}
    </PageShell>
  );
}
