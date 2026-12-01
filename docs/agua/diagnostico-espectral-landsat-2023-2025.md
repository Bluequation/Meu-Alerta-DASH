# Diagnóstico espectral Landsat — Açude São José III

**Data da execução:** 1º de dezembro de 2026  
**Projeto Earth Engine:** `cuidai-agua`  
**Geometria:** import `geometry` do `02_Imagem_Cheia_2026`, conferido no editor como polígono de **411 vértices**.  
**Script executado:** `scripts/earth-engine/09-diagnostico-espectral-landsat.js`  
**CSV exportado:** `public/data/cuidai-agua-diagnostico-espectral-landsat-2023-2025.csv` (cinco cenas, 34 colunas).  
**Referência contextual:** classe anual de água do MapBiomas; não é verdade de campo nem confirma água na data exata da cena.

## Resultado resumido

As bandas `SR_B3`, `SR_B5` e `SR_B6` foram convertidas para reflectância de superfície com fator `0,0000275` e offset `−0,2`. Os percentis abaixo são calculados somente nos pixels válidos que pertencem à classe anual de água do MapBiomas no polígono. As áreas dos índices são calculadas na AOI com limiar `> 0`, mantido apenas para comparação diagnóstica com a série existente.

| Cena | Água anual MapBiomas válida (ha) | NDWI > 0 (ha) | MNDWI > 0 (ha) | Mediana verde / NIR / SWIR1 | Mediana NDWI / MNDWI | QA_PIXEL água na referência | Aerosol interpolado / alto na referência | Nuvens da cena |
|---|---:|---:|---:|---|---|---:|---:|---:|
| LC09 — 17/11/2023 | 147,708 | 33,761 | 0,089 | 0,0344 / 0,0380 / 0,0415 | −0,0214 / −0,0769 | 88,58% | 88,69% / 80,12% | 3,06% |
| LC09 — 15/08/2024 | 145,893 | 1,960 | 154,198 | 0,0304 / 0,0330 / 0,0183 | −0,0332 / 0,2481 | 96,39% | 88,83% / 10,68% | 0,65% |
| LC08 — 24/09/2024 | 145,893 | 69,831 | 130,220 | 0,0422 / 0,0434 / 0,0393 | −0,0058 / 0,0428 | 96,57% | 88,61% / 57,91% | 0,30% |
| LC08 — 30/11/2025 | 148,118 | 0,178 | 0,000 | 0,0331 / 0,0415 / 0,0503 | −0,0973 / −0,1964 | 84,98% | 88,99% / 98,62% | 8,97% |
| LC09 — 08/12/2025 (controle) | 148,118 | 114,824 | 106,625 | 0,0279 / 0,0269 / 0,0278 | 0,0586 / 0,0333 | 89,90% | 88,76% / 4,68% | 8,65% |

A AOI tem 213,395 ha e 212,392 ha foram QA-válidos em cada cena (99,53%). A coluna de nuvens é metadado da cena inteira, não cobertura de nuvens calculada especificamente sobre o açude. A referência anual válida variou de 145,893 a 148,118 ha.

## Cenas prioritárias

### LC09 de 17/11/2023

Na mediana da referência anual, a reflectância verde (0,0344) é menor que NIR (0,0380) e SWIR1 (0,0415). Isso resulta em medianas negativas para ambos os índices e ajuda a explicar por que o limiar fixo zero classifica pouca água: 33,761 ha por NDWI e 0,089 ha por MNDWI, enquanto a classe anual de referência cobre 147,708 ha. Dentro dessa referência, 22,74% têm NDWI positivo e 0% têm MNDWI positivo.

Ao mesmo tempo, 88,58% dos pixels da referência recebem o indicador de água `QA_PIXEL`, mas 80,12% recebem nível alto de aerossol e 88,69% têm aerossol interpolado. A imagem tem apenas 3,06% de nuvens no metadado global. A combinação é compatível com uma dificuldade de recuperação de aerossol/reflectância sobre água escura, mas os percentuais não mostram a localização exata dos pixels nem provam que essa seja a causa da divergência.

Os percentis 10 das três bandas na referência são positivos (verde 0,0276; NIR 0,0284; SWIR1 0,0328). Portanto, o CSV não mostra reflectância negativa disseminada na distribuição dessa referência. Isso não exclui valores negativos localizados abaixo do percentil 10. A auditoria anterior, que contou diretamente pixels negativos nas três bandas em toda a AOI QA-válida, registrou 0% em cada banda para esta cena.

