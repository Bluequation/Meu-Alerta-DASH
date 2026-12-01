# CUIDAÍ | Água — etapa 10: cruzamento espacial Landsat (QA × aerossol × NDWI/MNDWI)

**Situação em 01/12/2026:** protocolo e script publicados, **não executados ainda no Earth Engine**. Não existem resultados novos da etapa 10 neste repositório. **Não declarar validação científica concluída.**

- Projeto Earth Engine: `cuidai-agua`
- Script: `scripts/earth-engine/10-cruzamento-espacial-qa-aerosol-indices.js`
- Geometria: variável importada `geometry` com **411 vértices**, preservada de `02_Imagem_Cheia_2026`.
- Fonte de dados já analisada: `public/data/cuidai-agua-diagnostico-espectral-landsat-2023-2025.csv`.
- Exportação futura, *somente quando o script for executado*: `cuidai-agua-cruzamento-espacial-qa-aerosol-2023-2025.csv`.
- Cenas: quatro em revisão e uma cena de controle. **A produção (96 cenas), a classe MapBiomas, as prévias e os valores publicados permanecem intactos.**

## 1. O que já sabemos (CSV da etapa 9)

| Cena | NDWI > 0 (ha) | MNDWI > 0 (ha) | Água QA_PIXEL na referência (%) | Aerossol interpolado na referência (%) | Aerossol alto na referência (%) |
| --- | ---: | ---: | ---: | ---: | ---: |
| LC09 · 17/11/2023 | 33,76 | 0,09 | 88,58 | 88,69 | 80,12 |
| LC09 · 15/08/2024 | 1,96 | 154,20 | 96,39 | 88,83 | 10,68 |
| LC08 · 24/09/2024 | 69,83 | 130,22 | 96,57 | 88,61 | 57,91 |
| LC08 · 30/11/2025 | 0,18 | 0,00 | 84,98 | 88,99 | 98,62 |
| LC09 · 08/12/2025, controle | 114,82 | 106,63 | 89,90 | 88,76 | 4,68 |

### Leitura cautelosa

1. As cenas de 17/11/2023 e 30/11/2025 têm proporções particularmente altas de aerossol **alto** (80,12% e 98,62%), NDWI/MNDWI baixos e grande discrepância em relação ao indicador de água de QA_PIXEL. São candidatas para investigar erro de correção atmosférica, não cenas comprovadamente erradas.
2. A proporção de aerossol **interpolado** fica próxima de **89% nas cinco cenas**, inclusive na de controle. Essa flag, isoladamente, **não discrimina** as cenas mais problemáticas.
3. Em 15/08/2024, NDWI é próximo de zero, mas MNDWI indica 154,20 ha, mesmo com apenas 10,68% de aerossol alto na referência. Portanto, aerossol alto **não é explicação necessária para todo NDWI baixo**. A sensibilidade dos índices a bandas e limiar é outra hipótese.
4. As flags `QA_PIXEL` (água) e `SR_QA_AEROSOL` (água) também divergem amplamente; como ambas derivam do processamento do mesmo produto, **não são validação independente**.
5. A referência MapBiomas é **anual** e não comprova presença de água no momento da aquisição. Os valores NDWI/MNDWI usam limiar fixo `> 0` para diagnóstico, não classificação validada.

## 2. Pergunta testável

> Dentro dos pixels QA-válidos e da classe **anual** de água do MapBiomas, a proporção de pixels com `NDWI ≤ 0` ou `MNDWI ≤ 0` é maior naqueles marcados com aerossol **alto** do que naqueles sem aerossol alto?

A etapa 10 calcula a proporção separadamente nos dois subgrupos, por cena, para **NDWI e MNDWI**, usando a mesma geometria e escala de 30 m. Para ambos, apresenta os denominadores reais (área em que cada índice está disponível). Também cruza QA_PIXEL água com índices não positivos e sumariza flags de recuperação válida, interpolação e água de `SR_QA_AEROSOL`.

