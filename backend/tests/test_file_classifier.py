from netauditor.core.file_classifier import FileClassifier


class TestFileClassifier:
    def test_classify_show_version(self):
        content = "SW01#show version\nCisco IOS Software, Version 15.2\n"
        result = FileClassifier.classify(content)
        assert result["comando_detectado"] == "show version"

    def test_classify_running_config(self):
        content = "hostname SW01\ninterface GigabitEthernet1/1\nline vty 0 4\n"
        result = FileClassifier.classify(content)
        assert result["es_running_config"] is True

    def test_classify_tech_support(self):
        content = "SW01#show tech-support\nmany lines of diagnostic output\n"
        result = FileClassifier.classify(content)
        assert result["es_tech_support"] is True
        assert result["comando_detectado"] == "show tech-support"

    def test_classify_hostname_detection(self):
        content = "hostname CORE-01\ninterface GigabitEthernet1/1\n"
        result = FileClassifier.classify(content)
        assert result["hostname"] == "CORE-01"

    def test_classify_unknown(self):
        content = "just some random text without any network command\n"
        result = FileClassifier.classify(content)
        assert result["comando_detectado"] == ""

    def test_solarwinds_job_log_invalid(self):
        content = "Job started at 2025-01-01\nSolarWinds NPM\nCollecting data..."
        result = FileClassifier.classify(content)
        assert result["es_archivo_valido"] is False
        assert "solarwinds" in result["motivo_invalido"].lower() or "solarwinds" in result.get("comando_detectado", "").lower()

    def test_non_cisco_invalid(self):
        content = "Juniper JUNOS\nshow configuration\n"
        result = FileClassifier.classify(content)
        assert result["es_archivo_valido"] is False
        assert "fabricante no cisco" in result["motivo_invalido"].lower()

    def test_valid_file_passes(self):
        content = "SW01#show version\nCisco IOS Software\nhostname SW01\n"
        result = FileClassifier.classify(content)
        assert result["es_archivo_valido"] is True

    def test_hostname_original_preserved(self):
        content = "hostname SW01\n"
        result = FileClassifier.classify(content)
        assert result["hostname"] == "SW01"
        assert result["hostname_original"] == "SW01"

    def test_classify_multi_command(self):
        content = "SW01#show version\nIOS\nSW01#show running-config\nhostname SW01\n"
        result = FileClassifier.classify(content)
        assert result["contiene_multiples_comandos"] is True
