import { useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { FaFileUpload } from 'react-icons/fa'
import supabaseService from '../services/SupabaseService'
import { idPesoImportado, lerListaPesos, planejarImportacaoPesos } from '../utils/importarPesosFerramentas'

const rotulos = {
  novo: 'Nova matriz',
  atualizar: 'Atualizar',
  preservado: 'Peso atual preservado',
  igual: 'Sem alteração',
  conflitoPlanilha: 'Pesos diferentes na planilha',
  conflitoCadastro: 'Pesos diferentes no cadastro',
  semPeso: 'Sem Ps.Real válido',
}
const formatar = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 })
const mostrarPesos = pesos => pesos.map(peso => formatar.format(peso)).join(' / ') || '-'
const assinatura = plano => JSON.stringify(plano.map(({ chave, peso, atualizar, status }) => [chave, peso, atualizar, status]))

export default function ImportarPesosFerramentas({ recarregar }) {
  const [arquivo, setArquivo] = useState(null)
  const [analise, setAnalise] = useState(null)
  const [substituir, setSubstituir] = useState(false)
  const [filtro, setFiltro] = useState('')
  const [statusFiltro, setStatusFiltro] = useState('')
  const [operacao, setOperacao] = useState('')
  const [erro, setErro] = useState('')
  const [mensagem, setMensagem] = useState('')
  const plano = useMemo(() => analise
    ? planejarImportacaoPesos(analise.lista, analise.cadastros, substituir)
    : [], [analise, substituir])
  const novos = plano.filter(item => item.status === 'novo')
  const alterados = plano.filter(item => item.status === 'atualizar')
  const visiveis = plano.filter(item =>
    (!statusFiltro || item.status === statusFiltro) && item.matriz.includes(filtro.trim().toUpperCase()))
  const contagem = plano.reduce((total, item) => ({ ...total, [item.status]: (total[item.status] || 0) + 1 }), {})

  const analisar = async () => {
    setOperacao('analisar')
    setErro('')
    setMensagem('')
    setAnalise(null)
    try {
      const planilha = XLSX.read(await arquivo.arrayBuffer(), { type: 'array' })
      let lista
      let nomeAba
      for (const nome of planilha.SheetNames) {
        const linhas = XLSX.utils.sheet_to_json(planilha.Sheets[nome], { header: 1, raw: true })
        try {
          lista = lerListaPesos(linhas)
          nomeAba = nome
          break
        } catch {
          // Ignore sheets without the required headers.
        }
      }
      if (!lista) throw new Error('Nenhuma aba contém as colunas Matriz e Ps.Real.')
      const cadastros = await supabaseService.getAll('ferramentas_cfg')
      setAnalise({ lista, cadastros, nomeAba })
    } catch (e) {
      setErro(e.message || 'Não foi possível analisar a planilha.')
    } finally {
      setOperacao('')
    }
  }

  const importar = async () => {
    if (!novos.length && !alterados.length) return
    if (!window.confirm(`Importar ${novos.length} nova(s) matriz(es) e atualizar pesos de ${alterados.length} matriz(es)?`)) return
    setOperacao('importar')
    setErro('')
    setMensagem('')
    let inseridos = 0
    let atualizados = 0
    let iniciouEscrita = false
    try {
      const atual = await supabaseService.getAll('ferramentas_cfg')
      if (assinatura(planejarImportacaoPesos(analise.lista, atual, substituir)) !== assinatura(plano)) {
        setAnalise({ ...analise, cadastros: atual })
        throw new Error('O cadastro mudou desde a análise. Revise a nova prévia antes de importar.')
      }
      const banco = supabaseService.supabase
      const novosRegistros = await Promise.all(novos.map(async item => ({
        id: await idPesoImportado(item.chave),
        ferramenta: item.matriz,
        peso_linear: item.peso,
      })))
      const tamanhoLote = 100
      iniciouEscrita = true
      for (let i = 0; i < novosRegistros.length; i += tamanhoLote) {
        const lote = novosRegistros.slice(i, i + tamanhoLote)
        const { data, error } = await banco.from('ferramentas_cfg')
          .upsert(lote, { onConflict: 'id', ignoreDuplicates: true }).select('id')
        if (error) throw error
        inseridos += data.length
        if (data.length !== lote.length) throw new Error('Outra importação cadastrou uma dessas matrizes.')
      }
      for (const item of alterados) {
        const esperados = new Map()
        for (const registro of item.atualizar) {
          if (!esperados.has(registro.anterior)) esperados.set(registro.anterior, [])
          esperados.get(registro.anterior).push(registro.id)
        }
        for (const [anterior, ids] of esperados) {
          let consulta = banco.from('ferramentas_cfg').update({ peso_linear: item.peso }).in('id', ids)
          consulta = anterior === null ? consulta.is('peso_linear', null) : consulta.eq('peso_linear', anterior)
          const { data, error } = await consulta.select('id')
          if (error) throw error
          atualizados += data.length
          if (data.length !== ids.length) throw new Error(`O peso de ${item.matriz} mudou durante a importação.`)
        }
      }
      setMensagem(`${inseridos} nova(s) matriz(es) e ${atualizados} peso(s) atualizado(s). Os demais dados das ferramentas foram preservados.`)
      setAnalise(null)
    } catch (e) {
      setErro(iniciouEscrita
        ? `Importação interrompida: ${e.message} Resultado confirmado: ${inseridos} nova(s), ${atualizados} atualizada(s). Analise novamente para continuar.`
        : (e.message || 'Não foi possível importar os pesos.'))
      if (iniciouEscrita) setAnalise(null)
    } finally {
      if (iniciouEscrita) await recarregar()
      setOperacao('')
    }
  }

  return (
    <section className="space-y-3 rounded-lg bg-white p-4 shadow form-compact" aria-labelledby="titulo-importar-pesos">
      <h2 id="titulo-importar-pesos" className="text-lg font-semibold text-gray-700">Dados • Pesos de Ferramentas</h2>
      <p className="text-sm text-gray-600">Use a coluna <strong>Ps.Real</strong> em kg/m da planilha de matrizes. A análise não grava dados.</p>
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" aria-label="Planilha de pesos de ferramentas" accept=".xlsx,.xls" disabled={!!operacao}
          onChange={e => {
            setArquivo(e.target.files[0])
            setAnalise(null)
            setSubstituir(false)
            setFiltro('')
            setStatusFiltro('')
            setErro('')
            setMensagem('')
          }}
          className="flex-1 text-xs text-gray-500 file:mr-3 file:rounded-md file:border-0 file:bg-primary-50 file:px-3 file:py-2 file:font-semibold file:text-primary-700" />
        <button type="button" className="btn-primary flex items-center gap-2 px-3 py-2 text-xs" disabled={!arquivo || !!operacao} onClick={analisar}>
          <FaFileUpload /> {operacao === 'analisar' ? 'Analisando…' : 'Analisar planilha'}
        </button>
      </div>
      {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
      {mensagem && <p role="status" className="text-sm text-green-700">{mensagem}</p>}
      {analise && (
        <div className="space-y-3 rounded-lg border border-gray-200 p-3">
          <p className="text-sm font-medium text-gray-700">Aba {analise.nomeAba}: {plano.length} matriz(es). {analise.lista.linhasInvalidas} linha(s) com código inválido.</p>
          <p className="text-xs text-gray-600">{Object.entries(contagem).map(([status, total]) => `${rotulos[status]}: ${total}`).join(' · ')}</p>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={substituir} disabled={!!operacao} onChange={e => setSubstituir(e.target.checked)} />
            Substituir pesos já cadastrados quando não houver conflito
          </label>
          <div className="flex flex-wrap gap-2">
            <input type="search" aria-label="Filtrar matrizes na prévia" placeholder="Buscar matriz" value={filtro} onChange={e => setFiltro(e.target.value)}
              className="rounded border border-gray-300 p-2 text-sm" />
            <select aria-label="Filtrar situação na prévia" value={statusFiltro} onChange={e => setStatusFiltro(e.target.value)}
              className="rounded border border-gray-300 p-2 text-sm">
              <option value="">Todas as situações</option>
              {Object.entries(rotulos).map(([id, rotulo]) => <option key={id} value={id}>{rotulo}</option>)}
            </select>
          </div>
          <div className="max-h-72 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-gray-100">
                <tr>{['Matriz', 'Ps.Real (kg/m)', 'Cadastro (kg/m)', 'Situação'].map(coluna =>
                  <th className="p-2" scope="col" key={coluna}>{coluna}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {visiveis.slice(0, 100).map(item => (
                  <tr key={item.chave}>
                    <td className="p-2 font-medium">{item.matriz}</td>
                    <td className="p-2">{mostrarPesos(item.pesos)}</td>
                    <td className="p-2">{mostrarPesos(item.atuais)}</td>
                    <td className="p-2">{rotulos[item.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!visiveis.length && <p className="text-sm text-gray-600">Nenhuma matriz para este filtro.</p>}
          {visiveis.length > 100 && <p className="text-xs text-gray-500">Mostrando 100 de {visiveis.length}. Use os filtros para revisar as demais.</p>}
          <button type="button" className="btn-primary px-3 py-2 text-sm" disabled={!!operacao || (!novos.length && !alterados.length)} onClick={importar}>
            {operacao === 'importar' ? 'Importando…' : `Confirmar importação de ${novos.length + alterados.length} matriz(es)`}
          </button>
        </div>
      )}
    </section>
  )
}
