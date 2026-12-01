/**
 * CUIDAÍ | ÁGUA — ETAPA 9: diagnóstico espectral das cenas Landsat divergentes
 * Pilotagem: Açude São José III, Ipaporanga/CE
 *
 * Executar no Earth Engine, projeto GCP cuidai-agua.
 * Preservar "Imports -> geometry" do script 02_Imagem_Cheia_2026
 * (polígono ORIGINAL com 411 vértices, não redesenhar).
 *
 * OBJETIVO
 * Explicar divergências de NDWI/MNDWI com:
 *  - medianas e percentis de reflectância VERDE/NIR/SWIR1 sobre uma área
 *    de referência anual de água do MapBiomas (NÃO verdade de campo);
 *  - fração dessa área de referência classificada por NDWI e MNDWI;
 *  - fração classificada como água nas flags QA_PIXEL e SR_QA_AEROSOL;
 *  - porcentagem de aerosol interpolado/alto na área de referência;
 *  - comparação visual das máscaras NDWI/MNDWI com a referência anual.
 *
 * IMPORTANTE: Nenhuma dessas flags valida a área inundada. Dados
 * MapBiomas anuais não garantem água em uma data específica. Não mudar
 * séries originais (96 cenas), imagens (137), nem geometria. NÃO substituir
 * um limiar NDWI ou MNDWI sem validação independente.
 *
 * Documentação oficial:
 * https://developers.google.com/earth-engine/datasets/catalog/LANDSAT_LC08_C02_T1_L2
 * https://www.usgs.gov/faqs/why-are-negative-values-observed-over-water-some-landsat-surface-reflectance-products
 */

var aoi = geometry; // import ORIGINAL
var mapaAnual = ee.Image(
  'projects/mapbiomas-public/assets/brazil/water/collection5/' +
  'mapbiomas_brazil_collection5_water_annual_v4'
);

var cenas = [
  {id: 'LC09_218063_20231117', ano: 2023, classe: 'REVISAR'},
  {id: 'LC09_218063_20240815', ano: 2024, classe: 'REVISAR'},
  {id: 'LC08_218063_20240924', ano: 2024, classe: 'REVISAR'},
  {id: 'LC08_218063_20251130', ano: 2025, classe: 'REVISAR'},
  {id: 'LC09_218063_20251208', ano: 2025, classe: 'CONTROLE'}
];

var ESCALA = 30;
var CORTE_NDWI = 0; // usado APENAS para comparar com a série existente
Map.setOptions('SATELLITE');
Map.centerObject(aoi, 13);

function valorNumerico(resultado, nome) {
  var v = ee.Dictionary(resultado).get(nome);
  return ee.Number(ee.Algorithms.If(ee.Algorithms.IsEqual(v, null), 0, v));
}

function areaM2(condicao, nome) {
  return ee.Image.pixelArea().updateMask(condicao).rename(nome);
}

function areaHectares(resultados, nome) {
  return valorNumerico(resultados, nome).divide(10000);
}

