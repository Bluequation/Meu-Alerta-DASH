/**
 * CUIDAÍ | Água — relatório técnico imprimível em A4.
 *
 * Usa APENAS dados já presentes no painel + uma consulta explícita
 * da Open-Meteo para chuva histórica. Não inventa métricas ausentes.
 * "Gerar PDF" abre a impressão do navegador; não promete um arquivo
 * PDF binário produzido pelo servidor.
 */
import { useEffect, useMemo, useState } from 'react';
import { FiAlertTriangle, FiFileText, FiInfo } from 'react-icons/fi';
import {
  RESERVATORIO_PILOTO,
  type CenaSuperficie
} from './aguaDados';
import { LEITURA_OFICIAL_SAO_JOSE_III } from './aguaOficial';
import { calcularEstimativasOpenMeteo } from './aguaEvaporacao';
import type { RespostaOpenMeteo } from './aguaMeteorologia';
import {
  buscarChuvaHistorica,
  cruzarChuvaEArea,
  limiteHistoricoChuva
} from './aguaChuva';

type Props = {
  cenas: CenaSuperficie[];
  meteorologia: RespostaOpenMeteo | null;
  meteorologiaHistorica: RespostaOpenMeteo | null;
  atualizadoEm: string | null;
};

const EM_REVISAO = new Set([
  'LC09_218063_20231117',
  'LC09_218063_20240815',
  'LC08_218063_20240924',
  'LC08_218063_20251130'
]);

function numero(valor: number | null | undefined, casas = 2): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return valor.toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas
  });
}

function dataBR(data: string | null): string {
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return 'Não disponível';
  const [ano, mes, dia] = data.split('-');
  return dia + '/' + mes + '/' + ano;
}

function Medida({ titulo, valor, detalhe }: {
  titulo: string; valor: string; detalhe: string
}) {
  return (
    <div className="agua-rel-doc-medida">
      <span>{titulo}</span>
      <strong>{valor}</strong>
      <small>{detalhe}</small>
    </div>
  );
}

function GraficoAnual({ cenas }: { cenas: CenaSuperficie[] }) {
  const serie = [...cenas].filter(cena => cena.satelite === 'MapBiomas Água')
    .sort((a, b) => a.data.localeCompare(b.data));
  if (serie.length < 2) {
    return <p className="agua-rel-doc-vazio">Histórico MapBiomas não disponível para o gráfico.</p>;
  }

  const max = Math.max(10, ...serie.map(c => c.areaHa)) * 1.09;
  const esquerda = 48, topo = 12, largura = 660, altura = 133;
  const menorAno = Number(serie[0].data.slice(0, 4));
  const maiorAno = Number(serie[serie.length - 1].data.slice(0, 4));
  const x = (ano: number) => esquerda + (ano - menorAno) /
    Math.max(1, maiorAno - menorAno) * largura;
  const y = (area: number) => topo + altura - area / max * altura;
  const pontos = serie.map(item => [x(Number(item.data.slice(0, 4))), y(item.areaHa)] as const);
  const linha = pontos.map(([px, py], i) =>
    (i === 0 ? 'M' : 'L') + px.toFixed(1) + ',' + py.toFixed(1)).join(' ');
  const preenchimento = linha + ' L' + pontos[pontos.length - 1][0].toFixed(1) +
    ',' + (topo + altura) + ' L' + pontos[0][0].toFixed(1) +
    ',' + (topo + altura) + ' Z';

  const marcadores = Array.from(new Set([
    menorAno,
    ...Array.from({length: Math.floor(maiorAno / 5) - Math.ceil(menorAno / 5) + 1},
      (_, i) => (Math.ceil(menorAno / 5) + i) * 5),
    maiorAno
  ])).sort((a, b) => a - b).filter(ano => ano >= menorAno && ano <= maiorAno);

  return (
    <svg className="agua-rel-doc-grafico" viewBox="0 0 750 180"
      role="img" aria-label="Área de água classificada pelo MapBiomas em cada ano disponível">
      {[0, 0.5, 1].map(fracao => {
        const valor = max * fracao;
        const py = y(valor);
        return <g key={fracao}>
          <line x1={esquerda} x2={esquerda + largura} y1={py} y2={py}
            stroke="#DCE8F1" strokeDasharray="3 4"/>
          <text x={esquerda - 8} y={py + 4} textAnchor="end"
            fill="#7A91A3" fontSize="11">{numero(valor, 0)} ha</text>
        </g>;
      })}
      <path d={preenchimento} fill="#D8ECF6" opacity="0.85"/>
      <path d={linha} fill="none" stroke="#168FC4" strokeWidth="2.6"
        strokeLinecap="round" strokeLinejoin="round"/>
      {pontos.map(([px, py], i) =>
        <circle key={serie[i].id} cx={px} cy={py} r="2.2" fill="#168FC4"/>)}
      {marcadores.map(ano => <g key={ano}>
        <line x1={x(ano)} x2={x(ano)} y1={topo + altura} y2={topo + altura + 4}
          stroke="#B9CDDA" />
        <text x={x(ano)} y={168} textAnchor="middle" fill="#647F94"
          fontSize="11">{ano}</text>
      </g>)}
    </svg>
  );
}


