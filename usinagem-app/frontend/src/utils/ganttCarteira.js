import { normalizarDataEntrega, sequenciaEntrega } from './entregaRomaneio.js'
import { jornadaCarteira } from './jornadaCarteira.js'

export const FERIAS_CARTEIRA = { inicio: '2026-12-22', retorno: '2027-01-04' }
export const DIA_MS_GANTT = 86_400_000
const minuto = 60_000
const hora = 60 * minuto
const fuso = 3 * hora
const chaveData = ms => new Date(ms - fuso).toISOString().slice(0, 10)

export const inicioDiaGantt = data => Date.parse(`${data}T00:00:00-03:00`)

function inicioValido(valor) {
  const entrada = String(valor ?? '').match(/^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/)
  if (!entrada || !normalizarDataEntrega(entrada[1])) return null
  return inicioDiaGantt(entrada[1]) + (Number(entrada[2]) * 60 + Number(entrada[3])) * minuto
}

function minutosPausa(valor) {
  const entrada = String(valor ?? '').match(/^([01]\d|2[0-3]):([0-5]\d)$/)
  return entrada ? Number(entrada[1]) * 60 + Number(entrada[2]) : NaN
}

export function simularGanttCarteira(itens, { inicio, incluirFinsDeSemana = false, almoco = '12:00', ceia = '20:00' }) {
  const inicioSimulacao = inicioValido(inicio)
  const jornada = jornadaCarteira
  const pausa1 = minutosPausa(almoco)
  const pausa2 = minutosPausa(ceia)
  const pausasValidas = pausa1 >= jornada.inicio && pausa1 + jornada.pausa <= jornada.troca
    && pausa2 >= jornada.troca && pausa2 + jornada.pausa <= jornada.fim
  const janelas = [[jornada.inicio, pausa1], [pausa1 + jornada.pausa, jornada.troca],
    [jornada.troca, pausa2], [pausa2 + jornada.pausa, jornada.fim]]
  const feriasInicio = inicioDiaGantt(FERIAS_CARTEIRA.inicio)
  const feriasFim = inicioDiaGantt(FERIAS_CARTEIRA.retorno)
  const emFerias = instante => instante >= feriasInicio && instante < feriasFim
  const comSaldo = itens.filter(i => Number(i.pendente) > 0)
  const emOrdem = comSaldo.filter(i => Number.isFinite(i.horasProducao) && i.horasProducao > 0)
    .sort((a, b) => (a.dataEntrega || '9999').localeCompare(b.dataEntrega || '9999') ||
      sequenciaEntrega(a).localeCompare(sequenciaEntrega(b), 'pt-BR', { numeric: true }))
  const semEstimativa = comSaldo.length - emOrdem.length
  const filas = []
  if (inicioSimulacao === null || !pausasValidas) {
    return { inicio: inicioSimulacao, fim: null, filas, semEstimativa,
      erro: inicioSimulacao === null ? 'Informe o início da simulação.' : 'Cada pausa de 1 hora deve caber dentro do seu turno.' }
  }

  let cursor = inicioSimulacao
  for (const item of emOrdem) {
    const partes = []
    let restante = Math.max(1, Math.round(item.horasProducao * hora))
    // O segundo turno pertence ao dia em que começou, inclusive depois da meia-noite.
    let base = inicioDiaGantt(chaveData(cursor)) - DIA_MS_GANTT
    while (restante > 0) {
      if (emFerias(base)) {
        base = feriasFim
        continue
      }
      const semana = new Date(base - fuso).getUTCDay()
      if (incluirFinsDeSemana || (semana !== 0 && semana !== 6)) {
        for (const [inicioJanela, fimJanela] of janelas) {
          if (restante <= 0) break
          const de = Math.max(cursor, base + inicioJanela * minuto)
          const ate = base < feriasInicio ? Math.min(base + fimJanela * minuto, feriasInicio) : base + fimJanela * minuto
          if (ate <= de) continue
          const duracao = Math.min(restante, ate - de)
          cursor = de + duracao
          partes.push({ de, ate: cursor })
          restante -= duracao
        }
      }
      base += DIA_MS_GANTT
    }
    const fim = partes.at(-1).ate
    filas.push({ item, partes, de: partes[0].de, fim, atrasado: Boolean(item.dataEntrega && chaveData(fim - 1) > item.dataEntrega) })
  }
  return { inicio: inicioSimulacao, fim: filas.at(-1)?.fim ?? null, filas, semEstimativa }
}
