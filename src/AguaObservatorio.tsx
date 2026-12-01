import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Popup
} from 'react-leaflet';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  FiActivity,
  FiBarChart2,
  FiBox,
  FiMap,
  FiAlertCircle,
  FiCalendar,
  FiCheckCircle,
  FiCloud,
  FiDatabase,
  FiDownload,
  FiDroplet,
  FiExternalLink,
  FiFileText,
  FiInfo,
  FiImage,
  FiLayers,
  FiMapPin,
  FiRadio,
  FiRefreshCw,
  FiGlobe,
  FiSun,
  FiUpload
} from 'react-icons/fi';
import {
  importarSerieSuperficie,
  RESERVATORIO_PILOTO,
  type CenaSuperficie
} from './aguaDados';
import {
  consultarMeteorologiaReservatorio,
  consultarEvaporacaoHistorica,
  type RespostaOpenMeteo
} from './aguaMeteorologia';
import { LEITURA_OFICIAL_SAO_JOSE_III } from './aguaOficial';
import AguaChuvaSuperficie from './AguaChuvaSuperficie';
import AguaRelatorioTecnico from './AguaRelatorioTecnico';
import { calcularEstimativasOpenMeteo, METODO_EVAPORACAO } from './aguaEvaporacao';
import 'leaflet/dist/leaflet.css';
import './agua.css';

type AbaAgua =
  | 'visao'
  | 'reservatorio'
  | 'satelite'
  | 'evaporacao'
  | 'meteorologia'
  | 'relatorios';

type AgrupamentoSerie = 'diario' | 'mensal' | 'anual';
type FiltroSatelite = 'Sentinel-2' | 'Landsat' | 'MapBiomas Água';
type ModoEvaporacao = 'simulacao' | 'tanque';

const ABAS: { id: AbaAgua; nome: string; icone: ReactNode }[] = [
  { id: 'visao', nome: 'Visão geral', icone: <FiActivity /> },
  { id: 'reservatorio', nome: 'Reservatório', icone: <FiDroplet /> },
  { id: 'satelite', nome: 'Satélite', icone: <FiGlobe /> },
  { id: 'evaporacao', nome: 'Evaporação', icone: <FiSun /> },
  { id: 'meteorologia', nome: 'Meteorologia', icone: <FiCloud /> },
  { id: 'relatorios', nome: 'Relatórios', icone: <FiFileText /> }
];

// O painel lê automaticamente uma série oficial processada, quando publicada.
 // Importações locais são preservadas no navegador para não refazer o trabalho.
const CHAVE_SERIE_LOCAL = 'cuidai:agua:sao-jose-iii:serie:v1';
const CSV_MAPBIOMAS_PUBLICADO = 'data/cuidai-agua-sao-jose-iii-mapbiomas.csv';

function combinarSeries(atual: CenaSuperficie[], entrada: CenaSuperficie[]): CenaSuperficie[] {
  const porChave = new Map<string, CenaSuperficie>();
  for (const cena of [...atual, ...entrada]) {
    const chave = [cena.satelite, cena.data, cena.cenaId || cena.id].join('|');
    porChave.set(chave, cena);
  }
  return [...porChave.values()].sort((a, b) => a.data.localeCompare(b.data));
}

function formatarNumero(valor: number | null | undefined, casas = 1): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return valor.toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas
  });
}

function formatarData(data: string): string {
  const partes = data.slice(0, 10).split('-');
  if (partes.length !== 3) return data;
  return partes[2] + '/' + partes[1] + '/' + partes[0];
}

function rotuloCena(cena: CenaSuperficie): string {
  return cena.satelite === 'MapBiomas Água'
    ? 'Ano ' + cena.data.slice(0, 4)
    : formatarData(cena.data);
}