### LC08 de 30/11/2025

A mediana verde (0,0331) é inferior à NIR (0,0415) e à SWIR1 (0,0503), levando a NDWI mediano −0,0973 e MNDWI mediano −0,1964. Quase nenhum pixel satisfaz `NDWI > 0` (0,178 ha) e nenhum satisfaz `MNDWI > 0`, apesar de a referência anual válida ter 148,118 ha.

Os indicadores de qualidade são especialmente anômalos nessa referência: 98,62% têm nível alto de aerossol e 88,99% têm aerossol interpolado. O metadado aponta 8,97% de nuvens na cena. Ainda assim, 84,98% da referência anual é identificada como água pelo bit de água de `QA_PIXEL`, equivalente a 125,870 ha no recorte. Essa divergência entre os índices e a flag independente de água reforça a necessidade de revisar a resposta espectral/correção atmosférica e as máscaras por pixel; a flag QA também não é observação de campo.

Os percentis 10 de verde (0,0282), NIR (0,0338) e SWIR1 (0,0435) também são positivos. A auditoria anterior encontrou 0% de reflectâncias negativas em cada banda na AOI QA-válida. Assim, reflectâncias negativas generalizadas não explicam os índices quase nulos nesta cena. O nível de aerossol alto e a interpolação são uma hipótese mais diretamente apoiada pelos indicadores exportados, embora a associação espacial exata ainda precise ser examinada.

## Comparação NDWI × MNDWI e controle

- **15/08/2024:** SWIR1 mediano (0,0183) é bem menor que verde (0,0304), gerando MNDWI mediano positivo (0,2481) e área de 154,198 ha. NIR é um pouco maior que verde, o NDWI mediano é negativo (−0,0332) e a área pelo NDWI fica em 1,960 ha. Isso mostra uma resposta muito diferente à banda substituída no MNDWI; não valida por si só a área maior.
- **24/09/2024:** os valores medianos de verde e NIR são próximos (0,0422 e 0,0434), deixando o NDWI próximo de zero (−0,0058); SWIR1 é um pouco menor que verde (0,0393) e o MNDWI é positivo (0,0428). O resultado é 69,831 ha por NDWI e 130,220 ha por MNDWI. A referência anual é identificada como água pelo `QA_PIXEL` em 96,57%; aerosol alto ocorre em 57,91% dela. Deve-se revisar as máscaras visuais e dados da aquisição, sem trocar o índice ou limiar.
- **Controle de 08/12/2025:** as três medianas de reflectância são próximas (0,0279, 0,0269, 0,0278), ambos os índices têm mediana positiva e as áreas ficam mais próximas: 114,824 ha (NDWI) e 106,625 ha (MNDWI). O nível alto de aerossol na referência é 4,68%, muito menor que em 30/11. É um contraste útil com a cena suspeita, mas a cena de controle é de outro sensor e oito dias depois; não é observação simultânea nem verdade de campo.

O bit 7 de `QA_PIXEL` e os bits de aerossol são resultados de algoritmos de qualidade/máscara. A documentação do Earth Engine descreve bit 7 como “water”; em `SR_QA_AEROSOL`, bit 2 indica pixel de água, bit 5 aerossol interpolado e bits 6–7 nível de aerossol. Nenhuma dessas classificações valida área inundada por si só. Consulte as referências técnicas ao final.

## Hipóteses sustentadas pelos dados

