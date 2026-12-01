/**
 * CUIDAÍ | Água — estimativa exploratória de evaporação POTENCIAL de água livre.
 *
 * Priestley–Taylor (1972): E = alpha * Delta/(Delta + gamma) * (Rn - G)/lambda.
 * alpha=1.26, G=0 e albedo água=0.08 são HIPÓTESES, não calibração de campo.
 * Rn: radiação curta Open-Meteo + parametrização de onda longa FAO-56,
 * originalmente desenvolvida para evapotranspiração de referência.
 *
 * Não é ET0, não é evaporação observada e não representa balanço hídrico.
 * A expressão é inadequada para alegações precisas sem calibrar advecção,
 * armazenamento térmico do reservatório e temperatura da superfície da água.
 */
import type { RespostaOpenMeteo } from './aguaMeteorologia';

export const METODO_EVAPORACAO = 'Priestley–Taylor (triagem, sem calibração)';
export const ALFA_PT_EXPLORATORIO = 1.26;
export const ALBEDO_AGUA_HIPOTESE = 0.08;
export const FLUXO_ARMAZENAMENTO_HIPOTESE = 0; // MJ m-2 dia-1

export type EstimativaEvaporacaoDia = {
  data: string;
  evaporacaoMmDia: number;
  temperaturaMediaC: number;
  umidadeMediaPct: number;
  radiacaoCurtaMJm2Dia: number;
  radiacaoLiquidaMJm2Dia: number;
  horasValidas: number;
  fonte: 'Open-Meteo (modelo meteorológico)';
  classificacao: 'ESTIMATIVA_POTENCIAL_EXPLORATORIA_NAO_CALIBRADA';
};

type AgrupamentoHorario = {
  horas: number;
  somaVaporKPa: number;
  somaTemperaturas: number;
  somaUmidades: number;
};

const GSC = 0.0820; // MJ m-2 min-1
const SIGMA = 4.903e-9; // MJ K-4 m-2 dia-1
const CALOR_LATENTE = 2.45; // MJ kg-1 = MJ mm-1 m-2

function saturacaoKPa(temperaturaC: number): number {
  return 0.6108 * Math.exp(17.27 * temperaturaC / (temperaturaC + 237.3));
}

function diaJuliano(dataISO: string): number {
  const dia = Date.parse(dataISO + 'T00:00:00Z');
  const ano = Number(dataISO.slice(0, 4));
  const inicio = Date.UTC(ano, 0, 1);
  return Math.floor((dia - inicio) / 86400000) + 1;
}

function extraterrestreMJ(latitude: number, data: string): number {
  const j = diaJuliano(data);
  const phi = latitude * Math.PI / 180;
  const dr = 1 + 0.033 * Math.cos(2 * Math.PI * j / 365);
  const delta = 0.409 * Math.sin(2 * Math.PI * j / 365 - 1.39);
  const cosOmega = -Math.tan(phi) * Math.tan(delta);
  const omega = Math.acos(Math.max(-1, Math.min(1, cosOmega)));
  return 24 * 60 / Math.PI * GSC * dr *
    (omega * Math.sin(phi) * Math.sin(delta) +
      Math.cos(phi) * Math.cos(delta) * Math.sin(omega));
}

