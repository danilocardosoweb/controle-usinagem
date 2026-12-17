import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FaSearch } from 'react-icons/fa'
import AlocarEstoqueCorte from '../components/AlocarEstoqueCorte'
import { supabase } from '../config/supabase'
import { unidadeCarteira } from '../utils/carteiraExpedicao'
import { codigoPaleteBusca, consultarPalete } from '../utils/localizarPalete'

const situacoes = {
  disponivel: ['Disponível para romaneio', 'Há saldo para expedir. Procure o palete em Racks Prontos.', 'emerald'],
  estoque_corte: ['Em estoque de corte', 'O palete ainda não tem pedido e não está disponível para romaneio.', 'emerald'],
  expedido: ['Expedido', 'A saída deste palete consta em um romaneio expedido.', 'blue'],
  em_romaneio: ['Em romaneio', 'O palete já está vinculado e não está livre para outro romaneio.', 'blue'],
  conflito_clientes: ['Bloqueado por conflito de clientes', 'Há saldo de mais de um cliente no mesmo número.', 'amber'],
  conflito_romaneios: ['Vínculo em mais de um romaneio', 'Confira os romaneios listados antes de movimentar este palete.', 'amber'],
  divergencia: ['Divergência na conferência', 'Confira o(s) vínculo(s) na Expedição antes de tentar reutilizar o palete.', 'amber'],
  vinculo_a_verificar: ['Vínculo a verificar', 'Existe uma referência a romaneio sem confirmação pelos itens da carga.', 'amber'],
  sem_saldo: ['Localizado, sem saldo disponível', 'Há registro deste palete, mas não há quantidade disponível para um novo romaneio.', 'slate'],
  nao_encontrado: ['Palete não encontrado', 'Nenhum registro com esse número foi encontrado nos apontamentos, saldos ou romaneios consultados.', 'slate'],
}

const cores = {
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  blue: 'border-blue-200 bg-blue-50 text-blue-900',
  amber: 'border-amber-200 bg-amber-50 text-amber-900',
  slate: 'border-slate-200 bg-slate-50 text-slate-900',
}

const statusRomaneios = {
  pendente: 'Pendente', conferido: 'Conferido', conferido_divergencia: 'Conferido com divergência',
  expedido: 'Expedido', cancelado: 'Cancelado',
}

const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 })
const dataSP = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' })
const formatarData = valor => valor && !Number.isNaN(Date.parse(valor)) ? dataSP.format(new Date(valor)) : null