1. **Interferência da recuperação de aerossol nas duas cenas críticas — hipótese prioritária.** Os indicadores exportados mostram proporções muito altas de aerossol interpolado em ambas as referências anuais e nível alto de aerossol em 80,12% (2023) e 98,62% (2025). A USGS documenta que a recuperação de aerossol pode falhar em pixels aquáticos e que valores altos podem ser propagados a pixels de água próximos, produzindo trilhas escuras e sobrecorreção; resultados abaixo de zero também podem ocorrer. A documentação torna o mecanismo plausível, não prova que ocorreu nesses pixels específicos.
2. **Sensibilidade distinta dos índices às bandas e ao limiar fixo.** O comportamento de agosto de 2024 mostra que apenas trocar NIR por SWIR1 no denominador/matemática do índice altera muito a fração acima de zero. Em 17/11/2023 e 30/11/2025, as medianas de ambas as bandas comparadas são maiores que verde, então os índices ficam negativos. NDWI e MNDWI não devem ser tratados como equivalentes nem o sinal zero como limiar universal de água.
3. **Nebulosidade global isolada não explica a discrepância.** A cena de 2023 tem apenas 3,06% de nuvens na cena inteira e ainda assim indicadores de aerossol anômalos na referência; em 2025 há mais nuvens (8,97%), mas a porcentagem global não revela se nuvem, sombra ou adjacência afeta o reservatório.
4. **Diferença temporal/resolução limita a comparação com Sentinel‑2.** A prévia Sentinel‑2 de 17/11/2023 é do mesmo dia segundo a série já publicada; a prévia de 2025 usada na comparação é de 28/11, dois dias antes. A comparação em 2025 não é simultânea. Sentinel‑2 (10 m) e Landsat (30 m) também misturam água e margens de modo diferente nos pixels; a série de comparação não é validação independente.
5. **Reflectância negativa generalizada não é apoiada.** A auditoria anterior contou 0% de reflectância negativa em B3/B5/B6, depois da máscara QA, para as cinco cenas na AOI. Na auditoria atual, os percentis 10 das três reflectâncias na referência anual são todos positivos. Pequenos agrupamentos abaixo desse percentil não podem ser descartados pela tabela de percentis, mas não aparecem como problema generalizado.

## Limitações

- MapBiomas é uma classe anual e serve somente de recorte contextual para resumir pixels; não confirma que cada pixel estava coberto por água na hora da aquisição.
- As áreas NDWI/MNDWI usam limiar `> 0`; não foi feito ajuste ou seleção de novo limiar. Resultados não são área validada do reservatório.
- `QA_PIXEL`/`SR_QA_AEROSOL` são flags automatizadas e não medições de cota, profundidade ou nível d'água.
- A estatística espectral são percentis agregados; ela não preserva localização, conectividade, forma nem distribuição espacial dos pixels.
- O diagnóstico atual não exporta o percentual direto de reflectâncias negativas; esse dado vem da auditoria 08, cujo CSV foi preservado e não foi substituído.
- Percentuais de `CLOUD_COVER` são metadados globais. Não calculam nuvens sobre a AOI.
- Não foram coletadas neste diagnóstico medições simultâneas de campo, cota/volume da COGERH ou máscara de água de alta resolução validada.

## Próximos testes recomendados

1. Mapear pixel a pixel a interseção entre RGB, água de `QA_PIXEL`, níveis/interpolação de `SR_QA_AEROSOL`, NDWI/MNDWI e a referência anual; inspecionar se as áreas de índices negativos coincidem espacialmente com aerossol interpolado/alto, nuvens, sombra ou margem.
2. Exportar para as cinco cenas os DN originais, reflectância escalada, `SR_QA_AEROSOL` completo, `QA_PIXEL`, distância até nuvem, ângulos solares, `PROCESSING_LEVEL` e metadados de precisão geométrica. Conferir especificamente pixels NoData/fill e vizinhanças de nuvem.
3. Comparar reflectância de superfície Collection 2 com reflectância TOA para os mesmos pixels e datas, como diagnóstico da correção atmosférica; não substituir os valores da série de produção.
4. Revisar prévias Landsat/Sentinel‑2 em grade comum de 30 m e recorte idêntico. Para 30/11/2025, adquirir outras cenas próximas temporalmente e separar diferença de data de diferença de sensor.
5. Fazer amostragem/validação independente (observação de campo ou nível/cota em data compatível) antes de avaliar limiar, regra de classificação ou conversão de área.

Nenhum valor da série de 96 cenas, das 137 imagens publicadas, da série anual MapBiomas ou do polígono foi alterado. Este arquivo e o CSV são resultados exploratórios adicionais; não estabelecem novo limiar e não substituem os registros originais.

## Fontes técnicas

- Earth Engine Data Catalog, [Landsat 8 Collection 2 Level 2 — bandas, escalas e flags QA](https://developers.google.com/earth-engine/datasets/catalog/LANDSAT_LC08_C02_T1_L2/).
- USGS, [Landsat Collection 2 Known Issues — sobrecorreção de aerossol, flags de QA e artefatos em água](https://www.usgs.gov/landsat-missions/landsat-collection-2-known-issues).
- USGS, [valores negativos em produtos Landsat Surface Reflectance sobre água](https://www.usgs.gov/faqs/why-are-negative-values-observed-over-water-some-landsat-surface-reflectance-products).
- Registro da auditoria anterior: `docs/agua/auditoria-ndwi-mndwi-landsat-sao-jose-iii.md`.
