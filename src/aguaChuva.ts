/**
 * CUIDAÍ | Água — precipitação histórica modelada no ponto de referência.
 *
 * Open-Meteo Historical Weather API /v1/archive:
 * https://open-meteo.com/en/docs/historical-weather-api
 * precipitation_sum: precipitação diária em mm no dia local (timezone).
 *
 * Não corresponde a pluviômetro do açude, nem à média da bacia de drenagem.
 * Não interpolar meses incompletos: ausência de dado ≠ chuva igual a zero.
 */
import { RESERVATORIO_PILOTO, type CenaSuperficie } from './aguaDados';

export type ChuvaDiaria = { data: string; mm: number };

export type ChuvaMensalComparada = {
  periodo: string;
  rotulo: string;
  chuvaMm: number | null;
  areaHa: number | null;
  cenas: number;
  diasChuvaDisponiveis: number;
  diasEsperados: number;
};

export type ResultadoChuvaHistorica = {
  fonte: 'Open-Meteo Historical Weather API (reanálise/modelo)';
  dias: ChuvaDiaria[];
  inicio: string;
  fim: string;
  recebidoEm: string;
};

const UM_DIA_MS = 86400000;

function mediana(numeros: number[]): number | null {
  if (!numeros.length) return null;
  const valores = [...numeros].sort((a, b) => a - b);
  const meio = Math.floor(valores.length / 2);
  return valores.length % 2 ? valores[meio] : (valores[meio - 1] + valores[meio]) / 2;
}

export function limiteHistoricoChuva(): string {
  // O arquivo de reanálise pode levar dias para consolidar as datas mais
  // recentes. Sete dias é margem operacional, não garantia de disponibilidade.
  const hojeLocal = new Date().toLocaleDateString('sv-SE', {
    timeZone: 'America/Fortaleza'
  });
  return new Date(Date.parse(hojeLocal + 'T00:00:00Z') - 7 * UM_DIA_MS)
    .toISOString().slice(0, 10);
}

export function inicioChuvaSentinel(cenas: CenaSuperficie[]): string | null {
  const primeiras = cenas
    .filter(cena => cena.satelite === 'Sentinel-2' &&
      /^\d{4}-\d{2}-\d{2}$/.test(cena.data))
    .sort((a, b) => a.data.localeCompare(b.data));
  return primeiras.length ? primeiras[0].data.slice(0, 7) + '-01' : null;
}

function validarResposta(json: unknown, inicio: string, fim: string): ChuvaDiaria[] {
  if (!json || typeof json !== 'object' || !('daily' in json)) {
    throw new Error('Arquivo meteorológico sem dados diários.');
  }
  const daily = (json as { daily?: unknown }).daily;
  if (!daily || typeof daily !== 'object') {
    throw new Error('Resposta histórica sem tabela diária.');
  }
  const serie = daily as { time?: unknown; precipitation_sum?: unknown };
  if (!Array.isArray(serie.time) || !Array.isArray(serie.precipitation_sum) ||
    serie.time.length !== serie.precipitation_sum.length) {
    throw new Error('Série de chuva ausente ou com datas incompatíveis.');
  }
  const unicos = new Map<string, number>();
  for (let i = 0; i < serie.time.length; i++) {
    const data = serie.time[i];
    const valor = serie.precipitation_sum[i];
    if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data) ||
      data < inicio || data > fim) continue;
    if (typeof valor === 'number' && Number.isFinite(valor) &&
      valor >= 0 && valor <= 1000) {
      unicos.set(data, valor); // zeros são chuva igual a zero, não ausência
    }
  }
  if (!unicos.size) throw new Error('Nenhum dia de chuva válido no intervalo solicitado.');
  return [...unicos].sort(([a], [b]) => a.localeCompare(b))
    .map(([data, mm]) => ({ data, mm }));
}

