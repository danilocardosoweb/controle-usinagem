import { useMemo, useState } from 'react'
import { formatarDataEntrega, sequenciaEntrega } from '../utils/entregaRomaneio'
import { DIA_MS_GANTT, FERIAS_CARTEIRA, inicioDiaGantt, simularGanttCarteira } from '../utils/ganttCarteira'
import { rotuloDiaCarteira, rotuloTurnosCarteira } from '../utils/jornadaCarteira'

const fuso = 'America/Sao_Paulo'
const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit' })
const dataHora = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, dateStyle: 'short', timeStyle: 'short' })
const diaCivil = new Intl.DateTimeFormat('sv-SE', { timeZone: fuso })
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const input = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900'

function escalaGantt(simulacao) {
  const de = inicioDiaGantt(diaCivil.format(simulacao.inicio))
  const ferias = inicioDiaGantt(FERIAS_CARTEIRA.inicio)
  const retorno = inicioDiaGantt(FERIAS_CARTEIRA.retorno)
  const mostrarFerias = de < retorno && simulacao.fim >= ferias - 14 * DIA_MS_GANTT
  const fim = inicioDiaGantt(diaCivil.format(simulacao.fim)) + DIA_MS_GANTT
  const ate = mostrarFerias ? Math.max(fim, retorno + DIA_MS_GANTT) : fim
  const dias = (ate - de) / DIA_MS_GANTT
  const posicao = instante => (Math.min(ate, Math.max(de, instante)) - de) / (ate - de) * 100
  const passo = Math.max(1, Math.ceil(dias / 24))
  const marcas = Array.from({ length: Math.ceil(dias / passo) }, (_, i) => de + i * passo * DIA_MS_GANTT)
  return { posicao, marcas, largura: Math.min(1600, Math.max(560, dias * 45)), ferias, retorno, mostrarFerias }
}

export default function GanttCarteira({ itens, hoje }) {
  const [inicio, setInicio] = useState('')
  const [almoco, setAlmoco] = useState('12:00')
  const [ceia, setCeia] = useState('20:00')
  const [incluirFinsDeSemana, setIncluirFinsDeSemana] = useState(false)
  const inicioEfetivo = inicio || `${hoje}T06:00`
  const simulacao = useMemo(() => simularGanttCarteira(itens, {
    inicio: inicioEfetivo, almoco, ceia, incluirFinsDeSemana,
  }), [itens, inicioEfetivo, almoco, ceia, incluirFinsDeSemana])
  const escala = simulacao.fim === null ? null : escalaGantt(simulacao)
  const bandaFerias = escala?.mostrarFerias ? {
    left: `${escala.posicao(escala.ferias)}%`,
    width: `${escala.posicao(escala.retorno) - escala.posicao(escala.ferias)}%`,
  } : null

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white" aria-labelledby="gantt-carteira">
      <header className="border-b border-slate-200 px-4 py-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">Simulação da carteira</p>
        <h3 id="gantt-carteira" className="mt-1 text-lg font-bold text-slate-900">Cronograma de produção</h3>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <p className="text-slate-700">{simulacao.semEstimativa ? 'Fim dos itens estimados' : 'Término previsto'}: <strong className="text-slate-900">{escala ? dataHora.format(simulacao.fim) : 'sem previsão'}</strong></p>
          <p className="rounded-md bg-amber-100 px-2 py-1 font-medium text-amber-900">Férias coletivas: 22/12/2026 a 03/01/2027</p>
        </div>
        <p className="mt-2 max-w-4xl text-sm text-slate-600">Uma fila, por entrega mais próxima, sem paralelismo, setup ou carga de outros pedidos. Jornada de {rotuloDiaCarteira} líquidos: {rotuloTurnosCarteira}. Almoço e ceia duram 1 hora cada.</p>
      </header>

      <div className="grid items-end gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm font-medium text-slate-700">Início da simulação
          <input type="datetime-local" className={input} value={inicioEfetivo} onChange={e => setInicio(e.target.value)} />
        </label>
        <label className="text-sm font-medium text-slate-700">Início do almoço
          <input type="time" className={input} value={almoco} onChange={e => setAlmoco(e.target.value)} />
        </label>
        <label className="text-sm font-medium text-slate-700">Início da ceia
          <input type="time" className={input} value={ceia} onChange={e => setCeia(e.target.value)} />
        </label>
        <label className="flex min-h-9 items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={incluirFinsDeSemana} onChange={e => setIncluirFinsDeSemana(e.target.checked)} />
          Iniciar turnos no fim de semana
        </label>
      </div>
      {simulacao.erro && <p role="alert" className="px-4 py-3 text-sm text-red-800">{simulacao.erro}</p>}
      {simulacao.semEstimativa > 0 && (
        <p className="bg-amber-50 px-4 py-2 text-sm text-amber-900">{simulacao.semEstimativa} item(ns) com saldo não têm previsão e ficaram fora da fila.</p>
      )}
      {escala && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-slate-700">
              <tr>
                <th scope="col" className="whitespace-nowrap px-3 py-2">Pedido / entrega</th>
                <th scope="col" className="p-0">
                  <div className="relative h-10" style={{ width: escala.largura }}>
                    {bandaFerias && <span aria-hidden="true" className="absolute inset-y-0 bg-amber-100" style={bandaFerias} />}
                    {escala.marcas.map(marca => <span key={marca} className="absolute inset-y-0 border-l border-slate-200 pl-1 pt-2 text-xs tabular-nums" style={{ left: `${escala.posicao(marca)}%` }}>{dia.format(marca)}</span>)}
                  </div>
                </th>
                <th scope="col" className="whitespace-nowrap px-3 py-2">Fim estimado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {simulacao.filas.map(({ item, partes, de, fim, atrasado }, ordem) => (
                <tr key={`${sequenciaEntrega(item)}:${ordem}`}>
                  <th scope="row" className="whitespace-nowrap px-3 py-2 font-medium text-slate-900">
                    {sequenciaEntrega(item) || item.produto}
                    <span className="block text-xs font-normal text-slate-600">{item.dataEntrega ? formatarDataEntrega(item.dataEntrega) : 'Sem data de entrega'} · {numero.format(item.horasProducao)} h</span>
                  </th>
                  <td className="p-0">
                    <div className="relative h-12" aria-label={`Início estimado: ${dataHora.format(de)}`}>
                      {bandaFerias && <span aria-hidden="true" className="absolute inset-y-0 bg-amber-50" style={bandaFerias} />}
                      {escala.marcas.map(marca => <span key={marca} aria-hidden="true" className="absolute inset-y-0 border-l border-slate-100" style={{ left: `${escala.posicao(marca)}%` }} />)}
                      {partes.map(parte => <span key={parte.de} title={`${dataHora.format(parte.de)} a ${dataHora.format(parte.ate)}`}
                        className={`absolute top-4 h-4 rounded-sm ${atrasado ? 'bg-orange-600' : 'bg-blue-700'}`}
                        style={{ left: `${escala.posicao(parte.de)}%`, width: `${escala.posicao(parte.ate) - escala.posicao(parte.de)}%` }} />)}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                    {dataHora.format(fim)}
                    {atrasado && <span className="block text-xs font-medium text-orange-800">Após a entrega</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
