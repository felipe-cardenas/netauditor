import pytest

from netauditor.core.redactor import Redactor

HASH = "0822455D0A16"


@pytest.mark.parametrize("line", [
    f"username a password 7 {HASH}",
    f"enable password 7 {HASH}",
    f"enable secret 5 {HASH}",
    f"enable secret 8 {HASH}",
    f"enable secret 9 {HASH}",
    f"username x secret 5 {HASH}",
    f"username x secret 8 {HASH}",
    f"username x secret 9 {HASH}",
    f"username x password {HASH}",
    f"enable secret {HASH}",
    f"crypto isakmp key {HASH} address 0.0.0.0",
    f"snmp-server community {HASH} RO",
    f"snmp-server community {HASH}",
    f"pre-shared-key {HASH}",
    f" key-string 7 {HASH}",
    f" key-string {HASH}",
    f" ip ospf message-digest-key 1 md5 7 {HASH}",
    f" ip ospf message-digest-key 1 md5 {HASH}",
    f" ip ospf authentication-key 7 {HASH}",
    f" ip ospf authentication-key {HASH}",
    f"tacacs-server key 7 {HASH}",
    f"tacacs-server key {HASH}",
    f"radius-server key {HASH}",
    f" server-private 192.0.2.5 key 7 {HASH}",
    f" server-private 192.0.2.5 key {HASH}",
    f" key 7 {HASH}",
    f"snmp-server user u1 grp v3 auth sha {HASH} priv aes 128 {HASH}2",
    f"snmp-server host 192.0.2.9 version 2c {HASH}",
    f"snmp-server host 192.0.2.9 informs version 2c {HASH}",
    f" wpa-psk ascii 0 {HASH}",
    f" wpa-psk hex {HASH}",
    f"crypto isakmp key 6 {HASH} address 192.0.2.1",
])
def test_secret_fully_masked(line):
    out = Redactor().redact_text(line)
    assert HASH not in out
    assert "<REDACTED>" in out


def test_isakmp_key_masked_by_preshared_group_alone():
    out = Redactor(["preshared_keys"]).redact_text(f"crypto isakmp key 6 {HASH} address 192.0.2.1")
    assert HASH not in out and "address 192.0.2.1" in out


def test_snmp_v3_both_passwords_masked():
    out = Redactor().redact_text("snmp-server user u1 grp v3 auth sha AUTHPW1 priv aes 128 PRIVPW2")
    assert "AUTHPW1" not in out and "PRIVPW2" not in out


def test_type7_reorder_pinned():
    assert Redactor().redact_text("username a password 7 0822455D0A16") == \
        "username a password <REDACTED>"


def test_redact_finding_only_device_fields():
    f = {"evidencia": f"enable secret 5 {HASH}", "evidencia_rep": f"pre-shared-key {HASH}",
         "hallazgo": "Sin enable secret configurado", "recomendacion": "Definir enable secret",
         "impacto": "password debil", "motivo_validacion": "revisar password"}
    out = Redactor().redact_finding(f)
    assert HASH not in out["evidencia"] and HASH not in out["evidencia_rep"]
    for k in ("hallazgo", "recomendacion", "impacto", "motivo_validacion"):
        assert out[k] == f[k]


def test_packaged_rule_text_untouched_by_redact_finding():
    import pathlib

    import yaml

    import netauditor
    red = Redactor()
    n = 0
    for p in (pathlib.Path(netauditor.__file__).parent / "rules").glob("*_rules.yaml"):
        for rule in yaml.safe_load(p.read_text(encoding="utf-8")):
            f = {k: rule.get(k, "") for k in
                 ("descripcion", "impacto", "recomendacion", "motivo_validacion", "id")}
            assert red.redact_finding(f) == f, rule["id"]
            n += 1
    assert n > 50
