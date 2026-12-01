# CUIDAÍ | Água — arquitetura inicial

## Reservatório piloto
- Nome: Açude São José III.
- Município: Ipaporanga/CE.
- Capacidade nominal: 9,12 hm³, conforme ficha técnica da COGERH.
- Divergência a confirmar: uma publicação acadêmica anterior registra 7,96 hm³. A capacidade e a curva cota-área-volume vigentes devem ser confirmadas com a COGERH antes de cálculos de volume ou balanço hídrico.
- Área da bacia hidrográfica: 99,35 km².
- Riacho barrado: Riacho São José.
- Coordenadas de referência: -4.8986, -40.7703, obtidas no documento de planejamento hídrico da COGERH.
- A coordenada é um ponto de referência; não substitui o polígono geográfico do espelho d'água.

## Camadas
1. Fontes: COGERH, Open-Meteo, Sentinel-2 L2A Harmonized, Landsat 8/9 C2 L2 e futura estação local.
2. Processamento: máscara de nuvens/sombras, NDWI, área superficial, evaporação de água livre e balanço hídrico.
3. Dados: reservatórios, leituras hidrometeorológicas, cenas processadas e estimativas com metadados de origem.
4. Aplicação: visão geral, ficha do reservatório, satélite, evaporação, meteorologia e relatórios.
5. Saídas: mapa, séries temporais, comparador, PDF e CSV.

## Coleções Firestore previstas
- reservatorios: cadastro e características técnicas.
- leiturasHidrometeorologicas: leituras de estação, com unidade, instante, equipamento e qualidade.
- analisesSuperficie: cenas processadas, área, sensor, cobertura de nuvens, método e imagem de prévia.
- estimativasEvaporacao: lâmina e volume estimados, método, parâmetros, intervalo e incerteza.

A implementação inicial mantém o cadastro do reservatório em configuração tipada e consulta meteorologia diretamente à Open-Meteo. As coleções acima definem o contrato futuro; regras e ingestão do Firestore serão configuradas antes de habilitar gravações.

## Regras de fidelidade
- Nunca preencher indicadores ausentes com números fictícios.
- Separar medição de sensor, dado oficial, estimativa de API, resultado de satélite e simulação.
- Cada série deve guardar fonte, data/hora, unidade, método, resolução e indicador de qualidade.
- Área superficial não equivale a volume armazenado.
- Variação de volume não equivale automaticamente a evaporação.
- ET₀ de referência não deve ser apresentada como evaporação direta de água livre.
- Cálculos volumétricos dependem da área inundada correspondente ao período.
- Estimativas de evaporação precisam de método para água livre e calibração local.

## Sensoriamento remoto
- Sentinel-2 L2A Harmonized é a fonte principal, com resolução de 10 m nas bandas usadas no NDWI e revisita nominal de cinco dias.
- Landsat 8/9 Collection 2 Level-2 complementa a série histórica, com resolução de 30 m nas bandas usadas no NDWI.
- A disponibilidade efetiva depende de cobertura de nuvens, sombras e cenas válidas.
- O processamento registra cobertura válida sobre o AOI, porcentagem de nuvens, limiar NDWI e resolução de cada cena.
- Os limiares NDWI são configuráveis separadamente para Sentinel-2 e Landsat.
- O gráfico do painel filtra um sensor por vez; comparações entre sensores exibem aviso devido às diferenças de resolução e resposta espectral.
- O script scripts/earth-engine/sao-jose-iii-area-series.js exporta uma tabela CSV de área superficial por aquisição.
- O polígono AOI precisa ser delimitado e validado manualmente no Earth Engine antes do primeiro processamento.
- O limiar NDWI inicial é provisório e precisa ser calibrado com imagens e referência de campo.

## Estação futura
Contrato de leitura previsto:
- temperatura do ar (°C);
- umidade relativa (%);
- velocidade e direção do vento (m/s, graus);
- radiação solar (W/m²);
- precipitação (mm);
- pressão atmosférica (hPa);
- nível da água (m);
- temperatura da água (°C, opcional);
- bateria, conectividade, identificação do sensor, instante e qualidade.

A estação não será considerada operacional até instalação, calibração e validação de transmissão.

## Primeira entrega
- Módulo web isolado no painel CUIDAÍ.
- Meteorologia estimada via Open-Meteo.
- Ficha técnica e localização do reservatório.
- Importação de série CSV produzida no Earth Engine.
- A importação CSV inicial fica na sessão do navegador; persistência no Firestore e prévias de imagem serão conectadas em etapa posterior.
- Gráfico com agregação diária, mensal ou anual por mediana.
- Comparação de duas cenas.
- Calculadora transparente de conversão de lâmina evaporada em volume.
- Exportação CSV e impressão para PDF.