function aguardar(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('Consulta cancelada.')); return; }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Consulta cancelada.'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function buscarChuvaHistorica(
  inicio: string,
  fim: string,
  signal?: AbortSignal
): Promise<ResultadoChuvaHistorica> {
  if (fim < inicio) throw new Error('Intervalo histórico inválido.');
  const params = new URLSearchParams({
    latitude: String(RESERVATORIO_PILOTO.latitude),
    longitude: String(RESERVATORIO_PILOTO.longitude),
    daily: 'precipitation_sum',
    start_date: inicio,
    end_date: fim,
    timezone: 'America/Fortaleza'
  });
  const endpoint = 'https://archive-api.open-meteo.com/v1/archive?' + params.toString();
  const atrasos = [600, 1600];
  for (let tentativa = 0; tentativa <= atrasos.length; tentativa++) {
    try {
      const resposta = await fetch(endpoint, { signal, cache: 'no-store' });
      if (!resposta.ok) {
        if ([429, 500, 502, 503, 504].includes(resposta.status) &&
          tentativa < atrasos.length) {
          await aguardar(atrasos[tentativa], signal);
          continue;
        }
        throw new Error('Arquivo histórico Open-Meteo: HTTP ' + resposta.status + '.');
      }
      const dias = validarResposta(await resposta.json() as unknown, inicio, fim);
      return {
        fonte: 'Open-Meteo Historical Weather API (reanálise/modelo)',
        dias, inicio, fim, recebidoEm: new Date().toISOString()
      };
    } catch (erro) {
      if (signal?.aborted || tentativa === atrasos.length ||
        (erro instanceof Error && /HTTP \d+/.test(erro.message))) throw erro;
      await aguardar(atrasos[tentativa], signal);
    }
  }
  throw new Error('Não foi possível consultar o arquivo histórico de chuva.');
}

const MESES_CURTOS = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez'
];

export function cruzarChuvaEArea(
  cenas: CenaSuperficie[],
  chuva: ChuvaDiaria[]
): ChuvaMensalComparada[] {
  const sentinel = cenas.filter(cena =>
    cena.satelite === 'Sentinel-2' &&
    /^\d{4}-\d{2}-\d{2}$/.test(cena.data) &&
    Number.isFinite(cena.areaHa) && cena.areaHa >= 0 &&
    cena.areaHa <= 213.3951 &&
    (cena.coberturaValidaPct === null ||
      (Number.isFinite(cena.coberturaValidaPct) && cena.coberturaValidaPct >= 85))
  );
  if (!sentinel.length) return [];

  // Primeiro mediana de tiles/cenas do mesmo dia; depois mediana dos dias
  // adquiridos naquele mês. Não equivale à média mensal real do espelho d'água.
  const areasPorDia = new Map<string, number[]>();
  sentinel.forEach(cena => {
    const lista = areasPorDia.get(cena.data) || [];
    lista.push(cena.areaHa);
    areasPorDia.set(cena.data, lista);
  });
  const areaPorMes = new Map<string, number[]>();
  for (const [dia, valores] of areasPorDia) {
    const mes = dia.slice(0, 7);
    const lista = areaPorMes.get(mes) || [];
    const valor = mediana(valores);
    if (valor !== null) lista.push(valor);
    areaPorMes.set(mes, lista);
  }

  const chuvaPorDia = new Map(chuva.map(item => [item.data, item.mm]));
  const primeiroMes = [...areaPorMes.keys()].sort()[0];
  const ultimoMes = [...areaPorMes.keys()].sort().at(-1);
  if (!primeiroMes || !ultimoMes) return [];
  const inicio = Date.parse(primeiroMes + '-01T00:00:00Z');
  const fim = Date.parse(ultimoMes + '-01T00:00:00Z');
  const registros: ChuvaMensalComparada[] = [];

  for (let t = inicio; t <= fim; ) {
    const data = new Date(t);
    const ano = data.getUTCFullYear();
    const indiceMes = data.getUTCMonth();
    const periodo = String(ano) + '-' + String(indiceMes + 1).padStart(2, '0');
    const diasEsperados = new Date(Date.UTC(ano, indiceMes + 1, 0)).getUTCDate();
    let diasChuvaDisponiveis = 0;
    let somaChuva = 0;
    for (let dia = 1; dia <= diasEsperados; dia++) {
      const chave = periodo + '-' + String(dia).padStart(2, '0');
      const mm = chuvaPorDia.get(chave);
      if (mm !== undefined) {
        diasChuvaDisponiveis++;
        somaChuva += mm;
      }
    }
    const areaNoMes = areaPorMes.get(periodo) || [];
    registros.push({
      periodo,
      rotulo: MESES_CURTOS[indiceMes] + '/' + String(ano).slice(2),
      chuvaMm: diasChuvaDisponiveis === diasEsperados
        ? Math.round(somaChuva * 100) / 100 : null,
      areaHa: mediana(areaNoMes),
      cenas: areaNoMes.length,
      diasChuvaDisponiveis,
      diasEsperados
    });
    t = Date.UTC(ano, indiceMes + 1, 1);
  }
  return registros;
}
