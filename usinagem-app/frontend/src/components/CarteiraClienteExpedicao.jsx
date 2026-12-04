import { useEffect, useMemo, useState } from 'react'
import { FaDownload, FaTimes } from 'react-icons/fa'
import * as XLSX from 'xlsx'
import { supabase } from '../config/supabase'
import { formatarDataEntrega } from '../utils/entregaRomaneio'
import { filtrarCarteira, linhasExcelCarteira, montarCarteiraCliente, rotulosSituacaoCarteira, textoCarteira } from '../utils/carteiraExpedicao'

const situacoes = {
  completo: 'bg-emerald-100 text-emerald-800',
  parcial: 'bg-amber-100 text-amber-900',
  pendente: 'bg-slate-100 text-slate-700',
  revisar: 'bg-red-100 text-red-800',
}

const qtd = (valor, unidade) => valor === null ? '-' : `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 3 })}${unidade ? ' ' + unidade : ''}`

async function carregarDadosCliente(tabela, colunas, cliente, sinal) {
  const registros = []
  const limite = 500
  const nome = cliente.replace(/[\\%_]/g, '\\$&')
  for (let inicio = 0; ; inicio += limite) {
    const { data, error } = await supabase.from(tabela).select(colunas).ilike('cliente', nome)
      .order('id').range(inicio, inicio + limite - 1).abortSignal(sinal)
    if (error) throw error
    registros.push(...(data || []).filter(item => textoCarteira(item.cliente) === textoCarteira(cliente)))
    if ((data || []).length < limite) return registros
  }
}