/** Colunas de chuva e pontos de área em escalas independentes.
 * Ausência de ponto significa ausência de cena, nunca área zero.
 * Não ligar os pontos: são observações discretas, sem inferência causal. */
function GraficoChuvaArea({ serie }: {
  serie: ReturnType<typeof cruzarChuvaEArea>
}) {
  if (!serie.length) return null;
  const largura = 690, esquerda = 38, direita = 40, topo = 17, altura = 88;
  const plot = largura - esquerda - direita;
  const passo = plot / serie.length;
  const maxChuva = Math.max(10, ...serie.map(m => m.chuvaMm ?? 0)) * 1.12;
  const areas = serie.flatMap(m => m.areaHa === null ? [] : [m.areaHa]);
  const maxArea = Math.max(10, ...areas) * 1.12;
  const eixoChuva = (mm: number) => topo + altura - (mm / maxChuva) * altura;
  const eixoArea = (ha: number) => topo + altura - (ha / maxArea) * altura;
  return <figure className="agua-rel-doc-comparacao">
    <svg viewBox="0 0 690 145" role="img"
      aria-label="Chuva mensal modelada em colunas e áreas Sentinel-2 disponíveis em pontos, com escalas diferentes">
      {[0, 0.5, 1].map(f => <g key={f}>
        <line x1={esquerda} x2={largura-direita} y1={eixoChuva(maxChuva*f)}
          y2={eixoChuva(maxChuva*f)} stroke="#DFE9F0" strokeDasharray="3 4"/>
        <text x={esquerda-6} y={eixoChuva(maxChuva*f)+3} textAnchor="end"
          fill="#617B8F" fontSize="9">{numero(maxChuva*f,0)}</text>
        <text x={largura-direita+6} y={eixoArea(maxArea*f)+3}
          fill="#617B8F" fontSize="9">{numero(maxArea*f,0)}</text>
      </g>)}
      {serie.map((mes,i) => {
        const cx = esquerda + passo * (i+0.5);
        const valor = mes.chuvaMm;
        return <g key={mes.periodo}>
          {valor !== null ? <rect x={cx-passo*.28} y={eixoChuva(valor)}
            width={passo*.56} height={topo+altura-eixoChuva(valor)}
            rx="2" fill="#A9D5E6"/> : null}
          {mes.areaHa !== null ? <circle cx={cx} cy={eixoArea(mes.areaHa)}
            r="3.6" fill="#087BAE" stroke="#FFFFFF" strokeWidth="1.2"/> : null}
          <text x={cx} y="121" textAnchor="middle" fill="#617B8F" fontSize="9">
            {mes.rotulo.split('/')[0]}</text>
        </g>;
      })}
      <text x={esquerda} y="10" fill="#62869B" fontSize="9">Chuva (mm)</text>
      <text x={largura-direita} y="10" textAnchor="end" fill="#087BAE"
        fontSize="9">Área (ha)</text>
    </svg>
    <figcaption><span className="agua-rel-doc-legenda-chuva"/> Chuva mensal modelada
      <span className="agua-rel-doc-legenda-area"/> Área Sentinel-2 (mediana mensal, quando disponível)
      <em>Escalas independentes · sem extrapolação dos meses sem cena</em>
    </figcaption>
  </figure>;
}

