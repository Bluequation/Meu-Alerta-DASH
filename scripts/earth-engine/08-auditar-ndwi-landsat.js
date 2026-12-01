/**
 * CUIDAÍ | Água — AUDITORIA EXPLORATÓRIA de cenas Landsat divergentes
 *
 * Use o Earth Engine, projeto cuidai-agua, com Imports -> geometry
 * do script 02_Imagem_Cheia_2026 (polígono ORIGINAL de 411 vértices).
 *
 * IMPORTANTE:
 * - Diagnóstico, NÃO correção automática nem classificação validada.
 * - Mantém o CSV de 96 cenas existente totalmente inalterado.
 * - Compara NDWI > 0 vs MNDWI > 0 e mede a presença de reflectâncias
 *   negativas; os índices não têm limiar universal.
 * - Resultados podem diferir entre sensores e métodos.
 *
 * Suspeitas levantadas pela comparação com Sentinel-2:
 * Landsat 17/11/2023: 33,76 ha vs Sentinel-2 ≈130,42 ha (mesmo dia)
 * Landsat 15/08/2024: 1,96 ha vs Sentinel-2 ≈144,76 ha (2 dias antes)
 * Landsat 24/09/2024: 69,83 ha vs Sentinel-2 ≈139,54 ha (2 dias antes)
 * Landsat 30/11/2025: 0,18 ha vs Sentinel-2 ≈132,57 ha (2 dias antes)
 *
 * USGS registra valores negativos sobre água em Landsat C2 SR;
 * consultar: https://www.usgs.gov/faqs/why-are-negative-values-observed-over-water-some-landsat-surface-reflectance-products
 */

var aoi = geometry;
var CENAS = [
  'LC09_218063_20231117',
  'LC09_218063_20240815',
  'LC08_218063_20240924',
  'LC08_218063_20251130',
  // Controle adicional com água visível e NDWI não tão baixo:
  'LC09_218063_20251208'
];

var ESCALA = 30;
Map.setOptions('SATELLITE');
Map.centerObject(aoi, 13);

function getNumber(dicionario, chave) {
  var valor = ee.Dictionary(dicionario).get(chave);
  return ee.Number(ee.Algorithms.If(
    ee.Algorithms.IsEqual(valor, null), 0, valor
  ));
}

function analisarCena(sceneId) {
  var sat = sceneId.slice(0, 4);
  var asset = 'LANDSAT/' + sat + '/C02/T1_L2/' + sceneId;
  var imagem = ee.Image(asset);
  var qa = imagem.select('QA_PIXEL');

  // Mesmo mascaramento aplicado na série original: bits 0–5 do QA_PIXEL
  // (fill, nuvem dilatada, cirrus, nuvem, sombra, neve) e saturação.
  var valida = qa.bitwiseAnd(63).eq(0)
    .and(imagem.select('QA_RADSAT').eq(0));

  // Correção oficial de escala e offset Landsat Collection 2 L2.
  var verde = imagem.select('SR_B3').multiply(0.0000275).add(-0.2).updateMask(valida);
  var nir = imagem.select('SR_B5').multiply(0.0000275).add(-0.2).updateMask(valida);
  var swir1 = imagem.select('SR_B6').multiply(0.0000275).add(-0.2).updateMask(valida);

  // Índices explícitos: normalizedDifference() do GEE pode mascarar
  // reflectâncias negativas, ocultando justamente o problema investigado.
  var ndwi = ee.Image().expression('(g - n) / (g + n)', {
    g: verde, n: nir
  }).rename('ndwi').updateMask(verde.add(nir).neq(0));
  var mndwi = ee.Image().expression('(g - s) / (g + s)', {
    g: verde, s: swir1
  }).rename('mndwi').updateMask(verde.add(swir1).neq(0));

  var area = ee.Image.pixelArea();
  var estatisticas = ee.Image.cat([
    area.updateMask(ndwi.gt(0)).rename('ndwi_agua_m2'),
    area.updateMask(mndwi.gt(0)).rename('mndwi_agua_m2'),
    area.updateMask(verde.lt(0)).rename('verde_negativa_m2'),
    area.updateMask(nir.lt(0)).rename('nir_negativa_m2'),
    area.updateMask(swir1.lt(0)).rename('swir1_negativa_m2'),
    area.updateMask(valida).rename('pixels_qa_validos_m2')
  ]).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: aoi,
    scale: ESCALA,
    maxPixels: 1e9,
    tileScale: 4
  });

  var ndwiHa = getNumber(estatisticas, 'ndwi_agua_m2').divide(10000);
  var mndwiHa = getNumber(estatisticas, 'mndwi_agua_m2').divide(10000);
  var denomHa = getNumber(estatisticas, 'pixels_qa_validos_m2').divide(10000);
  var base = denomHa.max(0.0001);

  var registro = ee.Feature(null, {
    cena: sceneId,
    data: ee.Date(imagem.get('system:time_start')).format('YYYY-MM-dd'),
    satelite: sat,
    area_aoi_ha: ee.Number(aoi.area(1)).divide(10000),
    area_ndwi_maior_0_ha: ndwiHa,
    area_mndwi_maior_0_ha: mndwiHa,
    pixels_qa_validos_ha: denomHa,
    pct_verde_negativa_em_qa_valida: getNumber(estatisticas, 'verde_negativa_m2').divide(base.multiply(10000)).multiply(100),
    pct_nir_negativa_em_qa_valida: getNumber(estatisticas, 'nir_negativa_m2').divide(base.multiply(10000)).multiply(100),
    pct_swir1_negativa_em_qa_valida: getNumber(estatisticas, 'swir1_negativa_m2').divide(base.multiply(10000)).multiply(100),
    nuvens_cena_pct: imagem.get('CLOUD_COVER'),
    classificacao: 'DIAGNOSTICO_EXPLO RATORIO_NAO_VALIDADO'.replace(' ', '')
  });
  return registro;
}

var auditoria = ee.FeatureCollection(CENAS.map(analisarCena));
print('Auditoria CUIDAÍ Água — 5 cenas, 4 suspeitas + 1 controle:', auditoria);
print('Lembrete: a presença de água nas fotos RGB não basta para calibrar área, mas invalida interpretar 0,18 ha como seca sem reavaliação.');

Export.table.toDrive({
  collection: auditoria,
  description: 'CUIDAI_AGUA_AUDITORIA_LANDSAT_NDWI_MNDWI',
  folder: 'CUIDAI_AGUA',
  fileNamePrefix: 'cuidai-agua-auditoria-landsat-ndwi-mndwi',
  fileFormat: 'CSV',
  selectors: [
    'cena', 'data', 'satelite', 'area_aoi_ha',
    'area_ndwi_maior_0_ha', 'area_mndwi_maior_0_ha',
    'pixels_qa_validos_ha', 'pct_verde_negativa_em_qa_valida',
    'pct_nir_negativa_em_qa_valida', 'pct_swir1_negativa_em_qa_valida',
    'nuvens_cena_pct', 'classificacao'
  ]
});
