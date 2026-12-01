import { useEffect, useMemo, useState } from 'react';
import {
  Bar, CartesianGrid, ComposedChart, Legend, Line,
  ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import {
  FiAlertCircle, FiCloudRain, FiDownload, FiExternalLink,
  FiInfo, FiRefreshCw
} from 'react-icons/fi';
import type { CenaSuperficie } from './aguaDados';
import {
  buscarChuvaHistorica,
  cruzarChuvaEArea,
  inicioChuvaSentinel,
  limiteHistoricoChuva,
  type ChuvaMensalComparada,
  type ResultadoChuvaHistorica
} from './aguaChuva';

const CACHE_CHUVA = 'cuidai:agua:sao-jose-iii:chuva-historica-modelada-v1';

type OrigemDados = 'api' | 'cache' | 'ausente';

function formatar(valor: number | null, decimais = 1): string {
  if (valor === null || !Number.isFinite(valor)) return '—';
  return valor.toLocaleString('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais
  });
}

function lerCache(inicio: string): ResultadoChuvaHistorica | null {
  try {
    const raw = window.localStorage.getItem(CACHE_CHUVA);
    if (!raw) return null;
    const salvo = JSON.parse(raw) as Partial<ResultadoChuvaHistorica>;
    if (typeof salvo.inicio !== 'string' || salvo.inicio > inicio ||
      typeof salvo.recebidoEm !== 'string' ||
      !Array.isArray(salvo.dias) || !salvo.dias.length ||
      salvo.fonte !== 'Open-Meteo Historical Weather API (reanálise/modelo)') return null;
    const dias = salvo.dias.filter(item =>
      item && typeof item.data === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.data) &&
      typeof item.mm === 'number' && Number.isFinite(item.mm) &&
      item.mm >= 0 && item.mm <= 1000
    );
    if (!dias.length) return null;
    return {
      fonte: salvo.fonte,
      inicio: salvo.inicio,
      fim: typeof salvo.fim === 'string' ? salvo.fim : dias[dias.length - 1].data,
      recebidoEm: salvo.recebidoEm,
      dias
    };
  } catch {
    return null;
  }
}

function guardarCache(resultado: ResultadoChuvaHistorica): void {
  try { window.localStorage.setItem(CACHE_CHUVA, JSON.stringify(resultado)); }
  catch { /* Restrições do navegador não devem impedir a visualização. */ }
}

