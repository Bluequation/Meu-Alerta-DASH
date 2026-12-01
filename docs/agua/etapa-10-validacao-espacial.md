# CUIDAÍ | Água — Etapa 10 de cruzamento espacial Landsat

Em 1º de dezembro de 2026, o Google Earth Engine processou quatro cenas sob revisão e uma de controle no projeto `cuidai-agua`. A execução usou o import `geometry` do script `02_Imagem_Cheia_2026`, conferido no editor como polígono de 411 vértices. O diagnóstico foi executado no editor sem salvar sobre o script original. A tarefa exportou o [CSV das cinco cenas](../../public/data/cuidai-agua-cruzamento-espacial-qa-aerosol-2023-2025.csv) para o Drive.

## Método e conferência da exportação

O [script da Etapa 10](../../scripts/earth-engine/10-cruzamento-espacial-qa-aerosol-indices.js) cruza as máscaras na mesma posição, à escala de 30 m, dentro da classe anual de água do MapBiomas e da máscara QA das etapas 8 e 9. As cenas Landsat Collection 2 Tier 1 são do nível L2SP. NDWI usa verde e NIR, e MNDWI usa verde e SWIR1. Para cada índice disponível, o script calcula a área com índice ≤ 0, separada pelo nível alto de aerossol (código 3 em `SR_QA_AEROSOL`). A categoria sem aerossol alto inclui os níveis climatológico, baixo e médio. As taxas usam área em hectares como peso. Na preparação da execução, o contorno para visualização foi passado explicitamente como coleção de feições e os quatro denominadores das taxas condicionais foram incluídos no CSV.

O CSV tem cinco IDs únicos e 34 colunas, sem campos vazios. Em cada cena, as áreas com NDWI e MNDWI disponíveis coincidem com a área válida da referência anual (145,893 a 148,118 ha). Os dois grupos de aerossol somam essa área para ambos os índices e todos os denominadores são positivos. As taxas foram recalculadas a partir das áreas exportadas. Os percentuais respeitam seus limites e as interseções com QA_PIXEL cabem nas respectivas máscaras.

As áreas de referência, as flags de QA e aerossol e os complementos das taxas de índices positivos coincidem com a [Etapa 9](diagnostico-espectral-landsat-2023-2025.md). A [Etapa 8](auditoria-ndwi-mndwi-landsat-sao-jose-iii.md) e a Etapa 9 concordam nas áreas acima do limiar no polígono inteiro. A Etapa 8 registrou 0% de reflectâncias negativas em verde, NIR e SWIR1 na área válida pelo QA. A Etapa 10 usa como denominador a classe anual dentro do polígono, que é menor que a área total.

## Resultados por cena

Os pares da tabela seguem a ordem **com / sem aerossol alto**. As diferenças são a primeira taxa menos a segunda, em pontos percentuais. A área de cada grupo foi igual para os dois índices nas cinco cenas.

| Cena | Área com / sem (ha) | NDWI ≤ 0 (%) | Δ NDWI (p.p.) | MNDWI ≤ 0 (%) | Δ MNDWI (p.p.) |
| --- | ---: | ---: | ---: | ---: | ---: |
| LC09 · 17/11/2023 | 118,34 / 29,36 | 76,89 / 78,76 | −1,87 | 100,00 / 100,00 | 0,00 |
| LC09 · 15/08/2024 | 15,58 / 130,31 | 98,86 / 98,70 | +0,16 | 5,13 / 0,92 | +4,21 |
| LC08 · 24/09/2024 | 84,48 / 61,41 | 54,46 / 51,55 | +2,91 | 15,12 / 12,12 | +3,00 |
| LC08 · 30/11/2025 | 146,07 / 2,05 | 99,88 / 100,00 | −0,12 | 100,00 / 100,00 | 0,00 |
| LC09 · 08/12/2025 (controle) | 6,93 / 141,18 | 46,04 / 21,32 | +24,72 | 65,31 / 27,82 | +37,49 |

O cruzamento com QA_PIXEL mostra quanto da área marcada como água pelo bit 7, dentro da referência anual, teve índice não positivo. A flag de água de `SR_QA_AEROSOL` cobre de 0 a 12,74% da referência anual, frente a 84,98–96,57% para QA_PIXEL. São classificações automatizadas do produto, com funções diferentes.