## Entrega acelerada — integração MapBiomas Água e COGERH (25/11/2026)

- **COGERH:** o painel mostra uma leitura **datada** do São José III (24/11/2026):
  cota de referência 98,82 m, volume 6,54 hm³, 71,72% da capacidade,
  consultada no Portal Hidrológico do Ceará. NÃO é atualização em tempo real.
  Fonte: https://www.hidro.ce.gov.br/
- **MapBiomas Água:** a Coleção 5 fornece classificação **anual de água
  1985–2025**, com resolução de 30 m. A fonte oficial está documentada em
  https://brasil.mapbiomas.org/iniciativas-e-produtos/agua/mapeamento-anual/tempo-desde-a-ultima-ocorrencia-de-superficie-de-agua/ .
- **Processamento Earth Engine concluído:** o script
  `scripts/earth-engine/04-mapbiomas-agua-serie-anual.js` usa a AOI `geometry`
  preservada, e já produziu a série anual 1985–2025. A execução não substitui
  a validação da AOI contra o máximo histórico de inundação.
- **Ingestão automática no painel:** o CSV real de 41 anos está publicado em
  `public/data/cuidai-agua-sao-jose-iii-mapbiomas.csv`. O painel carrega esse
  arquivo na inicialização, sem upload manual dos visitantes; registros locais
  continuam disponíveis para outras fontes.
- **Importação manual opcional:** CSV via interface, com preservação local dos
  últimos dados importados. O carregamento automático nunca converte
  informação municipal agregada em estimativa do reservatório.
- **Processamento concluído em 25/11/2026:** a operação autenticada
  no Google Earth Engine confirmou o asset MapBiomas Água Coleção 5, a classe 1,
  as bandas 1985–2025 e a AOI original de **411 vértices**. Foram exportados
  **41 registros** e o CSV foi publicado em
  `public/data/cuidai-agua-sao-jose-iii-mapbiomas.csv`.
- **Consistência do CSV:** 41 anos consecutivos (1985–2025), sem valores ausentes,
  negativos, anos duplicados ou áreas acima da AOI aproximada de **213,40 ha**.
  Área anual mapeada de **2025: 148,12 ha**. Área máxima observada
  na série: **184,38 ha (2004)**; mínima: **0,09 ha (1987)**.
  O valor mínimo corresponde aproximadamente a um pixel de 30 m;
  **não deve ser interpretado como prova de seca**.
- **Proveniência do CSV:** SHA-256 do arquivo exportado:
  `c02d6c86f34a0838cd28d800e849ad814a728005193a36f3e8a6b44fcd9ce82a`.
- **Validação científica limitada:** consistência de estrutura e intervalo
  confirmada, mas ainda falta conferir anos de cheia com cartografia oficial,
  avaliar o viés da AOI ajustada à água de 2026 e quantificar incertezas.
  Não utilizar a máscara binária MapBiomas como indicador de cobertura
  observacional; pixels sem classificação positiva não comprovam ausência de água.
- **NÃO concluído:** atualização ao vivo da COGERH, estação instalada,
  estimação calibrada de evaporação, validação hidrológica de campo e publicação
  independente no Firebase Hosting. A compilação por CI valida a aplicação,
  não garante uma publicação do site.

### Integridade: fontes diferentes, grandezas diferentes

- MapBiomas Água: área anual classificada como água (ha); data `YYYY-12-31`
  no CSV é apenas MARCADOR DO ANO, não data de aquisição de uma cena.
- Sentinel-2: área observada na data específica, sob máscara de nuvens.
- COGERH: volume armazenado (hm³), nível/cota (m), percentual (%).
- Open-Meteo: informações meteorológicas estimadas por modelo.
- Evaporação: aguarda taxa tecnicamente validada para superfície de água livre.

## Históricos por fonte e experiência de leitura (25/11/2026)

- **MapBiomas anual** já publicado: a linha usa segmentos retos e marcadores
  em cada um dos 41 anos. O gráfico destaca a maior área, a menor área e
  a observação mais recente, deixando explícito que valores mínimos pequenos
  (por exemplo, 1987) não comprovam seca completa do reservatório.
- **Metodologia** em seção expansível para reduzir excesso de texto sem
  esconder limites científicos da classificação anual.
