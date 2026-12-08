import { useCallback, useEffect, useState } from 'react';
import RequireAuth from '../../components/RequireAuth';
import PaginaProdutos from '../../components/produtos/PaginaProdutos';
import GerenciarClassificacoesModal from '../../components/catalogo/GerenciarClassificacoesModal';
import GerenciarClassificacoesProducaoModal from '../../components/producao/GerenciarClassificacoesProducaoModal';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { PERMISSOES, hasPermissao } from '../../lib/auth/permissoes';
import { createClient } from '../../lib/supabase/client';
import { ordenarOpcoes } from '../../lib/ordenacao/opcoes';
import { useAuth } from '../../hooks/useAuth';
import estilos from '../../components/produtos/produtos.module.css';

// Produtos > Classificações: reúne num só lugar os DOIS gerenciadores que já
// existiam, sem mudar regra nenhuma -- Seções/Categorias do cadastro
// (GerenciarClassificacoesModal, 0028) e Tipos/Grupos de Produção
// (GerenciarClassificacoesProducaoModal, 0036). Cada bloco aparece e edita
// com a SUA permissão.
function ClassificacoesConteudo() {
  const { permissoes } = useAuth();
  const podeVerCatalogo = hasPermissao(permissoes, PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR);
  const podeEditarCatalogo = hasPermissao(permissoes, PERMISSOES.CATALOGO_PRODUTOS_EDITAR);
  const podeVerProducao = hasPermissao(permissoes, PERMISSOES.PRODUTOS_PRODUCAO_VISUALIZAR);
  const podeEditarProducao = hasPermissao(permissoes, PERMISSOES.PRODUTOS_PRODUCAO_EDITAR);

  const [secoes, setSecoes] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [tipos, setTipos] = useState([]);
  const [grupos, setGrupos] = useState([]);
  const [abertoCatalogo, setAbertoCatalogo] = useState(false);
  const [abertoProducao, setAbertoProducao] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      const supabase = createClient();
      const vazio = Promise.resolve({ data: [] });
      const [s, c, t, g] = await Promise.all([
        podeVerCatalogo ? supabase.from('catalogo_secoes').select('id, nome').order('nome') : vazio,
        podeVerCatalogo ? supabase.from('catalogo_categorias').select('id, nome').order('nome') : vazio,
        podeVerProducao ? supabase.from('producao_tipos').select('valor, ativo').order('valor') : vazio,
        podeVerProducao ? supabase.from('producao_grupos').select('valor, ativo').order('valor') : vazio,
      ]);
      if (!ativo) return;
      setSecoes(ordenarOpcoes(s.data || []));
      setCategorias(ordenarOpcoes(c.data || []));
      setTipos(t.data || []);
      setGrupos(g.data || []);
    }
    carregar();
    return () => {
      ativo = false;
    };
  }, [podeVerCatalogo, podeVerProducao, tick]);

  const recarregarProducao = useCallback(() => setTick((x) => x + 1), []);

  return (
    <PaginaProdutos ativo="classificacoes" titulo="Classificações" subtitulo="Classificações do cadastro e da Produção reunidas num só lugar.">
      <div className={estilos.gradeClassificacoes}>
        {podeVerCatalogo && (
          <Card titulo="Seções e categorias do cadastro" className={estilos.cardClassificacao}>
            <p className={estilos.ajuda}>
              {secoes.length} {secoes.length === 1 ? 'seção' : 'seções'} · {categorias.length} {categorias.length === 1 ? 'categoria' : 'categorias'}
            </p>
            <div className={estilos.etiquetasClassificacao}>
              {secoes.slice(0, 12).map((s) => (
                <Badge key={s.id}>{s.nome}</Badge>
              ))}
            </div>
            <div className={estilos.rodapeClassificacao}>
              <Button variante="secondary" onClick={() => setAbertoCatalogo(true)}>
                {podeEditarCatalogo ? 'Gerenciar seções e categorias' : 'Ver seções e categorias'}
              </Button>
            </div>
          </Card>
        )}
        {podeVerProducao && (
          <Card titulo="Tipos e grupos de Produção" className={estilos.cardClassificacao}>
            <p className={estilos.ajuda}>
              {tipos.length} {tipos.length === 1 ? 'tipo' : 'tipos'} · {grupos.length} {grupos.length === 1 ? 'grupo' : 'grupos'}
            </p>
            <div className={estilos.etiquetasClassificacao}>
              {tipos.map((t) => (
                <Badge key={`t-${t.valor}`} tom="info">{`Tipo: ${t.valor}${t.ativo ? '' : ' (inativo)'}`}</Badge>
              ))}
              {grupos.map((g) => (
                <Badge key={`g-${g.valor}`} tom="info">{`Grupo: ${g.valor}${g.ativo ? '' : ' (inativo)'}`}</Badge>
              ))}
            </div>
            <div className={estilos.rodapeClassificacao}>
              <Button variante="secondary" onClick={() => setAbertoProducao(true)}>
                {podeEditarProducao ? 'Gerenciar tipos e grupos' : 'Ver tipos e grupos'}
              </Button>
            </div>
          </Card>
        )}
      </div>

      <GerenciarClassificacoesModal
        aberto={abertoCatalogo}
        onFechar={() => setAbertoCatalogo(false)}
        secoes={secoes}
        categorias={categorias}
        podeEditar={podeEditarCatalogo}
        aoAtualizarSecoes={setSecoes}
        aoAtualizarCategorias={setCategorias}
      />
      <GerenciarClassificacoesProducaoModal
        aberto={abertoProducao}
        onFechar={() => setAbertoProducao(false)}
        tipos={tipos}
        grupos={grupos}
        podeGerenciar={podeEditarProducao}
        onAtualizar={recarregarProducao}
      />
    </PaginaProdutos>
  );
}

export default function Classificacoes() {
  return (
    <RequireAuth permissao={[PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR, PERMISSOES.PRODUTOS_PRODUCAO_VISUALIZAR]}>
      <ClassificacoesConteudo />
    </RequireAuth>
  );
}
