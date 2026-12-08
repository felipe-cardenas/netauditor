import pytest

from netauditor import cli


@pytest.fixture
def fake_uvicorn(monkeypatch):
    calls: list[dict] = []

    def fake_run(app, **kwargs):
        calls.append({"app": app, **kwargs})

    monkeypatch.setattr(cli.uvicorn, "run", fake_run)
    return calls


def test_main_runs_uvicorn_on_loopback(tmp_path, fake_uvicorn):
    rc = cli.main(["--no-browser", "--data-dir", str(tmp_path / "d")])
    assert rc == 0
    assert len(fake_uvicorn) == 1
    assert fake_uvicorn[0]["host"] == "127.0.0.1"
    assert fake_uvicorn[0]["port"] == 8765


def test_non_loopback_host_warns_and_allows_all_hosts(tmp_path, fake_uvicorn, capsys, monkeypatch):
    seen: dict = {}
    real = cli.create_app

    def spy(**kwargs):
        seen.update(kwargs)
        return real(**kwargs)

    monkeypatch.setattr(cli, "create_app", spy)
    rc = cli.main(["--no-browser", "--host", "0.0.0.0", "--data-dir", str(tmp_path)])
    assert rc == 0
    assert seen["allowed_hosts"] == ["*"]
    assert "ADVERTENCIA" in capsys.readouterr().err


def test_loopback_host_default_allowed_hosts(tmp_path, fake_uvicorn, monkeypatch):
    seen: dict = {}
    real = cli.create_app
    monkeypatch.setattr(cli, "create_app", lambda **kw: (seen.update(kw), real(**kw))[1])
    cli.main(["--no-browser", "--data-dir", str(tmp_path)])
    assert seen["allowed_hosts"] is None


def test_browser_opened_unless_no_browser(tmp_path, fake_uvicorn, monkeypatch):
    started: list[float] = []

    class FakeTimer:
        def __init__(self, interval, fn, args=None):
            started.append(interval)

        def start(self):
            started.append(-1)

        def cancel(self):
            pass

    monkeypatch.setattr(cli.threading, "Timer", FakeTimer)
    cli.main(["--data-dir", str(tmp_path)])
    assert started == [1.0, -1]


@pytest.mark.parametrize("host", ["[::1]", "LOCALHOST", " localhost "])
def test_loopback_variants_do_not_warn(tmp_path, fake_uvicorn, capsys, monkeypatch, host):
    seen: dict = {}
    real = cli.create_app
    monkeypatch.setattr(cli, "create_app", lambda **kw: (seen.update(kw), real(**kw))[1])
    assert cli.main(["--no-browser", "--host", host, "--data-dir", str(tmp_path)]) == 0
    assert seen["allowed_hosts"] is None
    assert "ADVERTENCIA" not in capsys.readouterr().err
    assert fake_uvicorn[0]["host"] == host.strip().strip("[]").lower()


def test_other_127_address_warns(tmp_path, fake_uvicorn, capsys):
    cli.main(["--no-browser", "--host", "127.0.0.2", "--data-dir", str(tmp_path)])
    assert "ADVERTENCIA" in capsys.readouterr().err


def test_ipv6_browser_url_bracketed(tmp_path, fake_uvicorn, monkeypatch):
    opened: list[str] = []
    monkeypatch.setattr(cli.webbrowser, "open", opened.append)

    class FakeTimer:
        def __init__(self, interval, fn, args=None):
            self.fn = fn
            self.daemon = False

        def start(self):
            self.fn()

        def cancel(self):
            pass

    monkeypatch.setattr(cli.threading, "Timer", FakeTimer)
    cli.main(["--host", "[::1]", "--data-dir", str(tmp_path)])
    assert opened == ["http://[::1]:8765"]


def test_missing_static_dir_prints_build_hint_and_serves_api(tmp_path, fake_uvicorn, capsys, monkeypatch):
    monkeypatch.setattr(cli, "STATIC_DIR", tmp_path / "no-static")
    assert cli.main(["--no-browser", "--data-dir", str(tmp_path / "d")]) == 0
    err = capsys.readouterr().err
    assert "npm run build:embed" in err and "frontend" in err
    assert len([ln for ln in err.splitlines() if "build:embed" in ln]) == 1
    assert len(fake_uvicorn) == 1


def test_empty_static_dir_prints_build_hint(tmp_path, fake_uvicorn, capsys, monkeypatch):
    (tmp_path / "static").mkdir()
    monkeypatch.setattr(cli, "STATIC_DIR", tmp_path / "static")
    assert cli.main(["--no-browser", "--data-dir", str(tmp_path / "d")]) == 0
    assert "npm run build:embed" in capsys.readouterr().err


def test_built_static_dir_no_hint(tmp_path, fake_uvicorn, capsys, monkeypatch):
    (tmp_path / "static").mkdir()
    (tmp_path / "static" / "index.html").write_text("<html></html>")
    monkeypatch.setattr(cli, "STATIC_DIR", tmp_path / "static")
    assert cli.main(["--no-browser", "--data-dir", str(tmp_path / "d")]) == 0
    assert "build:embed" not in capsys.readouterr().err


def test_timer_cancelled_when_uvicorn_fails(tmp_path, monkeypatch, capsys):
    state = {"cancelled": False, "daemon": None}

    class FakeTimer:
        def __init__(self, interval, fn, args=None):
            self.daemon = False

        def start(self):
            state["daemon"] = self.daemon

        def cancel(self):
            state["cancelled"] = True

    def fail(app, **kw):
        raise OSError("puerto ocupado")

    monkeypatch.setattr(cli.threading, "Timer", FakeTimer)
    monkeypatch.setattr(cli.uvicorn, "run", fail)
    rc = cli.main(["--data-dir", str(tmp_path)])
    assert rc == 1
    assert state["cancelled"] is True
    assert state["daemon"] is True
    assert capsys.readouterr().err


def test_legacy_db_import_flag_removed(tmp_path, fake_uvicorn):
    with pytest.raises(SystemExit) as exc:
        cli.main(["--no-browser", "--data-dir", str(tmp_path), "--import-legacy-db", str(tmp_path / "x.db")])
    assert exc.value.code == 2
    assert fake_uvicorn == []