- **Sentinel-2 e Landsat não são sinônimos de MapBiomas:** seus seletores
  permanecem disponíveis, mas mostram mensagem de ausência enquanto não
  houver cálculos individuais validados. Não são preenchidos com valores
  MapBiomas nem com séries sintéticas.
- **Nova rotina unificada:** `scripts/earth-engine/05-cenas-sentinel-landsat-2023-2026.js`
  calcula áreas provisórias com NDWI > 0 nas cenas reais de 2023 a
  25/11/2026 e exporta os registros de ambas as fontes em um único CSV.
  São usados controle de nuvens/sombras e cobertura espacial mínima de 85%
  dentro da AOI. O limiar NDWI e as áreas carecem de calibração e validação.
  Não interpretar anos/cenas sem observação como área zero.
- **Carregamento futuro:** publicar o arquivo resultante em
  `public/data/cuidai-agua-sao-jose-iii-cenas-2023-2026.csv`.
  O painel já busca essa URL ao iniciar, combina os registros com o histórico
  MapBiomas e mantém filtros independentes.
- **Pendência externa:** o script 05 foi preparado no GitHub, mas não foi
  executado numa sessão autenticada do Earth Engine nesta implementação.
  Portanto, ainda não há série Sentinel-2/Landsat publicada; o build não
  implica processamento satelital.


## Etapa 10 — simulação de evaporação com parâmetros rastreáveis (01/12/2026)

- A aba **Evaporação** foi ampliada para duas entradas alternativas, ambas **exploratórias e não validadas**: (a) lâmina de evaporação de água livre informada manualmente em mm/dia; (b) evaporação de Tanque Classe A informada em mm/dia, multiplicada por coeficiente K igualmente informado, **sem valor padrão arbitrário**.
- O usuário informa a área superficial (ha) ou escolhe **explicitamente** uma área do conjunto Sentinel-2, que continua identificada como classificação NDWI experimental, com data e identificador da aquisição. O programa não converte automaticamente a última cena importada em área assumida.
- Os cálculos supõem **área e taxa diárias constantes**: `V(m³) = E_água_livre(mm/dia) × A(ha) × 10 × dias`. Uma lâmina de 1 mm sobre 1 ha equivale a 10 m³. Duração deve ser um número inteiro de pelo menos um dia; áreas positivas; taxas não negativas; K positivo quando usado.
- O CSV de resultado inclui o método, a área e sua origem (se associada a cena), lâmina, coeficiente e respectivas fontes textuais (se informadas), duração e **aviso explícito de simulação**. Não é registrado em Firestore nem apresentado como medição ou relatório oficial.
- **Não foi implementado um modelo automático de evaporação de água livre**. ET₀ de FAO-56 não pode ser rotulada como evaporação direta do açude, e a disponibilização de meteorologia via Open-Meteo não significa calibração hidrológica do sítio.
- Tanques Classe A necessitam de medições adequadas e coeficiente de transposição justificado/calibrado para o corpo hídrico. Nenhum K universal foi definido. A aplicação não deriva a área real de água ou a taxa real de evaporação de um único snapshot de satélite.
- Para apresentação, verificar manualmente: (1) formulário vazio não mostra volume; (2) os dois modos calculam apenas quando todos os números obrigatórios são válidos; (3) mudança da área para manual remove a associação anterior; (4) seleção explícita de Sentinel-2 atualiza a origem; (5) CSV indica simulação e origem dos parâmetros; (6) visual móvel e impressão não cortam resultados.

Fontes metodológicas de orientação (não validam o cálculo no açude):
- FAO-56, ET₀ como evapotranspiração de cultura de referência: https://www.fao.org/4/X0490E/x0490e04.htm
- Revisão sobre incertezas na estimação de evaporação em reservatórios: https://www.sciencedirect.com/science/article/pii/S0022169409004399


## Etapa 11 — evaporação meteorológica exploratória, priorizada no painel (01/12/2026)

A aba **Evaporação** passa a priorizar automaticamente os últimos dias **completos**
com dados meteorológicos da Open-Meteo (via Forecast API, incluindo últimos
7 dias). O simulador manual e Tanque Classe A ficam recolhidos em bloco auxiliar.

### Método provisório

