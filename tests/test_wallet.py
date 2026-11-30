from types import SimpleNamespace

from pycardano import Address, ExtendedSigningKey, HDWallet, Network

from ledger.wallet import sum_lovelace


def test_address_derived_with_testnet_network_has_testnet_prefix():
    mnemonic = HDWallet.generate_mnemonic(strength=256)
    root = HDWallet.from_mnemonic(mnemonic)
    payment = ExtendedSigningKey.from_hdwallet(
        root.derive_from_path("m/1852'/1815'/0'/0/0")
    ).to_verification_key()
    stake = ExtendedSigningKey.from_hdwallet(
        root.derive_from_path("m/1852'/1815'/0'/2/0")
    ).to_verification_key()
    address = Address(payment.hash(), stake.hash(), network=Network.TESTNET)

    assert str(address).startswith("addr_test1")


def test_sum_lovelace_ignores_non_ada_assets():
    utxos = [
        SimpleNamespace(
            amount=[
                SimpleNamespace(unit="lovelace", quantity="2500000"),
                SimpleNamespace(unit="abcdtoken", quantity="10"),
            ]
        ),
        SimpleNamespace(amount=[SimpleNamespace(unit="lovelace", quantity="750000")]),
    ]

    assert sum_lovelace(utxos) == 3_250_000