**Atenção:** um subgrupo sem pixels não pode ter percentual interpretável; o resultado será nulo/vazio, não 0%. Ausência de associação espacial enfraquece a hipótese específica de aerossol alto para aquele índice/cena. Associação positiva mantém a hipótese plausível, mas **não determina causalidade** nem dispensa controle de nuvens/sombra, mistura de margens, turbidez, diferenças de sensores e qualidade de correção atmosférica.

## 3. Como executar no Google Earth Engine

1. Abrir o projeto `cuidai-agua` no editor do Earth Engine e carregar o script `02_Imagem_Cheia_2026` para identificar o import original `geometry`.
2. Copiar o conteúdo de `scripts/earth-engine/10-cruzamento-espacial-qa-aerosol-indices.js` para novo script no **mesmo projeto**, mantendo o import original `geometry`. Não redesenhar o polígono.
3. Executar com **Run**. No console, verificar o `FeatureCollection` de **cinco cenas** e conferir os denominadores (áreas QA-válidas na classe anual).
4. Selecionar duas ou mais camadas do **mesmo ID de cena** no mapa, começando por `QA_PIXEL agua`, `aerosol alto`, `NDWI nao positivo` e `cruzamento alto x NDWI`; comparar também a cena de controle.
5. Em **Tasks**, executar a exportação CSV para o Drive, pasta `CUIDAI_AGUA`, prefixo `cuidai-agua-cruzamento-espacial-qa-aerosol-2023-2025`.
6. Analisar o CSV exportado **antes de alterar qualquer resultado ou texto público**. Após conferir cinco linhas e limites dos indicadores, publicar o CSV novo em `public/data/` (não sobrescrever qualquer CSV anterior).

## 4. Critérios para interpretar o novo CSV

- Conferir `area_ref_qa_valida_ha`, `area_ref_ndwi_disponivel_ha` e `area_ref_mndwi_disponivel_ha`. Valores menores podem sinalizar dados/máscaras faltantes. Não concluir taxa de erro quando o denominador de um subgrupo é zero.
- Comparar `pct_ndwi_nao_positivo_com_aer_alto` com `pct_ndwi_nao_positivo_sem_aer_alto`, e o par equivalente para MNDWI **na mesma cena**. As porcentagens são condicionais a cada subgrupo, não áreas totais.
- Repetir a leitura nas cenas de 2024 e na de controle. A hipótese não deve ser escolhida apenas porque ajusta o caso de 2025.
- Verificar as camadas RGB, QA, MapBiomas anual e cruzamentos no mapa. Percentis e cruzamentos agregados não revelam conectividade nem a borda do reservatório.
- Se a associação existir, o passo seguinte será comparar reflectância **TOA × SR** nas **mesmas posições e datas**, exportar estatísticas por subgrupo e avaliar possíveis efeitos atmosféricos. Essa comparação ainda não foi executada.
- Validação independente de área superficial requer referência contemporânea (cota/área validada ou observações de campo); `QA_PIXEL`, MapBiomas anual e um outro índice não são verdade de campo.
- Nenhum teste acima autoriza substituir `NDWI > 0` nem transformar área em volume sem curva cota–área–volume validada.

## Referências metodológicas

- Earth Engine, [Landsat 9 Collection 2 Tier 1 Level 2 — fatores, bandas e bits de QA](https://developers.google.com/earth-engine/datasets/catalog/LANDSAT_LC09_C02_T1_L2).
- USGS, [Landsat Collection 2 Quality Assessment Bands](https://www.usgs.gov/landsat-missions/landsat-collection-2-quality-assessment-bands).
- USGS, [Landsat Collection 2 Known Issues](https://www.usgs.gov/landsat-missions/landsat-collection-2-known-issues).
- Evidência interna da etapa 9: `docs/agua/diagnostico-espectral-landsat-2023-2025.md`.
