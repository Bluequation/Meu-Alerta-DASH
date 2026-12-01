# Auditoria exploratória NDWI/MNDWI — Açude São José III

**Data da auditoria:** 1º de dezembro de 2026  
**Projeto Earth Engine:** `cuidai-agua`  
**Geometria:** import `geometry` do script `02_Imagem_Cheia_2026`, polígono original com 411 vértices.  
**CSV de origem:** `public/data/cuidai-agua-sao-jose-iii-cenas-2023-2026.csv` (preservado, sem alterações).  
**Resultado exportado:** `public/data/cuidai-agua-auditoria-landsat-ndwi-mndwi.csv`.

## Escopo e método

Foram auditadas quatro cenas Landsat com áreas NDWI discrepantes e uma cena de controle. A auditoria recalculou, para cada cena, as áreas com `NDWI > 0` e `MNDWI > 0`, reflectâncias negativas em verde (`SR_B3`), NIR (`SR_B5`) e SWIR1 (`SR_B6`), cobertura válida pela máscara QA, e nebulosidade global informada no metadado da cena.

As bandas Landsat Collection 2 Level 2 foram convertidas com fator `0,0000275` e offset `−0,2`. Foram mascarados os bits 0–5 de `QA_PIXEL` e pixels saturados em `QA_RADSAT`. As fórmulas foram calculadas explicitamente para não aplicar a máscara implícita de `normalizedDifference()` a reflectâncias negativas.

## Resultados

| Landsat | NDWI > 0 (ha) | MNDWI > 0 (ha) | Sentinel‑2 próximo | QA válido | Negativas B3/B5/B6 |
|---|---:|---:|---:|---:|---:|
| LC09 — 17/11/2023 | 33,761 | 0,089 | 130,285–130,553 ha no mesmo dia | 99,53% | 0% / 0% / 0% |
| LC09 — 15/08/2024 | 1,960 | 154,198 | 143,598–145,914 ha em 13/08 (2 dias antes) | 99,53% | 0% / 0% / 0% |
| LC08 — 24/09/2024 | 69,831 | 130,220 | 139,319–139,759 ha em 22/09 (2 dias antes) | 99,53% | 0% / 0% / 0% |
| LC08 — 30/11/2025 | 0,178 | 0,000 | 131,650–133,498 ha em 28/11 (2 dias antes) | 99,53% | 0% / 0% / 0% |
| LC09 — 08/12/2025 (controle) | 114,824 | 106,625 | Sem comparação Sentinel‑2 no mesmo dia | 99,53% | 0% / 0% / 0% |

A área da geometria é **213,395 ha**; a área com pixels QA válidos é **212,392 ha** nas cinco cenas. `nuvens_cena_pct` varia de 0,30% a 8,97%, mas é um metadado para a cena inteira, não uma estimativa de nuvem sobre o açude.

## Conclusões e revisão recomendada

1. **Revisão prioritária — 17/11/2023 e 30/11/2025.** Ambos os índices Landsat indicam pouca ou nenhuma água, enquanto as cenas Sentinel‑2 mais próximas indicam aproximadamente 130–133 ha. A auditoria não encontrou reflectâncias negativas nas bandas examinadas nem baixa cobertura QA que explique, por si só, essas áreas Landsat.
2. **Revisão prioritária — 15/08/2024.** NDWI (`1,960 ha`) diverge fortemente do MNDWI (`154,198 ha`) e do Sentinel‑2 de 13/08. O MNDWI se aproxima do valor Sentinel‑2, mas isso não o valida nem autoriza substituir o NDWI.
3. **Revisão — 24/09/2024.** O NDWI (`69,831 ha`) é menor que o MNDWI (`130,220 ha`) e o Sentinel‑2 de 22/09 (`139,319–139,759 ha`). O MNDWI é mais próximo, porém continua sem validação de campo.
4. **Controle — 08/12/2025.** Os dois índices indicam áreas relativamente próximas (diferença de 8,199 ha). É um controle operacional útil, mas ocorreu oito dias depois da cena suspeita de 30/11; não é comparação simultânea.
5. **Reflectâncias negativas.** Nenhuma ocorrência foi detectada nas três bandas dentro da AOI, após máscara QA, nas cinco cenas. Isso não confirma que o produto Landsat nunca apresente valores negativos: a USGS documenta artefatos negativos sobre água associados à correção atmosférica e ao baixo sinal de reflectância da água. Nesta auditoria, porém, esse mecanismo não explica as divergências medidas.

## Limites científicos e decisão

NDWI e MNDWI são índices espectrais distintos: o primeiro usa verde e NIR; o segundo usa verde e SWIR1. Um limiar fixo `> 0` é apenas uma hipótese de classificação. Turbidez, água rasa, vegetação aquática, sombra, mistura de água e solo no pixel, correção atmosférica e diferenças temporais entre sensores podem alterar os resultados. Landsat tem pixels de 30 m, enquanto as referências Sentinel‑2 do CSV foram processadas a 10 m; as áreas não são medidas perfeitamente equivalentes.

Esta auditoria **não calibra** limiar nem determina área verdadeira. O CSV principal de 96 cenas, as 137 imagens/publicações, a série MapBiomas e o polígono original foram preservados. Os cinco registros são diagnósticos exploratórios e devem permanecer identificados como não validados até comparação de reflectância/pixels, revisão visual das cenas e validação independente (por exemplo, nível/cota ou observação de campo).

## Referência técnica

- USGS, [Why are negative values observed over water in some Landsat Surface Reflectance products?](https://www.usgs.gov/faqs/why-are-negative-values-observed-over-water-some-landsat-surface-reflectance-products).
- USGS, [How do I use a scale factor with Landsat Level-2 science products?](https://www.usgs.gov/faqs/how-do-i-use-a-scale-factor-landsat-level-2-science-products).