export default function LocalizarPalete() {
  const [busca, setBusca] = useState('')
  const [resultado, setResultado] = useState(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [sucesso, setSucesso] = useState('')
  const controleRef = useRef(null)
  useEffect(() => () => controleRef.current?.abort(), [])

  const pesquisar = async (event, valor = busca) => {
    event?.preventDefault()
    if (event) setSucesso('')
    controleRef.current?.abort()
    setResultado(null)
    const codigo = codigoPaleteBusca(valor)
    if (!codigo) {
      setCarregando(false)
      setErro('Informe um número de palete, como USI-2956 ou 2956.')
      return
    }
    const controle = new AbortController()
    controleRef.current = controle
    setErro('')
    setCarregando(true)
    try {
      const dados = await consultarPalete(supabase, codigo, controle.signal)
      if (!controle.signal.aborted) setResultado(dados)
    } catch (erroConsulta) {
      if (!controle.signal.aborted) {
        console.error('Erro na consulta de palete:', erroConsulta)
        setErro('Não foi possível verificar o palete. Tente novamente; uma falha de consulta não significa que ele não exista.')
      }
    } finally {
      if (!controle.signal.aborted) setCarregando(false)
    }
  }

  const linhas = resultado?.disponiveis.length ? resultado.disponiveis
    : resultado?.apontamentos.length ? resultado.apontamentos : resultado?.itens || []
  const situacao = resultado && situacoes[resultado.situacao]

  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
      <header className="space-y-1">
        <p className="text-xs font-bold uppercase tracking-wider text-blue-700">Expedição</p>
        <h1 className="text-2xl font-bold text-slate-900">Localizar palete</h1>
        <p className="text-sm text-slate-600">Consulte pelo número da etiqueta, sem filtro de data ou cliente.</p>
      </header>

      <form onSubmit={pesquisar} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <label htmlFor="palete-localizar" className="mb-2 block text-sm font-semibold text-slate-800">Número do palete</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input id="palete-localizar" value={busca} onChange={event => setBusca(event.target.value)}
            placeholder="Ex.: USI-2956 ou 2956" autoComplete="off" maxLength={24}
            className="input-field w-full min-w-0 sm:max-w-sm" />
          <button type="submit" disabled={carregando} className="btn-primary inline-flex items-center justify-center gap-2 disabled:opacity-60">
            <FaSearch aria-hidden="true" /> {carregando ? 'Consultando...' : 'Localizar'}
          </button>
        </div>
        {erro && <p role="alert" className="mt-3 text-sm text-red-700">{erro}</p>}
        {sucesso && <p role="status" className="mt-3 text-sm font-semibold text-emerald-800">{sucesso}</p>}
      </form>

      <div aria-live="polite" aria-busy={carregando}>
        {carregando && <p className="text-sm text-slate-600">Buscando saldo e histórico de expedição...</p>}
        {resultado && (
          <div className="space-y-4">
            <section className={`rounded-xl border p-4 sm:p-5 ${cores[situacao[2]]}`}>
              <p className="text-sm font-semibold tabular-nums">{resultado.codigo}</p>
              <h2 className="mt-1 text-xl font-bold">{situacao[0]}</h2>
              <p className="mt-1 text-sm">{situacao[1]}</p>
              {resultado.situacao === 'disponivel' && (
                <Link to="/expedicao" className="mt-3 inline-block text-sm font-semibold underline">Abrir Racks e romaneios</Link>
              )}
            </section>

            {resultado.situacao === 'estoque_corte' && (
              <AlocarEstoqueCorte key={resultado.codigo} resultado={resultado} onAlocado={pedido => {
                setSucesso(`Palete ${resultado.codigo} alocado ao pedido ${pedido}.`)
                setBusca(resultado.codigo)
                pesquisar(null, resultado.codigo)
              }} />
            )}

            {resultado.vinculos.length > 0 && (
              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">Romaneios vinculados</h2>
                <ul className="divide-y divide-slate-100">
                  {resultado.vinculos.map(rom => (
                    <li key={rom.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                      <div>
                        <strong className="text-slate-900">{rom.numero_romaneio || rom.id}</strong>
                        <p className="mt-0.5 text-slate-600">{[rom.cliente, formatarData(rom.data_expedicao)
                          ? `Saída: ${formatarData(rom.data_expedicao)}`
                          : formatarData(rom.data_criacao) && `Criado em ${formatarData(rom.data_criacao)}`].filter(Boolean).join(' · ')}</p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">{statusRomaneios[rom.status] || rom.status || 'A verificar'}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {linhas.length > 0 && (
              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">Itens do palete</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-slate-700">
                      <tr><th scope="col" className="px-4 py-2">Cliente</th><th scope="col" className="px-4 py-2">Pedido/Seq</th><th scope="col" className="px-4 py-2">Produto</th>{resultado.disponiveis.length > 0 && <th scope="col" className="px-4 py-2">Saldo do palete</th>}</tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {linhas.map((item, i) => (
                        <tr key={`${item.id}-${i}`}>
                          <td className="px-4 py-2">{item.cliente || '—'}</td>
                          <td className="px-4 py-2">{item.pedido_seq || item.ordem_trabalho || '—'}</td>
                          <td className="px-4 py-2">{item.produto || '—'}</td>
                          {resultado.disponiveis.length > 0 && (
                            <td className="px-4 py-2 tabular-nums">{numero.format(item.saldo_quantidade)} {unidadeCarteira(item.unidade) || item.unidade || '(unidade não registrada)'}</td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