export default function CarteiraClienteExpedicao({ cliente, onClose }) {
  const [carteira, setCarteira] = useState(null)
  const [erro, setErro] = useState(false)
  const [consulta, setConsulta] = useState(0)
  const [busca, setBusca] = useState('')
  const [situacao, setSituacao] = useState('')
  const [periodo, setPeriodo] = useState({ de: '', ate: '' })
  const [erroExportacao, setErroExportacao] = useState(false)

  useEffect(() => {
    const controle = new AbortController()
    Promise.all([
      carregarDadosCliente('pedidos', 'id,cliente,pedido_seq,pedido_cliente,produto,dt_fatura,unidade,qtd_pedido', cliente, controle.signal),
      carregarDadosCliente('vw_apontamentos_saldos', 'id,cliente,pedido_seq,ordem_trabalho,produto,exp_unidade,tipo,unidade,quantidade_liquida', cliente, controle.signal),
    ]).then(([pedidos, apontamentos]) => {
      if (!controle.signal.aborted) setCarteira(montarCarteiraCliente(pedidos, apontamentos))
    }).catch(error => {
      if (controle.signal.aborted) return
      console.error('Erro ao consultar carteira de expedição:', error)
      setErro(true)
    })
    return () => controle.abort()
  }, [cliente, consulta])

  const anos = useMemo(() => [...new Set((carteira || []).map(item => item.dataEntrega.slice(0, 4)).filter(Boolean))].sort(), [carteira])
  const temPeriodo = Boolean(periodo.de || periodo.ate)
  const periodoInvalido = Boolean(periodo.de && periodo.ate && periodo.de > periodo.ate)
  const ano = anos.find(a => periodo.de === `${a}-01-01` && periodo.ate === `${a}-12-31`) || (temPeriodo ? 'personalizado' : '')
  const recorte = useMemo(() => filtrarCarteira(carteira || [], { busca, ...periodo }), [carteira, busca, periodo])
  const contagem = useMemo(() => recorte.reduce((total, item) => {
    total[item.situacao]++
    return total
  }, { completo: 0, parcial: 0, pendente: 0, revisar: 0 }), [recorte])
  const filtrados = recorte.filter(item => !situacao || item.situacao === situacao)

  const exportarExcel = () => {
    if (!filtrados.length) return
    setErroExportacao(false)
    try {
      const linhas = linhasExcelCarteira(cliente, filtrados)
      const planilha = XLSX.utils.aoa_to_sheet(linhas)
      planilha['!autofilter'] = { ref: planilha['!ref'] }
      planilha['!cols'] = [26, 15, 17, 24, 14, 14, 18, 18, 10, 26, 48].map(wch => ({ wch }))
      const arquivo = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(arquivo, planilha, 'Carteira')
      const nome = cliente.replace(/[^\p{L}\p{N} _-]/gu, '-').trim().slice(0, 80) || 'Cliente'
      XLSX.writeFile(arquivo, `Carteira - ${nome}.xlsx`)
    } catch (error) {
      console.error('Erro ao exportar a carteira:', error)
      setErroExportacao(true)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5">
      <section role="dialog" aria-modal="true" aria-labelledby="titulo-carteira-expedicao"
        onKeyDown={e => { if (e.key === 'Escape') onClose() }}
        className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <header className="flex items-start justify-between gap-4 border-b px-4 py-4 sm:px-6">
          <div>
            <h2 id="titulo-carteira-expedicao" className="text-lg font-bold text-gray-900 sm:text-xl">Carteira de pedidos · {cliente}</h2>
            <p className="mt-1 text-sm text-gray-600">Compare o pedido com a produção líquida apontada na usinagem. Produção completa não significa material expedido.</p>
          </div>
          <button type="button" autoFocus aria-label="Fechar carteira" onClick={onClose} className="rounded p-2 text-gray-500 hover:bg-gray-100"><FaTimes /></button>
        </header>

        {carteira && (
          <div className="space-y-3 border-b bg-gray-50 px-4 py-3 sm:px-6">
            {recorte.length > 0 && (
              <p className="text-sm font-semibold text-gray-800">
                {contagem.completo === recorte.length
                  ? 'Todos os itens deste recorte têm produção completa no app.'
                  : `${contagem.completo} de ${recorte.length} item(ns) com produção completa no app.`}
              </p>
            )}
            <div className="flex flex-wrap gap-2 text-xs" aria-label="Resumo da carteira">
              {Object.entries(situacoes).map(([id, classe]) => (
                <span key={id} className={`rounded-full px-3 py-1 font-medium ${classe}`}>{contagem[id]} · {rotulosSituacaoCarteira[id]}</span>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <input type="search" aria-label="Buscar pedido na carteira" placeholder="Buscar por pedido ou produto"
                value={busca} onChange={e => setBusca(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm" />
              <select aria-label="Situação da produção" value={situacao} onChange={e => setSituacao(e.target.value)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                <option value="">Todas as situações</option>
                {Object.entries(rotulosSituacaoCarteira).map(([id, rotulo]) => <option key={id} value={id}>{rotulo}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[auto_auto_auto_1fr]">
              <label className="col-span-2 text-xs font-medium text-gray-700 sm:col-span-1">Ano de entrega
                <select value={ano} onChange={e => {
                  const valor = e.target.value
                  setPeriodo(valor ? { de: `${valor}-01-01`, ate: `${valor}-12-31` } : { de: '', ate: '' })
                }} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm">
                  <option value="">Todos os anos</option>
                  {anos.map(a => <option key={a} value={a}>{a}</option>)}
                  {ano === 'personalizado' && <option value="personalizado" disabled>Personalizado</option>}
                </select>
              </label>
              <label className="min-w-0 text-xs font-medium text-gray-700">Entrega de
                <input type="date" value={periodo.de} onChange={e => setPeriodo({ ...periodo, de: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm" />
              </label>
              <label className="min-w-0 text-xs font-medium text-gray-700">Entrega até
                <input type="date" value={periodo.ate} onChange={e => setPeriodo({ ...periodo, ate: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm" />
              </label>
              {temPeriodo && <button type="button" onClick={() => setPeriodo({ de: '', ate: '' })}
                className="justify-self-start px-2 py-2 text-sm font-medium text-blue-700 hover:underline">Limpar período</button>}
            </div>
            {periodoInvalido ? <p role="alert" className="text-xs text-red-800">A data inicial deve ser anterior ou igual à final.</p>
              : temPeriodo && <p className="text-xs text-gray-500">Pedidos sem data de entrega ficam fora deste recorte.</p>}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto">
          {erro ? (
            <div role="alert" className="p-6 text-sm text-red-800">
              Não foi possível consultar a carteira e os apontamentos.
              <button type="button" className="ml-2 font-semibold underline" onClick={() => { setErro(false); setConsulta(atual => atual + 1) }}>Tentar novamente</button>
            </div>
          ) : carteira === null ? (
            <p role="status" className="p-6 text-sm text-gray-600">Consultando pedidos e apontamentos…</p>
          ) : filtrados.length === 0 ? (
            <p role="status" className="p-6 text-sm text-gray-600">{carteira.length ? 'Nenhum pedido para os filtros escolhidos.' : 'Nenhum pedido deste cliente está no cadastro atual.'}</p>
          ) : (
            <table className="w-full min-w-[47rem] text-left text-sm [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2">
              <thead className="sticky top-0 bg-gray-100 text-gray-700">
                <tr>{['Pedido/Seq', 'Pedido cliente', 'Produto', 'Entrega', 'Pedido', 'Produzido no app', 'Pendente no app', 'Situação'].map(coluna =>
                  <th key={coluna} scope="col" className="whitespace-nowrap">{coluna}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtrados.map(item => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="font-semibold">{item.pedido_seq || '-'}</td>
                    <td>{item.pedido_cliente || '-'}</td>
                    <td>{item.produto || '-'}</td>
                    <td className="whitespace-nowrap">{formatarDataEntrega(item.dataEntrega) || 'Sem data'}</td>
                    <td className="whitespace-nowrap tabular-nums">{qtd(item.solicitado, item.unidade)}</td>
                    <td className="whitespace-nowrap tabular-nums">{qtd(item.produzido, item.unidade)}</td>
                    <td className="whitespace-nowrap tabular-nums">{qtd(item.pendente, item.unidade)}</td>
                    <td>
                      <span className={`inline-block whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium ${situacoes[item.situacao]}`}>{rotulosSituacaoCarteira[item.situacao]}</span>
                      {item.motivo && <p className="mt-1 text-xs text-gray-600">{item.motivo}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t bg-gray-50 px-4 py-3 sm:px-6">
          <div className="text-xs text-gray-600">
            <p>{carteira ? `${filtrados.length} de ${carteira.length} item(ns)` : 'Consulta sem alteração de dados.'}</p>
            {erroExportacao && <p role="alert" className="mt-1 text-red-800">Não foi possível exportar. Tente novamente.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportarExcel} disabled={!filtrados.length}
              title="Exporta os resultados dos filtros atuais"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
              <FaDownload aria-hidden="true" /> Exportar Excel
            </button>
            <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium">Fechar</button>
          </div>
        </footer>
      </section>
    </div>
  )
}