function avaliarDia(
  data: string,
  tMax: number | null,
  tMin: number | null,
  radiacao: number | null,
  latitude: number,
  elevacao: number,
  grupo: AgrupamentoHorario | undefined
): EstimativaEvaporacaoDia | null {
  if (!grupo || grupo.horas < 22 ||
    tMax === null || tMin === null || radiacao === null ||
    !Number.isFinite(tMax) || !Number.isFinite(tMin) ||
    !Number.isFinite(radiacao) || radiacao <= 0 ||
    tMin > tMax || tMin < -35 || tMax > 65) return null;

  const mediaT = grupo.somaTemperaturas / grupo.horas;
  const mediaRH = grupo.somaUmidades / grupo.horas;
  const ea = grupo.somaVaporKPa / grupo.horas;
  const es = saturacaoKPa(mediaT);
  const delta = 4098 * es / ((mediaT + 237.3) ** 2);
  const pKPa = 101.3 * Math.pow((293 - 0.0065 * elevacao) / 293, 5.26);
  const gamma = 0.000665 * pKPa;

  const ra = extraterrestreMJ(latitude, data);
  const rso = (0.75 + 2e-5 * elevacao) * ra;
  if (!Number.isFinite(rso) || rso <= 0 || !Number.isFinite(ea) || ea <= 0) return null;

  // Razão limitada, como na parametrização FAO-56 de radiação de onda longa.
  const razaoSolar = Math.max(0.3, Math.min(1, radiacao / rso));
  const tMaxK = tMax + 273.16;
  const tMinK = tMin + 273.16;
  const rnl = SIGMA * (tMaxK ** 4 + tMinK ** 4) / 2 *
    (0.34 - 0.14 * Math.sqrt(ea)) * (1.35 * razaoSolar - 0.35);
  const rn = (1 - ALBEDO_AGUA_HIPOTESE) * radiacao - rnl;
  const energiaDisponivel = rn - FLUXO_ARMAZENAMENTO_HIPOTESE;
  // Energia disponível negativa não vira 'zero medido': não estimar.
  if (!Number.isFinite(energiaDisponivel) || energiaDisponivel <= 0) return null;

  const evaporacao = ALFA_PT_EXPLORATORIO *
    delta / (delta + gamma) * energiaDisponivel / CALOR_LATENTE;
  if (!Number.isFinite(evaporacao) || evaporacao < 0 || evaporacao > 25) return null;

  return {
    data,
    evaporacaoMmDia: evaporacao,
    temperaturaMediaC: mediaT,
    umidadeMediaPct: mediaRH,
    radiacaoCurtaMJm2Dia: radiacao,
    radiacaoLiquidaMJm2Dia: rn,
    horasValidas: grupo.horas,
    fonte: 'Open-Meteo (modelo meteorológico)',
    classificacao: 'ESTIMATIVA_POTENCIAL_EXPLORATORIA_NAO_CALIBRADA'
  };
}

export function calcularEstimativasOpenMeteo(
  dados: RespostaOpenMeteo | null,
  latitude: number,
  agora: Date = new Date()
): EstimativaEvaporacaoDia[] {
  const hourly = dados?.hourly;
  const daily = dados?.daily;
  const elevacao = dados?.elevation;
  if (!hourly?.time || !daily?.time || !daily.shortwave_radiation_sum ||
    !daily.temperature_2m_max || !daily.temperature_2m_min ||
    !Number.isFinite(elevacao) || elevacao === undefined ||
    elevacao < -500 || elevacao > 6000 || !Number.isFinite(latitude)) return [];

  const porData = new Map<string, AgrupamentoHorario>();
  for (let i = 0; i < hourly.time.length; i++) {
    const hora = hourly.time[i];
    const t = hourly.temperature_2m[i];
    const rh = hourly.relative_humidity_2m[i];
    if (typeof hora !== 'string' || typeof t !== 'number' ||
      typeof rh !== 'number' || !Number.isFinite(t) ||
      !Number.isFinite(rh) || rh < 0 || rh > 100 || t < -35 || t > 65) continue;

    const data = hora.slice(0, 10);
    const grupo = porData.get(data) || {
      horas: 0, somaVaporKPa: 0, somaTemperaturas: 0, somaUmidades: 0
    };
    grupo.horas++;
    grupo.somaVaporKPa += saturacaoKPa(t) * rh / 100;
    grupo.somaTemperaturas += t;
    grupo.somaUmidades += rh;
    porData.set(data, grupo);
  }

  // Só dias encerrados no fuso local fornecido à API; jamais usar
  // uma previsão de amanhã como se já fosse uma medição.
  const hoje = agora.toLocaleDateString('sv-SE', { timeZone: 'America/Fortaleza' });

  return daily.time.map((data, i) => {
    if (data >= hoje) return null;
    const max = daily.temperature_2m_max[i];
    const min = daily.temperature_2m_min[i];
    const solar = daily.shortwave_radiation_sum?.[i];
    return avaliarDia(data, max, min, solar ?? null,
      latitude, elevacao, porData.get(data));
  }).filter((item): item is EstimativaEvaporacaoDia => item !== null)
    .slice(-7);
}
