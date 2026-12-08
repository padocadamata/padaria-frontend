import { useState } from 'react';
import { USUARIOS_HOMOLOGACAO, escolherUsuario } from '../lib/supabase/client';

// HOMOLOGAÇÃO LOCAL -- painel da cópia temporária da frente Produtos/Estoque/
// Compras: escolher o usuário fictício e recriar o banco em memória.
export default function Homologacao() {
  const [mensagem, setMensagem] = useState('');

  async function recriar() {
    setMensagem('Recriando…');
    const r = await fetch('/api/homologacao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo: 'recriar' }) });
    const j = await r.json();
    setMensagem(j.error ? `Erro: ${j.error.message}` : 'Banco fictício recriado (alterações desfeitas).');
  }

  return (
    <main style={{ maxWidth: 820, margin: '32px auto', padding: 16, fontFamily: 'system-ui, sans-serif', lineHeight: 1.5 }}>
      <h1>Homologação local — Produtos, Estoque e Compras</h1>
      <p>
        Ambiente <strong>isolado</strong>: banco em memória nesta máquina com <strong>todas as migrations reais até a 0086</strong> e dados{' '}
        <strong>fictícios</strong>, <strong>sem conexão com o Supabase</strong>. Gravações valem só até recriar o banco ou parar o servidor.
      </p>
      <h2>1. Entrar como</h2>
      <ul>
        {USUARIOS_HOMOLOGACAO.map((u) => (
          <li key={u.id} style={{ marginBottom: 8 }}>
            <a href={u.entrada} onClick={() => escolherUsuario(u.id)}><strong>{u.nome}</strong></a> — {u.descricao}
          </li>
        ))}
      </ul>
      <h2>2. Roteiro sugerido</h2>
      <ol>
        <li><strong>Produtos</strong>: filtros novos (Em produção, Controla estoque, Tipo de Produção, Grupo, Tela Hoje, sem seção/categoria), 10/20/50/100 por página, menor preço do histórico.</li>
        <li><strong>Cadastro do produto</strong> (ex.: COPO DESCARTÁVEL 200 ML): subabas Dados gerais (unidade-base padronizada), Comercial (apresentações com composição e habitual), Ficha Técnica, Estoque e Compras (última compra × último comparável × menor do histórico; apresentação gravada na compra).</li>
        <li><strong>Lançar compra</strong> no cadastro: apresentação habitual, preço por apresentação e quadro de cálculo.</li>
        <li><strong>Produtos › Estoque</strong>: editar mínimo/atual, ✓ confirmar conferência, Controlar em lote, Dias de compra em lote, Salvar; sacos fechados (FARINHA DE TRIGO TIPO 1) e pesos diferentes (FARINHA ESPECIAL); Incluir em solicitação.</li>
        <li><strong>Pedidos › Dashboard</strong> e <strong>Pedidos › Planejamento</strong> (matriz semanal + lista operacional).</li>
        <li><strong>Produção</strong>: a aba Produtos saiu; /producao/produtos redireciona. Entrar como Produção Teste e abrir uma Ficha Técnica.</li>
        <li>Entrar como <strong>Conferente Teste</strong>: confere estoque, não configura mínimo, não vê preços.</li>
      </ol>
      <h2>3. Recomeçar</h2>
      <button type="button" onClick={recriar}>Recriar banco fictício</button> <span role="status">{mensagem}</span>
    </main>
  );
}
