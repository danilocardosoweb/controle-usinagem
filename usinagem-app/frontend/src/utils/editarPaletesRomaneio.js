import { obterRackRomaneio, possuiQuantidadePositiva } from './itensRomaneio.js'
import { eEstoqueCorte } from './estoqueCorte.js'

export const chavePaleteEdicao = valor => String(valor ?? '').trim().toUpperCase().replace(/[\s-]+/g, '')
const chaveCliente = valor => String(valor ?? '').trim().toUpperCase()
export const podeEditarPaletes = (romaneio, papel) => romaneio?.status === 'pendente' && romaneio.tipo === 'racks' &&
  ['admin', 'administrador', 'administrator', 'superadmin', 'supervisor'].includes(String(papel ?? '').trim().toLowerCase())

export function agruparPaletesEdicao(itens) {
  const paletes = new Map()
  for (const item of itens || []) {
    const codigo = chavePaleteEdicao(obterRackRomaneio(item))
    if (!/^USI\d+$/.test(codigo) || !possuiQuantidadePositiva(item)) continue
    if (!paletes.has(codigo)) paletes.set(codigo, { codigo, rack: `USI-${codigo.slice(3)}`, itens: [], produtos: new Set(), pedidos: new Set() })
    const palete = paletes.get(codigo)
    palete.itens.push(item)
    if (item.produto) palete.produtos.add(item.produto)
    const pedido = item.pedido_seq || item.ordem_trabalho || item.ordemTrabalho
    if (pedido) palete.pedidos.add(pedido)
  }
  return [...paletes.values()].sort((a, b) => a.rack.localeCompare(b.rack, 'pt-BR', { numeric: true }))
}

export function paletesDisponiveisEdicao(itens, cliente, reservas) {
  const alvo = chaveCliente(cliente)
  if (!alvo) return []
  return agruparPaletesEdicao(itens).filter(p => !reservas.has(p.codigo) && p.itens.every(i =>
    chaveCliente(i.cliente) === alvo && !eEstoqueCorte(i) && !String(i.romaneio_numero ?? '').trim()))
}

export async function carregarItensEdicao(db, id, signal) {
  const itens = []
  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await db.from('expedicao_romaneio_itens').select('*')
      .eq('romaneio_id', id).order('id').range(inicio, inicio + 499).abortSignal(signal)
    if (error) throw error
    itens.push(...(data || []))
    if (!data || data.length < 500) return itens
  }
}

export async function carregarSaldosEdicao(db, signal) {
  const saldos = []
  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await db.from('vw_rack_saldos_detalhados')
      .select('id,rack_saldo,saldo_quantidade,cliente,produto,pedido_seq,ordem_trabalho,romaneio_numero')
      .gt('saldo_quantidade', 0).ilike('rack_saldo', 'USI%').order('id').order('rack_saldo')
      .range(inicio, inicio + 499).abortSignal(signal)
    if (error) throw error
    saldos.push(...(data || []).map(item => ({ ...item, quantidade: item.saldo_quantidade })))
    if (!data || data.length < 500) return saldos
  }
}
