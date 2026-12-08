from netauditor.core.evidence_context import build_evidence_context as _build_evidence_context


class TestBuildEvidenceContext:
    def test_match_shows_context_with_marker(self):
        contenido = "line1\nsecret line\nline3\nline4\nline5"
        evidencia = "secret line"
        result = _build_evidence_context(evidencia, contenido, context_lines=1)
        assert "&gt;&gt;" in result
        assert "secret line" in result
        assert "line1" in result
        assert "line3" in result

    def test_no_evidence_returns_fallback(self):
        result = _build_evidence_context("", "some content", context_lines=2)
        assert "L\u00ednea(s) detectada(s)" in result
        assert "&gt;&gt;" not in result

    def test_no_match_returns_fallback(self):
        contenido = "foo\nbar\nbaz"
        evidencia = "notfound"
        result = _build_evidence_context(evidencia, contenido, context_lines=2)
        assert "sin contexto disponible" in result
        assert "notfound" in result
        assert "&gt;&gt;" not in result

    def test_multiple_matches(self):
        contenido = "aaa\nbbb\nccc\naaa\nddd"
        evidencia = "aaa"
        result = _build_evidence_context(evidencia, contenido, context_lines=0)
        assert result.count("&gt;&gt;") == 2
        assert "bbb" in result
        assert "ccc" in result

    def test_evidencia_ignores_blank_lines(self):
        contenido = "aaa\nbbb\nccc"
        evidencia = "aaa\n\n\n   \nbbb"
        result = _build_evidence_context(evidencia, contenido, context_lines=0)
        assert result.count("&gt;&gt;") == 2

    def test_edge_start_of_content(self):
        contenido = "target\nline2\nline3"
        evidencia = "target"
        result = _build_evidence_context(evidencia, contenido, context_lines=2)
        assert "&gt;&gt;" in result
        assert "line2" in result
        assert "line3" in result

    def test_edge_end_of_content(self):
        contenido = "line1\nline2\ntarget"
        evidencia = "target"
        result = _build_evidence_context(evidencia, contenido, context_lines=2)
        assert "&gt;&gt;" in result
        assert "line1" in result
        assert "line2" in result

    def test_long_line_truncation(self):
        long_line = "x" * 300
        contenido = f"aaa\n{long_line}\nbbb"
        evidencia = long_line
        result = _build_evidence_context(evidencia, contenido, context_lines=0)
        assert "..." in result
        assert len(result) < 500

    def test_html_colors_present(self):
        contenido = "aaa\nbbb\nccc"
        evidencia = "bbb"
        result = _build_evidence_context(evidencia, contenido, context_lines=1)
        assert "#ff6b6b" in result
        assert "#f0f0f0" in result
        assert "style='color:" in result or 'style="color:' in result
