/**
 * CUIDAÍ | ÁGUA — ETAPA 10: cruzamento espacial de QA, aerossol e NDWI/MNDWI.
 * DIAGNÓSTICO EXPLORATÓRIO / SEM VALIDAÇÃO INDEPENDENTE.
 *
 * Executar no Earth Engine, projeto 'cuidai-agua'.
 * Em Imports, usar a geometria ORIGINAL `geometry` de 411 vértices
 * (script 02_Imagem_Cheia_2026). Não alterar seu contorno.
 *
 * Objetivo: testar ASSOCIAÇÃO ESPACIAL, não atribuir causalidade.
 * A classe MapBiomas é anual (somente recorte contextual).
 * QA_PIXEL e SR_QA_AEROSOL são algoritmos, não verdade de campo.
 *
 * Exporta novo CSV. NÃO modifica dados publicados, limiares,
 * cenas originais ou áreas de produção.
 *
 * QA_PIXEL: bits 0–5 mascarados; bit 7 indica água.
 * SR_QA_AEROSOL: bit 1 recuperação válida, bit 2 água,
 *   bit 5 interpolado, bits 6–7 nível (3=alto).
 * Bandas SR_B3/B5/B6: escala 0.0000275, offset -0.2.
 * https://developers.google.com/earth-engine/datasets/catalog/LANDSAT_LC09_C02_T1_L2
 * https://www.usgs.gov/landsat-missions/landsat-collection-2-quality-assessment-bands
 */
var aoi = geometry;
var ESCALA = 30;
var mapaAnual = ee.Image(
  'projects/mapbiomas-public/assets/brazil/water/collection5/' +
  'mapbiomas_brazil_collection5_water_annual_v4'
);
var CENAS = [
  {id:'LC09_218063_20231117', ano:2023, papel:'REVISAR'},
  {id:'LC09_218063_20240815', ano:2024, papel:'REVISAR'},
  {id:'LC08_218063_20240924', ano:2024, papel:'REVISAR'},
  {id:'LC08_218063_20251130', ano:2025, papel:'REVISAR'},
  {id:'LC09_218063_20251208', ano:2025, papel:'CONTROLE'}
];
Map.setOptions('SATELLITE');
Map.centerObject(aoi, 13);
Map.addLayer(ee.Image().paint(ee.FeatureCollection([ee.Feature(aoi)]), 1, 2), {palette:['00B4D8']},
  'Limite original — 411 vertices', true);

