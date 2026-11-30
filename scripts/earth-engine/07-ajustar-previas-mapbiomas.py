#!/usr/bin/env python3
"""
CUIDAÍ | Água — padronizar a cor das prévias anuais MapBiomas já exportadas.

Este ajuste é exclusivamente cartográfico: mantém os mesmos pixels, dimensões,
contorno e classificação. Troca apenas o azul antigo pela cor oficial da classe
Água (#0000FF), sem suavizar ou ampliar a área classificada.

Executar na raiz do repositório:
    python scripts/earth-engine/07-ajustar-previas-mapbiomas.py

Não requer autenticação no Earth Engine nem o arquivo GeoJSON.
"""
from __future__ import annotations

import argparse
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PASTA = ROOT / "public/data/agua/previas"
AZUL_OFICIAL = (0, 0, 255)


def pixel_azul_anterior(rgb: tuple[int, int, int]) -> bool:
    r, g, b = rgb
    # Detecta o azul antigo (#168FC4) e suas bordas comprimidas em WebP.
    # A condição exclui o fundo cinza-claro e o contorno laranja.
    return (b - g > 8) and (g - r > 15) and (r < 220)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Somente contar pixels que seriam ajustados, sem salvar arquivos"
    )
    args = parser.parse_args()

    arquivos = sorted(PASTA.glob("classification_*.webp"))
    if not arquivos:
        raise SystemExit(f"Nenhuma prévia MapBiomas encontrada em: {PASTA}")

    total_pixels = 0
    alterados = 0
    for caminho in arquivos:
        with Image.open(caminho) as original:
            imagem = original.convert("RGB")
        pixels = imagem.load()
        largura, altura = imagem.size
        quantidade = 0

        for y in range(altura):
            for x in range(largura):
                cor = pixels[x, y]
                if pixel_azul_anterior(cor):
                    pixels[x, y] = AZUL_OFICIAL
                    quantidade += 1

        total_pixels += largura * altura
        alterados += quantidade
        if quantidade and not args.dry_run:
            temporario = caminho.with_name(caminho.stem + ".tmp.webp")
            imagem.save(temporario, "WEBP", lossless=True, method=6)
            temporario.replace(caminho)

        estado = "ajustaria" if args.dry_run else "ajustados"
        print(
            f"{caminho.name}: {quantidade:,} pixels {estado} "
            f"· {largura} × {altura}"
        )

    print(f"\nArquivos encontrados: {len(arquivos)}")
    print(f"Pixels examinados: {total_pixels:,}")
    print(f"Pixels com cor atualizada: {alterados:,}")
    if args.dry_run:
        print("Simulação concluída; nenhum arquivo foi alterado.")
    else:
        print("Concluído. A classificação e o contorno foram preservados.")


if __name__ == "__main__":
    main()
