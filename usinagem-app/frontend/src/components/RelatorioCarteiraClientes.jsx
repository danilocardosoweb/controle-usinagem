import { useEffect, useMemo, useState } from 'react'
import { FaDownload } from 'react-icons/fa'
import GanttCarteira from './GanttCarteira'
import * as XLSX from 'xlsx'
import { supabase } from '../config/supabase'
import { filtrarCarteira, rotulosSituacaoCarteira, textoCarteira } from '../utils/carteiraExpedicao'
import { formatarDataEntrega, sequenciaEntrega } from '../utils/entregaRomaneio'
import { consultarPedidosCarteira, notaRitmoCarteira, planilhasRelatorioCarteira, prepararRelatorioCarteira, resumirRelatorioCarteira, resumirSaldoProducaoCarteira } from '../utils/relatorioCarteira'

const inicial = { cliente: '', busca: '', de: '', ate: '', situacao: '', prazo: '' }
const tamanhoPagina = 50
const input = 'mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm'
const qtd = n => n == null ? '-' : n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const pct = n => n == null ? '-' : n.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
const ritmoFmt = n => n > 0 && n < 0.01 ? '< 0,01' : n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
const prazos = ['Atrasado', 'Próximos 7 dias', 'No prazo', 'Sem saldo', 'Sem data', 'A confirmar']
const coresSituacao = {
  completo: 'bg-emerald-100 text-emerald-800',
  parcial: 'bg-blue-100 text-blue-800',
  pendente: 'bg-slate-100 text-slate-700',
  revisar: 'bg-amber-100 text-amber-900',
}

