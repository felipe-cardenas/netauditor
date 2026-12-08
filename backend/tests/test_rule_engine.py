import pytest
import os
import tempfile
import yaml
from netauditor.core.rule_engine import RuleEngine


@pytest.fixture
def temp_rules_dir():
    with tempfile.TemporaryDirectory() as tmpdir:
        rules = [
            {
                "id": "TEST-001",
                "categoria": "Test",
                "subcategoria": "Regex",
                "criticidad": "Alta",
                "descripcion": "Test rule for telnet detection",
                "condicion": {
                    "tipo": "regex",
                    "comando": "show running-config",
                    "patron": "transport input telnet",
                },
                "impacto": "Impacto test",
                "recomendacion": "Recomendacion test",
                "confianza": "Alta",
                "requiere_validacion_manual": False,
            },
            {
                "id": "TEST-002",
                "categoria": "Test",
                "subcategoria": "Absence",
                "criticidad": "Media",
                "descripcion": "Test rule for missing AAA",
                "condicion": {
                    "tipo": "absence",
                    "comando": "show running-config",
                    "patron": "aaa new-model",
                },
                "impacto": "Impacto test",
                "recomendacion": "Recomendacion test",
                "confianza": "Media",
                "requiere_validacion_manual": True,
            },
        ]
        fpath = os.path.join(tmpdir, "test_rules.yaml")
        with open(fpath, 'w') as f:
            yaml.dump(rules, f)
        yield tmpdir


class TestRuleEngine:
    def test_load_rules(self, temp_rules_dir):
        engine = RuleEngine(temp_rules_dir)
        assert len(engine.rules) == 2

    def test_regex_rule_findings(self, temp_rules_dir):
        engine = RuleEngine(temp_rules_dir)
        commands = {
            "SW01": [
                {
                    "comando": "show running-config",
                    "contenido": "line vty 0 4\ntransport input telnet ssh\n",
                }
            ]
        }
        findings = engine.evaluate({}, commands, 1, "SW01")
        telnet_findings = [f for f in findings if f["regla_id"] == "TEST-001"]
        assert len(telnet_findings) > 0

    def test_absence_rule_findings(self, temp_rules_dir):
        engine = RuleEngine(temp_rules_dir)
        commands = {
            "SW01": [
                {
                    "comando": "show running-config",
                    "contenido": "hostname SW01\nsnmp-server community public RO\n",
                }
            ]
        }
        findings = engine.evaluate({}, commands, 1, "SW01")
        aaa_findings = [f for f in findings if f["regla_id"] == "TEST-002"]
        assert len(aaa_findings) > 0

    def test_no_false_positives(self, temp_rules_dir):
        engine = RuleEngine(temp_rules_dir)
        commands = {
            "SW01": [
                {
                    "comando": "show running-config",
                    "contenido": "line vty 0 4\ntransport input ssh\n",
                }
            ]
        }
        findings = engine.evaluate({}, commands, 1, "SW01")
        telnet_findings = [f for f in findings if f["regla_id"] == "TEST-001" and "telnet" in f["evidencia"].lower()]
        assert len(telnet_findings) == 0

    def test_rule_confidence(self, temp_rules_dir):
        engine = RuleEngine(temp_rules_dir)
        command_text = "line vty 0 4\ntransport input telnet ssh\n"
        commands = {"SW01": [{"comando": "show running-config", "contenido": command_text}]}
        findings = engine.evaluate({}, commands, 1, "SW01")
        for f in findings:
            if f["regla_id"] == "TEST-001":
                assert f["confianza"] == "Alta"

    def test_invalid_rule_without_id_is_skipped(self, tmp_path, caplog):
        rules = [
            {
                "categoria": "Test",
                "subcategoria": "Regex",
                "criticidad": "Alta",
                "descripcion": "Missing id",
                "condicion": {"tipo": "regex", "comando": "show run", "patron": "telnet"},
                "confianza": "Alta",
            }
        ]
        fpath = tmp_path / "missing_id.yaml"
        fpath.write_text(yaml.dump(rules), encoding="utf-8")

        with caplog.at_level("ERROR"):
            engine = RuleEngine(str(tmp_path))

        assert len(engine.rules) == 0
        assert "Invalid rule skipped" in caplog.text
        assert "id" in caplog.text

    def test_invalid_criticidad_is_skipped(self, tmp_path, caplog):
        rules = [
            {
                "id": "BAD-CRIT-001",
                "categoria": "Test",
                "subcategoria": "Regex",
                "criticidad": "Critica",
                "descripcion": "Invalid criticidad",
                "condicion": {"tipo": "regex", "comando": "show run", "patron": "telnet"},
                "confianza": "Alta",
            }
        ]
        fpath = tmp_path / "invalid_criticidad.yaml"
        fpath.write_text(yaml.dump(rules), encoding="utf-8")

        with caplog.at_level("ERROR"):
            engine = RuleEngine(str(tmp_path))

        assert len(engine.rules) == 0
        assert "Invalid rule skipped" in caplog.text
        assert "criticidad" in caplog.text

    def test_invalid_condition_type_is_skipped(self, tmp_path, caplog):
        rules = [
            {
                "id": "BAD-TYPE-001",
                "categoria": "Test",
                "subcategoria": "Regex",
                "criticidad": "Alta",
                "descripcion": "Invalid condition type",
                "condicion": {"tipo": "match", "comando": "show run", "patron": "telnet"},
                "confianza": "Alta",
            }
        ]
        fpath = tmp_path / "invalid_condition_type.yaml"
        fpath.write_text(yaml.dump(rules), encoding="utf-8")

        with caplog.at_level("ERROR"):
            engine = RuleEngine(str(tmp_path))

        assert len(engine.rules) == 0
        assert "Invalid rule skipped" in caplog.text
        assert "condicion" in caplog.text

    def test_invalid_regex_is_skipped(self, tmp_path, caplog):
        rules = [
            {
                "id": "BAD-REGEX-001",
                "categoria": "Test",
                "subcategoria": "Regex",
                "criticidad": "Alta",
                "descripcion": "Invalid regex",
                "condicion": {"tipo": "regex", "comando": "show run", "patron": "("},
                "confianza": "Alta",
            }
        ]
        fpath = tmp_path / "invalid_regex.yaml"
        fpath.write_text(yaml.dump(rules), encoding="utf-8")

        with caplog.at_level("ERROR"):
            engine = RuleEngine(str(tmp_path))

        assert len(engine.rules) == 0
        assert "Invalid rule skipped" in caplog.text
        assert "regex" in caplog.text.lower()
