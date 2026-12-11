import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FaCalculator } from 'react-icons/fa'
import { calcularKgDePecas } from '../utils/pesoExpedicao'

const formatar = (valor, casas = 3) => valor.toLocaleString('pt-BR', { maximumFractionDigits: casas })

export default function CalculadoraPesoApontamento({ ferramenta, comprimentoMm, pesoLinear, onAplicar }) {
  const dialog = useRef(null)
  const [pecas, setPecas] = useState('')
  const kg = calcularKgDePecas(pecas, comprimentoMm, pesoLinear)
  const motivo = !ferramenta || !(comprimentoMm > 0)
    ? 'O produto precisa ter ferramenta e comprimento acabado identificados.'
    : !pesoLinear
      ? 'Não há um peso linear único para esta ferramenta e comprimento. Confira o cadastro de ferramentas.'
      : null

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-blue-300 bg-blue-50 px-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
        onClick={() => {
          setPecas('')
          dialog.current.showModal()
        }}
      >
        <FaCalculator aria-hidden="true" />
        Calcular kg
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          aria-labelledby="calculadora-peso-titulo"
          className="m-auto w-11/12 max-w-md rounded-xl border border-slate-200 p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/55"
        >
          <div className="border-b border-blue-100 bg-blue-50 px-5 py-4">
            <h2 id="calculadora-peso-titulo" className="text-base font-bold">Converter peças em kg</h2>
            <p className="mt-1 text-sm text-slate-600">Estimativa pelo peso linear e pelo comprimento acabado. Se houver pesagem, use o valor medido.</p>
          </div>
          <div className="space-y-4 p-5">
            {motivo ? (
              <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{motivo} Você ainda pode digitar o peso medido no apontamento.</p>
            ) : (
              <>
                <p className="text-sm text-slate-600">
                  <strong>{ferramenta}</strong> · {formatar(comprimentoMm)} mm · {formatar(pesoLinear, 6)} kg/m
                </p>
                <label className="block text-sm font-semibold">
                  Quantidade de peças
                  <input
                    autoFocus
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    className="input-field mt-1"
                    value={pecas}
                    onChange={event => setPecas(event.target.value)}
                  />
                </label>
                <div aria-live="polite" className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                  <p className="text-sm font-medium text-blue-900">Peso estimado</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-blue-900">
                    {kg === null ? '—' : `${formatar(kg)} kg`}
                  </p>
                  {pecas && kg === null && <p className="text-sm text-slate-600">Informe um número inteiro positivo de peças que gere um peso de pelo menos 0,001 kg.</p>}
                  {kg !== null && <p className="text-sm text-slate-600">Quer usar este valor na quantidade produzida?</p>}
                </div>
              </>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="rounded-md border border-slate-300 px-3 py-2 text-sm" onClick={() => dialog.current.close()}>
                {motivo ? 'Fechar' : 'Cancelar'}
              </button>
              {!motivo && (
                <button
                  type="button"
                  disabled={kg === null}
                  className="rounded-md bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                  onClick={() => {
                    if (kg === null) return
                    onAplicar(kg, Number(pecas))
                    dialog.current.close()
                  }}
                >
                  Usar este peso
                </button>
              )}
            </div>
          </div>
        </dialog>,
        document.body
      )}
    </>
  )
}
