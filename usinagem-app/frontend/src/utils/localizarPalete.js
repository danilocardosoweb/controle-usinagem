import { chavePaleteEdicao } from './editarPaletesRomaneio.js'
import { eEstoqueCorte } from './estoqueCorte.js'

const texto = valor => String(valor ?? '').trim()
const status = valor => texto(valor).toLowerCase()
const positivo = valor => Number.isFinite(Number(valor)) && Number(valor) > 0
const liberados = new Set(['cancelado', 'nao_encontrado', 'divergencia'])

export function codigoPaleteBusca(valor) {
  const numero = chavePaleteEdicao(valor).match(/^(?:USI)?(\d{1,12})$/)?.[1]
  return numero ? `USI-${numero}` : null
}

export function classificarPalete({ saldos = [], apontamentos = [], itens = [], romaneios = [] }) {
  const disponiveis = saldos.filter(item => positivo(item.saldo_quantidade))
  const referencias = new Set([...saldos, ...apontamentos].map(row => texto(row.romaneio_numero)).filter(Boolean))
  const vinculos = romaneios.map(romaneio => {
    const linhas = itens.filter(item => String(item.romaneio_id) === String(romaneio.id))
    const bloqueia = status(romaneio.status) !== 'cancelado'
    return {
      ...romaneio,
      vinculoAtivo: bloqueia && linhas.some(item => positivo(item.quantidade) && !liberados.has(status(item.status_item))),
      divergencia: bloqueia && linhas.some(item => ['nao_encontrado', 'divergencia'].includes(status(item.status_item))),
      faltaItem: bloqueia && !linhas.length && referencias.has(texto(romaneio.numero_romaneio)),
    }
  })
  const ativos = vinculos.filter(item => item.vinculoAtivo)
  const clientes = new Set(disponiveis.map(item => texto(item.cliente).toUpperCase()))
  const faltamRomaneios = itens.some(item => positivo(item.quantidade) && !liberados.has(status(item.status_item)) &&
    !romaneios.some(rom => String(rom.id) === String(item.romaneio_id))) ||
    [...referencias].some(numero => !romaneios.some(rom => texto(rom.numero_romaneio) === numero))

  let situacao = 'nao_encontrado'
  if (ativos.length > 1) situacao = 'conflito_romaneios'
  else if (ativos.length && status(ativos[0].status) === 'expedido') situacao = 'expedido'
  else if (ativos.length) situacao = 'em_romaneio'
  else if (vinculos.some(item => item.divergencia)) situacao = 'divergencia'
  else if (faltamRomaneios || vinculos.some(item => item.faltaItem)) situacao = 'vinculo_a_verificar'
  else if (clientes.size > 1) situacao = 'conflito_clientes'
  else if (disponiveis.some(eEstoqueCorte)) situacao = 'estoque_corte'
  else if (disponiveis.length) situacao = 'disponivel'
  else if (saldos.length || apontamentos.length || itens.length) situacao = 'sem_saldo'

  return { situacao, disponiveis, vinculos }
}

async function paginar(criarConsulta) {
  const registros = []
  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await criarConsulta().order('id').range(inicio, inicio + 499)
    if (error) throw error
    registros.push(...(data || []))
    if (!data || data.length < 500) return registros
  }
}

export async function consultarPalete(db, valor, sinal) {
  const codigo = codigoPaleteBusca(valor)
  if (!codigo) throw new Error('Número de palete inválido.')
  const chave = chavePaleteEdicao(codigo)
  const padrao = `USI*${codigo.slice(4)}`
  const consulta = (tabela, colunas) => db.from(tabela).select(colunas).abortSignal(sinal)
  const [saldosBrutos, apontamentosBrutos, itensBrutos] = await Promise.all([
    paginar(() => consulta('vw_rack_saldos_detalhados', 'id,rack_saldo,saldo_quantidade,quantidade,cliente,produto,pedido_seq,ordem_trabalho,romaneio_numero,unidade,comprimento_acabado_mm,rack_finalizado,quantidade_transferida_entrada,quantidade_transferida_saida,quantidade_sucateada_rack')
      .ilike('rack_saldo', padrao)),
    paginar(() => consulta('apontamentos', 'id,rack_acabado,rack_ou_pallet,cliente,produto,pedido_seq,ordem_trabalho,romaneio_numero')
      .or(`rack_acabado.ilike.${padrao},rack_ou_pallet.ilike.${padrao}`)),
    paginar(() => consulta('expedicao_romaneio_itens', 'id,rack,rack_ou_pallet,quantidade,status_item,romaneio_id,cliente,produto,pedido_seq')
      .or(`rack_ou_pallet.ilike.${padrao},rack.ilike.${padrao}`)),
  ])

  const mesmoPalete = rack => chavePaleteEdicao(rack) === chave
  const saldos = saldosBrutos.filter(row => mesmoPalete(row.rack_saldo))
  const apontamentos = apontamentosBrutos.filter(row => mesmoPalete(texto(row.rack_acabado) || row.rack_ou_pallet))
  const itens = itensBrutos.filter(row => mesmoPalete(texto(row.rack_ou_pallet) || row.rack))
  const ids = [...new Set(itens.map(row => row.romaneio_id).filter(id => id != null))]
  const numeros = [...new Set([...saldos, ...apontamentos].map(row => texto(row.romaneio_numero)).filter(Boolean))]
  const buscarRomaneios = async (campo, valores) => {
    const linhas = []
    for (let i = 0; i < valores.length; i += 100) {
      const registros = await paginar(() => consulta('expedicao_romaneios', 'id,numero_romaneio,status,cliente,data_criacao,data_expedicao')
        .in(campo, valores.slice(i, i + 100)))
      linhas.push(...registros)
    }
    return linhas
  }
  const grupos = await Promise.all([buscarRomaneios('id', ids), buscarRomaneios('numero_romaneio', numeros)])
  const romaneios = [...new Map(grupos.flat().map(rom => [rom.id, rom])).values()]
    .sort((a, b) => String(b.data_criacao ?? '').localeCompare(String(a.data_criacao ?? '')))
  return { codigo, saldos, apontamentos, itens, ...classificarPalete({ saldos, apontamentos, itens, romaneios }) }
}