function iniciarPeriodoRelatorio(): string {
  const fim = limiteHistoricoChuva();
  const [ano, mes] = fim.split('-').map(Number);
  const inicio = new Date(Date.UTC(ano, mes - 12, 1));
  return inicio.toISOString().slice(0, 10);
}

export default function AguaRelatorioTecnico({
  cenas, meteorologia, meteorologiaHistorica, atualizadoEm
}: Props) {
  const [chuva, setChuva] = useState<{data: string; mm: number}[]>([]);
  const [erroChuva, setErroChuva] = useState<string | null>(null);
  const [carregandoChuva, setCarregandoChuva] = useState(true);
  const [dataConsultaChuva, setDataConsultaChuva] = useState<string | null>(null);

  useEffect(() => {
    const signal = new AbortController();
    let ativo = true;
    const inicio = iniciarPeriodoRelatorio();
    const fim = limiteHistoricoChuva();

    async function consultar() {
      try {
        const resultado = await buscarChuvaHistorica(inicio, fim, signal.signal);
        if (!ativo) return;
        setChuva(resultado.dias);
        setDataConsultaChuva(resultado.recebidoEm);
        setErroChuva(null);
      } catch (erro) {
        if (!ativo || signal.signal.aborted) return;
        setErroChuva(erro instanceof Error ? erro.message :
          'A consulta da precipitação histórica não foi concluída.');
      } finally {
        if (ativo) setCarregandoChuva(false);
      }
    }
    void consultar();
    return () => { ativo = false; signal.abort(); };
  }, []);

  const mapbiomas = useMemo(() => cenas.filter(c => c.satelite === 'MapBiomas Água')
    .sort((a, b) => a.data.localeCompare(b.data)), [cenas]);
  const sentinel = useMemo(() => cenas.filter(c => c.satelite === 'Sentinel-2')
    .sort((a, b) => b.data.localeCompare(a.data)), [cenas]);
  const landsat = useMemo(() => cenas.filter(c => c.satelite === 'Landsat'), [cenas]);

  const ultimaMap = mapbiomas[mapbiomas.length - 1];
  const ultimaSentinel = sentinel[0];
  const anoMax = mapbiomas.length ? [...mapbiomas]
    .sort((a, b) => b.areaHa - a.areaHa)[0] : null;
  const anoMin = mapbiomas.length ? [...mapbiomas]
    .sort((a, b) => a.areaHa - b.areaHa)[0] : null;
  const auditoria = landsat.filter(c => c.cenaId && EM_REVISAO.has(c.cenaId));

  const serieChuva = useMemo(() => {
    const inicio = iniciarPeriodoRelatorio().slice(0, 7);
    return cruzarChuvaEArea(cenas, chuva)
      .filter(item => item.periodo >= inicio).slice(-12);
  }, [cenas, chuva]);

  const chuvaCompleta = serieChuva.filter(item => item.chuvaMm !== null);
  const chuvaPareada = serieChuva.filter(item => item.chuvaMm !== null && item.areaHa !== null);
  const chuvaTotalMesesCompletos = chuvaCompleta.length ?
    chuvaCompleta.reduce((s, item) => s + (item.chuvaMm || 0), 0) : null;

  const estimativas = useMemo(() => calcularEstimativasOpenMeteo(
    meteorologia || meteorologiaHistorica, RESERVATORIO_PILOTO.latitude
  ), [meteorologia, meteorologiaHistorica]);
  const ultimaEvap = estimativas[estimativas.length - 1];
  const horaGeracao = useMemo(() => new Date().toLocaleString('pt-BR', {
    timeZone: 'America/Fortaleza', dateStyle: 'short', timeStyle: 'short'
  }), []);

  return (
    <div className="agua-relatorio-documento" id="cuidai-agua-relatorio-tecnico">
      <div className="agua-rel-doc-pagina">
        <header className="agua-rel-doc-cabecalho">
          <div>
            <span className="agua-rel-doc-kicker">CUIDAÍ | OBSERVATÓRIO HÍDRICO</span>
            <h2>Relatório técnico de acompanhamento</h2>
            <p>Açude São José III · Ipaporanga, Ceará</p>
          </div>
          <div className="agua-rel-doc-selo">
            <FiFileText />
            <strong>PILOTO</strong>
            <small>Gerado em {horaGeracao}</small>
          </div>
        </header>

        <div className="agua-rel-doc-aviso">
          <FiInfo />
          <span><strong>Relatório de acompanhamento exploratório.</strong> O cadastro
            e a leitura de volume da COGERH são oficiais e datados; áreas de satélite
            e evaporação modelada são preliminares, não medições de volume.</span>
        </div>

        <h3 className="agua-rel-doc-titulo">1. Identificação e situação do reservatório</h3>
        <div className="agua-rel-doc-metricas">
          <Medida titulo="Capacidade nominal (COGERH)"
            valor={numero(RESERVATORIO_PILOTO.capacidadeHm3) + ' hm³'}
            detalhe="Ficha técnica · não representa o armazenamento atual"/>
          <Medida titulo="Volume oficial datado"
            valor={numero(LEITURA_OFICIAL_SAO_JOSE_III.volumeHm3) + ' hm³'}
            detalhe={dataBR(LEITURA_OFICIAL_SAO_JOSE_III.data) +
              ' · ' + numero(LEITURA_OFICIAL_SAO_JOSE_III.percentual) + '% da capacidade'}/>
          <Medida titulo="Área de água · último ano MapBiomas"
            valor={ultimaMap ? numero(ultimaMap.areaHa) + ' ha' : 'Não disponível'}
            detalhe={ultimaMap ? 'Classificação anual ' + ultimaMap.data.slice(0,4) + ' · resolução 30 m'
              : 'Aguardando série de classificação anual'}/>
        </div>
        <p className="agua-rel-doc-fonte">Fonte do volume: COGERH/FUNCEME, boletim de
          {' '}{LEITURA_OFICIAL_SAO_JOSE_III.dataHoraPublicacao}. Consulta oficial não é em tempo real.
          Ponto geográfico do mapa é uma referência aproximada, não o centro geométrico oficial.</p>

        <h3 className="agua-rel-doc-titulo">2. Evolução anual da superfície de água</h3>
        <div className="agua-rel-doc-curva">
          <GraficoAnual cenas={mapbiomas}/>
          <p>Área anual de água classificada dentro da área de interesse (MapBiomas Água,
            Coleção 5; 30 m). As posições da linha conectam anos discretos apenas
            para orientar a leitura; não representam observações contínuas.</p>
        </div>
        <div className="agua-rel-doc-mini-metricas">
          <div><span>Registros anuais</span><strong>{mapbiomas.length}</strong></div>
          <div><span>Maior classificação</span>
            <strong>{anoMax ? numero(anoMax.areaHa) + ' ha · ' + anoMax.data.slice(0,4) : '—'}</strong></div>
          <div><span>Menor classificação</span>
            <strong>{anoMin ? numero(anoMin.areaHa) + ' ha · ' + anoMin.data.slice(0,4) : '—'}</strong></div>
        </div>
        <p className="agua-rel-doc-nota">A classificação anual na Caatinga considera água
          identificada em pelo menos seis meses. Um ano com pouca ou nenhuma água
          classificada <strong>não comprova que o açude secou</strong>. O polígono de
          411 vértices é um recorte de análise, sujeito a limitações históricas.</p>

        <h3 className="agua-rel-doc-titulo">3. Observações por cena de satélite</h3>
        <div className="agua-rel-doc-metricas agua-rel-doc-metricas--curtas">
          <Medida titulo="Sentinel-2" valor={String(sentinel.length) + ' cenas'}
            detalhe="NDWI experimental · 10 m"/>
          <Medida titulo="Landsat 8/9" valor={String(landsat.length) + ' cenas'}
            detalhe="NDWI experimental · 30 m"/>
          <Medida titulo="Última cena Sentinel-2" valor={ultimaSentinel
            ? numero(ultimaSentinel.areaHa) + ' ha' : 'Não disponível'}
            detalhe={ultimaSentinel ? dataBR(ultimaSentinel.data) + ' · preliminar'
              : 'Sem cena carregada'}/>
        </div>
        <div className="agua-rel-doc-aviso agua-rel-doc-aviso--alerta">
          <FiAlertTriangle />
          <span><strong>{auditoria.length} cenas Landsat sob revisão científica</strong>
            {' '}na série publicada. A auditoria NDWI/MNDWI identificou divergências
            que podem estar associadas à recuperação de aerossóis e aos limiares
            espectrais; hipótese não validada independentemente. Seus resultados
            não devem fundamentar conclusões sobre secas ou recuperação do açude.</span>
        </div>
        <footer className="agua-rel-doc-rodape">
          <span>CUIDAÍ | Água · acompanhamento exploratório</span>
          <span>Página 1 · São José III</span>
        </footer>
      </div>

      <div className="agua-rel-doc-pagina agua-rel-doc-segunda">
        <header className="agua-rel-doc-cabecalho agua-rel-doc-cabecalho--compacto">
          <div>
            <span className="agua-rel-doc-kicker">CUIDAÍ | ÁGUA</span>
            <h2>Meteorologia, análise conjunta e metodologia</h2>
          </div>
          <span className="agua-rel-doc-cabecalho--sec">São José III · Ipaporanga/CE</span>
        </header>

        <h3 className="agua-rel-doc-titulo">4. Chuva histórica × superfície de água</h3>
        <p className="agua-rel-doc-intro">Chuva histórica modelada da Open-Meteo
          (ponto de referência, não pluviômetro) comparada com as áreas
          Sentinel-2 amostradas em datas disponíveis. A comparação não demonstra
          relação causal.</p>
        {serieChuva.length && !carregandoChuva && !erroChuva ? (
          <>
            <div className="agua-rel-doc-mini-metricas">
              <div><span>Meses com chuva mensal completa</span><strong>{chuvaCompleta.length}</strong></div>
              <div><span>Meses com chuva e área</span><strong>{chuvaPareada.length}</strong></div>
              <div><span>Soma de meses completos*</span><strong>{numero(chuvaTotalMesesCompletos, 1)} mm</strong></div>
            </div>
            <GraficoChuvaArea serie={serieChuva}/>
            <table className="agua-rel-doc-tabela">
              <thead><tr><th>Período</th><th>Chuva (mm)</th><th>Área Sentinel-2 (ha)</th><th>Cenas/datas</th></tr></thead>
              <tbody>{serieChuva.map(item => <tr key={item.periodo}>
                <td>{item.rotulo}</td>
                <td>{item.chuvaMm === null ? 'Incompleto' : numero(item.chuvaMm, 1)}</td>
                <td>{numero(item.areaHa, 2)}</td>
                <td>{item.cenas ? item.cenas + (item.cenas === 1 ? ' data' : ' datas') : 'Sem cena'}</td>
              </tr>)}</tbody>
            </table>
            <p className="agua-rel-doc-fonte">* Somatório apenas dos meses
              completamente disponíveis; não é a chuva anual nem a chuva média
              da bacia. Fonte: Open-Meteo Historical Weather API, consultada em
              {' '}{dataConsultaChuva ? new Date(dataConsultaChuva).toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' }) : 'data não registrada'}.</p>
          </>
        ) : (
          <p className="agua-rel-doc-vazio">{carregandoChuva
            ? 'Consultando histórico meteorológico para este relatório…'
            : 'Série de chuva não disponível nesta geração. ' + (erroChuva || '') +
              ' Nenhum valor de chuva foi estimado artificialmente.'}</p>
        )}

        <h3 className="agua-rel-doc-titulo">5. Evaporação potencial exploratória</h3>
        <div className="agua-rel-doc-mini-metricas">
          <div><span>Último dia com estimativa</span>
            <strong>{ultimaEvap ? dataBR(ultimaEvap.data) : 'Indisponível'}</strong></div>
          <div><span>Lâmina potencial diária</span>
            <strong>{ultimaEvap ? numero(ultimaEvap.evaporacaoMmDia) + ' mm/dia' : '—'}</strong></div>
          <div><span>Fonte</span>
            <strong>{meteorologia ? 'Open-Meteo recente' :
              meteorologiaHistorica ? 'Reanálise histórica' : 'Indisponível'}</strong></div>
        </div>
        <p className="agua-rel-doc-nota">Método exploratório Priestley–Taylor
          (α = 1,26, albedo da água 0,08 e armazenamento térmico nulo por hipótese),
          com radiação líquida aproximada. <strong>Não calibrado para o açude</strong>.
          Sem área Sentinel-2 coincidente e validada, não se atribui volume evaporado
          ao reservatório. Atualização da meteorologia:
          {' '}{atualizadoEm ? new Date(atualizadoEm).toLocaleString('pt-BR') : 'não disponível'}.</p>

        <h3 className="agua-rel-doc-titulo">6. Fontes e limitações essenciais</h3>
        <div className="agua-rel-doc-metodologia">
          <p><strong>COGERH/FUNCEME:</strong> capacidade nominal e volume de boletim
            oficial datado; não representam atualização contínua.</p>
          <p><strong>MapBiomas Água:</strong> classificação anual (1985–2025,
            resolução 30 m). Não mede área numa data específica, cota ou volume.</p>
          <p><strong>Sentinel-2 e Landsat:</strong> áreas baseadas em NDWI &gt; 0
            ainda experimental; dados podem ter falsos positivos e negativos.
            Quatro cenas Landsat estão explicitamente sob revisão.</p>
          <p><strong>Open-Meteo:</strong> séries históricas e meteorologia modelada,
            não medições de estação local. A precipitação no ponto não equivale
            à média da bacia; dias ausentes não foram substituídos por zero.</p>
          <p><strong>Evaporação:</strong> estimativa potencial de triagem, sem
            validação hidrológica; não é ET₀ nem observação de perda real.
            Não contempla afluências, captações, infiltração ou armazenamento
            de calor adequadamente.</p>
          <p><strong>Volume:</strong> para inferir armazenamento a partir de
            área superficial será necessária curva cota–área–volume atualizada
            e validada pela COGERH.</p>
        </div>
        <div className="agua-rel-doc-referencias">
          <strong>Fontes técnicas e rastreabilidade</strong>
          <span>Portal Hidrológico: https://www.hidro.ce.gov.br/</span>
          <span>COGERH · ficha técnica São José III: {RESERVATORIO_PILOTO.fonteFicha}</span>
          <span>MapBiomas Água: https://brasil.mapbiomas.org/iniciativas-e-produtos/agua/</span>
          <span>Open-Meteo: https://open-meteo.com/en/docs/historical-weather-api</span>
          <span>Auditoria Landsat: docs/agua/diagnostico-espectral-landsat-2023-2025.md</span>
        </div>
        <footer className="agua-rel-doc-rodape">
          <span>Uso científico e administrativo com ressalvas metodológicas</span>
          <span>Página 2 · Gerado em {horaGeracao}</span>
        </footer>
      </div>
    </div>
  );
}
