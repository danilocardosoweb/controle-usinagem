import { unidadeCarteira } from './carteiraExpedicao.js'
import { celulaExcelDataEntrega, sequenciaEntrega, vincularDatasEntrega } from './entregaRomaneio.js'
import { obterLoteExterno, obterRackRomaneio, prepararItensRomaneio } from './itensRomaneio.js'
import { dadosPesoApontamento } from './pesoExpedicao.js'

const texto = valor => String(valor ?? '').trim()
const chave = valor => texto(valor).toUpperCase().replace(/\s+/g, ' ')
const identificador = valor => texto(valor).replace(/^[-–—]$|^0+$/, '')
const inteiroDecimal = valor => Math.round(valor * 1000)
const ordem = new Intl.Collator('pt-BR', { numeric: true })
const comparar = (a, b) => ordem.compare(a.pedido, b.pedido) || ordem.compare(a.produto, b.produto) || ordem.compare(a.op, b.op)

export function prepararRelatorioDatasul(itens, apontamentos, pedidos) {
  const porId = new Map(apontamentos.map(a => [String(a.id), a]))
  const identidade = item => JSON.stringify([chave(sequenciaEntrega(item)), chave(item.produto), chave(item.cliente)])
  const unidadesPedido = new Map()
  for (const pedido of pedidos) {
    const u = unidadeCarteira(pedido.unidade)
    if (!u || !chave(pedido.cliente) || !chave(pedido.produto) || !sequenciaEntrega(pedido)) continue
    const id = identidade(pedido)
    if (!unidadesPedido.has(id)) unidadesPedido.set(id, new Set())
    unidadesPedido.get(id).add(u)
  }
  const detalhe = vincularDatasEntrega(prepararItensRomaneio(itens), pedidos).map(item => {
    const apontamento = porId.get(String(item.apontamento_id))
    const uItem = texto(item.unidade || item.unidade_medida)
    const uApontamento = texto(apontamento?.unidade)
    const uPedido = unidadesPedido.get(identidade(item))
    const unidade = unidadeCarteira(uItem || uApontamento) || (!uItem && !uApontamento && uPedido?.size === 1 ? [...uPedido][0] : '')
    const unidadeConflitante = uItem && uApontamento && unidadeCarteira(uApontamento) !== unidade
    const quantidade = Number(item.quantidade)
    const op = identificador(apontamento?.nro_op)
    const produto = identificador(item.produto)
    const pedido = identificador(sequenciaEntrega(item))
    const status = texto(item.status_item).toLowerCase() || 'pendente'
    const pendencias = []
    if (!op) pendencias.push('OP não encontrada no apontamento')
    if (!pedido || !produto) pendencias.push('Pedido ou produto não informado')
    if (!unidade || unidadeConflitante || (unidade === 'PC' && !Number.isInteger(quantidade))) pendencias.push('Unidade não confirmada ou incompatível')
    if (['nao_encontrado', 'divergencia', 'cancelado'].includes(status)) pendencias.push('Item com divergência ou cancelado')
    const { ferramenta, comprimentoMm } = dadosPesoApontamento(item)
    const pesoSalvo = Number(item.peso_estimado_kg)
    return {
      id: item.id, rack: obterRackRomaneio(item), produto, pedido, op, unidade, quantidade, status,
      cliente: texto(item.cliente), pedidoCliente: texto(item.pedido_cliente), entrega: item.data_entrega,
      lote: obterLoteExterno(item), ferramenta: item.ferramenta || (ferramenta !== produto ? ferramenta : ''),
      comprimentoMm, pesoKg: unidade === 'KG' && !unidadeConflitante ? quantidade : Number.isFinite(pesoSalvo) && pesoSalvo > 0 ? pesoSalvo : null,
      pendencia: pendencias.join('; '),
    }
  }).sort((a, b) => comparar(a, b) || ordem.compare(a.rack, b.rack))

  const grupos = new Map()
  const pendencias = detalhe.filter(item => item.pendencia)
  for (const item of detalhe) {
    if (item.pendencia) continue
    const id = JSON.stringify([chave(item.pedido), chave(item.produto), chave(item.op), item.unidade, chave(item.cliente)])
    const grupo = grupos.get(id) || { ...item, quantidadeMil: 0, pesoMil: 0, itensSemPeso: 0, racks: new Set(), totalItens: 0 }
    grupo.quantidadeMil += inteiroDecimal(item.quantidade)
    if (item.pesoKg == null) grupo.itensSemPeso++
    else grupo.pesoMil += inteiroDecimal(item.pesoKg)
    if (item.rack) grupo.racks.add(item.rack)
    grupo.totalItens++
    grupos.set(id, grupo)
  }
  const agrupado = [...grupos.values()].map(g => ({
    ...g, quantidade: g.quantidadeMil / 1000, pesoKg: g.itensSemPeso ? null : g.pesoMil / 1000, totalRacks: g.racks.size,
  })).sort(comparar)
  const totais = new Map()
  for (const g of agrupado) totais.set(g.unidade, (totais.get(g.unidade) || 0) + g.quantidadeMil)
  return { detalhe, agrupado, pendencias, totaisPorUnidade: [...totais].map(([unidade, mil]) => ({ unidade, quantidade: mil / 1000 })) }
}