export default function RelatorioCarteiraClientes({ apontamentos, carregandoApontamentos, erroApontamentos, recarregarApontamentos, ferramentas, carregandoPesos, erroPesos }) {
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
    ? prepararRelatorioCarteira(pedidos, apontamentos, hoje, ferramentas) : [], [pedidos, apontamentos, hoje, carregandoApontamentos, erroApontamentos, ferramentas])
  const clientes = useMemo(() => [...new Set(carteira.map(i => textoCarteira(i.cliente)).filter(Boolean))].sort(), [carteira])
  const itens = useMemo(() => filtrarCarteira(carteira, filtros).filter(i =>
    (!filtros.cliente || textoCarteira(i.cliente) === filtros.cliente) &&
    (!filtros.situacao || i.situacao === filtros.situacao) &&
    (!filtros.prazo || i.prazo === filtros.prazo)
  ), [carteira, filtros])
  const total = useMemo(() => resumirRelatorioCarteira(itens), [itens])
  const saldoProducao = useMemo(() => resumirSaldoProducaoCarteira(itens), [itens])
  const previsao = Object.values(total.unidades).reduce((r, u) => ({
    horas: r.horas + (u.horasProducao ?? 0), dias: r.dias + (u.diasProducao ?? 0),
    comPrazo: r.comPrazo + u.itensComPrazo, comSaldo: r.comSaldo + u.itensComSaldo,
  }), { horas: 0, dias: 0, comPrazo: 0, comSaldo: 0 })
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
      wb.Props = { Comments: notaRitmoCarteira }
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
            <p className="mt-1 text-sm text-gray-600">Produção líquida dos pedidos cadastrados, incluindo itens já expedidos. Atendimento mede produção, não expedição.</p>
          </div>
          <button type="button" onClick={exportar} disabled={!itens.length || erro || !!erroApontamentos || carregandoPesos}
            className="inline-flex items-center gap-2 rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            <FaDownload aria-hidden="true" /> {carregandoPesos ? 'Carregando pesos...' : 'Exportar Excel'}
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
      {erroPesos && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Cadastro de pesos indisponível. A carteira continua disponível sem a estimativa em peças.</p>}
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
              ['Pedidos', total.pedidos, `${qtd(total.itens)} itens no recorte`, 'text-slate-900'],
              ['Produção completa', total.completo, 'Itens sem saldo', 'text-emerald-800'],
              ['Produção parcial', total.parcial, `${qtd(total.pendente)} sem produção`, 'text-blue-800'],
              ['Atrasados', total.atrasados, 'Itens com saldo vencido', 'text-red-800'],
              ['Próximos 7 dias', total.proximos, 'Itens com saldo a vencer', 'text-slate-900'],
              ['Revisar dados', total.revisar, `${qtd(total.semData)} itens sem data`, 'text-amber-900'],
            ].map(([rotulo, valor, detalhe, cor]) => (
              <div key={rotulo} className="rounded-lg border bg-white p-3">
                <dt className="text-sm text-gray-600">{rotulo}</dt>
                <dd className={`mt-1 text-xl font-bold tabular-nums ${cor}`}>{qtd(valor)}</dd>
                <dd className="mt-1 text-xs text-gray-500">{detalhe}</dd>
              </div>
            ))}
          </dl>
          <div className="grid gap-4 rounded-lg border border-blue-200 bg-blue-50 p-4 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <h3 className="text-sm font-semibold text-blue-900">Tempo estimado para produzir o saldo</h3>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {previsao.comSaldo && !previsao.comPrazo ? 'Sem previsão' : `${ritmoFmt(previsao.horas)} h · ${ritmoFmt(previsao.dias)} dias eq.`}
              </p>
              <p className="mt-1 text-sm text-blue-900">{previsao.comPrazo} de {previsao.comSaldo} itens com saldo têm previsão{previsao.comPrazo < previsao.comSaldo ? ' · cobertura parcial' : ''}.</p>
            </div>
            <div className="border-t border-blue-200 pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
              <h3 className="text-sm font-semibold text-blue-900">Saldo em peças</h3>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{qtd(saldoProducao.pecas)} PC</p>
              <p className="mt-1 text-xs text-blue-900">Pedidos na unidade PC</p>
            </div>
            <div className="border-t border-blue-200 pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
              <h3 className="text-sm font-semibold text-blue-900">Saldo em kg</h3>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {saldoProducao.kg !== null ? `${saldoProducao.pesoEstimado ? '≈ ' : ''}${qtd(saldoProducao.kg)} kg`
                  : saldoProducao.itensSemPeso ? 'Sem peso calculado' : '0 kg'}
              </p>
              <p className="mt-1 text-xs text-blue-900">
                {saldoProducao.itensSemPeso ? `${saldoProducao.kg !== null ? 'Parcial: ' : ''}${saldoProducao.itensSemPeso} item(ns) sem peso calculado`
                  : saldoProducao.pesoEstimado ? 'Inclui o peso estimado das peças' : 'Saldo dos pedidos em KG'}
              </p>
            </div>
          </div>
          {previsao.comSaldo > 0 && <GanttCarteira itens={itens} hoje={hoje} />}
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <caption className="px-3 py-2 text-left text-sm text-gray-700">
                <strong>Totais por unidade</strong> · Itens em revisão não entram nos totais.
                {total.estimados > 0 && ` * Inclui ${qtd(total.estimados)} item(ns) com estimativa pela unidade do pedido.`}
              </caption>
              <thead className="bg-gray-50"><tr>{['Unidade', 'Pedido', 'Produzido líquido', 'Saldo a produzir', 'Saldo em atraso', 'Excedente', 'Atendimento'].map(h => <th key={h} scope="col" className="px-3 py-2">{h}</th>)}</tr></thead>
              <tbody>
                {Object.entries(total.unidades).map(([u, n]) => <tr className="border-t tabular-nums" key={u}>
                  <th scope="row" className="px-3 py-2">{u}</th>
                  {[qtd(n.solicitado), qtd(n.produzido), qtd(n.pendente), qtd(n.atraso), qtd(n.excedente), pct(n.atendimento)].map((v, i) => <td key={i} className="px-3 py-2">{v}{i > 0 && n.itensEstimados > 0 ? '*' : ''}</td>)}
                </tr>)}
                {!Object.keys(total.unidades).length && <tr><td colSpan={7} className="px-3 py-2 text-gray-600">Nenhum item com quantidade conciliada neste recorte.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <caption className="px-3 py-2 text-left text-gray-700">
                <strong>Ritmo e previsão de produção</strong>
                <span className="block whitespace-normal text-xs">{notaRitmoCarteira}</span>
              </caption>
              <thead className="bg-gray-50"><tr>
                {['Unidade', 'Média diária do recorte', 'Dias com produção', 'Previsão por item', 'Horas e dias equivalentes'].map(h => <th key={h} scope="col" className="px-3 py-2">{h}</th>)}
              </tr></thead>
              <tbody>
                {Object.entries(total.unidades).map(([u, n]) => <tr key={u} className="border-t tabular-nums">
                  <th scope="row" className="px-3 py-2">{u}</th>
                  <td className="px-3 py-2 font-semibold">{n.mediaProducaoDia == null ? 'Histórico insuficiente' : `${qtd(n.mediaProducaoDia)} ${u}/dia`}</td>
                  <td className="px-3 py-2">{n.diasBaseRitmo}</td>
                  <td className="px-3 py-2">{n.itensComPrazo} de {n.itensComSaldo} com saldo</td>
                  <td className="px-3 py-2">
                    {n.diasProducao == null ? 'Sem previsão' : `${ritmoFmt(n.horasProducao)} h · ${ritmoFmt(n.diasProducao)} d`}
                    {n.itensComPrazo > 0 && n.itensComPrazo < n.itensComSaldo && <span className="ml-2 text-amber-800">Parcial</span>}
                  </td>
                </tr>)}
                {!Object.keys(total.unidades).length && <tr><td colSpan={5} className="px-3 py-2 text-gray-600">Nenhum item conciliado para estimar.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <caption className="px-3 py-2 text-left font-semibold text-gray-800">Itens da carteira</caption>
              <thead className="bg-gray-50"><tr>
                {['Cliente', 'Pedido / OP', 'Produto', 'Entrega', 'Pedido', 'Produzido', 'Saldo', 'Peso do saldo (kg)', 'Previsão de produção', 'Excedente', 'Atendimento', 'Situação', 'Prazo'].map(h =>
                  <th key={h} scope="col" className="px-3 py-2">{h}</th>)}
              </tr></thead>
              <tbody>
                {fatia.map((i, index) => <tr key={i.id || index} className="border-t align-top even:bg-gray-50">
                  <td className="px-3 py-2 font-medium">{i.cliente || '-'}</td>
                  <td className="px-3 py-2">
                    <strong>{sequenciaEntrega(i) || '-'}</strong>
                    <small className="block text-gray-600">OP: {i.nro_op || '-'} · Cliente: {i.pedido_cliente || '-'}</small>
                  </td>
                  <td className="px-3 py-2">{i.produto || '-'}</td>
                  <td className="px-3 py-2">{formatarDataEntrega(i.dataEntrega) || '-'}</td>
                  <td className="px-3 py-2">{qtd(i.solicitado)} {i.unidade}</td>
                  <td className="px-3 py-2 font-semibold text-emerald-800">{qtd(i.situacao === 'revisar' ? null : i.produzido)}{i.producaoEstimada ? '*' : ''}</td>
                  <td className="px-3 py-2 font-semibold">{qtd(i.pendente)}</td>
                  <td className="px-3 py-2 tabular-nums">{qtd(i.pesoSaldoKg)}</td>
                  <td className="px-3 py-2 tabular-nums">
                    <strong className="text-blue-800">{i.pendente === 0 ? 'Sem saldo' : i.horasProducao == null ? 'Sem previsão' : `${ritmoFmt(i.horasProducao)} h · ${ritmoFmt(i.diasProducao)} d`}</strong>
                    {i.mediaProducaoHora != null && <>
                      <small className="block text-gray-600">
                        {ritmoFmt(i.mediaProducaoHora)} {i.unidade}/h · {i.produtosBaseRitmo
                          ? `${i.produtosBaseRitmo} produtos de base`
                          : `${i.diasBaseRitmo} ${i.diasBaseRitmo === 1 ? 'dia' : 'dias'} de base`}
                      </small>
                      <small className={`block ${i.ritmoReferencia ? 'text-amber-800' : 'text-gray-600'}`}>{i.fonteRitmo}{i.ritmoReferencia && !i.fonteRitmo.includes('referência') ? ' · estimativa' : ''}</small>
                    </>}
                    {i.mediaProducaoHora == null && <small className="block text-gray-500">Sem base compatível</small>}
                  </td>
                  <td className="px-3 py-2">{qtd(i.excedente)}</td>
                  <td className="px-3 py-2">{pct(i.atendimento)}</td>
                  <td className="px-3 py-2">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${coresSituacao[i.situacao]}`}>{rotulosSituacaoCarteira[i.situacao]}</span>
                    {i.motivo && <details className="mt-1 text-xs text-amber-900">
                      <summary className="cursor-pointer">Ver motivo</summary>
                      <p className="mt-1 min-w-40 whitespace-normal">{i.motivo}</p>
                    </details>}
                  </td>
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
