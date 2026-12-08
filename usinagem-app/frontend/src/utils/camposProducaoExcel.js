import { celulaExcelDataEntrega, vincularDatasEntrega } from './entregaRomaneio.js'

export async function carregarCamposProducaoExcel(supabase, apontamentos) {
  const itens = apontamentos.map(a => ({
    pedido_seq: a.ordemTrabalho || a.ordem_trabalho || a.pedido_seq,
    produto: a.produto || a.codigoPerfil,
    cliente: a.cliente,
  }))
  const sequencias = [...new Set(itens.map(item => String(item.pedido_seq ?? '').trim()).filter(seq => seq && seq !== '-'))]
  const pedidos = []
  const tamanhoLote = 50
  let consultaIncompleta = false

  for (let i = 0; i < sequencias.length; i += tamanhoLote) {
    const { data, error } = await supabase
      .from('pedidos')
      .select('pedido_seq,cliente,produto,dt_fatura')
      .in('pedido_seq', sequencias.slice(i, i + tamanhoLote))

    if (error) {
      console.error('Erro ao consultar entregas do relatório de produção:', error)
      consultaIncompleta = true
    } else {
      pedidos.push(...(data || []))
    }
  }

  const entregas = vincularDatasEntrega(itens, pedidos)
  const porApontamento = new Map(apontamentos.map((a, i) => [a, {
    'Nº OP': String(a.nro_op ?? '').trim() || String(a.nroOp ?? '').trim(),
    'Data de Entrega': celulaExcelDataEntrega(entregas[i].data_entrega),
  }]))

  return { porApontamento, consultaIncompleta }
}