export async function carregarRelatorioDatasul(db, idRomaneio, signal) {
  const itens = []
  const limite = 500
  for (let inicio = 0; ; inicio += limite) {
    const { data, error } = await db.from('expedicao_romaneio_itens').select('*').eq('romaneio_id', idRomaneio)
      .order('id').range(inicio, inicio + limite - 1).abortSignal(signal)
    if (error) throw error
    itens.push(...(data || []))
    if ((data || []).length < limite) break
  }
  async function consultar(tabela, colunas, campo, valores) {
    const unicos = [...new Set(valores.filter(Boolean))]
    const resultado = []
    for (let i = 0; i < unicos.length; i += 50) {
      const { data, error } = await db.from(tabela).select(colunas).in(campo, unicos.slice(i, i + 50)).abortSignal(signal)
      if (error) throw error
      resultado.push(...(data || []))
    }
    return resultado
  }
  const [apontamentos, pedidos] = await Promise.all([
    consultar('apontamentos', 'id,nro_op,unidade', 'id', itens.map(i => i.apontamento_id)),
    consultar('pedidos', 'pedido_seq,cliente,produto,unidade,dt_fatura', 'pedido_seq', itens.map(sequenciaEntrega)),
  ])
  return prepararRelatorioDatasul(itens, apontamentos, pedidos)
}

export function planilhasDatasul({ detalhe, agrupado, pendencias, totaisPorUnidade }) {
  const peso = v => v == null ? null : { t: 'n', v, z: '#,##0.000' }
  const colunasDetalhe = ['Rack', 'Produto', 'Ferramenta', 'Comp. Acabado (mm)', 'Quantidade', 'Unidade', 'Peso Estimado (kg)', 'Cliente', 'Pedido/Seq', 'Nº OP', 'Pedido Cliente', 'Data de Entrega', 'Lote Externo', 'Status', 'Pendência']
  const linha = i => [i.rack, i.produto, i.ferramenta, i.comprimentoMm, i.quantidade, i.unidade, peso(i.pesoKg), i.cliente,
    i.pedido, i.op, i.pedidoCliente, celulaExcelDataEntrega(i.entrega), i.lote, i.status, i.pendencia]
  return [
    { nome: 'Agrupado', linhasFiltraveis: agrupado.length + 1, linhas: [
      ['Pedido/Seq', 'Produto', 'Nº OP', 'Cliente', 'Unidade', 'Quantidade', 'Peso Estimado (kg)', 'Racks', 'Itens', 'Itens sem peso'],
      ...agrupado.map(i => [i.pedido, i.produto, i.op, i.cliente, i.unidade, i.quantidade, peso(i.pesoKg), i.totalRacks, i.totalItens, i.itensSemPeso]),
      ...(totaisPorUnidade.length ? [[], ...totaisPorUnidade.map(i => ['Total por unidade', '', '', '', i.unidade, i.quantidade])] : []),
    ] },
    { nome: 'Detalhado', linhas: [colunasDetalhe, ...detalhe.map(linha)] },
    ...(pendencias.length ? [{ nome: 'Revisar antes de apontar', linhas: [colunasDetalhe, ...pendencias.map(linha)] }] : []),
  ]
}