function diagnosticar(item) {
  var sensor = item.id.substring(0, 4); // LC08 ou LC09
  var imagem = ee.Image('LANDSAT/' + sensor + '/C02/T1_L2/' + item.id);
  var qaPixel = imagem.select('QA_PIXEL');
  var qaAerosol = imagem.select('SR_QA_AEROSOL');
  var validos = qaPixel.bitwiseAnd(63).eq(0)
    .and(imagem.select('QA_RADSAT').eq(0));

  // Reflexões Landsat Collection 2 Level 2, em unidades de refletância.
  var sr = imagem.select(['SR_B3', 'SR_B5', 'SR_B6'])
    .multiply(0.0000275).add(-0.2).updateMask(validos)
    .rename(['verde', 'nir', 'swir1']);

  var verde = sr.select('verde');
  var nir = sr.select('nir');
  var swir1 = sr.select('swir1');

  // Expressões explícitas evitam máscara implícita a bandas negativas.
  var ndwi = verde.expression('(g-n)/(g+n)', {
    g: verde, n: nir
  }).rename('ndwi').updateMask(verde.add(nir).neq(0));
  var mndwi = verde.expression('(g-s)/(g+s)', {
    g: verde, s: swir1
  }).rename('mndwi').updateMask(verde.add(swir1).neq(0));

  // Classe de água do MapBiomas ANUAL: referência contextual, não verdade
  // da aquisição. Não usá-la como substituta de classificação diária.
  var referenciaAnual = mapaAnual.select('classification_' + item.ano).eq(1);
  var baseRefValida = referenciaAnual.and(validos);

  // Flags do produto, indicadores adicionais INDEPENDENTES DOS ÍNDICES,
  // mas não provas da superfície de água:
  // QA_PIXEL bit 7 = água no algoritmo de máscara de pixels;
  // SR_QA_AEROSOL bit 2 = pixel identificado como água;
  // SR_QA_AEROSOL bit 1 = recuperação de aerosol válida;
  // bit 5 = aerosol interpolado; bits 6 e 7 = nível aerosol (3 = alto).
  var aguaQaPixel = qaPixel.bitwiseAnd(128).neq(0).and(validos);
  var aguaAerosol = qaAerosol.bitwiseAnd(4).neq(0).and(validos);
  var aerosolInterpolado = qaAerosol.bitwiseAnd(32).neq(0).and(validos);
  var aerosolAlto = qaAerosol.rightShift(6).bitwiseAnd(3).eq(3).and(validos);

  var resultadoArea = ee.Image.cat([
    areaM2(validos, 'qa_valido_m2'),
    areaM2(baseRefValida, 'referencia_ano_valida_m2'),
    areaM2(ndwi.gt(CORTE_NDWI), 'ndwi_agua_m2'),
    areaM2(mndwi.gt(0), 'mndwi_agua_m2'),
    areaM2(aguaQaPixel, 'qa_pixel_agua_m2'),
    areaM2(aguaAerosol, 'qa_aerosol_agua_m2'),
    areaM2(baseRefValida.and(ndwi.gt(CORTE_NDWI)), 'ref_ndwi_agua_m2'),
    areaM2(baseRefValida.and(mndwi.gt(0)), 'ref_mndwi_agua_m2'),
    areaM2(baseRefValida.and(aguaQaPixel), 'ref_qa_pixel_agua_m2'),
    areaM2(baseRefValida.and(aguaAerosol), 'ref_qa_aerosol_agua_m2'),
    areaM2(baseRefValida.and(aerosolInterpolado), 'ref_aerosol_interpolado_m2'),
    areaM2(baseRefValida.and(aerosolAlto), 'ref_aerosol_alto_m2')
  ]).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: aoi,
    scale: ESCALA,
    maxPixels: 1e9,
    tileScale: 4
  });

  // Percentis espectrais sobre referência anual MapBiomas.
  var indices = ee.Image.cat([sr, ndwi, mndwi]);
  var percentis = indices.updateMask(referenciaAnual).reduceRegion({
    reducer: ee.Reducer.percentile([10, 50, 90]),
    geometry: aoi,
    scale: ESCALA,
    maxPixels: 1e9,
    tileScale: 4
  });

  var referenciaHa = areaHectares(resultadoArea, 'referencia_ano_valida_m2');
  var denomM2 = valorNumerico(resultadoArea, 'referencia_ano_valida_m2')
    .max(1); // evita divisão por zero sem inventar dados

  var registro = ee.Feature(null, {
    scene_id: item.id,
    data: ee.Date(imagem.get('system:time_start')).format('YYYY-MM-dd'),
    ano_referencia_mapbiomas: item.ano,
    papel: item.classe,
    area_aoi_ha: ee.Number(aoi.area(1)).divide(10000),
    qa_valido_ha: areaHectares(resultadoArea, 'qa_valido_m2'),
    referencia_anual_agua_qa_valida_ha: referenciaHa,
    area_ndwi_0_ha: areaHectares(resultadoArea, 'ndwi_agua_m2'),
    area_mndwi_0_ha: areaHectares(resultadoArea, 'mndwi_agua_m2'),
    area_qa_pixel_agua_ha: areaHectares(resultadoArea, 'qa_pixel_agua_m2'),
    area_qa_aerosol_agua_ha: areaHectares(resultadoArea, 'qa_aerosol_agua_m2'),
    pct_ref_com_ndwi_positivo: valorNumerico(resultadoArea, 'ref_ndwi_agua_m2')
      .divide(denomM2).multiply(100),
    pct_ref_com_mndwi_positivo: valorNumerico(resultadoArea, 'ref_mndwi_agua_m2')
      .divide(denomM2).multiply(100),
    pct_ref_com_qa_pixel_agua: valorNumerico(resultadoArea, 'ref_qa_pixel_agua_m2')
      .divide(denomM2).multiply(100),
    pct_ref_com_qa_aerosol_agua: valorNumerico(resultadoArea, 'ref_qa_aerosol_agua_m2')
      .divide(denomM2).multiply(100),
    pct_ref_aerosol_interpolado: valorNumerico(resultadoArea, 'ref_aerosol_interpolado_m2')
      .divide(denomM2).multiply(100),
    pct_ref_aerosol_alto: valorNumerico(resultadoArea, 'ref_aerosol_alto_m2')
      .divide(denomM2).multiply(100),
    verde_p10: percentis.get('verde_p10'),
    verde_p50: percentis.get('verde_p50'),
    verde_p90: percentis.get('verde_p90'),
    nir_p10: percentis.get('nir_p10'),
    nir_p50: percentis.get('nir_p50'),
    nir_p90: percentis.get('nir_p90'),
    swir1_p10: percentis.get('swir1_p10'),
    swir1_p50: percentis.get('swir1_p50'),
    swir1_p90: percentis.get('swir1_p90'),
    ndwi_p10: percentis.get('ndwi_p10'),
    ndwi_p50: percentis.get('ndwi_p50'),
    ndwi_p90: percentis.get('ndwi_p90'),
    mndwi_p10: percentis.get('mndwi_p10'),
    mndwi_p50: percentis.get('mndwi_p50'),
    mndwi_p90: percentis.get('mndwi_p90'),
    nuvens_cena_pct: imagem.get('CLOUD_COVER'),
    observacao: 'DIAGNOSTICO_EXPLORATORIO_NAO_VALIDADO'
  });

  // Camadas cartográficas opcionalmente visíveis no Earth Engine.
  var prefixo = item.data || item.id;
  var rgb = imagem.select(['SR_B4', 'SR_B3', 'SR_B2'])
    .multiply(0.0000275).add(-0.2);
  Map.addLayer(rgb.clip(aoi), {
    bands: ['SR_B4', 'SR_B3', 'SR_B2'], min: 0.02, max: 0.35, gamma: 1.1
  }, item.id + ' RGB', false);
  Map.addLayer(ndwi.gt(CORTE_NDWI).selfMask().clip(aoi),
    {palette: ['00C3E5']}, item.id + ' NDWI>0', false);
  Map.addLayer(mndwi.gt(0).selfMask().clip(aoi),
    {palette: ['77A9FF']}, item.id + ' MNDWI>0', false);
  Map.addLayer(aguaQaPixel.selfMask().clip(aoi),
    {palette: ['FFD76F']}, item.id + ' QA_PIXEL agua', false);
  Map.addLayer(referenciaAnual.selfMask().clip(aoi),
    {palette: ['DE6B99']}, item.id + ' MapBiomas anual referencia', false);

  return registro;
}