function areaImagem(mascara, nome) {
  return ee.Image.pixelArea().updateMask(mascara).rename(nome);
}
function ha(areas, nome) {
  var valor = ee.Dictionary(areas).get(nome);
  // Para uma interseção sem pixels, reduceRegion(sum) pode devolver null.
  // A área é ZERO nesses casos, nunca "área verdadeira de água".
  return ee.Number(ee.Algorithms.If(
    ee.Algorithms.IsEqual(valor, null), 0, valor
  )).divide(10000);
}
function percentual(numerador, denominador) {
  return ee.Algorithms.If(denominador.gt(0),
    numerador.divide(denominador).multiply(100), null);
}
function diagnosticar(item) {
  var sensor = item.id.slice(0, 4);
  var imagem = ee.Image('LANDSAT/' + sensor + '/C02/T1_L2/' + item.id);
  var qa = imagem.select('QA_PIXEL');
  var aer = imagem.select('SR_QA_AEROSOL');

  // Preserva a definição de válido usada nas auditorias 08 e 09.
  var valido = qa.bitwiseAnd(63).eq(0)
    .and(imagem.select('QA_RADSAT').eq(0));
  var verde = imagem.select('SR_B3').multiply(0.0000275)
    .add(-0.2).updateMask(valido);
  var nir = imagem.select('SR_B5').multiply(0.0000275)
    .add(-0.2).updateMask(valido);
  var swir1 = imagem.select('SR_B6').multiply(0.0000275)
    .add(-0.2).updateMask(valido);

  // Expressões explícitas evitam mascaramento automático de reflectância
  // negativa da função normalizedDifference().
  var ndwi = verde.expression('(g-n)/(g+n)', {g:verde, n:nir})
    .updateMask(verde.add(nir).neq(0));
  var mndwi = verde.expression('(g-s)/(g+s)', {g:verde, s:swir1})
    .updateMask(verde.add(swir1).neq(0));

  var referencia = mapaAnual.select('classification_' + item.ano).eq(1);
  var base = referencia.and(valido); // Todos os cruzamentos na mesma área.
  var ndwiDisponivel = base.and(ndwi.mask().gt(0));
  var mndwiDisponivel = base.and(mndwi.mask().gt(0));
  var ndwiNaoPositivo = ndwi.lte(0); // Apenas onde NDWI está definido.
  var mndwiNaoPositivo = mndwi.lte(0);
  var qaAgua = qa.bitwiseAnd(128).neq(0);
  var aerAgua = aer.bitwiseAnd(4).neq(0);
  var aerRecuperacaoValida = aer.bitwiseAnd(2).neq(0);
  var aerInterpolado = aer.bitwiseAnd(32).neq(0);
  var aerAlto = aer.rightShift(6).bitwiseAnd(3).eq(3);
  var naoAlto = aerAlto.not();

  var campos = {
    ref:base,
    ref_ndwi_disponivel:ndwiDisponivel,
    ref_mndwi_disponivel:mndwiDisponivel,
    ref_qa_agua:base.and(qaAgua),
    ref_aer_agua:base.and(aerAgua),
    ref_qa_agua_e_aer_agua:base.and(qaAgua).and(aerAgua),
    ref_aer_recuperacao_valida:base.and(aerRecuperacaoValida),
    ref_aer_interpolado:base.and(aerInterpolado),
    ref_aer_alto:base.and(aerAlto),
    ref_aer_nao_alto:base.and(naoAlto),
    ref_ndwi_nao_positivo:ndwiDisponivel.and(ndwiNaoPositivo),
    ref_mndwi_nao_positivo:mndwiDisponivel.and(mndwiNaoPositivo),
    ref_alto_ndwi_disponivel:ndwiDisponivel.and(aerAlto),
    ref_nao_alto_ndwi_disponivel:ndwiDisponivel.and(naoAlto),
    ref_alto_mndwi_disponivel:mndwiDisponivel.and(aerAlto),
    ref_nao_alto_mndwi_disponivel:mndwiDisponivel.and(naoAlto),
    ref_alto_ndwi_nao_positivo:ndwiDisponivel.and(aerAlto).and(ndwiNaoPositivo),
    ref_nao_alto_ndwi_nao_positivo:ndwiDisponivel.and(naoAlto).and(ndwiNaoPositivo),
    ref_alto_mndwi_nao_positivo:mndwiDisponivel.and(aerAlto).and(mndwiNaoPositivo),
    ref_nao_alto_mndwi_nao_positivo:mndwiDisponivel.and(naoAlto).and(mndwiNaoPositivo),
    ref_qa_agua_ndwi_nao_positivo:ndwiDisponivel.and(qaAgua).and(ndwiNaoPositivo),
    ref_qa_agua_mndwi_nao_positivo:mndwiDisponivel.and(qaAgua).and(mndwiNaoPositivo)
  };
  var nomes = Object.keys(campos);
  var raster = ee.Image.cat(nomes.map(function(n) {
    return areaImagem(campos[n], n);
  }));
  var areas = raster.reduceRegion({
    reducer:ee.Reducer.sum(), geometry:aoi, scale:ESCALA,
    maxPixels:1e9, tileScale:4
  });
  function a(n) { return ha(areas, n); }
  var altoNdwi = a('ref_alto_ndwi_disponivel');
  var baixoNdwi = a('ref_nao_alto_ndwi_disponivel');
  var altoMndwi = a('ref_alto_mndwi_disponivel');
  var baixoMndwi = a('ref_nao_alto_mndwi_disponivel');

  var registro = ee.Feature(null, {
    scene_id:item.id,
    papel:item.papel,
    data:ee.Date(imagem.get('system:time_start')).format('YYYY-MM-dd'),
    ano_referencia_mapbiomas:item.ano,
    processing_level:imagem.get('PROCESSING_LEVEL'),
    cloud_cover_cena_pct:imagem.get('CLOUD_COVER'),
    cloud_cover_land_pct:imagem.get('CLOUD_COVER_LAND'),
    sun_elevation_graus:imagem.get('SUN_ELEVATION'),
    area_ref_qa_valida_ha:a('ref'),
    area_ref_ndwi_disponivel_ha:a('ref_ndwi_disponivel'),
    area_ref_mndwi_disponivel_ha:a('ref_mndwi_disponivel'),
    pct_ref_qa_pixel_agua:percentual(a('ref_qa_agua'),a('ref')),
    pct_ref_sr_aerosol_agua:percentual(a('ref_aer_agua'),a('ref')),
    pct_ref_qa_e_sr_aerosol_agua:percentual(a('ref_qa_agua_e_aer_agua'),a('ref')),
    pct_ref_aer_recuperacao_valida:percentual(a('ref_aer_recuperacao_valida'),a('ref')),
    pct_ref_aer_interpolado:percentual(a('ref_aer_interpolado'),a('ref')),
    pct_ref_aer_alto:percentual(a('ref_aer_alto'),a('ref')),
    pct_ref_ndwi_nao_positivo:percentual(a('ref_ndwi_nao_positivo'),
      a('ref_ndwi_disponivel')),
    pct_ref_mndwi_nao_positivo:percentual(a('ref_mndwi_nao_positivo'),
      a('ref_mndwi_disponivel')),
    ha_ref_aer_alto_ndwi_nao_positivo:a('ref_alto_ndwi_nao_positivo'),
    ha_ref_aer_nao_alto_ndwi_nao_positivo:a('ref_nao_alto_ndwi_nao_positivo'),
    ha_ref_aer_alto_mndwi_nao_positivo:a('ref_alto_mndwi_nao_positivo'),
    ha_ref_aer_nao_alto_mndwi_nao_positivo:a('ref_nao_alto_mndwi_nao_positivo'),
    pct_ndwi_nao_positivo_com_aer_alto:percentual(
      a('ref_alto_ndwi_nao_positivo'),altoNdwi),
    pct_ndwi_nao_positivo_sem_aer_alto:percentual(
      a('ref_nao_alto_ndwi_nao_positivo'),baixoNdwi),
    pct_mndwi_nao_positivo_com_aer_alto:percentual(
      a('ref_alto_mndwi_nao_positivo'),altoMndwi),
    pct_mndwi_nao_positivo_sem_aer_alto:percentual(
      a('ref_nao_alto_mndwi_nao_positivo'),baixoMndwi),
    area_ref_qa_agua_ndwi_nao_positivo_ha:a('ref_qa_agua_ndwi_nao_positivo'),
    area_ref_qa_agua_mndwi_nao_positivo_ha:a('ref_qa_agua_mndwi_nao_positivo'),
    ha_ref_aer_alto_ndwi_disponivel:altoNdwi,
    ha_ref_aer_nao_alto_ndwi_disponivel:baixoNdwi,
    ha_ref_aer_alto_mndwi_disponivel:altoMndwi,
    ha_ref_aer_nao_alto_mndwi_disponivel:baixoMndwi,
    estado:'EXPLORATORIO_SEM_VALIDACAO_INDEPENDENTE'
  });

  // Camadas desligadas por padrão: comparação visual das MESMAS posições.
  Map.addLayer(imagem.select(['SR_B4','SR_B3','SR_B2'])
    .multiply(0.0000275).add(-0.2).clip(aoi),
    {min:0.02,max:0.25,gamma:1.2}, item.id+' RGB', false);
  Map.addLayer(referencia.selfMask().clip(aoi),
    {palette:['A8AAB4']},item.id+' MapBiomas anual',false);
  Map.addLayer(base.and(qaAgua).selfMask().clip(aoi),
    {palette:['F8D36F']},item.id+' QA_PIXEL agua',false);
  Map.addLayer(base.and(aerAlto).selfMask().clip(aoi),
    {palette:['EC8059']},item.id+' aerosol alto',false);
  Map.addLayer(base.and(aerInterpolado).selfMask().clip(aoi),
    {palette:['B785E0']},item.id+' aerosol interpolado',false);
  Map.addLayer(ndwiDisponivel.and(ndwiNaoPositivo).selfMask().clip(aoi),
    {palette:['17557D']},item.id+' NDWI nao positivo',false);
  Map.addLayer(mndwiDisponivel.and(mndwiNaoPositivo).selfMask().clip(aoi),
    {palette:['1976AA']},item.id+' MNDWI nao positivo',false);
  Map.addLayer(base.and(aerAlto).and(ndwiNaoPositivo).selfMask().clip(aoi),
    {palette:['E83B34']},item.id+' cruzamento alto x NDWI',false);

  return registro;
}