Priestley–Taylor em superfície úmida: `E = α × Δ/(Δ + γ) × (Rₙ-G)/λ`,
com `α = 1,26` por hipótese exploratória e `G = 0` (armazenamento de
calor da água ignorado). Para permitir o protótipo, a radiação líquida é
**aproximada** pela radiação solar diária da Open-Meteo, albedo assumido
de água `0,08`, e termo empírico de onda longa da FAO-56 com temperatura
máxima/mínima, pressão calculada da altitude modelada, umidade específica
implícita em pressão de vapor estimada de temperatura/umidade horárias,
e razão de céu claro estimada pela latitude.

O método **não é ET₀** (evapotranspiração da cultura de referência); não
estima a evaporação observada do açude nem incorpora adequadamente
advecção de ar quente/seco, vento, temperatura superficial da água
ou armazenamento térmico. Priestley–Taylor com α=1,26 é associado a
condições de advecção reduzida; **não foi calibrado para o semiárido**.
O termo longo FAO-56 é uma parametrização de referência, adotada como
aproximação e não validação da superfície de água. Para estimativas
cientificamente defensáveis, será necessário modelo próprio de água
livre (possivelmente Penman/combinação), calibração e comparação com
medições de campo.

### Integridade e funcionamento

- Exige temperaturas e umidades horárias, ao menos 22 horas válidas por
  dia, temperaturas máxima/mínima diárias, radiação solar diária e
  elevação modelada. Sem insumos adequados, o painel apresenta ausência,
  jamais inventa números.
- Apenas dias **encerrados** em America/Fortaleza são calculados. Não
  mistura previsão de amanhã com observação de ontem.
- Exibe mm/dia, média dos dias disponíveis, soma de lâminas e gráfico diário.
  Nenhum volume m³ é atribuído ao açude automaticamente.
- O usuário pode escolher **explicitamente** uma cena Sentinel-2 para
  converter o último dia de lâmina em volume usando área constante; o
  painel alerta que as datas podem não corresponder e a área NDWI segue
  experimental. Não é balanço hídrico.
- A estação meteorológica local permanece **não conectada**. A fonte
  prioritária passará a ser a estação somente após instalação,
  sincronização, controle de qualidade e adaptação do método, com
  comparação lado a lado das duas fontes.
- Todos os números automáticos são identificados como
  `ESTIMATIVA_POTENCIAL_EXPLORATORIA_NAO_CALIBRADA`.
- O CSV original, o polígono de 411 vértices, as 137 imagens e a
  série MapBiomas não foram alterados.

### Referências

- Open-Meteo Forecast API: https://open-meteo.com/en/docs
- USACE HEC-HMS Priestley–Taylor, limitações e necessidade de calibração:
  https://www.hec.usace.army.mil/confluence/hmsdocs/hmstrm/evaporation-and-transpiration/priestley-taylor-method
- FAO-56, parametrização do balanço de radiação:
  https://www.fao.org/4/X0490E/x0490e00.htm

### Testes pendentes

Validar por inspeção local: retorno e carga da API, série diária,
mensagem de dados insuficientes, seletor de área, ausência de
volume sem área escolhida, visual móvel e atualização em falhas
de conexão. Build de CI não atesta exatidão hidrológica nem funcionamento
em tempo real do provedor.


## Etapa 12 — chuva histórica × superfície de água (01/12/2026)

A aba **Satélite** agora inclui a seção "Chuva × superfície de água".
Duas fontes independentes são associadas apenas pelo calendário:

- Chuva: Open-Meteo **Historical Weather API** `/v1/archive`, variável
  diária `precipitation_sum`, no ponto de referência aproximado
  `(-4.8986, -40.7703)` e fuso `America/Fortaleza`.
  É **reanálise/modelo**, não leitura de pluviômetro,
  nem chuva média integrada sobre os 99,35 km² de bacia.
- Área: as cenas Sentinel-2 publicadas em
  `public/data/cuidai-agua-sao-jose-iii-cenas-2023-2026.csv`,
  com NDWI experimental e cobertura mínima válida de 85%.
  Nenhum dado Landsat suspeito é usado na comparação.

### Agrupamento e lacunas

Chuva mensal soma os dias devolvidos com valor real numérico (inclusive
**zero**). Se faltar pelo menos um dia do mês, a chuva mensal fica
`null`/indisponível, **nunca** zero fabricado nem extrapolação.
O histórico pode atrasar vários dias; os meses recentes podem estar
incompletos. As áreas Sentinel-2 são condensadas pela mediana das
cenas do mesmo dia e depois pela mediana das datas com cena válida
do mês: é **área nas datas amostradas**, não média mensal observada
continuamente. Sem imagem em certo mês, o ponto de área permanece
indisponível. Não há interpolação de série de superfície.

