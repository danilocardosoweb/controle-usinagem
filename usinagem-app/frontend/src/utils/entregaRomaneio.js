const normalizar = valor => String(valor ?? '').trim().toUpperCase().replace(/\s+/g, ' ')
const diaEmMs = 86400000

export function normalizarDataEntrega(valor) {
  const data = String(valor ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return ''
  const instante = Date.parse(`${data}T00:00:00Z`)
  return Number.isFinite(instante) && new Date(instante).toISOString().slice(0, 10) === data ? data : ''
}

export function formatarDataEntrega(valor) {
  return normalizarDataEntrega(valor).split('-').reverse().join('/')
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
    const candidatos = (porSequencia.get(normalizar(item.pedido_seq)) || []).filter(pedido =>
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
