export const dataNovaJornada = '2026-12-16'
export const jornadaCarteira = {
  inicio: 6 * 60,
  troca: 15 * 60 + 24,
  fim: 24 * 60 + 27,
  pausa: 60,
}
export const minutosDiaCarteira = jornadaCarteira.fim - jornadaCarteira.inicio - 2 * jornadaCarteira.pausa
export const rotuloDiaCarteira = `${Math.floor(minutosDiaCarteira / 60)}h${minutosDiaCarteira % 60}`
export const rotuloTurnosCarteira = '06:00–15:24 e 15:24–00:27 do dia seguinte'

export const janelaHistoricaCarteira = data => data < dataNovaJornada
  ? { inicio: 6 * 60 + 30, fim: 24 * 60 + 80 }
  : jornadaCarteira