A visualização usa **colunas** para precipitação mensal modelada,
**pontos** para área Sentinel-2 (ha), em eixos distintos, com filtro por
ano, últimos 12 meses e histórico inteiro. O CSV exporta apenas registros
já disponíveis, com marca de comparação exploratória sem inferência causal.

### Resiliência

A API é consultada diretamente na abertura do módulo, com até 2 novas
tentativas em falhas transitórias. Se a consulta externa falhar,
pode exibir um **cache local do navegador**, claramente identificado
como desatualizado e com as datas de disponibilidade. Sem dado externo
ou cache, apresenta a indisponibilidade, sem preencher números fictícios.
O histórico requisitado inicia no primeiro mês com cena Sentinel-2
e termina sete dias antes do dia local corrente, margem operacional
que não garante disponibilidade de todos os dias.

### Limitações para apresentação

- Chuva de um ponto estimada por modelo **não mede o escoamento** nem a
  precipitação distribuída em toda a bacia. Processos de infiltração,
  captação, liberação, evaporação e defasagem temporal não são incluídos.
- A comparação mensal é descritiva. Não se inferiu nem demonstrou
  que a precipitação de um mês causou a alteração de área mapeada
  no mesmo mês; **não há modelo de balanço hídrico**.
- Não usar a mediana de cenas para estimar volume nem para validar
  cenários mensais. As áreas precisam de validação independente.
- Testar no VS Code, inclusive a condição de erro 503,
  o carregamento de cache, ausência de mês completo, responsividade,
  filtros, gráfico e conteúdo exportado. A verificação CI testa apenas
  TypeScript/build, não os resultados meteorológicos em tempo real.

**Referência da API:** https://open-meteo.com/en/docs/historical-weather-api


## Etapa 13 — relatório técnico imprimível (01/12/2026)

A aba **Relatórios** agora contém um documento técnico dedicado ao Açude São José III,
em duas seções/páginas A4, com diagramação imprimível no navegador. O botão
"Preparar impressão / PDF" aciona `window.print()`; o usuário seleciona
"Salvar como PDF" na interface de impressão. **O sistema não gera PDF binário
no servidor nem promete arquivo sem o usuário salvar.**

O documento monta dinamicamente, a partir dos dados realmente presentes:
- Cadastro e boletim oficial COGERH/FUNCEME, **24/11/2026**, sem alegação de tempo real.
- Série MapBiomas Água (curva anual em SVG, anos disponíveis, máximo/mínimo,
  limites da classificação anual e do polígono). **Não** converte a curva
  de área em volume.
- Quantidade de cenas Sentinel-2 e Landsat, último registro Sentinel-2 e
  número de cenas Landsat sob revisão científica.
- Tabela mensal com precipitação Open-Meteo Historical Weather API, obtida
  por nova consulta ao abrir Relatórios, e mediana das áreas Sentinel-2 nas
  datas das aquisições (sem dados fictícios, sem interpolar mês incompleto).
  Caso API falhe, o relatório apresenta indisponibilidade, não valores
  inventados. A chuva é estimada **no ponto**, não na bacia toda.
- Última estimativa de evaporação potencial por Priestley–Taylor (se houver),
  claramente não calibrada e sem cálculo automático de volume.
- Referências e limitações de todas as fontes, incluindo auditoria espectral
  do Landsat.

**Importante:** o gráfico histórico é uma representação da série anual
MapBiomas, não retrata o estado da água em datas intermediárias. A soma
de precipitação do relatório inclui somente meses completos e não deve
ser rotulada como precipitação anual caso o último mês ainda não tenha
sido consolidado. A versão de prova é a renderização local; conferir
margens, paginação e impressão em A4 com cabeçalho/rodapé do navegador
desativados, se necessário.

O relatório não inclui coordenadas ou estações não verificadas, nem
simulações manuais antigas como medidas reais. A exportação CSV original
da série de áreas permanece disponível separadamente.

### Testes de aceite para impressão

1. Conferir se os números de COGERH estão identificados como datados.
2. Validar o gráfico anual MapBiomas, a tabela de chuva e os campos
   de indisponibilidade quando as fontes falharem.
3. Selecionar "Preparar impressão / PDF" e garantir que **somente**
   o relatório técnico, não todos os cards do painel, será impresso.
4. Conferir no preview A4 se gráficos, rodapés e notas não são cortados.
5. Validar exportação CSV da série separadamente.
