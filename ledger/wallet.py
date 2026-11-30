"""Leitura segura da carteira existente e consulta de saldo na Preview."""

from __future__ import annotations

import argparse
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

from blockfrost import ApiUrls, BlockFrostApi
from dotenv import load_dotenv
from pycardano import Address, ExtendedSigningKey, HDWallet, Network

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = PROJECT_ROOT / ".env"


@dataclass(frozen=True)
class WalletInfo:
    """Informações públicas da carteira e chaves privadas mantidas em memória."""

    address: str
    payment_signing_key: ExtendedSigningKey
    stake_signing_key: ExtendedSigningKey


def load_wallet_from_env() -> WalletInfo:
    """Deriva o primeiro endereço Shelley da frase guardada em .env.

    A frase não é impressa nem persistida por este módulo. Os caminhos CIP-1852
    seguem a convenção comum de carteira: conta 0, primeiro endereço externo e
    primeira chave de stake. Preview e Preprod usam endereços do tipo testnet;
    a seleção específica da Preview é feita pelo endpoint Blockfrost abaixo.
    """
    load_dotenv(ENV_PATH, override=False)
    mnemonic = os.environ.get("WALLET_MNEMONIC", "").strip()
    if not mnemonic:
        raise ValueError(f"WALLET_MNEMONIC não configurada em {ENV_PATH}")
    if not HDWallet.is_mnemonic(mnemonic):
        raise ValueError("WALLET_MNEMONIC não é uma frase de recuperação válida")

    root = HDWallet.from_mnemonic(mnemonic)
    payment_signing_key = ExtendedSigningKey.from_hdwallet(
        root.derive_from_path("m/1852'/1815'/0'/0/0")
    )
    stake_signing_key = ExtendedSigningKey.from_hdwallet(
        root.derive_from_path("m/1852'/1815'/0'/2/0")
    )
    payment_verification_key = payment_signing_key.to_verification_key()
    stake_verification_key = stake_signing_key.to_verification_key()
    address = Address(
        payment_part=payment_verification_key.hash(),
        staking_part=stake_verification_key.hash(),
        network=Network.TESTNET,
    )
    address_text = str(address)
    if not address_text.startswith("addr_test1"):
        raise ValueError("o endereço derivado não tem prefixo de testnet")

    return WalletInfo(
        address=address_text,
        payment_signing_key=payment_signing_key,
        stake_signing_key=stake_signing_key,
    )


def sum_lovelace(utxos: Iterable[object]) -> int:
    """Soma o ativo ADA (lovelace) dos UTxOs retornados pelo Blockfrost."""
    total = 0
    for utxo in utxos:
        for amount in utxo.amount:
            if amount.unit == "lovelace":
                total += int(amount.quantity)
    return total


def preview_balance(address: str) -> tuple[int, int]:
    """Consulta saldo e quantidade de UTxOs somente pelo endpoint Preview."""
    load_dotenv(ENV_PATH, override=False)
    project_id = os.environ.get("BLOCKFROST_PROJECT_ID", "").strip()
    if not project_id:
        raise ValueError(f"BLOCKFROST_PROJECT_ID não configurado em {ENV_PATH}")

    try:
        api = BlockFrostApi(project_id=project_id, base_url=ApiUrls.preview.value)
        utxos = api.address_utxos(address)
    except Exception as error:
        status = getattr(error, "status_code", None)
        if status is not None:
            raise RuntimeError(
                f"consulta à Blockfrost Preview falhou (HTTP {status}); confira a credencial Preview"
            ) from None
        raise RuntimeError(
            f"não foi possível consultar a Blockfrost Preview ({type(error).__name__})"
        ) from None

    return sum_lovelace(utxos), len(utxos)


def main() -> int:
    parser = argparse.ArgumentParser(description="Consultar a carteira de teste na Cardano Preview")
    parser.add_argument(
        "command",
        choices=("status",),
        help="exibe o endereço público derivado e o saldo na Preview",
    )
    args = parser.parse_args()
    if args.command == "status":
        try:
            wallet = load_wallet_from_env()
            lovelace, utxo_count = preview_balance(wallet.address)
        except (OSError, ValueError, RuntimeError) as error:
            parser.error(str(error))

        print("Rede consultada: Cardano Preview (testnet magic 2)")
        print("Endereço público:", wallet.address)
        print(f"UTxOs: {utxo_count}")
        print(f"Saldo: {lovelace / 1_000_000:.6f} tADA")
        print("Chaves e frase de recuperação: mantidas fora da saída")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
