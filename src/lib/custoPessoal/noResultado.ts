// Como o custo de pessoal de um centro de custo chega ao Resultado Operacional (PURO: so' soma, sem banco nem tela). Dados de /api/resultado-operacional: `pessoal` ja inclui o timesheet e o
// rateio ADM; `timesheet` e `rateioAdm` so' informam quanto do `pessoal` veio de cada um (negativo = o custo SAIU do centro, positivo = ENTROU no centro).
//   Pessoas lancadas  = o que as pessoas do centro custam, antes de dividir por timesheet (folha CLT e PJ da sede)
//   + Timesheet       = custo que saiu para outros contratos (-) ou veio de outras equipes (+), pelas horas aprovadas
//   = Custo do centro = a folha e os PJ que as telas de Custo de pessoal mostram
//   + Rateio ADM      = custo dos nucleos ADM dividido entre os contratos: recebido (+) ou enviado (-)
//   = Pessoal no Resultado
// Botao "Sem rateio ADM": o rateio fica de fora e o custo volta para os nucleos ADM (Pessoal no Resultado = Custo do centro). A soma de TODOS os centros nao muda em nenhum dos casos:
// timesheet e rateio ADM somam zero na empresa. Tudo e' somado em centavos inteiros.

export type SeriesDePessoal = { pessoal: number[] | null; timesheet?: number[] | null; rateioAdm?: number[] | null };

export type PessoalDoCentro = {
  lancadas: number;
  timesheet: number;
  doCentro: number;
  /** Rateio ADM recebido (+) ou enviado (-); sempre 0 com o botao em "Sem rateio ADM". */
  rateioAdm: number;
  noResultado: number;
};

const cent = (v: number | null | undefined) => Math.round((v ?? 0) * 100);

/** `posicoes` = indices dos meses (na ordem de `meses` da API) a somar; indice negativo (mes que a API nao tem) conta zero. */
export function pessoalDoCentro(c: SeriesDePessoal, posicoes: ReadonlyArray<number>, comRateioAdm: boolean): PessoalDoCentro {
  let comRateio = 0;
  let timesheet = 0;
  let rateio = 0;
  for (const i of posicoes) {
    if (i < 0) continue;
    comRateio += cent(c.pessoal?.[i]);
    timesheet += cent(c.timesheet?.[i]);
    rateio += cent(c.rateioAdm?.[i]);
  }
  const doCentro = comRateio - rateio;
  const rateioMostrado = comRateioAdm ? rateio : 0;
  return {
    lancadas: (doCentro - timesheet) / 100,
    timesheet: timesheet / 100,
    doCentro: doCentro / 100,
    rateioAdm: rateioMostrado / 100,
    noResultado: (doCentro + rateioMostrado) / 100,
  };
}

/** Soma de varios centros, em centavos inteiros. */
export function somarPessoal(linhas: ReadonlyArray<PessoalDoCentro>): PessoalDoCentro {
  const soma = (campo: keyof PessoalDoCentro) => linhas.reduce((s, l) => s + Math.round(l[campo] * 100), 0) / 100;
  return { lancadas: soma("lancadas"), timesheet: soma("timesheet"), doCentro: soma("doCentro"), rateioAdm: soma("rateioAdm"), noResultado: soma("noResultado") };
}

/** O centro tem algo a mostrar no periodo (algum valor diferente de zero). */
export const temPessoal = (p: PessoalDoCentro): boolean => [p.lancadas, p.timesheet, p.doCentro, p.rateioAdm, p.noResultado].some((v) => Math.abs(v) >= 0.005);