var saida = ee.FeatureCollection(CENAS.map(diagnosticar));
print('CUIDAÍ — ETAPA 10 / cinco cenas — cruzamento espacial exploratório:',saida);
print('Compare pct_*_com_aer_alto versus pct_*_sem_aer_alto.');
print('ATENÇÃO: interpolado != alto; QA != validação de campo.');
print('Percentuais usam subgrupos definidos na referência anual e com índice disponível.');

Export.table.toDrive({
  collection:saida,
  description:'CUIDAI_AGUA_ETAPA10_CRUZAMENTO_ESPACIAL_QA_AEROSOL',
  folder:'CUIDAI_AGUA',
  fileNamePrefix:'cuidai-agua-cruzamento-espacial-qa-aerosol-2023-2025',
  fileFormat:'CSV',
  selectors:[
    'scene_id','papel','data','ano_referencia_mapbiomas',
    'processing_level','cloud_cover_cena_pct','cloud_cover_land_pct',
    'sun_elevation_graus',
    'area_ref_qa_valida_ha','area_ref_ndwi_disponivel_ha',
    'area_ref_mndwi_disponivel_ha',
    'pct_ref_qa_pixel_agua','pct_ref_sr_aerosol_agua',
    'pct_ref_qa_e_sr_aerosol_agua','pct_ref_aer_recuperacao_valida',
    'pct_ref_aer_interpolado','pct_ref_aer_alto',
    'pct_ref_ndwi_nao_positivo','pct_ref_mndwi_nao_positivo',
    'ha_ref_aer_alto_ndwi_nao_positivo',
    'ha_ref_aer_nao_alto_ndwi_nao_positivo',
    'ha_ref_aer_alto_mndwi_nao_positivo',
    'ha_ref_aer_nao_alto_mndwi_nao_positivo',
    'pct_ndwi_nao_positivo_com_aer_alto',
    'pct_ndwi_nao_positivo_sem_aer_alto',
    'pct_mndwi_nao_positivo_com_aer_alto',
    'pct_mndwi_nao_positivo_sem_aer_alto',
    'area_ref_qa_agua_ndwi_nao_positivo_ha',
    'area_ref_qa_agua_mndwi_nao_positivo_ha',
    'ha_ref_aer_alto_ndwi_disponivel',
    'ha_ref_aer_nao_alto_ndwi_disponivel',
    'ha_ref_aer_alto_mndwi_disponivel',
    'ha_ref_aer_nao_alto_mndwi_disponivel',
    'estado'
  ]
});