| Cena | QA_PIXEL marcou água na referência | NDWI ≤ 0 nessa área (ha / %) | MNDWI ≤ 0 nessa área (ha / %) |
| --- | ---: | ---: | ---: |
| 17/11/2023 | 88,58% | 97,26 / 74,33% | 130,85 / 100,00% |
| 15/08/2024 | 96,39% | 138,75 / 98,67% | 0,18 / 0,13% |
| 24/09/2024 | 96,57% | 72,67 / 51,58% | 15,49 / 10,99% |
| 30/11/2025 | 84,98% | 125,69 / 99,86% | 125,87 / 100,00% |
| 08/12/2025 (controle) | 89,90% | 18,34 / 13,77% | 32,59 / 24,48% |

## Interpretação

- **17/11/2023 e 30/11/2025.** A divergência com QA_PIXEL é ampla e confirma a necessidade de revisão dos dois índices. O aerossol alto ocupa 80,12% e 98,62% da referência, respectivamente, mas as taxas condicionais mostram MNDWI não positivo em 100% dos dois grupos nas duas datas e NDWI não positivo ligeiramente menos frequente no grupo alto. Isso enfraquece a hipótese específica de que a flag de aerossol alto explique a divergência entre os pixels. Em 30/11, o grupo sem a flag cobre só 2,05 ha e o NDWI está próximo de 100% nos dois grupos, limitando o poder de comparação.
- **Cenas de 2024.** Em agosto, NDWI foi não positivo em quase todo o recorte nos dois grupos, enquanto MNDWI foi principalmente positivo. Isso reforça a sensibilidade à escolha de NIR ou SWIR1 já observada na Etapa 9. Em setembro, as taxas de ambos os índices sobem cerca de 3 pontos no grupo com aerossol alto. As diferenças são descritivas e pequenas diante da distância entre os índices na mesma cena.
- **Controle de 08/12/2025.** As maiores diferenças condicionais aparecem no controle, onde o grupo de aerossol alto ocupa apenas 6,93 ha (4,68% da referência). Há associação local para ambos os índices nessa cena. O contraste varia entre aquisições e não distingue, sozinho, as cenas críticas. O controle usa Landsat 9 e foi adquirido oito dias após a cena crítica Landsat 8.
- **Correção atmosférica.** Uma contribuição da correção atmosférica permanece inconclusiva. O aerossol interpolado cobre 88,61–88,99% da referência em todas as cenas e a flag de recuperação válida cobre 0–0,72%. A USGS documenta incertezas na recuperação de aerossol sobre água. O cruzamento mede coincidências em pixels da mesma cena, sem controlar localização na margem, sombra, mistura de pixels, turbidez ou outras diferenças de aquisição. Não permite atribuição causal.

## Encerramento

O cruzamento espacial, a exportação e as checagens de consistência estão concluídos. Os valores de área continuam preliminares. A classe anual do MapBiomas, as prévias RGB e as flags QA não fornecem uma área independente na data da aquisição. Os avisos do painel já comunicam essa indisponibilidade e a revisão das quatro cenas, e os percentuais exibidos nas duas cenas críticas foram reproduzidos. A Etapa 10 não motivou mudança nos avisos, limiares, valores ou imagens de produção.

Para validar a área, falta uma referência contemporânea independente, como um contorno de água verificado ou uma cota vinculada a uma curva cota–área validada. Caso seja necessário atribuir a divergência à correção atmosférica, o teste específico é comparar reflectância no topo da atmosfera e na superfície nos mesmos pixels das cenas críticas, considerando margens e pixels de água aberta. Essa atribuição não é requisito para encerrar o cruzamento atual.

## Referências

- [Catálogo Landsat 9 Collection 2 Level 2 do Earth Engine](https://developers.google.com/earth-engine/datasets/catalog/LANDSAT_LC09_C02_T1_L2)
- [Problemas conhecidos da Collection 2, USGS](https://www.usgs.gov/landsat-missions/landsat-collection-2-known-issues)
