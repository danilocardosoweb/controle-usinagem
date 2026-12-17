import { useMemo, useState } from 'react'
import { formatarDataEntrega, sequenciaEntrega } from '../utils/entregaRomaneio'
import { simularGanttCarteira } from '../utils/ganttCarteira'
import { criarEscalaGantt, unificarPartesGantt } from '../utils/escalaGanttCarteira'
import { rotuloDiaCarteira, rotuloTurnosCarteira } from '../utils/jornadaCarteira'

const fuso = 'America/Sao_Paulo'
const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit' })
const semana = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, weekday: 'short' })
const dataHora = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, dateStyle: 'short', timeStyle: 'short' })
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const input = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900'

const feriasFundo = {
  backgroundImage: 'repeating-linear-gradient(135deg, transparent, transparent 6px, rgb(217 119 6 / 9%) 6px, rgb(217 119 6 / 9%) 7px)',
}

function EixoGantt({ escala }) {
  return (
    <div className="grid h-full min-h-12" style={{ gridTemplateColumns: escala.molde }}>
      {escala.colunas.map(({ de, ate, tipo }) => (
        <div key={de} className={`flex flex-col justify-center border-l border-slate-200 px-2.5 py-1.5 ${tipo === 'ferias'
          ? 'bg-amber-50 text-amber-950' : tipo === 'fim-semana' ? 'bg-slate-100 text-slate-600' : 'text-slate-800'}`}
          style={tipo === 'ferias' ? feriasFundo : undefined}>
          <span className="text-xs font-semibold">{tipo === 'ferias' ? 'Férias coletivas' : tipo === 'fim-semana' ? 'Fim de semana' : dia.format(de)}</span>
          <span className="text-xs font-normal opacity-80">{tipo === 'dia' ? semana.format(de) : `${dia.format(de)} a ${dia.format(ate - 1)}`}</span>
        </div>
      ))}
    </div>
  )
}

function TrilhaGantt({ escala, partes, destaque = false }) {
  const ultima = partes.at(-1)
  return (
    <div className={`relative ${destaque ? 'h-16' : 'h-12'}`}>
      <div aria-hidden="true" className="absolute inset-0 grid" style={{ gridTemplateColumns: escala.molde }}>
        {escala.colunas.map(c => <div key={c.de} className={`border-l border-slate-200 ${c.tipo === 'ferias' ? 'bg-amber-50' : c.tipo === 'fim-semana' ? 'bg-slate-100' : ''}`}
          style={c.tipo === 'ferias' ? feriasFundo : undefined} />)}
      </div>
      {partes.map((parte) => <span key={parte.de} aria-hidden="true" title={`${dataHora.format(parte.de)} a ${dataHora.format(parte.ate)}`}
        className={`absolute top-1/2 min-w-px -translate-y-1/2 rounded-sm ${destaque ? 'h-5 bg-blue-700' : 'h-3 bg-blue-600'}`}
        style={{ left: `${escala.posicao(parte.de)}%`, width: `${escala.posicao(parte.ate) - escala.posicao(parte.de)}%` }} />)}
      {destaque && ultima && <span aria-hidden="true" className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-950"
        style={{ left: `${escala.posicao(ultima.ate)}%` }} />}
    </div>
  )
}