function exportarCSV(cenas: CenaSuperficie[]): void {
  const cabecalho = [
    'data',
    'area_ha',
    'satellite',
    'cloud_pct',
    'valid_coverage_pct',
    'ndwi_threshold',
    'scale_m',
    'scene_id',
    'preview_url'
  ];
  const linhas = cenas.map(cena => [
    cena.data,
    String(cena.areaHa).replace('.', ','),
    cena.satelite,
    cena.nuvensPct === null ? '' : String(cena.nuvensPct).replace('.', ','),
    cena.coberturaValidaPct === null ? '' : String(cena.coberturaValidaPct).replace('.', ','),
    cena.limiarNdwi === null ? '' : String(cena.limiarNdwi).replace('.', ','),
    cena.resolucaoM === null ? '' : String(cena.resolucaoM),
    cena.cenaId || '',
    cena.previewUrl || ''
  ]);

  const escapar = (valor: string) =>
    '"' + valor.replace(/"/g, '""') + '"';

  const conteudo = '\uFEFF' + [cabecalho, ...linhas]
    .map(linha => linha.map(escapar).join(';'))
    .join('\r\n');

  const arquivo = new Blob([conteudo], {
    type: 'text/csv;charset=utf-8;'
  });
  const url = URL.createObjectURL(arquivo);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'cuidai-agua-sao-jose-iii-serie-superficial.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function caminhoPublico(arquivo: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const prefixo = base.endsWith('/') ? base : base + '/';
  return prefixo + arquivo.replace(/^\/+/, '');
}

function obterUrlPrevia(
  cena: CenaSuperficie,
  imagens: Record<string, string>
): string | null {
  const ano = cena.data.slice(0, 4);
  const chaves = [
    cena.cenaId,
    cena.id,
    ...(cena.satelite === 'MapBiomas Água' ? ['classification_' + ano] : [])
  ].filter((valor): valor is string => Boolean(valor));

  for (const chave of chaves) {
    if (!/^[a-zA-Z0-9_.-]+$/.test(chave)) continue;
    if (imagens[chave]) return imagens[chave];

    // Fallback determinístico: os 137 arquivos usam o próprio scene_id
    // (ou classification_ANO) como nome do WebP. Assim o comparador não
    // depende exclusivamente do carregamento do manifesto JSON.
    return caminhoPublico('data/agua/previas/' + chave + '.webp');
  }

  return null;
}

function linkConsultaCena(cena: CenaSuperficie): string {
  if (cena.satelite === 'MapBiomas Água') {
    return 'https://plataforma.brasil.mapbiomas.org/agua';
  }
  if (cena.satelite === 'Landsat') {
    // O catálogo USGS permite localizar a cena pelo ID mostrado na prévia.
    return 'https://earthexplorer.usgs.gov/';
  }

  // Abre o Copernicus Browser na data e localização do reservatório.
  // A cena selecionada no catálogo deve ser conferida pelo identificador.
  const params = new URLSearchParams({
    lat: String(RESERVATORIO_PILOTO.latitude),
    lng: String(RESERVATORIO_PILOTO.longitude),
    zoom: '13',
    datasetId: 'S2_L2A_CDAS',
    fromTime: cena.data + 'T00:00:00.000Z',
    toTime: cena.data + 'T23:59:59.999Z',
    dateMode: 'SINGLE'
  });
  return 'https://browser.dataspace.copernicus.eu/?' + params.toString();
}

// Auditoria exploratória de 01/12/2026: resultados espectrais Landsat
// discrepantes com Sentinel-2 próximo. Números mantidos para rastreabilidade.
const LANDSAT_EM_REVISAO = new Set([
  'LC09_218063_20231117',
  'LC09_218063_20240815',
  'LC08_218063_20240924',
  'LC08_218063_20251130'
]);

function cenaEmRevisao(cena: CenaSuperficie | null): boolean {
  return Boolean(cena && cena.satelite === 'Landsat' &&
    cena.cenaId && LANDSAT_EM_REVISAO.has(cena.cenaId));
}

function PreviaCena({
  cena,
  titulo,
  imagem
}: {
  cena: CenaSuperficie | null;
  titulo: string;
  imagem: string | null;
}) {
  const [falhouImagem, setFalhouImagem] = useState(false);

  const mostrarImagem = Boolean(imagem) && !falhouImagem;
  const isMapBiomas = cena?.satelite === 'MapBiomas Água';
  const descricao = isMapBiomas
    ? 'Classificação anual de água · resolução espacial de 30 m'
    : 'Imagem RGB da aquisição · não é o resultado NDWI';

  return (
    <section className="agua-previa-cena">
      <div className="agua-previa-cena__topo">
        <span><strong>{titulo}</strong> · {cena ? rotuloCena(cena) : '—'}</span>
        <strong>{cena ? formatarNumero(cena.areaHa, 2) + ' ha' : '—'}</strong>
      </div>
      {mostrarImagem ? (
        <figure className="agua-previa-figura">
          <img
            className={isMapBiomas ? 'agua-previa-cena__imagem--mapbiomas' : undefined}
            src={imagem!}
            alt={isMapBiomas
              ? 'Mapa anual MapBiomas Água, com pixels classificados como água dentro da área analisada'
              : 'Imagem de referência da fonte ' + cena?.satelite + ', ' + (cena ? rotuloCena(cena) : titulo)}
            loading="lazy"
            onError={() => setFalhouImagem(true)}
          />
          <figcaption>{isMapBiomas ? descricao : descricao + ' · verificar nuvens e margens'}</figcaption>
        </figure>
      ) : (
        <div className="agua-previa-sem-imagem agua-previa-pendente">
          <FiImage />
          <strong>{falhouImagem
            ? 'Não foi possível carregar a imagem desta data'
            : 'Prévia não vinculada à imagem desta data'}</strong>
          <span>{falhouImagem
            ? 'O painel tentou abrir o arquivo WebP correspondente. Confira o endereço e a disponibilidade do arquivo no servidor local.'
            : 'O registro existe; o painel está procurando o WebP pelo identificador exato da cena ou pelo ano da classificação.'}</span>
        </div>
      )}
      {mostrarImagem && isMapBiomas && (
        <div className="agua-previa-legenda" aria-label="Legenda do mapa anual">
          <span><i className="agua-previa-legenda__amostra agua-previa-legenda__amostra--agua" aria-hidden="true" />Água classificada</span>
          <span><i className="agua-previa-legenda__amostra agua-previa-legenda__amostra--fora" aria-hidden="true" />Fora da classe água</span>
          <span><i className="agua-previa-legenda__linha" aria-hidden="true" />Limite da área analisada</span>
        </div>
      )}
      {cenaEmRevisao(cena) && (
        <div className="agua-previa-auditoria">
          <FiAlertCircle />
          <span>Área NDWI em revisão científica: o diagnóstico encontrou divergências
            entre índices espectrais e indicadores de qualidade. A prévia RGB não
            valida a área calculada.
            {cena?.cenaId === 'LC09_218063_20231117' && (
              <> Nesta cena, 80,12% dos pixels de referência tiveram aerossol alto
              e 88,58% foram sinalizados como água pelo QA_PIXEL.</>
            )}
            {cena?.cenaId === 'LC08_218063_20251130' && (
              <> Nesta cena, 98,62% dos pixels de referência tiveram aerossol alto
              e 84,98% foram sinalizados como água pelo QA_PIXEL.</>
            )}
            {' '}Esses indicadores são automatizados e não constituem validação de campo.</span>
        </div>
      )}
      {cena && (
        <details className="agua-previa-detalhes">
          <summary>Dados da referência</summary>
          <div className="agua-previa-metadados">
          <div><span>Fonte / resolução</span><strong>{cena.satelite} · {cena.resolucaoM ? cena.resolucaoM + ' m' : 'resolução n/i'}</strong></div>
          {cena.satelite !== 'MapBiomas Água' && (
            <>
              <div><span>Cobertura válida (AOI)</span><strong>{cena.coberturaValidaPct === null ? 'n/i' : formatarNumero(cena.coberturaValidaPct, 1) + '%'}</strong></div>
              <div><span>Nuvens (cena)</span><strong>{cena.nuvensPct === null ? 'n/i' : formatarNumero(cena.nuvensPct, 1) + '%'}</strong></div>
            </>
          )}
          <div className="agua-previa-metadados__id"><span>Identificador</span><code>{cena.cenaId || 'não informado'}</code></div>
          </div>
        </details>
      )}
      {cena && (
        <a
          className="agua-previa-consulta"
          href={linkConsultaCena(cena)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {cena.satelite === 'MapBiomas Água'
            ? 'Consultar MapBiomas'
            : cena.satelite === 'Sentinel-2'
              ? 'Pesquisar a data no Copernicus Browser'
              : 'Pesquisar identificador no USGS EarthExplorer'}
          <FiExternalLink />
        </a>
      )}
      {isMapBiomas && (
        <small className="agua-previa-nota">
          Classificação anual, não fotografia de 31/12. Cada pixel representa 30 × 30 m.
          Na Caatinga, a classe anual considera água detectada em pelo menos seis meses;
          ausência de azul não comprova que a área ficou seca.
        </small>
      )}
    </section>
  );
}

function Indicador({
  titulo,
  valor,
  unidade,
  nota,
  icone,
  tom = 'azul'
}: {
  titulo: string;
  valor: string;
  unidade?: string;
  nota: string;
  icone?: ReactNode;
  tom?: 'azul' | 'neutro' | 'laranja';
}) {
  return (
    <article className="agua-indicador">
      <span className="agua-indicador__titulo">{icone}{titulo}</span>
      <div className={'agua-indicador__valor agua-indicador__valor--' + tom}>
        {valor}
        {unidade && <small>{unidade}</small>}
      </div>
      <span className="agua-indicador__nota">{nota}</span>
    </article>
  );
}

function TituloSecao({
  titulo,
  descricao,
  acao
}: {
  titulo: string;
  descricao: string;
  acao?: ReactNode;
}) {
  return (
    <div className="agua-secao-titulo">
      <div>
        <h2>{titulo}</h2>
        <p>{descricao}</p>
      </div>
      {acao}
    </div>
  );
}

function recuperarSerieLocal(): CenaSuperficie[] {
  try {
    const salvo = window.localStorage.getItem(CHAVE_SERIE_LOCAL);
    return salvo ? importarSerieSuperficie(salvo) : [];
  } catch {
    return [];
  }
}

export default function AguaObservatorio() {
  const [mostrarPreviaPdf, setMostrarPreviaPdf] = useState(false);
  const [aba, setAba] = useState<AbaAgua>('visao');
  const [meteorologia, setMeteorologia] = useState<RespostaOpenMeteo | null>(null);
  const [meteorologiaHistorica, setMeteorologiaHistorica] = useState<RespostaOpenMeteo | null>(null);
  const [erroHistoricoEvaporacao, setErroHistoricoEvaporacao] = useState<string | null>(null);
  const [carregandoMeteo, setCarregandoMeteo] = useState(true);
  const [erroMeteo, setErroMeteo] = useState<string | null>(null);
  const [atualizacaoMeteo, setAtualizacaoMeteo] = useState<string | null>(null);
  const [solicitarAtualizacao, setSolicitarAtualizacao] = useState(0);

  const [serieLocal] = useState(recuperarSerieLocal);
  const [cenas, setCenas] = useState(serieLocal);
  const [seriePublicada, setSeriePublicada] = useState(false);
  const [imagensPublicadas, setImagensPublicadas] = useState<Record<string, string>>({});
  const [statusPreviews, setStatusPreviews] = useState('Carregando índice de imagens…');
  const [mensagemImportacao, setMensagemImportacao] = useState<string | null>(
    serieLocal.length ? 'Série anterior recuperada deste navegador.' : null
  );
  const [cenaAId, setCenaAId] = useState('');
  const [cenaBId, setCenaBId] = useState('');
  const [agrupamento, setAgrupamento] = useState<AgrupamentoSerie>(!serieLocal.length || serieLocal[0].satelite === 'MapBiomas Água' ? 'anual' : 'mensal');
  const [filtroSatelite, setFiltroSatelite] = useState<FiltroSatelite>(serieLocal[0]?.satelite ?? 'MapBiomas Água');

  const [areaHa, setAreaHa] = useState('');
  const [evaporacaoMm, setEvaporacaoMm] = useState('');
  const [dias, setDias] = useState('1');
  const [modoEvaporacao, setModoEvaporacao] = useState<ModoEvaporacao>('simulacao');
  const [laminaTanqueMm, setLaminaTanqueMm] = useState('');
  const [coeficienteTanque, setCoeficienteTanque] = useState('');
  const [fonteTanque, setFonteTanque] = useState('');
  const [fonteCoeficienteTanque, setFonteCoeficienteTanque] = useState('');
  const [cenaAreaId, setCenaAreaId] = useState('');
  const [cenaAreaAutomaticaId, setCenaAreaAutomaticaId] = useState('');
  const [origemArea, setOrigemArea] = useState('');
  const [origemLamina, setOrigemLamina] = useState('');

  useEffect(() => {
    let ativo = true;

    const base = import.meta.env.BASE_URL;

    // Somente usa imagens realmente publicadas; sem fundos ou datas fictícios.
    void fetch(base + 'data/cuidai-agua-sao-jose-iii-previas.json', {
      cache: 'no-store'
    }).then(async resposta => {
      if (!resposta.ok) {
        setStatusPreviews('Índice de imagens indisponível (HTTP ' + resposta.status + '); usando nomes dos arquivos como alternativa.');
        return null;
      }
      return resposta.json() as Promise<unknown>;
    }).then(resposta => {
      if (!ativo) return;
      if (!resposta || typeof resposta !== 'object' || !('previews' in resposta)) {
        setStatusPreviews('Índice de imagens inválido; usando nomes dos arquivos como alternativa.');
        return;
      }
      const mapa = (resposta as { previews?: unknown }).previews;
      if (!mapa || typeof mapa !== 'object' || Array.isArray(mapa)) return;
      const validas: Record<string, string> = {};
      for (const [id, arquivo] of Object.entries(mapa)) {
        if (typeof arquivo === 'string' && /^data\/agua\/previas\/[a-zA-Z0-9_.-]+\.webp$/.test(arquivo)) {
          validas[id] = base + arquivo;
        }
      }
      setImagensPublicadas(validas);
      setStatusPreviews(Object.keys(validas).length + ' imagens registradas no índice.');
    }).catch(() => {
      if (ativo) setStatusPreviews('Não foi possível ler o índice; usando nomes dos arquivos como alternativa.');
    });

    const url = base + CSV_MAPBIOMAS_PUBLICADO;
    void fetch(url, { cache: 'no-store' }).then(async resposta => {
      if (!resposta.ok) return null;
      const conteudo = await resposta.text();
      return importarSerieSuperficie(conteudo);
    }).then(importadas => {
      if (!ativo || !importadas?.length) return;
      setCenas(anteriores => combinarSeries(anteriores, importadas));
      setSeriePublicada(true);
      setCenaAId(anterior => anterior || importadas[0].id);
      setCenaBId(anterior => anterior || importadas[importadas.length - 1].id);
    }).catch(() => {
      // Se não houver série anual publicada, não gerar dados fictícios.
    });

    // A rotina 05 do Earth Engine produz um CSV com as duas fontes por cena.
    // Quando publicado, Sentinel-2 e Landsat são carregados sem upload manual.
    void fetch(base + 'data/cuidai-agua-sao-jose-iii-cenas-2023-2026.csv', {
      cache: 'no-store'
    }).then(async resposta => {
      if (!resposta.ok) return null;
      return importarSerieSuperficie(await resposta.text());
    }).then(importadas => {
      if (!ativo || !importadas?.length) return;
      setCenas(anteriores => combinarSeries(anteriores, importadas));
    }).catch(() => {
      // CSV por cena ainda não publicado: seletores explicam a ausência dos dados.
    });

    return () => { ativo = false; };
  }, []);

  useEffect(() => {
    const controlador = new AbortController();
    let ativo = true;

    async function carregar() {
      setErroMeteo(null);
      setErroHistoricoEvaporacao(null);
      setMeteorologia(null);
      setMeteorologiaHistorica(null);
      try {
        const dados = await consultarMeteorologiaReservatorio(controlador.signal);
        if (!ativo) return;
        setMeteorologia(dados);
        setAtualizacaoMeteo(new Date().toISOString());
      } catch (erro) {
        if (!ativo || controlador.signal.aborted) return;
        setErroMeteo(
          erro instanceof Error
            ? erro.message
            : 'Não foi possível carregar os dados meteorológicos.'
        );
        // A consulta histórica é independente do forecast. Quando o serviço
        // principal retorna 503, ainda podemos apresentar reanálise
        // meteorológica devidamente datada, mas NÃO dados medidos no açude.
        try {
          const arquivo = await consultarEvaporacaoHistorica(controlador.signal);
          if (!ativo || controlador.signal.aborted) return;
          setMeteorologiaHistorica(arquivo);
        } catch (erroArquivo) {
          if (!ativo || controlador.signal.aborted) return;
          setErroHistoricoEvaporacao(
            erroArquivo instanceof Error
              ? erroArquivo.message
              : 'Não foi possível consultar o arquivo histórico.'
          );
        }
      } finally {
        if (ativo) setCarregandoMeteo(false);
      }
    }

    void carregar();
    return () => {
      ativo = false;
      controlador.abort();
    };
  }, [solicitarAtualizacao]);

  const serieMeteorologica = useMemo(() => {
    const horarios = meteorologia?.hourly?.time || [];
    const temperaturas = meteorologia?.hourly?.temperature_2m || [];
    const chuvas = meteorologia?.hourly?.precipitation || [];
    const agora = Date.parse(atualizacaoMeteo ?? '');
    const deslocamentoMs = (meteorologia?.utc_offset_seconds ?? -10800) * 1000;

    return horarios
      .map((horario, indice) => ({
        horario,
        temperatura: temperaturas[indice],
        chuva: chuvas[indice]
      }))
      .filter(item => {
        const instante = Date.parse(item.horario + 'Z') - deslocamentoMs;
        return Number.isFinite(instante) &&
          instante >= agora - 24 * 60 * 60 * 1000 &&
          instante <= agora;
      })
      .map(item => ({
        horario: item.horario.slice(11, 16),
        temperatura: item.temperatura,
        chuva: item.chuva
      }));
  }, [meteorologia, atualizacaoMeteo]);

  const fonteHistoricaEvaporacao = !meteorologia && Boolean(meteorologiaHistorica);
  const estimativasAutomaticas = useMemo(
    () => calcularEstimativasOpenMeteo(
      meteorologia || meteorologiaHistorica, RESERVATORIO_PILOTO.latitude
    ),
    [meteorologia, meteorologiaHistorica]
  );
  const ultimaEstimativaAutomatica = estimativasAutomaticas[estimativasAutomaticas.length - 1];
  const somaLaminasAutomaticas = estimativasAutomaticas.reduce(
    (soma, dia) => soma + dia.evaporacaoMmDia, 0
  );
  const mediaLaminasAutomaticas = estimativasAutomaticas.length
    ? somaLaminasAutomaticas / estimativasAutomaticas.length : null;
  const areaAutomaticaSelecionada = cenas.find(
    cena => cena.id === cenaAreaAutomaticaId && cena.satelite === 'Sentinel-2'
  );
  const diferencaDiasAreaEvaporacao = ultimaEstimativaAutomatica && areaAutomaticaSelecionada
    ? Math.round((Date.parse(ultimaEstimativaAutomatica.data + 'T12:00:00Z') -
      Date.parse(areaAutomaticaSelecionada.data + 'T12:00:00Z')) / 86400000)
    : null;
  // A janela de 7 dias é apenas um aviso de compatibilidade temporal,
  // NÃO um critério científico de validação da área Sentinel-2.
  const areaForaDaJanela = diferencaDiasAreaEvaporacao !== null &&
    Math.abs(diferencaDiasAreaEvaporacao) > 7;
  const volumeAutomáticoM3Dia = ultimaEstimativaAutomatica && areaAutomaticaSelecionada
    ? ultimaEstimativaAutomatica.evaporacaoMmDia * areaAutomaticaSelecionada.areaHa * 10
    : null;

  const cenasFiltradas = useMemo(
    () => cenas.filter(cena => cena.satelite === filtroSatelite),
    [cenas, filtroSatelite]
  );

  const serieSuperficial = useMemo(() => {
    const grupos = new Map<string, number[]>();

    cenasFiltradas.forEach(cena => {
      const chave = agrupamento === 'diario'
        ? cena.data
        : agrupamento === 'mensal'
          ? cena.data.slice(0, 7)
          : cena.data.slice(0, 4);

      const valores = grupos.get(chave) || [];
      valores.push(cena.areaHa);
      grupos.set(chave, valores);
    });

    return Array.from(grupos.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([periodo, valores]) => {
        const ordenados = [...valores].sort((a, b) => a - b);
        const meio = Math.floor(ordenados.length / 2);
        const mediana = ordenados.length % 2
          ? ordenados[meio]
          : (ordenados[meio - 1] + ordenados[meio]) / 2;

        return {
          periodo,
          instante: Date.parse(
            (agrupamento === 'diario' ? periodo
              : agrupamento === 'mensal' ? periodo + '-15'
              : periodo + '-07-01') + 'T00:00:00Z'
          ),
          areaHa: mediana,
          cenas: valores.length
        };
      });
  }, [cenasFiltradas, agrupamento]);

  const destaquesAnuais = useMemo(() => {
    if (filtroSatelite !== 'MapBiomas Água' || !serieSuperficial.length) return null;
    const ordenados = [...serieSuperficial].sort((a, b) => a.areaHa - b.areaHa);
    return {
      menor: ordenados[0],
      maior: ordenados[ordenados.length - 1],
      recente: serieSuperficial[serieSuperficial.length - 1]
    };
  }, [serieSuperficial, filtroSatelite]);

  const cenaMaisRecente = cenas.reduce<CenaSuperficie | null>((maisRecente, cena) =>
    cena.satelite === 'Sentinel-2' && (!maisRecente || cena.data > maisRecente.data)
      ? cena : maisRecente, null);
  const historicoAnual = useMemo(() => cenas
    .filter(cena => cena.satelite === 'MapBiomas Água')
    .map(cena => ({ ano: Number(cena.data.slice(0, 4)), areaHa: cena.areaHa }))
    .sort((a, b) => a.ano - b.ano), [cenas]);
  const cenaFonteRecente = cenasFiltradas.reduce<CenaSuperficie | null>((maisRecente, cena) =>
    !maisRecente || cena.data > maisRecente.data ? cena : maisRecente, null);
  const cenasSatelite = cenas.length - historicoAnual.length;
  const statusModelo = carregandoMeteo ? 'Consultando' : meteorologia
    ? 'Estimativa modelada' : meteorologiaHistorica ? 'Reanálise disponível' : 'Indisponível';

  // O comparador sempre usa a fonte selecionada no gráfico.
  const cenaA = cenasFiltradas.find(cena => cena.id === cenaAId) || cenasFiltradas[0] || null;
  const cenaB = cenasFiltradas.find(cena => cena.id === cenaBId) || cenasFiltradas[cenasFiltradas.length - 1] || null;

  // Triagem de qualidade, não sentença de que uma cena esteja errada.
  // Checamos Landsat contra a mediana das cenas Sentinel-2 mais próximas
  // (até 3 dias); diferenças grandes precisam de inspeção visual.
  const alertasInterSensores = useMemo(() => {
    const landsat = cenas.filter(cena => cena.satelite === 'Landsat');
    const sentinel = cenas.filter(cena => cena.satelite === 'Sentinel-2');
    return landsat.flatMap(cenaL => {
      const diaL = Date.parse(cenaL.data + 'T00:00:00Z');
      const proximas = sentinel.map(cenaS => ({
        cena: cenaS,
        dias: Math.abs(Date.parse(cenaS.data + 'T00:00:00Z') - diaL) / 86400000
      })).filter(item => item.dias <= 3);
      if (!proximas.length) return [];

      const menorIntervalo = Math.min(...proximas.map(item => item.dias));
      const valoresProximos = proximas.filter(item => item.dias === menorIntervalo)
        .map(item => item.cena.areaHa).sort((a, b) => a - b);
      const metade = Math.floor(valoresProximos.length / 2);
      const areaS2 = valoresProximos.length % 2
        ? valoresProximos[metade]
        : (valoresProximos[metade - 1] + valoresProximos[metade]) / 2;
      const maior = Math.max(cenaL.areaHa, areaS2);
      const menor = Math.min(cenaL.areaHa, areaS2);

      if (maior - menor <= 50 || menor / maior >= 0.6) return [];

      const referencia = proximas.find(item => item.dias === menorIntervalo)!.cena;
      return [{
        landsatData: cenaL.data,
        landsatHa: cenaL.areaHa,
        sentinelData: referencia.data,
        sentinelHa: areaS2,
        dias: menorIntervalo
      }];
    }).sort((a, b) => a.landsatData.localeCompare(b.landsatData));
  }, [cenas]);
  const comparacaoEmRevisao = cenaEmRevisao(cenaA) || cenaEmRevisao(cenaB);
  const diferencaArea = cenaA && cenaB
    ? cenaB.areaHa - cenaA.areaHa
    : null;
  const variacaoPercentual = cenaA && cenaB && cenaA.areaHa > 0
    ? (diferencaArea! / cenaA.areaHa) * 100
    : null;

  const areaNumerica = Number(areaHa.replace(',', '.'));
  const laminaInformada = Number(evaporacaoMm.replace(',', '.'));
  const tanqueNumerico = Number(laminaTanqueMm.replace(',', '.'));
  const coeficienteNumerico = Number(coeficienteTanque.replace(',', '.'));
  const diasNumerico = Number(dias.replace(',', '.'));

  const laminaCalculadaMm = modoEvaporacao === 'tanque'
    ? laminaTanqueMm.trim() !== '' && coeficienteTanque.trim() !== '' &&
      Number.isFinite(tanqueNumerico) && tanqueNumerico >= 0 &&
      Number.isFinite(coeficienteNumerico) && coeficienteNumerico > 0
      ? tanqueNumerico * coeficienteNumerico : null
    : evaporacaoMm.trim() !== '' && Number.isFinite(laminaInformada) &&
      laminaInformada >= 0
      ? laminaInformada : null;

  const periodoValido = Number.isInteger(diasNumerico) && diasNumerico >= 1;
  const perdaDiariaM3 = areaHa.trim() !== '' && Number.isFinite(areaNumerica) &&
    areaNumerica > 0 && laminaCalculadaMm !== null
    ? areaNumerica * laminaCalculadaMm * 10 : null;
  const perdaPeriodoM3 = perdaDiariaM3 !== null && periodoValido
    ? perdaDiariaM3 * diasNumerico : null;

  const cenasAreaSentinel = cenas
    .filter(cena => cena.satelite === 'Sentinel-2' &&
      cena.areaHa > 0 && (cena.coberturaValidaPct === null ||
        cena.coberturaValidaPct >= 85))
    .sort((a, b) => b.data.localeCompare(a.data));
  const cenaAreaSelecionada = cenasAreaSentinel.find(cena => cena.id === cenaAreaId);

  function usarAreaDaCena() {
    if (!cenaAreaSelecionada) return;
    setAreaHa(String(cenaAreaSelecionada.areaHa));
    setOrigemArea('Sentinel-2 · ' + formatarData(cenaAreaSelecionada.data) +
      ' · NDWI experimental · ' + (cenaAreaSelecionada.cenaId || 'ID indisponível'));
  }

  function exportarSimulacaoEvaporacao() {
    if (perdaPeriodoM3 === null || laminaCalculadaMm === null) return;

    const campos = [
      ['reservatorio', RESERVATORIO_PILOTO.nome],
      ['natureza', 'SIMULACAO_EXPLORATORIA_NAO_VALIDADA'],
      ['metodo', modoEvaporacao === 'tanque'
        ? 'tanque_classe_a_coeficiente_informado' : 'lamina_agua_livre_informada'],
      ['area_ha', String(areaNumerica)],
      ['area_origem', origemArea || 'entrada_manual_sem_validacao'],
      ['evaporacao_agua_livre_mm_dia', String(laminaCalculadaMm)],
      ['lamina_informada_origem', origemLamina || 'nao_informada'],
      ['tanque_evaporacao_mm_dia', modoEvaporacao === 'tanque' ? laminaTanqueMm : ''],
      ['tanque_origem', modoEvaporacao === 'tanque' ? fonteTanque || 'nao_informada' : ''],
      ['coeficiente_tanque', modoEvaporacao === 'tanque' ? coeficienteTanque : ''],
      ['coeficiente_origem', modoEvaporacao === 'tanque'
        ? fonteCoeficienteTanque || 'nao_informada' : ''],
      ['periodo_dias', String(diasNumerico)],
      ['volume_m3_dia', String(perdaDiariaM3)],
      ['volume_m3_periodo', String(perdaPeriodoM3)],
      ['pressuposto', 'area_e_evaporacao_diaria_constantes_no_periodo'],
      ['observacao', 'nao_representa_perda_real_nem_balanco_hidrico']
    ];
    const escapar = (texto: string) => '"' + texto.replace(/"/g, '""') + '"';
    const conteudo = '\uFEFF' + campos
      .map(([nome, valor]) => [escapar(nome), escapar(valor)].join(';'))
      .join('\r\n');
    const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8;' });
    const endereco = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = endereco;
    link.download = 'cuidai-agua-simulacao-evaporacao.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(endereco);
  }

  async function importarArquivo(arquivo: File | undefined) {
    if (!arquivo) return;

    try {
      const conteudo = await arquivo.text();
      const importadas = importarSerieSuperficie(conteudo);
      setCenas(anteriores => combinarSeries(anteriores, importadas));
      setCenaAId(importadas[0].id);
      setCenaBId(importadas[importadas.length - 1].id);
      setFiltroSatelite(importadas[0].satelite);
      if (importadas[0].satelite === 'MapBiomas Água') {
        setAgrupamento('anual');
      }
      try {
        window.localStorage.setItem(CHAVE_SERIE_LOCAL, conteudo);
        setMensagemImportacao(
          importadas.length + ' registros importados e preservados neste navegador. Confira a fonte e a geometria.'
        );
      } catch {
        setMensagemImportacao(
          importadas.length + ' registros importados nesta sessão. O navegador não permitiu a persistência local.'
        );
      }

      // Não transferir automaticamente uma área NDWI para a calculadora:
      // o usuário escolhe explicitamente a data e aceita o caráter provisório.
    } catch (erro) {
      setMensagemImportacao(
        erro instanceof Error ? erro.message : 'Não foi possível interpretar o arquivo.'
      );
    }
  }

  function imprimirRelatorio() {
    window.print();
  }

  const current = meteorologia?.current;

  return (
    <main className="agua-page">
      <header className="agua-header">
        <div className="agua-header__identidade">
          <div className="agua-kicker"><FiDroplet /> OBSERVATÓRIO HÍDRICO MUNICIPAL</div>
          <h1>CUIDAÍ <span>| Água</span></h1>
          <p>Açude São José III · Ipaporanga, CE</p>
        </div>
        <div className="agua-header__acoes agua-no-print">
          <span className="agua-tag agua-tag--piloto">PILOTO · SÃO JOSÉ III</span>
          <button
            className="agua-botao agua-botao--secundario"
            onClick={() => {
              setCarregandoMeteo(true);
              setErroMeteo(null);
              setSolicitarAtualizacao(valor => valor + 1);
            }}
            disabled={carregandoMeteo}
          >
            <FiRefreshCw className={carregandoMeteo ? 'agua-girando' : ''} />
            Atualizar meteorologia
          </button>
        </div>
      </header>

      <nav className="agua-abas agua-no-print" aria-label="Módulos do Observatório Hídrico">
        {ABAS.map(item => (
          <button
            key={item.id}
            className={'agua-aba' + (aba === item.id ? ' agua-aba--ativa' : '')}
            onClick={() => {
              if (aba !== item.id) setMostrarPreviaPdf(false);
              setAba(item.id);
            }}
            aria-current={aba === item.id ? 'page' : undefined}
          >
            {item.icone}
            <span>{item.nome}</span>
          </button>
        ))}
      </nav>

      <div className="agua-conteudo">
        {aba === 'visao' && (
          <>
            <TituloSecao titulo={RESERVATORIO_PILOTO.nome} descricao="Ipaporanga · Sertões de Crateús · Riacho São José"
              acao={<a className="agua-link" href="#agua-fontes"><FiDatabase /> Fontes dos dados</a>} />

            <section className="agua-indicadores" aria-label="Indicadores do reservatório">
              <Indicador icone={<FiBox aria-hidden="true" />} titulo="Capacidade nominal" valor={formatarNumero(RESERVATORIO_PILOTO.capacidadeHm3, 2)} unidade="hm³" nota="Ficha técnica · COGERH" />
              <Indicador icone={<FiDroplet aria-hidden="true" />} titulo="Volume registrado" valor={formatarNumero(LEITURA_OFICIAL_SAO_JOSE_III.volumeHm3, 2)} unidade="hm³"
                nota={'Oficial histórico · ' + formatarData(LEITURA_OFICIAL_SAO_JOSE_III.data) + ' · ' + formatarNumero(LEITURA_OFICIAL_SAO_JOSE_III.percentual, 2) + '% da capacidade'} />
              <Indicador icone={<FiLayers aria-hidden="true" />} titulo="Área superficial mais recente" valor={formatarNumero(cenaMaisRecente?.areaHa, 2)} unidade="ha"
                nota={cenaMaisRecente ? 'Sentinel-2 · ' + formatarData(cenaMaisRecente.data) + ' · NDWI experimental' : 'Sentinel-2 · Indisponível'} />
              <Indicador icone={<FiSun aria-hidden="true" />} titulo="Evaporação potencial" valor={formatarNumero(ultimaEstimativaAutomatica?.evaporacaoMmDia, 2)} unidade="mm/dia"
                nota={ultimaEstimativaAutomatica ? 'Estimativa modelada' + (fonteHistoricaEvaporacao ? ' histórica' : '') + ' · ' + formatarData(ultimaEstimativaAutomatica.data) : carregandoMeteo ? 'Consultando Open-Meteo' : 'Estimativa indisponível'} />
            </section>

            <section className="agua-grade-visao agua-visao-analitica">
              <article className="agua-painel">
                <div className="agua-painel__cabecalho agua-painel__cabecalho--quebra">
                  <div><h3 className="agua-titulo-ilustrado"><FiBarChart2 aria-hidden="true" />Histórico de água mapeada</h3><p>MapBiomas Água · classificação anual · 30 m</p></div>
                  <button type="button" className="agua-botao agua-botao--secundario" onClick={() => {
                    setFiltroSatelite('MapBiomas Água'); setAgrupamento('anual'); setAba('satelite');
                  }}>Analisar série</button>
                </div>
                {historicoAnual.length ? (
                  <div className="agua-grafico">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={historicoAnual} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                        <defs>
                          <linearGradient id="agua-historico-anual" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#087DAF" stopOpacity={0.26} />
                            <stop offset="100%" stopColor="#087DAF" stopOpacity={0.015} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="#E5EEF5" vertical={false} />
                        <XAxis dataKey="ano" minTickGap={25} tick={{ fontSize: 11, fill: '#52677A' }} />
                        <YAxis width={55} unit=" ha" tick={{ fontSize: 11, fill: '#52677A' }} />
                        <Tooltip labelFormatter={ano => 'Ano ' + ano} formatter={v => [formatarNumero(Number(v), 2) + ' ha', 'Água mapeada']} />
                        <Area type="linear" dataKey="areaHa" fill="url(#agua-historico-anual)" fillOpacity={1} stroke="#087DAF" strokeWidth={2.5} dot={{ r: 2, fill: '#087DAF' }} connectNulls={false} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : <div className="agua-vazio agua-vazio--compacto">Série anual indisponível no momento.</div>}
                <p className="agua-nota-curta">Área da classe anual em hectares. Ausência de pixels classificados não comprova seca.</p>
              </article>
              <article className="agua-painel agua-painel--mapa">
                <div className="agua-painel__cabecalho">
                  <div>
                    <h3 className="agua-titulo-ilustrado"><FiMap aria-hidden="true" />Localização do reservatório</h3>
                    <p>Ponto de referência geográfica do Açude São José III</p>
                  </div>
                  <span className="agua-mini-status"><FiMapPin /> Ipaporanga · CE</span>
                </div>
                <div className="agua-mapa">
                  <MapContainer
                    center={[RESERVATORIO_PILOTO.latitude, RESERVATORIO_PILOTO.longitude]}
                    zoom={14}
                    scrollWheelZoom={false}
                    style={{ height: '100%', width: '100%' }}
                  >
                    <TileLayer
                      attribution="&copy; OpenStreetMap contributors"
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <CircleMarker
                      center={[RESERVATORIO_PILOTO.latitude, RESERVATORIO_PILOTO.longitude]}
                      radius={9}
                      pathOptions={{
                        color: '#FFFFFF',
                        weight: 3,
                        fillColor: '#168FC4',
                        fillOpacity: 1
                      }}
                    >
                      <Popup>
                        <strong>Açude São José III</strong><br />
                        Ipaporanga · Ceará
                      </Popup>
                    </CircleMarker>
                  </MapContainer>
                </div>
                <div className="agua-mapa-rodape">
                  <span>Coordenadas de referência</span>
                  <strong>-4,8986 · -40,7703</strong>
                </div>
              </article>

            </section>

            <div className="agua-faixa-fontes" aria-label="Disponibilidade das fontes">
              <span><FiDatabase aria-hidden="true" /><strong>COGERH</strong> Oficial histórico</span>
              <span><FiGlobe aria-hidden="true" /><strong>Satélites</strong> {cenasSatelite ? cenasSatelite + ' cenas experimentais' : 'Indisponível'}</span>
              <span><FiLayers aria-hidden="true" /><strong>MapBiomas</strong> {historicoAnual.length ? historicoAnual.length + ' anos' : 'Indisponível'}</span>
              <span><FiCloud aria-hidden="true" /><strong>Open-Meteo</strong> {statusModelo}</span>
              <span><FiRadio aria-hidden="true" /><strong>Estação</strong> Em implantação</span>
            </div>
            <details id="agua-fontes" className="agua-disclosure">
              <summary><FiDatabase /> Fontes e disponibilidade</summary>
              <div className="agua-disclosure__conteudo agua-fontes-referencia">
                <p><a href={RESERVATORIO_PILOTO.fonteFicha} target="_blank" rel="noreferrer">Ficha técnica COGERH <FiExternalLink /></a> · Capacidade nominal.</p>
                <p><a href={LEITURA_OFICIAL_SAO_JOSE_III.pagina} target="_blank" rel="noreferrer">Portal Hidrológico do Ceará <FiExternalLink /></a> · Boletim de {formatarData(LEITURA_OFICIAL_SAO_JOSE_III.data)} e consulta da situação atual.</p>
                <p>Sentinel-2 e Landsat · área por cena, NDWI experimental. MapBiomas Água · Coleção 5, 1985–2025, 30 m.</p>
                <p>Open-Meteo · estimativa meteorológica e reanálise conforme disponibilidade. Estação local em implantação.</p>
              </div>
            </details>
          </>
        )}

        {aba === 'reservatorio' && (
          <>
            <TituloSecao
              titulo="Ficha do reservatório"
              descricao="Características técnicas cadastradas para o reservatório piloto."
            />
            <section className="agua-indicadores" aria-label="Cadastro e boletim oficial">
              <Indicador titulo="Capacidade nominal" valor={formatarNumero(RESERVATORIO_PILOTO.capacidadeHm3, 2)} unidade="hm³" nota="Ficha técnica · COGERH" />
              <Indicador titulo="Volume registrado" valor={formatarNumero(LEITURA_OFICIAL_SAO_JOSE_III.volumeHm3, 2)} unidade="hm³"
                nota={formatarNumero(LEITURA_OFICIAL_SAO_JOSE_III.percentual, 2) + '% · Oficial histórico · ' + formatarData(LEITURA_OFICIAL_SAO_JOSE_III.data)} />
              <Indicador titulo="Cota registrada" valor={formatarNumero(LEITURA_OFICIAL_SAO_JOSE_III.cotaM, 2)} unidade="m" nota={'Oficial histórico · ' + formatarData(LEITURA_OFICIAL_SAO_JOSE_III.data)} />
            </section>
            <section className="agua-painel">
              <h3>Características cadastradas</h3>
              <dl className="agua-ficha-dados">
                {[
                  ['Município', RESERVATORIO_PILOTO.municipio + ' · CE'],
                  ['Sistema hídrico', RESERVATORIO_PILOTO.sistema],
                  ['Riacho barrado', RESERVATORIO_PILOTO.riacho],
                  ['Área da bacia', formatarNumero(RESERVATORIO_PILOTO.areaBaciaKm2, 2) + ' km²'],
                  ['Cota do sangradouro', formatarNumero(RESERVATORIO_PILOTO.cotaSangradouroM, 2) + ' m'],
                  ['Largura do sangradouro', formatarNumero(RESERVATORIO_PILOTO.larguraSangradouroM, 2) + ' m'],
                  ['Latitude de referência', formatarNumero(RESERVATORIO_PILOTO.latitude, 4)],
                  ['Longitude de referência', formatarNumero(RESERVATORIO_PILOTO.longitude, 4)]
                ].map(([rotulo, valor]) => <div key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>)}
              </dl>
              <div className="agua-links">
                <a href={RESERVATORIO_PILOTO.fonteFicha} target="_blank" rel="noreferrer">Ficha técnica COGERH <FiExternalLink /></a>
                <a href={LEITURA_OFICIAL_SAO_JOSE_III.pagina} target="_blank" rel="noreferrer">Boletim COGERH <FiExternalLink /></a>
              </div>
            </section>

            <div className="agua-nota-fonte">
              <FiInfo />
              <p>As coordenadas são de referência do posto do reservatório no documento de planejamento hídrico. A delimitação precisa do espelho d’água será validada com cartografia e imagens de satélite.</p>
              <a href={RESERVATORIO_PILOTO.fonteCoordenadas} target="_blank" rel="noreferrer">Fonte das coordenadas <FiExternalLink /></a>
            </div>

            <details className="agua-disclosure agua-disclosure--atencao">
              <summary><FiAlertCircle /> Capacidade divergente · 9,12 hm³ na COGERH e 7,96 hm³ em estudo anterior</summary>
              <div className="agua-disclosure__conteudo">
              <p>A ficha técnica consultada da COGERH informa 9,12 hm³. Uma publicação acadêmica anterior registra 7,96 hm³. Antes de calcular volume armazenado ou balanço hídrico, a capacidade e a curva cota-área-volume vigentes precisam ser confirmadas com a COGERH.</p>
              <a href="https://repositorio.ufc.br/bitstream/riufc/65666/1/2022_tcc_wasousa.pdf" target="_blank" rel="noreferrer">Consultar referência acadêmica anterior <FiExternalLink /></a>
              </div>
            </details>
          </>
        )}

        {aba === 'satelite' && (
          <>
            <TituloSecao
              titulo="Monitoramento por satélite"
              descricao="Série histórica da área superficial identificada em cenas válidas."
              acao={
                <label className="agua-botao agua-botao--secundario agua-importar agua-no-print">
                  <FiUpload /> Importar série CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={event => {
                      void importarArquivo(event.target.files?.[0]);
                      event.target.value = '';
                    }}
                  />
                </label>
              }
            />

            <section className="agua-indicadores" aria-label="Resumo da série selecionada">
              <Indicador titulo="Última área mapeada" valor={formatarNumero(cenaFonteRecente?.areaHa, 2)} unidade="ha"
                nota={!cenaFonteRecente ? 'Indisponível' : filtroSatelite === 'MapBiomas Água' ? 'Classificação anual' : 'NDWI experimental'} />
              <Indicador titulo="Observações" valor={cenasFiltradas.length ? String(cenasFiltradas.length) : '—'}
                nota={filtroSatelite === 'MapBiomas Água' ? 'Anos de referência' : 'Cenas disponíveis'} />
              <Indicador titulo="Referência mais recente" valor={cenaFonteRecente ? rotuloCena(cenaFonteRecente) : '—'} nota={filtroSatelite === 'MapBiomas Água' ? 'Ano de referência' : 'Data da aquisição'} />
              <Indicador titulo="Resolução" valor={filtroSatelite === 'Sentinel-2' ? '10' : '30'} unidade="m" nota={filtroSatelite === 'MapBiomas Água' ? 'MapBiomas Água · Coleção 5' : filtroSatelite} />
            </section>
            {mensagemImportacao && (
              <div className="agua-mensagem-importacao"><FiInfo /> {mensagemImportacao}</div>
            )}

            <section className="agua-painel">
              <div className="agua-painel__cabecalho agua-painel__cabecalho--quebra">
                <div>
                  <h3>{filtroSatelite === 'MapBiomas Água' ? 'Evolução anual da água mapeada' : 'Evolução da superfície de água por cena'}</h3>
                  <p>{filtroSatelite === 'MapBiomas Água'
                    ? 'Observações anuais discretas · 1985–2025 · classe de água MapBiomas'
                    : agrupamento === 'diario'
                      ? 'Um ponto por data observada · intervalo real entre imagens · NDWI experimental'
                      : 'Mediana das cenas por ' + (agrupamento === 'mensal' ? 'mês' : 'ano') + ' · não representa uma medição contínua'}</p>
                </div>
                <div className="agua-controles-serie agua-no-print">
                  <select
                    className="agua-seletor"
                    value={filtroSatelite}
                    onChange={event => {
                      const fonte = event.target.value as FiltroSatelite;
                      setFiltroSatelite(fonte);
                      setAgrupamento(fonte === 'MapBiomas Água' ? 'anual' : 'diario');
                    }}
                    aria-label="Fonte da série"
                  >
                    <option value="Sentinel-2">Sentinel-2 · 10 m</option>
                    <option value="Landsat">Landsat · 30 m</option>
                     <option value="MapBiomas Água">MapBiomas Água · anual · 30 m</option>
                  </select>
                  <select
                    className="agua-seletor"
                    value={agrupamento}
                  onChange={event => setAgrupamento(event.target.value as AgrupamentoSerie)}
                  aria-label="Agrupamento da série"
                >
                  {filtroSatelite !== 'MapBiomas Água' && <option value="diario">Diário · por aquisição</option>}
                  {filtroSatelite !== 'MapBiomas Água' && <option value="mensal">Mensal · mediana</option>}
                    <option value="anual">{filtroSatelite === 'MapBiomas Água' ? 'Anual · classificação' : 'Anual · mediana'}</option>
                  </select>
                </div>
              </div>

              {filtroSatelite !== 'MapBiomas Água' && alertasInterSensores.length > 0 && (
                <details className="agua-verificacao-cenas">
                  <summary><FiAlertCircle /> {alertasInterSensores.length} divergências relevantes entre Landsat e Sentinel-2 próximas no tempo · revisar antes de divulgar</summary>
                  <p>As imagens diferem em mais de 50 ha, apesar do intervalo de no máximo três dias. Isso pode refletir erros de classificação, diferenças espectrais, pixels mistos ou outras condições das cenas. <strong>Nenhum registro foi excluído nem considerado correto automaticamente.</strong></p>
                  <div className="agua-verificacao-cenas__lista">
                    {alertasInterSensores.map(alerta => (
                      <div key={alerta.landsatData}>
                        <span>{formatarData(alerta.landsatData)} · Landsat {formatarNumero(alerta.landsatHa, 2)} ha</span>
                        <span>{formatarData(alerta.sentinelData)} · Sentinel-2 {formatarNumero(alerta.sentinelHa, 2)} ha</span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
              {serieSuperficial.length > 0 ? (
                <div className="agua-grafico">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={serieSuperficial} margin={{ top: 12, right: 18, left: 0, bottom: 4 }}>
                      <defs>
                        <linearGradient id="aguaAreaGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#168FC4" stopOpacity={0.24} />
                          <stop offset="95%" stopColor="#168FC4" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="#E8EFF5" strokeDasharray="3 4" vertical={false} />
                      <XAxis
                        type={filtroSatelite === 'MapBiomas Água' ? 'category' : 'number'}
                        scale={filtroSatelite === 'MapBiomas Água' ? 'auto' : 'time'}
                        dataKey={filtroSatelite === 'MapBiomas Água' ? 'periodo' : 'instante'}
                        domain={filtroSatelite === 'MapBiomas Água' ? undefined : ['dataMin', 'dataMax']}
                        tickFormatter={valor => filtroSatelite === 'MapBiomas Água'
                          ? String(valor)
                          : (agrupamento === 'anual'
                            ? new Date(Number(valor)).getUTCFullYear().toString()
                            : new Date(Number(valor)).toLocaleDateString('pt-BR', {
                              month: '2-digit', year: '2-digit', timeZone: 'UTC'
                            }))}
                        tick={{ fill: '#8292A3', fontSize: 11 }}
                        interval="preserveStartEnd"
                        minTickGap={36}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis tick={{ fill: '#8292A3', fontSize: 11 }} axisLine={false} tickLine={false} unit=" ha" />
                      <Tooltip
                        formatter={(valor: unknown) => [formatarNumero(Number(valor), 2) + ' ha', filtroSatelite === 'MapBiomas Água' ? 'Água classificada no ano' : 'Área superficial']}
                        labelFormatter={label => filtroSatelite === 'MapBiomas Água'
                          ? 'Ano: ' + label
                          : (agrupamento === 'diario' ? 'Aquisição: ' : 'Período: ')
                            + (agrupamento === 'diario'
                              ? formatarData(new Date(Number(label)).toISOString().slice(0, 10))
                              : agrupamento === 'anual'
                                ? new Date(Number(label)).getUTCFullYear().toString()
                                : new Date(Number(label)).toISOString().slice(0, 7))}
                      />
                      <Area
                        type="linear"
                        dataKey="areaHa"
                        stroke={filtroSatelite !== 'MapBiomas Água' && agrupamento === 'diario' ? 'none' : '#168FC4'}
                        strokeWidth={2.5}
                        fill={filtroSatelite !== 'MapBiomas Água' && agrupamento === 'diario' ? 'none' : 'url(#aguaAreaGradient)'}
                        dot={filtroSatelite !== 'MapBiomas Água' && agrupamento === 'diario'
                          ? { r: 4, fill: '#168FC4', stroke: '#FFFFFF', strokeWidth: 1 }
                          : filtroSatelite === 'MapBiomas Água'
                            ? { r: 2.5, fill: '#168FC4', strokeWidth: 0 }
                            : { r: 3, fill: '#168FC4', strokeWidth: 0 }}
                        activeDot={{ r: 5, stroke: '#FFFFFF', strokeWidth: 2 }}
                        connectNulls={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="agua-vazio">
                  <FiGlobe />
                  <strong>{filtroSatelite === 'MapBiomas Água' ? 'Série anual não carregada' : 'Sem dados processados de ' + filtroSatelite}</strong>
                  <p>{filtroSatelite === 'MapBiomas Água'
                    ? 'Não foi possível carregar o CSV público do MapBiomas. Confira a disponibilidade do arquivo.'
                    : 'O seletor está funcionando, mas ainda não existe uma série de cenas calculadas para este sensor. O MapBiomas não substitui medições individuais de ' + filtroSatelite + '. A rotina para gerar os dados reais já está preparada.'}</p>
                  {filtroSatelite !== 'MapBiomas Água' && (
                    <a href="https://github.com/Bluequation/MeuAlertaDASH/blob/feat/cuidai-agua-sao-jose-iii/scripts/earth-engine/05-cenas-sentinel-landsat-2023-2026.js" target="_blank" rel="noreferrer">
                      Ver rotina de processamento dos sensores <FiExternalLink />
                    </a>
                  )}
                </div>
              )}
              {destaquesAnuais && (
                <div className="agua-serie-destaques" aria-label="Destaques históricos do MapBiomas">
                  <div><span>Maior área mapeada</span><strong>{formatarNumero(destaquesAnuais.maior.areaHa, 2)} ha</strong><small>{destaquesAnuais.maior.periodo}</small></div>
                  <div><span>Menor área mapeada</span><strong>{formatarNumero(destaquesAnuais.menor.areaHa, 2)} ha</strong><small>{destaquesAnuais.menor.periodo} · não comprova seca</small></div>
                  <div><span>Último ano disponível</span><strong>{formatarNumero(destaquesAnuais.recente.areaHa, 2)} ha</strong><small>{destaquesAnuais.recente.periodo}</small></div>
                </div>
              )}
              <div className="agua-rodape-grafico">
                <span>{cenasFiltradas.length} registros · {filtroSatelite} · {cenas.length} no total</span>
                <span>{filtroSatelite === 'MapBiomas Água' ? 'Classificação anual · hectares (ha)' : 'Área por cena · hectares (ha)'}</span>
              </div>
            </section>

            <AguaChuvaSuperficie cenas={cenas} />

            <details className="agua-disclosure agua-comparador">
              <summary><FiLayers /> Comparador temporal e prévias</summary>
              <div className="agua-disclosure__conteudo">
              {cenasFiltradas.length >= 2 ? (
                <>
                  <div className="agua-comparador-controles agua-no-print">
                    <label>{cenaA?.satelite === 'MapBiomas Água' ? 'Ano A' : 'Data A'}
                      <select className="agua-seletor" value={cenaA?.id || ''} onChange={event => setCenaAId(event.target.value)}>
                        {cenasFiltradas.map(cena => <option key={cena.id} value={cena.id}>{rotuloCena(cena)} · {cena.satelite}</option>)}
                      </select>
                    </label>
                    <label>{cenaB?.satelite === 'MapBiomas Água' ? 'Ano B' : 'Data B'}
                      <select className="agua-seletor" value={cenaB?.id || ''} onChange={event => setCenaBId(event.target.value)}>
                        {cenasFiltradas.map(cena => <option key={cena.id} value={cena.id}>{rotuloCena(cena)} · {cena.satelite}</option>)}
                      </select>
                    </label>
                  </div>
                  {comparacaoEmRevisao && (
                    <div className="agua-auditoria-alerta">
                      <FiAlertCircle />
                      <span><strong>Comparação preliminar — cena Landsat em revisão.</strong>{' '}
                        Os valores numéricos foram preservados, mas a diferença calculada
                        não deve ser interpretada como alteração real do açude sem validação.
                        {' '}<a href={caminhoPublico('data/cuidai-agua-diagnostico-espectral-landsat-2023-2025.csv')}
                          target="_blank" rel="noreferrer">Consultar diagnóstico espectral (CSV) <FiExternalLink /></a>
                        {' '}<a
                          href="https://github.com/Bluequation/MeuAlertaDASH/blob/feat/cuidai-agua-sao-jose-iii/docs/agua/diagnostico-espectral-landsat-2023-2025.md"
                          target="_blank" rel="noreferrer">Relatório técnico <FiExternalLink /></a>
                      </span>
                    </div>
                  )}
                  <div className="agua-comparador-resultados">
                    <div className="agua-comparador-absoluto">
                      <span>{comparacaoEmRevisao ? 'Diferença em revisão' : 'Diferença de área · B − A'}</span>
                      <strong>{diferencaArea === null ? '—' : (diferencaArea > 0 ? '+' : '') + formatarNumero(diferencaArea, 2) + ' ha'}</strong>
                    </div>
                    <div>
                      <span>Variação percentual · base A</span>
                      <strong>{comparacaoEmRevisao ? 'Em revisão' : variacaoPercentual === null
                        ? '—'
                        : (variacaoPercentual > 0 ? '+' : '') + formatarNumero(variacaoPercentual, 1) + '%'}</strong>
                    </div>
                  </div>
                  {variacaoPercentual !== null && !comparacaoEmRevisao && (
                    <p className="agua-nota-curta">Use a diferença em hectares como referência. Uma área inicial próxima de zero pode produzir uma variação percentual muito grande.</p>
                  )}
                  {cenaA && cenaB && cenaA.satelite !== cenaB.satelite && (
                    <div className="agua-mensagem-importacao">
                      <FiAlertCircle /> A comparação usa sensores diferentes. Sentinel-2 e Landsat têm resoluções espaciais distintas; interprete a diferença com cautela e prefira comparar cenas do mesmo sensor.
                    </div>
                  )}
                  {(cenaA?.coberturaValidaPct !== null && cenaA?.coberturaValidaPct !== undefined && cenaA.coberturaValidaPct < 80) || (cenaB?.coberturaValidaPct !== null && cenaB?.coberturaValidaPct !== undefined && cenaB.coberturaValidaPct < 80) ? (
                    <div className="agua-mensagem-erro"><FiAlertCircle /> Uma das cenas tem menos de 80% de cobertura válida sobre a área de estudo. Revise a máscara de nuvens e a qualidade antes de usar o resultado.</div>
                  ) : null}
                  <div className="agua-comparador-imagens-status">
                    <FiImage /> {statusPreviews} · {Object.keys(imagensPublicadas).length || 'manifesto pendente'} vinculadas
                  </div>
                  <svg width="0" height="0" aria-hidden="true" className="agua-filtro-classificacao">
                    <defs>
                      <filter id="agua-cor-classificada" colorInterpolationFilters="sRGB">
                        {/* Isola o excesso de azul do WebP, preservando o fundo e o contorno. */}
                        <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.3 0 1.3 0 -0.1" result="classe" />
                        <feFlood floodColor="#3981A3" />
                        <feComposite in2="classe" operator="in" result="azul" />
                        <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="azul" /></feMerge>
                      </filter>
                    </defs>
                  </svg>
                  <div className="agua-comparador-imagens">
                    {[{ cena: cenaA, titulo: 'Período A' }, { cena: cenaB, titulo: 'Período B' }].map(({ cena, titulo }) => {
                      const imagem = cena
                        ? obterUrlPrevia(cena, imagensPublicadas) || cena.previewUrl
                        : null;
                      return <PreviaCena key={titulo + ':' + (imagem ?? '')} titulo={titulo} cena={cena} imagem={imagem} />;
                    })}
                  </div>
                </>
              ) : (
                <div className="agua-vazio agua-vazio--compacto">
                  <FiCalendar />
                  <strong>São necessários pelo menos dois registros</strong>
                  <p>Escolha uma fonte que tenha pelo menos duas cenas ou dois anos registrados. Comparações entre sensores diferentes não são misturadas automaticamente.</p>
                </div>
              )}
              </div>
            </details>
            <details className="agua-disclosure agua-metodologia">
              <summary><FiInfo /> Como interpretar os dados e suas limitações {seriePublicada && <span>· Série MapBiomas carregada</span>}</summary>
              <p>MapBiomas Água, Coleção 5 (1985–2025; 30 m): na Caatinga, a classe anual considera água detectada em pelo menos seis meses. O valor representa a área classificada como água dentro do polígono original de 411 vértices. Ausência de pixels classificados não comprova seca; a geometria pode deixar de fora água de cheias históricas. A data de 31/12 indica o ano de referência, não uma imagem daquele dia. A série não mede volume nem nível. <a href="https://brasil.mapbiomas.org/iniciativas-e-produtos/agua/mapeamento-anual/superficie-de-agua-anual/" target="_blank" rel="noreferrer">Método e fonte MapBiomas <FiExternalLink /></a>.</p>
              <p>Sentinel-2 e Landsat: cada registro é uma cena independente e a área é a soma dos pixels válidos com NDWI &gt; 0, um limiar experimental ainda sem validação de campo. O filtro de nuvens (até 60%) é informado para a cena inteira; a máscara também exige ao menos 85% de cobertura válida da área. Esses controles não eliminam erros por sombra, solo úmido, vegetação aquática, turbidez ou mistura de pixels. Sentinel-2 usa 10 m e Landsat 30 m; diferenças entre sensores e cenas do mesmo dia não devem ser interpretadas diretamente como mudança real. Estes valores não indicam nível nem volume e precisam de validação local e curva cota-área-volume para esse tipo de estimativa.</p>
            </details>
          </>
        )}

        {aba === 'evaporacao' && (
          <>
            <TituloSecao
              titulo="Evaporação potencial"
              descricao="Estimativa modelada de água livre · exploratória e sem calibração local."
            />
            <section className="agua-painel agua-evap-automatica">
              <div className="agua-painel__cabecalho">
                <div>
                  <h3><FiCloud /> Estimativa meteorológica · Open-Meteo</h3>
                  <p>{fonteHistoricaEvaporacao
                      ? 'Arquivo histórico modelado, com atraso de disponibilidade'
                      : 'Últimos dias completos'} · {METODO_EVAPORACAO} · não calibrado para São José III.</p>
                </div>
                <span className="agua-status agua-status--pendente">
                  {carregandoMeteo ? 'Consultando dados…'
                    : estimativasAutomaticas.length
                      ? fonteHistoricaEvaporacao ? 'Histórico · estimativa' : 'Estimativa exploratória'
                      : 'Dados indisponíveis'}
                </span>
              </div>

              {estimativasAutomaticas.length && ultimaEstimativaAutomatica ? (
                <>
                  {fonteHistoricaEvaporacao && (
                    <div className="agua-evap-fonte-historica">
                      <FiInfo />
                      <span>O serviço de meteorologia recente está indisponível.
                        Exibindo <strong>reanálise histórica modelada da Open-Meteo</strong>,
                        não dados da estação ou medições em tempo real.
                        A última data disponível está identificada abaixo.</span>
                    </div>
                  )}
                  <div className="agua-evap-auto-indicadores">
                    <div><span><FiCalendar aria-hidden="true" />Último dia completo · {formatarData(ultimaEstimativaAutomatica.data)}</span>
                      <strong>{formatarNumero(ultimaEstimativaAutomatica.evaporacaoMmDia, 2)} <small>mm/dia</small></strong></div>
                    <div><span><FiActivity aria-hidden="true" />Média dos {estimativasAutomaticas.length} dias disponíveis</span>
                      <strong>{formatarNumero(mediaLaminasAutomaticas, 2)} <small>mm/dia</small></strong></div>
                    <div><span><FiLayers aria-hidden="true" />Lâmina potencial acumulada · {estimativasAutomaticas.length} dias</span>
                      <strong>{formatarNumero(somaLaminasAutomaticas, 2)} <small>mm</small></strong></div>
                  </div>
                  <div className="agua-evap-auto-grafico">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart barCategoryGap="30%" data={estimativasAutomaticas.map(item => ({
                        dia: formatarData(item.data).slice(0, 5),
                        mm: Number(item.evaporacaoMmDia.toFixed(3))
                      }))} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
                        <CartesianGrid stroke="#E8EFF5" strokeDasharray="3 4" vertical={false} />
                        <XAxis dataKey="dia" axisLine={false} tickLine={false}
                          tick={{ fill: '#8193A4', fontSize: 10 }} />
                        <YAxis axisLine={false} tickLine={false} width={54}
                          tick={{ fill: '#8193A4', fontSize: 10 }} unit=" mm" />
                        <Tooltip formatter={(v: unknown) =>
                          [formatarNumero(Number(v), 2) + ' mm/dia', 'Evaporação potencial']} />
                        <Bar dataKey="mm" fill="#338EB3" radius={[3, 3, 0, 0]} maxBarSize={20} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="agua-evap-auto-area">
                    <label>Converter uma lâmina diária em volume usando área Sentinel-2 (opcional)
                      <select className="agua-seletor" value={cenaAreaAutomaticaId}
                        onChange={event => setCenaAreaAutomaticaId(event.target.value)}>
                        <option value="">Sem área selecionada · apresentar somente mm/dia</option>
                        {cenas.filter(cena => cena.satelite === 'Sentinel-2' &&
                          cena.areaHa > 0 && (cena.coberturaValidaPct === null ||
                            cena.coberturaValidaPct >= 85))
                          .sort((a, b) => b.data.localeCompare(a.data))
                          .map(cena => <option key={cena.id} value={cena.id}>
                            {formatarData(cena.data)} · {formatarNumero(cena.areaHa, 2)} ha · NDWI preliminar
                          </option>)}
                      </select>
                    </label>
                    {volumeAutomáticoM3Dia !== null && areaAutomaticaSelecionada ? (
                      <div className="agua-evap-auto-volume">
                        <span>{areaForaDaJanela
                          ? 'Cenário hipotético, NÃO volume atribuído ao dia'
                          : 'Volume equivalente preliminar · área considerada constante'}
                          {' · '}{formatarNumero(areaAutomaticaSelecionada.areaHa, 2)} ha</span>
                        <strong>{formatarNumero(volumeAutomáticoM3Dia, 0)} m³/dia
                          {areaForaDaJanela && <small> no cenário</small>}</strong>
                        {diferencaDiasAreaEvaporacao !== null && diferencaDiasAreaEvaporacao !== 0 && (
                          <div className={areaForaDaJanela
                            ? 'agua-evap-defasagem agua-evap-defasagem--alerta'
                            : 'agua-evap-defasagem'}>
                            <FiAlertCircle />
                            <span>A área Sentinel-2 é de {formatarData(areaAutomaticaSelecionada.data)},
                              {' '}{Math.abs(diferencaDiasAreaEvaporacao)} dia(s)
                              {' '}{diferencaDiasAreaEvaporacao > 0 ? 'antes' : 'depois'}
                              {' '}da estimativa de {formatarData(ultimaEstimativaAutomatica!.data)}.
                              {areaForaDaJanela
                                ? ' As datas estão muito afastadas para apresentar este volume como perda estimada nesse dia.'
                                : ' Mesmo com datas próximas, a classificação de área ainda é experimental.'}</span>
                          </div>
                        )}
                        <small>Conversão matemática sob hipótese de área constante;
                          não é medição de volume evaporado nem balanço hídrico do açude.</small>
                      </div>
                    ) : (
                      <p>Sem área vinculada, não atribuímos um volume ao reservatório.</p>
                    )}
                  </div>
                </>
              ) : (
                <div className="agua-vazio agua-vazio--compacto">
                  <FiCloud />
                  <strong>{carregandoMeteo ? 'Consultando dados meteorológicos…'
                    : 'Dias completos indisponíveis para esta estimativa'}</strong>
                  <p>{erroMeteo
                    ? erroMeteo + (erroHistoricoEvaporacao ? ' Alternativa histórica: ' + erroHistoricoEvaporacao : '')
                    : 'A estimativa exige temperatura, umidade, radiação solar, elevação modelada e pelo menos 22 horas válidas por dia. Não preenchemos dados ausentes com valores fictícios.'}</p>
                  <button className="agua-botao agua-botao--secundario" type="button"
                    disabled={carregandoMeteo}
                    onClick={() => {
                      setCarregandoMeteo(true); setErroMeteo(null);
                      setSolicitarAtualizacao(v => v + 1);
                    }}>Tentar novamente</button>
                </div>
              )}
              <details className="agua-disclosure">
                <summary><FiInfo /> Método Priestley–Taylor e limitações</summary>
                <div className="agua-disclosure__conteudo">
                <p>Modelo experimental de radiação: Priestley–Taylor α = 1,26;
                  albedo de água assumido = 0,08; variação do calor armazenado na água
                  assumida nula; radiação líquida aproximada usando parametrização FAO-56.
                  Não usa ET₀, não considera adequadamente vento quente e advecção,
                  e ainda não foi calibrado localmente. A fonte é um modelo meteorológico
                  regional (previsão ou reanálise histórica, identificada conforme disponibilidade),
                  não uma estação no açude. <strong>Não divulgar como perda real medida.</strong>
                  {' '}<a href="https://www.hec.usace.army.mil/confluence/hmsdocs/hmstrm/evaporation-and-transpiration/priestley-taylor-method"
                    target="_blank" rel="noreferrer">Método e limitações <FiExternalLink /></a></p>
                </div>
              </details>
              <div className="agua-evap-auto-estacao">
                <FiRadio /> Estação local: integração futura, após instalação e validação das leituras.
              </div>
            </section>
            <details className="agua-evap-manual">
              <summary><FiActivity /> Simulações manuais · lâmina informada ou Tanque Classe A</summary>
              <div className="agua-evap-cuidado">
              <FiInfo />
              <span><strong>Simulação exploratória, não medição do açude.</strong>{' '}
                O painel não estima automaticamente a evaporação real. Os resultados
                dependem da lâmina diária informada, da área considerada e do período.
              </span>
            </div>
            <section className="agua-evaporacao-grade">
              <article className="agua-painel">
                <div className="agua-painel__cabecalho">
                  <div><h3>Simulador de perda evaporativa</h3>
                    <p>Escolha como informar a lâmina de evaporação de água livre.</p></div>
                </div>

                <div className="agua-evap-modos" role="group" aria-label="Método de entrada da evaporação">
                  <button type="button"
                    className={modoEvaporacao === 'simulacao' ? 'agua-evap-modo agua-evap-modo--ativo' : 'agua-evap-modo'}
                    aria-pressed={modoEvaporacao === 'simulacao'}
                    onClick={() => setModoEvaporacao('simulacao')}>
                    <strong>Lâmina informada</strong><small>Simulação manual</small>
                  </button>
                  <button type="button"
                    className={modoEvaporacao === 'tanque' ? 'agua-evap-modo agua-evap-modo--ativo' : 'agua-evap-modo'}
                    aria-pressed={modoEvaporacao === 'tanque'}
                    onClick={() => setModoEvaporacao('tanque')}>
                    <strong>Tanque Classe A</strong><small>Coeficiente informado</small>
                  </button>
                </div>

                <div className="agua-formulario">
                  <label>Área considerada (ha)
                    <input type="number" min="0" step="any" value={areaHa}
                      onChange={event => {
                        setAreaHa(event.target.value);
                        setOrigemArea('');
                      }}
                      placeholder="Informe a área" />
                  </label>
                  {modoEvaporacao === 'simulacao' ? (
                    <label>Lâmina de água livre (mm/dia)
                      <input type="number" min="0" step="any" value={evaporacaoMm}
                        onChange={event => setEvaporacaoMm(event.target.value)}
                        placeholder="Informe a lâmina" />
                    </label>
                  ) : (
                    <label>Evaporação do tanque (mm/dia)
                      <input type="number" min="0" step="any" value={laminaTanqueMm}
                        onChange={event => setLaminaTanqueMm(event.target.value)}
                        placeholder="Leitura média diária" />
                    </label>
                  )}
                  <label>Duração (dias)
                    <input type="number" min="1" step="1" value={dias}
                      onChange={event => setDias(event.target.value)} />
                  </label>
                </div>

                <div className="agua-evap-area-origem">
                  <label>Usar uma área Sentinel-2 existente (opcional)
                    <select className="agua-seletor" value={cenaAreaId}
                      onChange={event => setCenaAreaId(event.target.value)}>
                      <option value="">Selecionar aquisição...</option>
                      {cenasAreaSentinel.map(cena => (
                        <option key={cena.id} value={cena.id}>
                          {formatarData(cena.data)} · {formatarNumero(cena.areaHa, 2)} ha · experimental
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="button" className="agua-botao agua-botao--secundario"
                    disabled={!cenaAreaSelecionada} onClick={usarAreaDaCena}>
                    <FiDroplet /> Usar esta área
                  </button>
                </div>
                <p className="agua-evap-origem">
                  {origemArea || 'Área informada manualmente, sem vínculo com observação validada.'}
                  {' '}O NDWI Sentinel-2 é experimental; uma área de uma única data pode
                  não representar todo o período.
                </p>

                {modoEvaporacao === 'tanque' && (
                  <div className="agua-evap-tanque">
                    <label>Coeficiente tanque → água livre (K)
                      <input type="number" min="0" step="any" value={coeficienteTanque}
                        onChange={event => setCoeficienteTanque(event.target.value)}
                        placeholder="Informar K, sem valor padrão" />
                    </label>
                    <label>Origem da medição do tanque
                      <input type="text" value={fonteTanque}
                        onChange={event => setFonteTanque(event.target.value)}
                        placeholder="Equipamento, local e data" />
                    </label>
                    <label>Origem do coeficiente K
                      <input type="text" value={fonteCoeficienteTanque}
                        onChange={event => setFonteCoeficienteTanque(event.target.value)}
                        placeholder="Referência ou calibração" />
                    </label>
                    <p>Sem medição confiável e coeficiente justificado, este modo continua sendo
                      apenas uma simulação. O coeficiente não tem um valor universal.</p>
                  </div>
                )}

                {modoEvaporacao === 'simulacao' && (
                  <label className="agua-evap-fonte">
                    Fonte da lâmina informada (opcional)
                    <input type="text" value={origemLamina}
                      onChange={event => setOrigemLamina(event.target.value)}
                      placeholder="Ex.: valor hipotético para demonstração" />
                  </label>
                )}

                <div className="agua-formula">
                  <strong>{modoEvaporacao === 'tanque'
                    ? 'E água livre (mm/dia) = E tanque (mm/dia) × K'
                    : 'E água livre (mm/dia) = lâmina informada'}</strong>
                  <span>Volume (m³) = lâmina (mm/dia) × área constante (ha) × 10 × dias.
                    1 mm sobre 1 ha equivale a 10 m³.</span>
                </div>

                {perdaPeriodoM3 !== null && laminaCalculadaMm !== null ? (
                  <>
                    <div className="agua-resultado-evaporacao">
                      <div><span>Lâmina considerada</span>
                        <strong>{formatarNumero(laminaCalculadaMm, 2)} mm/dia</strong></div>
                      <div><span>Volume por dia</span>
                        <strong>{formatarNumero(perdaDiariaM3, 1)} m³</strong></div>
                      <div><span>Volume no período</span>
                        <strong>{formatarNumero(perdaPeriodoM3, 1)} m³</strong></div>
                    </div>
                    <p className="agua-evap-nota">
                      Simulação: {formatarNumero(perdaPeriodoM3 * 1000, 0)} litros
                      equivalentes no período. Assume área constante e taxa diária
                      constante; não mede diretamente a perda real.
                    </p>
                    <button type="button"
                      className="agua-botao agua-botao--secundario agua-evap-exportar"
                      onClick={exportarSimulacaoEvaporacao}>
                      <FiDownload /> Exportar parâmetros e resultado (CSV)
                    </button>
                  </>
                ) : (
                  <div className="agua-vazio agua-vazio--compacto">
                    <FiDroplet />
                    <strong>Aguardando parâmetros válidos</strong>
                    <p>Informe uma área positiva, a lâmina ou o tanque com K positivo
                      e uma duração inteira de pelo menos um dia. Nenhum valor é preenchido automaticamente.</p>
                  </div>
                )}
              </article>

              <aside className="agua-painel agua-metodo">
                <span className="agua-metodo__icone"><FiActivity /></span>
                <h3>Como interpretar</h3>
                <p>O cálculo converte a evaporação informada em um volume
                  equivalente sob hipóteses simplificadas; não é uma previsão
                  de nível nem um balanço hídrico completo.</p>
                <ul>
                  <li>Área e evaporação diárias são consideradas constantes.</li>
                  <li>A área Sentinel-2 é preliminar até validação da classificação.</li>
                  <li>O modo Tanque Classe A exige leitura real e coeficiente
                    apropriado para o local; não existe K padrão para o São José III.</li>
                  <li>ET₀ é evapotranspiração de uma superfície de referência,
                    não a evaporação direta da água do açude.</li>
                  <li>O cálculo não considera chuva, afluências, captações,
                    vertimento ou infiltração.</li>
                </ul>
                <div className="agua-aviso"><FiAlertCircle /><p>
                  Nenhum método deste módulo está calibrado para estimar
                  a perda real do São José III. Os resultados são cenários
                  exploratórios até validação meteorológica e hidrológica local.
                </p></div>
                <div className="agua-evap-referencias">
                  <a href="https://www.fao.org/4/X0490E/x0490e04.htm"
                    target="_blank" rel="noreferrer">FAO-56 · significado de ET₀ <FiExternalLink /></a>
                  <a href="https://www.sciencedirect.com/science/article/pii/S0022169409004399"
                    target="_blank" rel="noreferrer">Estimativas de evaporação em reservatórios · estudo técnico <FiExternalLink /></a>
                </div>
              </aside>
            </section>
            </details>
          </>
        )}

        {aba === 'meteorologia' && (
          <>
            <TituloSecao
              titulo="Meteorologia do reservatório"
              descricao="Condições estimadas para o ponto de referência do Açude São José III."
              acao={<span className="agua-fonte"><FiCloud /> Open-Meteo · modelo meteorológico</span>}
            />

            {erroMeteo && <div className="agua-mensagem-erro"><FiAlertCircle /> {erroMeteo}</div>}

            <section className="agua-indicadores agua-indicadores--meteo">
              <Indicador titulo="Temperatura do ar" valor={formatarNumero(current?.temperature_2m, 1)} unidade="°C" nota="Estimativa do modelo" />
              <Indicador titulo="Umidade relativa" valor={formatarNumero(current?.relative_humidity_2m, 0)} unidade="%" nota="Estimativa do modelo" />
              <Indicador titulo="Velocidade do vento" valor={formatarNumero(current?.wind_speed_10m, 1)} unidade="m/s" nota="A 10 m de altura" />
              <Indicador titulo="Precipitação atual" valor={formatarNumero(current?.precipitation, 1)} unidade="mm" nota="Acumulado horário informado" tom="azul" />
            </section>

            <section className="agua-meteo-analise">
              <article className="agua-painel">
                <div className="agua-painel__cabecalho">
                  <div><h3>Temperatura nas últimas 24 horas</h3><p>Série horária estimada pelo modelo meteorológico.</p></div>
                  <span className="agua-mini-status">{carregandoMeteo ? 'Atualizando…' : serieMeteorologica.length ? 'Modelo carregado' : 'Série indisponível'}</span>
                </div>
                <div className="agua-grafico">
                  {serieMeteorologica.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={serieMeteorologica} margin={{ top: 12, right: 18, left: 0, bottom: 4 }}>
                        <defs>
                          <linearGradient id="agua-temperatura-24h" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#168FC4" stopOpacity={0.26} />
                            <stop offset="100%" stopColor="#168FC4" stopOpacity={0.015} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="#E8EFF5" strokeDasharray="3 4" vertical={false} />
                        <XAxis dataKey="horario" tick={{ fill: '#8292A3', fontSize: 10 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: '#8292A3', fontSize: 11 }} axisLine={false} tickLine={false} unit=" °C" />
                        <Tooltip formatter={(valor: unknown) => [formatarNumero(Number(valor), 1) + ' °C', 'Temperatura']} />
                        <Area type="monotone" fill="url(#agua-temperatura-24h)" fillOpacity={1} dataKey="temperatura" stroke="#168FC4" strokeWidth={2.5} dot={false} connectNulls={false} />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="agua-vazio"><FiCloud /><strong>{carregandoMeteo ? 'Carregando meteorologia…' : 'Série horária indisponível'}</strong></div>
                  )}
                </div>
                <div className="agua-rodape-grafico">
                  <span>Horário local: America/Fortaleza</span>
                  <span>{current?.time ? 'Referência: ' + current.time.replace('T', ' ') : 'Sem horário de referência'}</span>
                </div>
              </article>

              <details className="agua-disclosure">
                <summary><FiRadio /> Estação meteorológica <span className="agua-status agua-status--pendente">Aguardando implantação</span></summary>
                <div className="agua-disclosure__conteudo">
                  <p>Recepção prevista para temperatura, umidade, vento, radiação solar, precipitação, pressão atmosférica e nível da água.</p>
                  <p>Atualização automática após conexão do equipamento.</p>
                </div>
              </details>
            </section>

            {atualizacaoMeteo && (
              <p className="agua-atualizacao">Consulta realizada em {new Date(atualizacaoMeteo).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })}. Dados estimados por modelo; não representam leitura da estação local.</p>
            )}
          </>
        )}

        {aba === 'relatorios' && (
          <>
            <TituloSecao
              titulo="Relatórios e exportações"
              descricao="Gere documentos para acompanhamento técnico e prestação de informações."
            />
            <section className="agua-relatorios-grade">
              <article className="agua-painel agua-relatorio-card">
                <span className="agua-relatorio-icone"><FiFileText /></span>
                <h3>Relatório técnico em PDF</h3>
                <p>Duas páginas A4 com indicadores, gráficos e fontes. Selecione “Salvar como PDF” na impressão.</p>
                <button className="agua-botao agua-botao--primario agua-no-print" onClick={imprimirRelatorio}>
                  <FiDownload /> Preparar impressão / PDF
                </button>
              </article>
              <article className="agua-painel agua-relatorio-card">
                <span className="agua-relatorio-icone"><FiDatabase /></span>
                <h3>Série de área superficial</h3>
                <p>Registros carregados com data, área e fonte. Para o MapBiomas, a data identifica o ano da classificação anual.</p>
                <button
                  className="agua-botao agua-botao--secundario agua-no-print"
                  onClick={() => cenas.length ? exportarCSV(cenas) : window.alert('Importe primeiro uma série de cenas processadas.')}
                >
                  <FiDownload /> Exportar série CSV
                </button>
                <small>{cenas.length} registros disponíveis</small>
              </article>
            </section>

            <details className="agua-disclosure">
              <summary><FiDatabase /> Conteúdo e rastreabilidade</summary>
              <div className="agua-relatorio-lista">
                <div><FiCheckCircle /><span><strong>Cadastro técnico</strong><small>Capacidade e características da ficha COGERH.</small></span></div>
                <div><FiCloud /><span><strong>Meteorologia</strong><small>Estimativas Open-Meteo, com horário e coordenadas da consulta.</small></span></div>
                <div><FiGlobe /><span><strong>Área superficial</strong><small>Cenas importadas, sensor, data, nuvens e método de classificação.</small></span></div>
                <div><FiActivity /><span><strong>Evaporação</strong><small>Fórmula, parâmetros utilizados e distinção entre medição e estimativa.</small></span></div>
              </div>
            </details>

            <div className="agua-disclosure agua-previa-pdf">
              <button type="button" className="agua-disclosure__controle agua-no-print"
                aria-expanded={mostrarPreviaPdf} aria-controls="agua-previa-documento"
                onClick={() => setMostrarPreviaPdf(valor => !valor)}>
                <FiFileText /> Prévia do PDF
              </button>
              <div id="agua-previa-documento" className={mostrarPreviaPdf ? '' : 'agua-previa-pdf--recolhida'}>
            <AguaRelatorioTecnico
              cenas={cenas}
              meteorologia={meteorologia}
              meteorologiaHistorica={meteorologiaHistorica}
              atualizadoEm={atualizacaoMeteo}
            />
              </div>
            </div>
          </>
        )}
      </div>

      <footer className="agua-rodape">
        <span>CUIDAÍ | Água · Protótipo de monitoramento hídrico</span>
        <span>Reservatório piloto: São José III · Ipaporanga/CE</span>
      </footer>
    </main>
  );
}