function exportarDados(registros: ChuvaMensalComparada[]): void {
  const linhas = [
    ['mes', 'chuva_modelada_mm', 'area_sentinel2_mediana_das_cenas_ha',
      'dias_com_chuva_disponivel', 'dias_do_mes', 'dias_distintos_com_cena',
      'classificacao']
  ];
  for (const registro of registros) {
    linhas.push([
      registro.periodo,
      registro.chuvaMm === null ? '' : String(registro.chuvaMm).replace('.', ','),
      registro.areaHa === null ? '' : String(registro.areaHa).replace('.', ','),
      String(registro.diasChuvaDisponiveis),
      String(registro.diasEsperados),
      String(registro.cenas),
      'COMPARACAO_EXPLORATORIA_SEM_INFERENCIA_CAUSAL'
    ]);
  }
  const escapar = (s: string) => '"' + s.replace(/"/g, '""') + '"';
  const csv = '\uFEFF' + linhas.map(itens => itens.map(escapar).join(';')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cuidai-agua-chuva-superficie-comparacao-mensal.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function AguaChuvaSuperficie({ cenas }: { cenas: CenaSuperficie[] }) {
  const inicio = useMemo(() => inicioChuvaSentinel(cenas), [cenas]);
  const fim = limiteHistoricoChuva();
  const [historico, setHistorico] = useState<ResultadoChuvaHistorica | null>(null);
  const [origem, setOrigem] = useState<OrigemDados>('ausente');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [atualizar, setAtualizar] = useState(0);
  const [filtroPeriodo, setFiltroPeriodo] = useState('recente');

  useEffect(() => {
    if (!inicio || fim < inicio) return;
    const controlador = new AbortController();
    let ativo = true;
    async function carregar() {
      // Permite cancelar a montagem anterior antes de ler o cache e iniciar a consulta.
      await Promise.resolve();
      if (!ativo) return;
      const cache = lerCache(inicio!);
      if (cache) {
        setHistorico(cache);
        setOrigem('cache');
      }
      setCarregando(true);
      setErro(null);
      try {
        const resultado = await buscarChuvaHistorica(inicio!, fim, controlador.signal);
        if (!ativo) return;
        setHistorico(resultado);
        setOrigem('api');
        guardarCache(resultado);
      } catch (e) {
        if (!ativo || controlador.signal.aborted) return;
        setErro(e instanceof Error ? e.message : 'Falha ao carregar chuva histórica.');
        if (!cache) {
          setHistorico(null);
          setOrigem('ausente');
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    }
    void carregar();
    return () => { ativo = false; controlador.abort(); };
  }, [inicio, fim, atualizar]);

  const registros = useMemo(
    () => cruzarChuvaEArea(cenas, historico?.dias || []),
    [cenas, historico]
  );
  const anos = useMemo(
    () => [...new Set(registros.map(registro => registro.periodo.slice(0, 4)))],
    [registros]
  );
  const visiveis = useMemo(() => {
    if (filtroPeriodo === 'recente') return registros.slice(-12);
    if (filtroPeriodo === 'todos') return registros;
    return registros.filter(registro => registro.periodo.startsWith(filtroPeriodo));
  }, [registros, filtroPeriodo]);
  const mesesComChuva = visiveis.filter(mes => mes.chuvaMm !== null).length;
  const mesesComArea = visiveis.filter(mes => mes.areaHa !== null).length;
  const mesesPareados = visiveis.filter(mes =>
    mes.chuvaMm !== null && mes.areaHa !== null).length;

  return (
    <section className="agua-painel agua-chuva-superficie" aria-labelledby="agua-chuva-titulo">
      <div className="agua-painel__cabecalho agua-painel__cabecalho--quebra">
        <div>
          <h3 id="agua-chuva-titulo"><FiCloudRain /> Chuva × superfície de água</h3>
          <p>Chuva modelada (mm) · área Sentinel-2 experimental (ha).</p>
        </div>
        <div className="agua-chuva-acoes agua-no-print">
          <select className="agua-seletor" aria-label="Período da comparação"
            value={filtroPeriodo} onChange={evento => setFiltroPeriodo(evento.target.value)}>
            <option value="recente">Últimos 12 meses</option>
            <option value="todos">Todo o histórico disponível</option>
            {anos.map(ano => <option value={ano} key={ano}>Ano {ano}</option>)}
          </select>
          <button type="button" className="agua-botao agua-botao--secundario"
            disabled={!inicio || carregando}
            onClick={() => setAtualizar(contagem => contagem + 1)}>
            <FiRefreshCw className={carregando ? 'agua-girando' : undefined} />
            Atualizar chuva
          </button>
          <button type="button" className="agua-botao agua-botao--secundario"
            disabled={!registros.length || origem === 'ausente'}
            onClick={() => exportarDados(visiveis)}>
            <FiDownload /> CSV
          </button>
        </div>
      </div>

      {origem !== 'ausente' && historico && (
        <div className="agua-chuva-origem">
          <FiInfo />
          <span>
            <strong>{origem === 'cache' ? 'Última série salva no navegador' : 'Open-Meteo · arquivo histórico'}</strong>
            {' · '}estimativa para Ipaporanga.
            {' '}Intervalo retornado: {historico.dias[0]?.data} a
            {' '}{historico.dias[historico.dias.length - 1]?.data}.
            {origem === 'cache' && <> Dados em cache; atualização externa não confirmada.</>}
          </span>
        </div>
      )}
      {erro && (
        <div className="agua-chuva-erro">
          <FiAlertCircle />
          <span>{erro} {historico
            ? 'Os dados salvos continuam visíveis, identificados como históricos.'
            : 'Aguardando consulta; nenhuma precipitação foi criada artificialmente.'}</span>
        </div>
      )}

      {registros.length && origem !== 'ausente' ? (
        <>
          <div className="agua-chuva-indicadores">
            <div><span>Meses com chuva completa</span><strong>{mesesComChuva}</strong></div>
            <div><span>Meses com imagens Sentinel-2</span><strong>{mesesComArea}</strong></div>
            <div><span>Meses com as duas informações</span><strong>{mesesPareados}</strong></div>
          </div>

          <div className="agua-chuva-scroll">
            <div className="agua-chuva-grafico" style={{
              minWidth: filtroPeriodo === 'todos' ? Math.max(670, visiveis.length * 29) : 670
            }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={visiveis} margin={{ top: 8, right: 10, left: 8, bottom: 12 }}>
                  <CartesianGrid stroke="#E8EFF5" strokeDasharray="3 4" vertical={false} />
                  <XAxis dataKey="rotulo" tick={{ fill: '#8193A4', fontSize: 10 }}
                    tickLine={false} axisLine={false} minTickGap={14} />
                  <YAxis yAxisId="chuva" orientation="left" width={56}
                    tick={{ fill: '#276C8E', fontSize: 10 }}
                    tickLine={false} axisLine={false} tickFormatter={v => v + ' mm'}
                    domain={[0, 'auto']} />
                  <YAxis yAxisId="area" orientation="right" width={57}
                    tick={{ fill: '#143F76', fontSize: 10 }}
                    tickLine={false} axisLine={false} tickFormatter={v => v + ' ha'}
                    domain={[0, 'auto']} />
                  <Tooltip
                    labelFormatter={(label: unknown) => 'Mês ' + String(label)}
                    formatter={(valor: unknown, nome: unknown) => [
                      formatar(Number(valor), 2) + (String(nome).startsWith('Chuva') ? ' mm' : ' ha'),
                      String(nome)
                    ]}
                  />
                  <Legend verticalAlign="top" height={34}
                    wrapperStyle={{ fontSize: 12 }} formatter={value => <span style={{ color: '#344F66' }}>{value}</span>} />
                  <Bar yAxisId="chuva" dataKey="chuvaMm"
                    name="Chuva modelada mensal" fill="#388DB5"
                    maxBarSize={32} radius={[3, 3, 0, 0]} />
                  <Line yAxisId="area" dataKey="areaHa"
                    name="Área Sentinel-2 (mediana das aquisições)"
                    legendType="circle"
                    stroke="#143F76" strokeWidth={0}
                    dot={{ r: 4, fill: '#143F76', stroke: '#FFFFFF', strokeWidth: 1.2 }}
                    activeDot={{ r: 6, fill: '#143F76', strokeWidth: 1, stroke: '#FFFFFF' }}
                    connectNulls={false}
                    isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="agua-chuva-legenda-extra">
            <span><i className="agua-chuva-amostra-barra" /> Colunas: chuva acumulada no mês (mm)</span>
            <span><i className="agua-chuva-amostra-ponto" /> Pontos: mediana de áreas identificadas nas datas com imagens (ha)</span>
          </div>
          <div className="agua-chuva-rodape">
            {visiveis.some(mes => mes.diasChuvaDisponiveis > 0 &&
              mes.diasChuvaDisponiveis < mes.diasEsperados) && (
              <span><FiInfo /> Meses com precipitação incompleta não recebem total acumulado.</span>
            )}
            {mesesPareados === 0 && (
              <span><FiAlertCircle /> Não há meses pareados neste período. Ajuste o filtro ou atualize a consulta.</span>
            )}
          </div>
        </>
      ) : (
        <div className="agua-vazio agua-vazio--compacto">
          <FiCloudRain />
          <strong>{carregando ? 'Buscando histórico de precipitação…'
            : !inicio ? 'Série Sentinel-2 ainda não carregada'
              : 'Precipitação histórica não disponível'}</strong>
          <p>{!inicio
            ? 'O comparador aparece assim que as cenas Sentinel-2 forem carregadas.'
            : 'A comparação exige dias reais retornados pela Open-Meteo. O painel não gera chuva fictícia.'}</p>
        </div>
      )}

      <details className="agua-chuva-metodo agua-disclosure">
        <summary><FiInfo /> Como interpretar esta comparação</summary>
        <p>As colunas exibem totais de precipitação <strong>modelada</strong> em meses
          com todos os dias disponíveis. Não representam a chuva medida no açude nem
          a precipitação média de toda a bacia de drenagem. O arquivo histórico pode
          ter atraso de alguns dias; meses incompletos não são exibidos como zero.</p>
        <p>Os pontos mostram a <strong>mediana das áreas NDWI preliminares Sentinel-2</strong>
          nas datas com cenas válidas daquele mês. Não são médias mensais contínuas:
          meses sem imagem válida permanecem sem ponto. Cenas do mesmo dia
          são consolidadas por mediana para não dar peso extra àquela data.</p>
        <p>Chuva e área podem variar com atraso, escoamento, infiltração, captação,
          liberação e evaporação. A comparação é descritiva: <strong>não prova
          causalidade</strong>, nem mede volume ou nível do reservatório.</p>
        <a href="https://open-meteo.com/en/docs/historical-weather-api"
          target="_blank" rel="noreferrer">
          Documentação Open-Meteo · dados históricos <FiExternalLink />
        </a>
      </details>
    </section>
  );
}
