import { useEffect, useMemo, useState } from 'react'
import { FaDownload } from 'react-icons/fa'
import * as XLSX from 'xlsx'
import { supabase } from '../config/supabase'
import { DOCUMENT_VERSION_LABEL } from '../config/documentVersion'
import { filtrarCarteira, rotulosSituacaoCarteira, textoCarteira } from '../utils/carteiraExpedicao'
import { formatarDataEntrega, sequenciaEntrega } from '../utils/entregaRomaneio'
import { consultarPedidosCarteira, planilhasRelatorioCarteira, prepararRelatorioCarteira, resumirRelatorioCarteira } from '../utils/relatorioCarteira'

const inicial = { cliente: '', busca: '', de: '', ate: '', situacao: '', prazo: '' }
const tamanhoPagina = 50
const input = 'mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm'
const qtd = n => n == null ? '-' : n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const pct = n => n == null ? '-' : n.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
const prazos = ['Atrasado', 'Próximos 7 dias', 'No prazo', 'Sem saldo', 'Sem data', 'A confirmar']

export default function RelatorioCarteiraClientes({ apontamentos, carregandoApontamentos, erroApontamentos, recarregarApontamentos }) {
  const [pedidos, setPedidos] = useState(null)
  const [erro, setErro] = useState(false)
  const [consulta, setConsulta] = useState(0)
  const [filtros, setFiltros] = useState(inicial)
  const [pagina, setPagina] = useState(0)
  const [erroExportacao, setErroExportacao] = useState(false)
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())

  useEffect(() => {
    const controle = new AbortController()
    consultarPedidosCarteira(supabase, controle.signal).then(dados => {
      if (!controle.signal.aborted) setPedidos(dados)
    }).catch(error => {
      if (controle.signal.aborted) return
      console.error('Erro ao carregar pedidos da carteira:', error)
      setErro(true)
    })
    return () => controle.abort()
  }, [consulta])

  const carteira = useMemo(() => pedidos && !carregandoApontamentos && !erroApontamentos
    ? prepararRelatorioCarteira(pedidos, apontamentos, hoje) : [], [pedidos, apontamentos, hoje, carregandoApontamentos, erroApontamentos])
  const clientes = useMemo(() => [...new Set(carteira.map(i => textoCarteira(i.cliente)).filter(Boolean))].sort(), [carteira])
  const itens = useMemo(() => filtrarCarteira(carteira, filtros).filter(i =>
    (!filtros.cliente || textoCarteira(i.cliente) === filtros.cliente) &&
    (!filtros.situacao || i.situacao === filtros.situacao) &&
    (!filtros.prazo || i.prazo === filtros.prazo)
  ), [carteira, filtros])
  const total = useMemo(() => resumirRelatorioCarteira(itens), [itens])
  const paginas = Math.max(1, Math.ceil(itens.length / tamanhoPagina))
  const paginaAtual = Math.min(pagina, paginas - 1)
  const fatia = itens.slice(paginaAtual * tamanhoPagina, (paginaAtual + 1) * tamanhoPagina)
  const periodoInvalido = filtros.de && filtros.ate && filtros.de > filtros.ate

  const atualizar = () => {
    setPedidos(null)
    setErro(false)
    setConsulta(n => n + 1)
    recarregarApontamentos()
  }
  const alterar = e => {
    const { name, value } = e.target
    setFiltros(f => ({ ...f, [name]: value }))
    setPagina(0)
  }
  const exportar = () => {
    setErroExportacao(false)
    try {
      const wb = XLSX.utils.book_new()
      wb.Props = { Comments: DOCUMENT_VERSION_LABEL }
      for (const { nome, linhas } of planilhasRelatorioCarteira(itens)) {
        const ws = XLSX.utils.aoa_to_sheet(linhas)
        ws['!autofilter'] = { ref: ws['!ref'] }
        ws['!cols'] = linhas[0].map((h, i) => ({ wch: Math.min(48, linhas.reduce((n, linha) =>
          Math.max(n, typeof linha[i] === 'string' ? linha[i].length + 2 : 14), h.length + 3)) }))
        XLSX.utils.book_append_sheet(wb, ws, nome)
      }
      XLSX.writeFile(wb, `Carteira-de-Clientes-${hoje}.xlsx`)
    } catch (error) {
      console.error('Erro ao exportar carteira:', error)
      setErroExportacao(true)
    }
  }

  return (
    <section className="space-y-4" aria-label="Carteira de Clientes">
      <div className="rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Carteira de Clientes</h2>
            <p className="mt-1 text-sm text-gray-600">Pedidos cadastrados e produção líquida acumulada na usinagem. Produzido não significa expedido.</p>
          </div>
          <button type="button" onClick={exportar} disabled={!itens.length || erro || !!erroApontamentos}
            className="inline-flex items-center gap-2 rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            <FaDownload aria-hidden="true" /> Exportar Excel
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm">Cliente<select className={input} name="cliente" value={filtros.cliente} onChange={alterar}>
            <option value="">Todos os clientes</option>
            {clientes.map(c => <option key={c}>{c}</option>)}
          </select></label>
          <label className="text-sm">Pedido ou produto<input className={input} name="busca" value={filtros.busca} onChange={alterar} placeholder="Ex.: 87951/90 ou TR0073" /></label>
          <label className="text-sm">Situação da produção<select className={input} name="situacao" value={filtros.situacao} onChange={alterar}>
            <option value="">Todas as situações</option>
            {Object.entries(rotulosSituacaoCarteira).map(([chave, rotulo]) => <option key={chave} value={chave}>{rotulo}</option>)}
          </select></label>
          <label className="text-sm">Entrega a partir de<input className={input} type="date" name="de" value={filtros.de} onChange={alterar} /></label>
          <label className="text-sm">Entrega até<input className={input} type="date" name="ate" value={filtros.ate} onChange={alterar} /></label>
          <label className="text-sm">Prazo do saldo<select className={input} name="prazo" value={filtros.prazo} onChange={alterar}>
            <option value="">Todos os prazos</option>
            {prazos.map(p => <option key={p}>{p}</option>)}
          </select></label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
          <span>As datas filtram a entrega do pedido, não o período da produção.</span>
          <button type="button" className="font-semibold text-blue-700" onClick={() => { setFiltros(inicial); setPagina(0) }}>Limpar filtros</button>
        </div>
      </div>
      {erroExportacao && <p role="alert" className="text-sm text-red-700">Não foi possível gerar o Excel. Tente novamente.</p>}
      {erro || erroApontamentos ? (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">
          Não foi possível carregar pedidos ou apontamentos. <button type="button" onClick={atualizar} className="font-semibold underline">Tentar novamente</button>
        </p>
      ) : pedidos === null || carregandoApontamentos ? (
        <p role="status" className="p-4 text-sm text-gray-600">Carregando pedidos e produção da usinagem...</p>
      ) : periodoInvalido ? (
        <p role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-900">A entrega inicial não pode ser posterior à final.</p>
      ) : !itens.length ? (
        <p className="rounded-lg border bg-white p-4 text-sm text-gray-600">Nenhum item encontrado para estes filtros.</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {[
              ['Pedidos / itens', `${qtd(total.pedidos)} / ${qtd(total.itens)}`], ['Produção completa', qtd(total.completo)],
              ['Parciais / sem produção', `${qtd(total.parcial)} / ${qtd(total.pendente)}`], ['Atrasados', qtd(total.atrasados)],
              ['Vencem em até 7 dias', qtd(total.proximos)], ['Revisar / sem data', `${qtd(total.revisar)} / ${qtd(total.semData)}`],
            ].map(([rotulo, valor]) => (
              <div key={rotulo} className="rounded-lg border bg-white p-3">
                <dt className="text-sm text-gray-600">{rotulo}</dt><dd className="mt-1 text-xl font-bold tabular-nums">{valor}</dd>
              </div>
            ))}
          </dl>
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <caption className="px-3 py-2 text-left text-sm text-gray-700">Totais por unidade. Itens em revisão não entram nos totais.</caption>
              <thead className="bg-gray-50"><tr>{['Unidade', 'Pedido', 'Produzido líquido', 'Saldo a produzir', 'Saldo em atraso', 'Excedente', 'Atendimento'].map(h => <th key={h} scope="col" className="px-3 py-2">{h}</th>)}</tr></thead>
              <tbody>
                {Object.entries(total.unidades).map(([u, n]) => <tr className="border-t tabular-nums" key={u}>
                  <th scope="row" className="px-3 py-2">{u}</th>
                  {[qtd(n.solicitado), qtd(n.produzido), qtd(n.pendente), qtd(n.atraso), qtd(n.excedente), pct(n.atendimento)].map((v, i) => <td key={i} className="px-3 py-2">{v}</td>)}
                </tr>)}
                {!Object.keys(total.unidades).length && <tr><td colSpan={7} className="px-3 py-2 text-gray-600">Nenhum item com quantidade conciliada neste recorte.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <caption className="px-3 py-2 text-left font-semibold text-gray-800">Itens da carteira</caption>
              <thead className="bg-gray-50"><tr>
                {['Cliente', 'Pedido/Seq', 'Pedido cliente', 'Nº OP (pedido)', 'Produto', 'Entrega', 'Pedido', 'Produzido', 'Saldo', 'Excedente', 'Atendimento', 'Situação', 'Prazo'].map(h =>
                  <th key={h} scope="col" className="px-3 py-2">{h}</th>)}
              </tr></thead>
              <tbody>
                {fatia.map((i, index) => <tr key={i.id || index} className="border-t even:bg-gray-50">
                  {[i.cliente, sequenciaEntrega(i), i.pedido_cliente, i.nro_op, i.produto, formatarDataEntrega(i.dataEntrega)].map((v, col) => <td key={col} className="px-3 py-2">{v || '-'}</td>)}
                  <td className="px-3 py-2">{qtd(i.solicitado)} {i.unidade}</td>
                  <td className="px-3 py-2 font-semibold text-emerald-800">{qtd(i.situacao === 'revisar' ? null : i.produzido)}</td>
                  <td className="px-3 py-2 font-semibold">{qtd(i.pendente)}</td>
                  <td className="px-3 py-2">{qtd(i.excedente)}</td>
                  <td className="px-3 py-2">{pct(i.atendimento)}</td>
                  <td className="max-w-52 whitespace-normal px-3 py-2">{rotulosSituacaoCarteira[i.situacao]}{i.motivo && <small className="block text-red-700">{i.motivo}</small>}</td>
                  <td className={`px-3 py-2 ${i.atraso ? 'font-semibold text-red-700' : ''}`}>{i.atraso ? `${i.atraso} d em atraso` : i.prazo}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-700">
            <span>Página {paginaAtual + 1} de {paginas} · {qtd(itens.length)} itens</span>
            <div className="flex gap-2">
              <button className="rounded border px-3 py-1 disabled:opacity-40" type="button" disabled={!paginaAtual} onClick={() => setPagina(paginaAtual - 1)}>Anterior</button>
              <button className="rounded border px-3 py-1 disabled:opacity-40" type="button" disabled={paginaAtual + 1 >= paginas} onClick={() => setPagina(paginaAtual + 1)}>Próxima</button>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
