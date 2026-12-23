import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createClient } from '../../lib/supabase/client';
import Card from '../ui/Card';
import Badge from '../ui/Badge';
import Icon from '../ui/Icon';
import { cx } from '../../lib/design/cx';
import { dataLocalHoje } from '../../lib/data/dataLocal';
import { motivoPendenciaProducao } from '../../lib/producao/operacoesCentral';
import styles from './dashboard.module.css';

const TURNO_LABEL = { manha: 'Manhã', tarde: 'Tarde' };
const LIMITE_VISIVEL = 5;

function formatarDataExibicao(dataYYYYMMDD) {
  const [ano, mes, dia] = dataYYYYMMDD.split('-');
  return `${dia}/${mes}/${ano}`;
}

// Bloco "Atenção" — produções que EXIGEM AÇÃO (Ciclo 1, PRD-05): turnos em
// correção, turnos sem expositor de dias anteriores sem sobras, exposições
// atrasadas e produção de dia anterior não exposta. A exposição normal
// dentro do prazo e os turnos do próprio dia não são pendência (critério em
// lib/producao/operacoesCentral.js, motivoPendenciaProducao). Pendências
// antigas não somem sozinhas: aparecem até serem resolvidas na tela Hoje. Reaproveita producao.
// visualizar (RLS já existente) — este componente só é renderizado pelo
// Dashboard quando o usuário já tem essa permissão.
// verExpositor: o usuário tem producao_expositores.visualizar (sem ela as
// entradas não são lidas e a pendência não afirma o que foi exposto).
export default function AtencaoProducao({ verExpositor = true }) {
  const [pendencias, setPendencias] = useState([]);
  const [receitaNomePorId, setReceitaNomePorId] = useState({});
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let efeitoAtivo = true;

    async function carregar() {
      setCarregando(true);
      const supabase = createClient();

      const [registrosResp, receitasResp] = await Promise.all([
        supabase
          .from('producao_registros')
          .select('id, data, turno, receita_id, status, quantidade_produzida')
          .neq('status', 'fechado')
          .order('data', { ascending: true }),
        // Sem filtro de ativo (igual ao comportamento anterior à
        // unificação): pendências antigas podem referenciar uma extensão
        // ou um produto já desativado depois, e o nome precisa continuar
        // aparecendo. Por isso, diferente de Tela Hoje/Planejamento, NÃO
        // usar produtos!inner nem filtrar produtos.ativo/receitas.ativo
        // aqui -- LEFT embed (produtos, sem !inner) + fallback
        // produto.nome ?? receita.nome, mesmo princípio pedido para o
        // contexto histórico de pages/producao/historico.js.
        supabase.from('receitas').select('id, nome, controlar_expositor, produtos(nome)'),
      ]);
      // Entradas no expositor SÓ dos turnos não fechados (poucos). Sem
      // permissão de Expositores a lista vem vazia e o turno de expositor de
      // dia anterior aparece como "não exposto" -- nunca esconde pendência.
      const idsPendentes = (registrosResp.data || []).map((r) => r.id);
      const lotesResp = idsPendentes.length
        ? await supabase
            .from('producao_expositor_detalhado')
            .select('producao_registro_id, quantidade_enviada, concluido_em, data_prevista_retirada')
            .in('producao_registro_id', idsPendentes)
        : { data: [], error: null };

      if (!efeitoAtivo) return;

      const primeiroErro = registrosResp.error || receitasResp.error;
      // Lotes são complemento: em erro (ex.: sem permissão) seguem vazios.
      if (primeiroErro) {
        console.error('Erro ao carregar pendências de produção:', primeiroErro);
        setErro('Não foi possível carregar as pendências de produção.');
        setPendencias([]);
        setCarregando(false);
        return;
      }

      const mapa = {};
      const expositor = new Set();
      for (const r of receitasResp.data || []) {
        mapa[r.id] = r.produtos?.nome ?? r.nome;
        if (r.controlar_expositor) expositor.add(r.id);
      }
      const lotesPor = new Map();
      for (const l of (lotesResp.error ? [] : lotesResp.data) || []) {
        if (!lotesPor.has(l.producao_registro_id)) lotesPor.set(l.producao_registro_id, []);
        lotesPor.get(l.producao_registro_id).push(l);
      }
      const hoje = dataLocalHoje();
      const comMotivo = (registrosResp.data || [])
        .map((r) => ({ ...r, motivo: motivoPendenciaProducao(r, { expositor: expositor.has(r.receita_id), lotesDoRegistro: lotesPor.get(r.id) || [], hoje, verExpositor }) }))
        .filter((r) => r.motivo);

      setReceitaNomePorId(mapa);
      setPendencias(comMotivo);
      setCarregando(false);
    }

    carregar();
    return () => {
      efeitoAtivo = false;
    };
  }, []);

  const visiveis = pendencias.slice(0, LIMITE_VISIVEL);
  const restantes = pendencias.length - visiveis.length;

  return (
    <Card titulo="Atenção" subtitulo="Produções pendentes" icone="alert">
      {erro ? (
        <p className={styles.erro}>{erro}</p>
      ) : carregando ? (
        <p className={styles.vazio}>Carregando...</p>
      ) : pendencias.length === 0 ? (
        <p className={styles.vazio}>Nenhuma pendência de produção no momento.</p>
      ) : (
        <>
          <ul className={styles.lista}>
            {visiveis.map((pendencia) => (
              <li key={pendencia.id}>
                <Link href="/producao" className={cx(styles.item, styles.itemLink, styles.itemAviso)}>
                  <span className={styles.itemIcone}>
                    <Icon nome="alert" tamanho={18} />
                  </span>
                  <span className={styles.itemTextos}>
                    <span className={styles.itemTitulo}>
                      {receitaNomePorId[pendencia.receita_id] || pendencia.receita_id}
                    </span>
                    <span className={styles.itemMeta}>
                      {formatarDataExibicao(pendencia.data)} · {TURNO_LABEL[pendencia.turno] || pendencia.turno}
                    </span>
                  </span>
                  <Badge tom={pendencia.status === 'reaberto' || pendencia.motivo === 'Exposição atrasada' ? 'danger' : 'warning'}>
                    {pendencia.motivo}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>

          {restantes > 0 && (
            <Link href="/producao" className={styles.mais}>
              + {restantes} outras pendências
            </Link>
          )}
        </>
      )}
    </Card>
  );
}
