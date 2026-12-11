import { useEffect, useRef, useState } from 'react'
import { FaDownload, FaTimes } from 'react-icons/fa'
import * as XLSX from 'xlsx'
import { supabase } from '../config/supabase'
import { carregarRelatorioDatasul, planilhasDatasul } from '../utils/relatorioDatasul'
import { formatarDataEntrega } from '../utils/entregaRomaneio'

const quantidade = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 })
const peso = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
const botoes = [['agrupado', 'Agrupado'], ['detalhe', 'Detalhado']]

export default function RelatorioDatasulModal({ romaneio, onClose }) {
  const modal = useRef(null)
  const [visao, setVisao] = useState('agrupado')
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const [consulta, setConsulta] = useState(0)
  const [erroExportacao, setErroExportacao] = useState(false)

  useEffect(() => {
    const elemento = modal.current
    elemento.showModal()
    return () => elemento.close()
  }, [])
  useEffect(() => {
    const controle = new AbortController()
    carregarRelatorioDatasul(supabase, romaneio.id, controle.signal).then(resultado => {
      if (!controle.signal.aborted) setDados(resultado)
    }).catch(error => {
      if (controle.signal.aborted) return
      console.error('Erro ao carregar relatório Datasul:', error)
      setErro('Não foi possível carregar todos os dados. Tente novamente antes de apontar.')
    })
    return () => controle.abort()
  }, [romaneio.id, consulta])

  const exportar = () => {
    setErroExportacao(false)
    try {
      const wb = XLSX.utils.book_new()
      wb.Props = { Title: `Rel. Apontamento Datasul · ${romaneio.numero_romaneio}`,
        Comments: 'Agrupado contém apenas itens aptos. Consulte a aba de revisão para as pendências.' }
      for (const { nome, linhas, linhasFiltraveis } of planilhasDatasul(dados)) {
        const ws = XLSX.utils.aoa_to_sheet(linhas)
        const intervalo = XLSX.utils.decode_range(ws['!ref'])
        if (linhasFiltraveis != null) intervalo.e.r = linhasFiltraveis - 1
        ws['!autofilter'] = { ref: XLSX.utils.encode_range(intervalo) }
        ws['!cols'] = linhas[0].map((h, i) => ({ wch: Math.min(58, linhas.reduce((n, r) =>
          Math.max(n, typeof r[i] === 'string' ? r[i].length + 2 : 14), h.length + 3)) }))
        XLSX.utils.book_append_sheet(wb, ws, nome)
      }
      XLSX.writeFile(wb, `Datasul-${romaneio.numero_romaneio}.xlsx`)
    } catch (error) {
      console.error('Erro ao exportar relatório Datasul:', error)
      setErroExportacao(true)
    }
  }

  const detalhado = visao === 'detalhe'
  const linhas = dados?.[visao] || []
  const colunas = detalhado
    ? ['Rack', 'Produto', 'Ferramenta', 'Comp. (mm)', 'Quantidade', 'Unidade', 'Peso (kg)', 'Cliente', 'Pedido/Seq', 'Nº OP', 'Pedido cliente', 'Entrega', 'Lote externo', 'Status', 'Pendência']
    : ['Pedido/Seq', 'Produto', 'Nº OP', 'Cliente', 'Unidade', 'Quantidade', 'Peso (kg)', 'Racks', 'Itens']

  return (
    <dialog ref={modal} aria-labelledby="titulo-datasul" onCancel={e => { e.preventDefault(); onClose() }}
      className="m-auto max-h-[92vh] w-[min(96vw,90rem)] max-w-none overflow-hidden rounded-xl p-0 shadow-xl backdrop:bg-slate-950/60">
      <div className="flex max-h-[92vh] flex-col">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b px-4 py-4 sm:px-6">
          <div>
            <h2 id="titulo-datasul" className="text-xl font-bold text-slate-900">Rel. Apontamento Datasul</h2>
            <p className="mt-1 text-sm text-slate-600">{romaneio.numero_romaneio} · {romaneio.cliente || 'Cliente não informado'}</p>
          </div>
          <button type="button" autoFocus aria-label="Fechar relatório" onClick={onClose} className="rounded p-2 text-slate-600 hover:bg-slate-100"><FaTimes /></button>
        </header>
        <div className="space-y-3 overflow-auto px-4 py-4 sm:px-6">
          {erro ? <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
            {erro} <button type="button" className="font-semibold underline" onClick={() => { setErro(''); setConsulta(i => i + 1) }}>Tentar novamente</button>
          </p> : !dados ? <p role="status" className="py-3 text-sm text-slate-600">Carregando romaneio e números de OP...</p> : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div aria-label="Visão do relatório" className="flex gap-2">
                  {botoes.map(([id, nome]) => <button key={id} type="button" aria-pressed={visao === id} onClick={() => setVisao(id)}
                    className={`rounded-md border px-3 py-2 text-sm font-semibold ${visao === id ? 'border-blue-200 bg-blue-50 text-blue-800' : 'text-slate-700'}`}>
                    {nome} ({dados[id].length})
                  </button>)}
                </div>
                <button type="button" onClick={exportar} disabled={!dados.detalhe.length}
                  className="inline-flex items-center gap-2 rounded-md bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  <FaDownload aria-hidden="true" /> Excel: todas as visões
                </button>
              </div>
              <p className="text-sm text-slate-600">Quantidades do romaneio, sem misturar PC e KG. O relatório não envia dados ao Datasul.</p>
              {!detalhado && dados.totaisPorUnidade.length > 0 && <p className="text-sm font-semibold text-slate-900">
                Total do agrupado: {dados.totaisPorUnidade.map(i => `${quantidade.format(i.quantidade)} ${i.unidade}`).join(' · ')}
              </p>}
              {dados.pendencias.length > 0 && <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">
                {dados.pendencias.length} item(ns) precisam de revisão e não entram no agrupado. <button type="button" onClick={() => setVisao('detalhe')} className="font-semibold underline">Ver no detalhe</button>
              </p>}
              {erroExportacao && <p role="alert" className="text-sm text-red-800">Não foi possível exportar o Excel.</p>}
              <div className="overflow-auto rounded-lg border">
                <table className="w-full whitespace-nowrap text-left text-sm tabular-nums">
                  <thead className="bg-slate-100 text-slate-800"><tr>{colunas.map(h => <th key={h} scope="col" className="px-3 py-2">{h}</th>)}</tr></thead>
                  <tbody>
                    {linhas.map((i, index) => {
                      const p = i.pesoKg == null ? '-' : peso.format(i.pesoKg)
                      const campos = detalhado
                        ? [i.rack, i.produto, i.ferramenta, i.comprimentoMm, quantidade.format(i.quantidade), i.unidade, p, i.cliente,
                          i.pedido, i.op, i.pedidoCliente, formatarDataEntrega(i.entrega), i.lote, i.status, i.pendencia]
                        : [i.pedido, i.produto, i.op, i.cliente, i.unidade, quantidade.format(i.quantidade), p, i.totalRacks, i.totalItens]
                      return <tr key={index} className="border-t even:bg-slate-50">
                        {campos.map((v, c) => <td key={colunas[c]} className={`px-3 py-2 ${colunas[c] === 'Nº OP' || colunas[c] === 'Quantidade' ? 'font-semibold text-slate-900' : ''}`}>{v === '' || v == null ? '-' : v}</td>)}
                      </tr>
                    })}
                    {!linhas.length && <tr><td colSpan={colunas.length} className="px-3 py-4 text-slate-600">
                      {detalhado ? 'Nenhum item com quantidade positiva.' : 'Nenhum item apto para agrupamento.'}
                    </td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}