var diagnostico = ee.FeatureCollection(cenas.map(diagnosticar));
print('CUIDAÍ — diagnóstico espectral (5 cenas):', diagnostico);
print('Comparar percentis e flags dentro da REFERÊNCIA ANUAL, que não é verdade de campo.');
print('Aviso: nenhuma coluna deste CSV substitui os registros da série de 96 cenas.');

Export.table.toDrive({
  collection: diagnostico,
  description: 'CUIDAI_AGUA_DIAGNOSTICO_ESPECTRAL_LANDSAT_5_CENAS',
  folder: 'CUIDAI_AGUA',
  fileNamePrefix: 'cuidai-agua-diagnostico-espectral-landsat-2023-2025',
  fileFormat: 'CSV',
  selectors: [
    'scene_id', 'data', 'ano_referencia_mapbiomas', 'papel',
    'area_aoi_ha', 'qa_valido_ha', 'referencia_anual_agua_qa_valida_ha',
    'area_ndwi_0_ha', 'area_mndwi_0_ha',
    'area_qa_pixel_agua_ha', 'area_qa_aerosol_agua_ha',
    'pct_ref_com_ndwi_positivo', 'pct_ref_com_mndwi_positivo',
    'pct_ref_com_qa_pixel_agua', 'pct_ref_com_qa_aerosol_agua',
    'pct_ref_aerosol_interpolado', 'pct_ref_aerosol_alto',
    'verde_p10', 'verde_p50', 'verde_p90',
    'nir_p10', 'nir_p50', 'nir_p90',
    'swir1_p10', 'swir1_p50', 'swir1_p90',
    'ndwi_p10', 'ndwi_p50', 'ndwi_p90',
    'mndwi_p10', 'mndwi_p50', 'mndwi_p90',
    'nuvens_cena_pct', 'observacao'
  ]
});
