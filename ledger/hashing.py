"""Cálculo e verificação local de hashes SHA-256 de arquivos."""

from __future__ import annotations

import argparse
import hashlib
import re
from pathlib import Path

_SHA256_PATTERN = re.compile(r"^[0-9a-fA-F]{64}$")
DEFAULT_CHUNK_SIZE = 1024 * 1024  # 1 MiB: mantém o uso de memória baixo.


def sha256_file(path: str | Path, chunk_size: int = DEFAULT_CHUNK_SIZE) -> str:
    """Retorna o SHA-256 do conteúdo do arquivo, lendo-o em blocos.

    A leitura em blocos permite processar arquivos grandes sem carregá-los
    inteiros na memória. O resultado hexadecimal é sempre minúsculo.
    """
    if chunk_size <= 0:
        raise ValueError("chunk_size deve ser maior que zero")

    digest = hashlib.sha256()
    with Path(path).open("rb") as file:
        for chunk in iter(lambda: file.read(chunk_size), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_file(path: str | Path, expected_hash: str) -> bool:
    """Compara o hash atual do arquivo com um SHA-256 esperado.

    Retorna True quando coincidem. Um valor esperado que não seja um SHA-256
    hexadecimal de 64 caracteres é rejeitado para evitar comparações ambíguas.
    """
    if not _SHA256_PATTERN.fullmatch(expected_hash):
        raise ValueError("o hash esperado deve ter 64 caracteres hexadecimais (SHA-256)")
    return sha256_file(path) == expected_hash.lower()


def main() -> int:
    """Permite calcular ou conferir hashes pela linha de comando."""
    parser = argparse.ArgumentParser(description="Calcular/verificar SHA-256 de um arquivo")
    parser.add_argument("arquivo", type=Path, help="caminho do arquivo a verificar")
    parser.add_argument(
        "--expected",
        help="hash SHA-256 esperado; sem esta opção, apenas calcula e exibe o hash",
    )
    args = parser.parse_args()

    try:
        actual_hash = sha256_file(args.arquivo)
        if args.expected is None:
            print(actual_hash)
        elif verify_file(args.arquivo, args.expected):
            print(f"OK — arquivo íntegro (SHA-256: {actual_hash})")
        else:
            print(f"ALTERADO — hash diferente (atual: {actual_hash})")
    except (OSError, ValueError) as error:
        parser.error(str(error))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
