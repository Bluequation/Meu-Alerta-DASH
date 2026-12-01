import { RESERVATORIO_PILOTO } from './aguaDados';

export type RespostaOpenMeteo = {
  elevation?: number; // altitude modelada (m); usada na estimativa de radiação líquida
  current?: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    precipitation: number;
    wind_speed_10m: number;
    wind_direction_10m: number;
    pressure_msl: number;
  };
  hourly?: {
    time: string[];
    temperature_2m: Array<number | null>;
    relative_humidity_2m: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
    precipitation?: Array<number | null>;
    shortwave_radiation?: Array<number | null>;
  };
  daily?: {
    time: string[];
    precipitation_sum?: Array<number | null>;
    temperature_2m_max: Array<number | null>;
    temperature_2m_min: Array<number | null>;
    shortwave_radiation_sum?: Array<number | null>; // MJ/m²/dia
  };
  timezone?: string;
  utc_offset_seconds?: number;
  timezone_abbreviation?: string;
};


/**
 * A Open-Meteo pode retornar erros transitórios 502/503/504.
 * Repetir duas vezes com intervalo curto sem mascarar HTTP 400 e
 * respeitando AbortSignal para não multiplicar consultas após fechar a aba.
 */
async function aguardar(ms: number, sinal?: AbortSignal): Promise<void> {
  if (sinal?.aborted) throw new DOMException('Requisição cancelada.', 'AbortError');
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      sinal?.removeEventListener('abort', cancelar);
      resolve();
    }, ms);
    function cancelar() {
      clearTimeout(timer);
      sinal?.removeEventListener('abort', cancelar);
      reject(new DOMException('Requisição cancelada.', 'AbortError'));
    }
    sinal?.addEventListener('abort', cancelar, { once: true });
  });
}

async function requisitarComTentativas(
  endereco: string,
  sinal?: AbortSignal
): Promise<Response> {
  const atrasos = [500, 1500];
  for (let i = 0; i <= atrasos.length; i++) {
    try {
      const resposta = await fetch(endereco, { signal: sinal, cache: 'no-store' });
      if (resposta.ok || ![429, 500, 502, 503, 504].includes(resposta.status) ||
        i === atrasos.length) return resposta;
    } catch (erro) {
      if (sinal?.aborted || i === atrasos.length) throw erro;
    }
    await aguardar(atrasos[i], sinal);
  }
  throw new Error('Falha inesperada na consulta meteorológica.');
}

/**
 * Fonte alternativa quando o endpoint forecast fica indisponível.
 * São dados HISTÓRICOS modelados (reanálise), jamais leituras de uma
 * estação instalada no reservatório. O histórico pode apresentar atraso.
 * Pede datas explícitas para não confundir arquivo histórico com previsão.
 */
export async function consultarEvaporacaoHistorica(
  sinal?: AbortSignal
): Promise<RespostaOpenMeteo> {
  const hoje = new Date().toLocaleDateString('sv-SE', {
    timeZone: 'America/Fortaleza'
  });
  const referencia = new Date(hoje + 'T12:00:00Z');
  const dataAtras = (dias: number) =>
    new Date(referencia.getTime() - dias * 86400000).toISOString().slice(0, 10);

  const parametros = new URLSearchParams({
    latitude: String(RESERVATORIO_PILOTO.latitude),
    longitude: String(RESERVATORIO_PILOTO.longitude),
    hourly: 'temperature_2m,relative_humidity_2m',
    daily: 'temperature_2m_max,temperature_2m_min,shortwave_radiation_sum',
    start_date: dataAtras(18),
    end_date: dataAtras(3),
    timezone: 'America/Fortaleza',
    temperature_unit: 'celsius'
  });

  const resposta = await requisitarComTentativas(
    'https://archive-api.open-meteo.com/v1/archive?' + parametros.toString(),
    sinal
  );

  if (!resposta.ok) {
    throw new Error('Arquivo histórico indisponível (HTTP ' + resposta.status + ').');
  }

  const dados = await resposta.json() as RespostaOpenMeteo;
  if (!dados.hourly?.time?.length || !dados.daily?.time?.length) {
    throw new Error('Arquivo histórico retornou dados incompletos.');
  }
  return dados;
}

export async function consultarMeteorologiaReservatorio(
  sinal?: AbortSignal
): Promise<RespostaOpenMeteo> {
  const parametros = new URLSearchParams({
    latitude: String(RESERVATORIO_PILOTO.latitude),
    longitude: String(RESERVATORIO_PILOTO.longitude),
    current: [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'precipitation',
      'wind_speed_10m',
      'wind_direction_10m',
      'pressure_msl'
    ].join(','),
    hourly: [
      'temperature_2m',
      'relative_humidity_2m',
      'wind_speed_10m',
      'precipitation',
      'shortwave_radiation'
    ].join(','),
    daily: [
      'precipitation_sum',
      'temperature_2m_max',
      'temperature_2m_min',
      'shortwave_radiation_sum'
    ].join(','),
    past_days: '7',
    forecast_days: '2',
    timezone: 'America/Fortaleza',
    temperature_unit: 'celsius',
    wind_speed_unit: 'ms',
    precipitation_unit: 'mm'
  });

  const resposta = await requisitarComTentativas(
    'https://api.open-meteo.com/v1/forecast?' + parametros.toString(),
    sinal
  );

  if (!resposta.ok) {
    throw new Error('Não foi possível consultar a meteorologia (HTTP ' + resposta.status + ').');
  }

  const dados = await resposta.json() as RespostaOpenMeteo;

  if (!dados.current || !dados.hourly) {
    throw new Error('A resposta meteorológica não trouxe as variáveis esperadas.');
  }

  return dados;
}