function TabelaGantt({ escala, children, rotulo }) {
  return (
    <div className="overflow-x-auto" role="region" aria-label={rotulo} tabIndex={0}>
      <table className="w-full table-fixed border-separate border-spacing-0 text-left text-sm" style={{ minWidth: escala.larguraMinima + 300 }}>
        <colgroup><col style={{ width: '8.5rem' }} /><col /><col style={{ width: '10rem' }} /></colgroup>
        <thead className="bg-slate-50 text-slate-700">
          <tr>
            <th scope="col" className="sticky left-0 z-10 bg-slate-50 px-3 py-2 text-xs">Planejamento</th>
            <th scope="col" className="p-0"><EixoGantt escala={escala} /></th>
            <th scope="col" className="border-l border-slate-200 px-3 py-2 text-xs">Fim estimado</th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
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
  const escala = simulacao.fim === null ? null : criarEscalaGantt(simulacao, incluirFinsDeSemana)
  const partes = unificarPartesGantt(simulacao.filas)
  const atrasados = simulacao.filas.filter(r => r.atrasado).length

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white" aria-labelledby="gantt-carteira">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-4 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">Simulação da carteira</p>
          <h3 id="gantt-carteira" className="mt-1 text-lg font-bold text-slate-900">Cronograma de produção</h3>
          <p className="mt-1 text-sm text-slate-600">{simulacao.filas.length} item(ns) em uma fila por data de entrega</p>
          {escala && <p className="mt-2 text-sm font-semibold text-blue-900 lg:hidden">Fim estimado: {dataHora.format(simulacao.fim)}</p>}
        </div>
        <span className="rounded-md bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900">Férias: 22/12 a 03/01</span>
      </header>

      <details className="border-b border-slate-200 bg-slate-50">
        <summary className="cursor-pointer px-4 py-2.5 text-sm font-semibold text-blue-800">Ajustar simulação</summary>
        <div className="grid items-end gap-3 px-4 pb-3 sm:grid-cols-2 lg:grid-cols-4">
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
        <p className="px-4 pb-3 text-xs text-slate-600">{rotuloDiaCarteira} líquidos ({rotuloTurnosCarteira}), com 1 h de almoço e 1 h de ceia. A fila não considera setup, paralelismo ou carga de outros pedidos.</p>
      </details>
      {simulacao.erro && <p role="alert" className="px-4 py-3 text-sm text-red-800">{simulacao.erro}</p>}
      {simulacao.semEstimativa > 0 && (
        <p className="bg-amber-50 px-4 py-2 text-sm text-amber-900">{simulacao.semEstimativa} item(ns) com saldo não têm previsão e ficaram fora da fila.</p>
      )}
      {escala && (
        <>
          <TabelaGantt escala={escala} rotulo="Resumo do cronograma">
            <tr>
              <th scope="row" className="sticky left-0 z-10 border-t bg-white px-3 py-2 font-semibold text-slate-900">
                Saldo filtrado
                <span className="block text-xs font-normal text-slate-600">{numero.format(simulacao.filas.reduce((h, linha) => h + linha.item.horasProducao, 0))} h na fila</span>
              </th>
              <td className="border-t p-0"><TrilhaGantt escala={escala} partes={partes} destaque /></td>
              <td className="border-l border-t px-3 py-2 text-sm font-bold tabular-nums text-blue-900" aria-live="polite">
                {dataHora.format(simulacao.fim)}
                {simulacao.semEstimativa > 0 && <span className="block text-xs font-normal text-slate-600">Somente itens estimados</span>}
              </td>
            </tr>
          </TabelaGantt>
          <details className="border-t border-slate-200">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-blue-800">
              Ver detalhes por pedido
              {atrasados > 0 && <span className="ml-2 text-xs font-medium text-amber-900">{atrasados} após a entrega</span>}
            </summary>
            <TabelaGantt escala={escala} rotulo="Cronograma por pedido">
              {simulacao.filas.map(({ item, partes: trechos, de, fim, atrasado }, ordem) => (
                <tr key={`${sequenciaEntrega(item)}:${ordem}`} className="group">
                  <th scope="row" className="sticky left-0 z-10 border-t bg-white px-3 py-2 font-semibold text-slate-900 group-hover:bg-slate-50">
                    {sequenciaEntrega(item) || item.produto}
                    <span className="block text-xs font-normal text-slate-600">{item.dataEntrega ? formatarDataEntrega(item.dataEntrega) : 'Sem entrega'} · {numero.format(item.horasProducao)} h</span>
                  </th>
                  <td className="border-t p-0"><TrilhaGantt escala={escala} partes={trechos} /><span className="sr-only">Início: {dataHora.format(de)}</span></td>
                  <td className="border-l border-t px-3 py-2 text-xs tabular-nums">
                    {dataHora.format(fim)}
                    {atrasado && <span className="block font-medium text-amber-900">Após a entrega</span>}
                  </td>
                </tr>
              ))}
            </TabelaGantt>
          </details>
        </>
      )}
    </section>
  )
}
