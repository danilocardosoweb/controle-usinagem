import { DIA_MS_GANTT, FERIAS_CARTEIRA, inicioDiaGantt } from './ganttCarteira.js'

const civil = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' })
const inicioDoDia = instante => inicioDiaGantt(civil.format(instante))
const fimDeSemana = instante => [0, 6].includes(new Date(instante).getUTCDay())

export function criarEscalaGantt(simulacao, incluirFinsDeSemana) {
  const inicioFerias = inicioDiaGantt(FERIAS_CARTEIRA.inicio)
  const fimFerias = inicioDiaGantt(FERIAS_CARTEIRA.retorno)
  const inicio = inicioDoDia(simulacao.inicio)
  const fimProducao = inicioDoDia(simulacao.fim - 1) + DIA_MS_GANTT
  const mostrarFerias = inicio < fimFerias && fimProducao >= inicioFerias - 7 * DIA_MS_GANTT
  const fim = mostrarFerias ? Math.max(fimProducao, fimFerias + DIA_MS_GANTT) : fimProducao
  const colunas = []
  let soma = 0
  for (let de = inicio; de < fim;) {
    let ate = de + DIA_MS_GANTT
    let tipo = 'dia'
    let peso = 1
    if (de >= inicioFerias && de < fimFerias) {
      tipo = 'ferias'
      ate = Math.min(fim, fimFerias)
      peso = 1.4
    } else if (!incluirFinsDeSemana && fimDeSemana(de)) {
      tipo = 'fim-semana'
      while (ate < fim && fimDeSemana(ate) && !(ate >= inicioFerias && ate < fimFerias)) ate += DIA_MS_GANTT
      peso = 0.72
    }
    colunas.push({ de, ate, peso, tipo, deslocamento: soma })
    soma += peso
    de = ate
  }
  const posicao = instante => {
    if (instante <= inicio) return 0
    if (instante >= fim) return 100
    const coluna = colunas.find(c => instante >= c.de && instante < c.ate)
    return (coluna.deslocamento + coluna.peso * (instante - coluna.de) / (coluna.ate - coluna.de)) * 100 / soma
  }
  return {
    colunas, posicao,
    molde: colunas.map(c => `${c.peso}fr`).join(' '),
    larguraMinima: Math.ceil(soma * 100),
  }
}

export function unificarPartesGantt(filas) {
  const unificadas = []
  for (const parte of filas.flatMap(fila => fila.partes)) {
    const anterior = unificadas.at(-1)
    if (anterior && parte.de <= anterior.ate) anterior.ate = Math.max(anterior.ate, parte.ate)
    else unificadas.push({ ...parte })
  }
  return unificadas
}
