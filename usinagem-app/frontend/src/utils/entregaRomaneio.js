const normalizar = valor => String(valor ?? '').trim().toUpperCase().replace(/\s+/g, ' ')
const diaEmMs = 86400000

export const sequenciaEntrega = item => [item.pedido_seq, item.ordem_trabalho, item.ordemTrabalho]
  .map(valor => String(valor ?? '').trim()).find(Boolean) || ''

export function normalizarDataEntrega(valor) {
  const data = String(valor ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return ''
  const instante = Date.parse(`${data}T00:00:00Z`)
  return Number.isFinite(instante) && new Date(instante).toISOString().slice(0, 10) === data ? data : ''
}

export function formatarDataEntrega(valor) {
  return normalizarDataEntrega(valor).split('-').reverse().join('/')
}

export function formatarEntregaPedido(valor) {
  const texto = String(valor ?? '').trim()
  if (!texto || /^\d{4}-\d{2}-\d{2}$/.test(texto)) return formatarDataEntrega(texto)
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(texto)) return formatarDataEntrega(texto.split('/').reverse().join('-'))
  const data = new Date(texto)
  return Number.isFinite(+data) ? data.toLocaleDateString('pt-BR') : ''
}

export function celulaExcelDataEntrega(valor) {
  const data = normalizarDataEntrega(valor)
  if (!data || data < '1900-01-01') return ''
  const dias = (Date.parse(`${data}T00:00:00Z`) - Date.UTC(1899, 11, 31)) / diaEmMs
  // O calendario de 1900 do Excel reserva um dia para 29/02/1900.
  return { t: 'n', v: dias + Number(data >= '1900-03-01'), z: 'dd/mm/yyyy' }
}

export function vincularDatasEntrega(itens, pedidos) {
  const porSequencia = new Map()
  for (const pedido of pedidos) {
    const chave = normalizar(pedido.pedido_seq)
    if (!chave) continue
    if (!porSequencia.has(chave)) porSequencia.set(chave, [])
    porSequencia.get(chave).push(pedido)
  }

  return itens.map(item => {
    const candidatos = (porSequencia.get(normalizar(sequenciaEntrega(item))) || []).filter(pedido =>
      ['cliente', 'produto'].every(campo => {
        const valorItem = normalizar(item[campo])
        const valorPedido = normalizar(pedido[campo])
        return !valorItem || !valorPedido || valorItem === valorPedido
      })
    )
    const datas = new Set(candidatos.map(pedido => normalizarDataEntrega(pedido.dt_fatura)))
    return { ...item, data_entrega: datas.size === 1 ? [...datas][0] : '' }
  })
}

export function entregasDoPalete(itens) {
  const entregas = new Map()
  for (const item of itens) {
    const pedido = sequenciaEntrega(item)
    const data = normalizarDataEntrega(item.data_entrega)
    entregas.set(JSON.stringify([pedido, data]), { pedido, data })
  }
  return [...entregas.values()].sort((a, b) => (a.data || '9999-99-99').localeCompare(b.data || '9999-99-99'))
}

export function ordenarRacksPorEntrega(racks, { de = '', ate = '', ordem = 'entrega' } = {}) {
  if (de && ate && de > ate) return []
  const candidatos = racks.map(rack => {
    const datas = (rack.entregas || []).map(entrega => entrega.data).filter(Boolean)
    const data = datas.filter(data => (!de || data >= de) && (!ate || data <= ate)).sort()[0] || ''
    const primeiro = rack.apontamentos[0]
    return { rack, data, producao: Date.parse(primeiro?.inicio || primeiro?.created_at) || 0 }
  })

  return candidatos
    .filter(({ data }) => (!de && !ate) || data)
    .sort((a, b) => (
      (ordem === 'entrega' ? (a.data || '9999-99-99').localeCompare(b.data || '9999-99-99') : 0)
      || b.producao - a.producao
      || a.rack.rack.localeCompare(b.rack.rack, 'pt-BR', { numeric: true })
    ))
    .map(({ rack }) => rack)
}
