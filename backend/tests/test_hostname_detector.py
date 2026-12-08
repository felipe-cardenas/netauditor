from netauditor.core.hostname_detector import HostnameDetector


class TestHostnameDetector:
    def test_normalize_clean(self):
        assert HostnameDetector.normalize("SW01") == "SW01"

    def test_normalize_strips_hash(self):
        assert HostnameDetector.normalize("SW01#") == "SW01"

    def test_normalize_strips_prompt(self):
        assert HostnameDetector.normalize("SW-ACC-02#\n") == "SW-ACC-02"

    def test_normalize_double_newline(self):
        assert HostnameDetector.normalize("SW-ACC-02#\n\n") == "SW-ACC-02"

    def test_normalize_whitespace(self):
        assert HostnameDetector.normalize("  SW01  ") == "SW01"

    def test_from_hostname_command(self):
        content = "hostname SW-CORE-01\ninterface GigabitEthernet1/1\n"
        hostname, conf, fuente, evidencia, raw = HostnameDetector.detect(content)
        assert hostname == "SW-CORE-01"
        assert conf == "alta"
        assert "hostname" in fuente
        assert raw == "SW-CORE-01"

    def test_from_prompt(self):
        content = "SW01#show version\nCisco IOS Software\n"
        hostname, conf, fuente, evidencia, raw = HostnameDetector.detect(content)
        assert hostname == "SW01"
        assert conf == "alta"
        assert raw == "SW01"

    def test_from_uptime(self):
        content = "SW-ACCESS-01 uptime is 2 weeks, 3 days\n"
        hostname, conf, fuente, evidencia, raw = HostnameDetector.detect(content)
        assert hostname == "SW-ACCESS-01"

    def test_unknown_returns_unknown(self):
        content = "just some random text with no hostname clues"
        hostname, conf, fuente, evidencia, raw = HostnameDetector.detect(content)
        assert hostname == "unknown"
        assert conf == "baja"

    def test_multiple_strategies_prefers_hostname(self):
        content = "hostname SW01\nSW-OLD#show version\n"
        hostname, conf, fuente, _ = HostnameDetector.detect(content)[:4]
        assert hostname == "SW01"
        assert conf == "alta"

    def test_normalize_unifies_variants(self):
        variants = ["SW-ACC-02", "SW-ACC-02#", "SW-ACC-02#\n", "SW-ACC-02#\n\n"]
        for v in variants:
            assert HostnameDetector.normalize(v) == "SW-ACC-02"

    def test_detects_same_hostname_across_files(self):
        c1 = "hostname SW01\n"
        c2 = "SW01#show version\n"
        c3 = "SW01 uptime is 5 days\n"
        h1, *_ = HostnameDetector.detect(c1)
        h2, *_ = HostnameDetector.detect(c2)
        h3, *_ = HostnameDetector.detect(c3)
        assert h1 == h2 == h3 == "SW01"

    def test_invalid_names_rejected(self):
        content = "hostname cisco\n"
        h, conf, *_ = HostnameDetector.detect(content)
        assert h == "unknown"

    def test_banner_detection(self):
        content = "banner motd ^C SW-ACC-01 ^C"
        h, *_ = HostnameDetector.detect(content)
        assert h == "SW-ACC-01"
