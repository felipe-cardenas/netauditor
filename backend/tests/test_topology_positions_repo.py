import threading

from netauditor.db.models import Audit
from netauditor.db.repository import Repository


def _audit(repo):
    return repo.create_audit(Audit(nombre="t"))


def test_save_positions_replaces_and_upserts(db):
    repo = Repository()
    aid = _audit(repo)
    repo.save_topology_positions(aid, {"a": (1.0, 2.0), "b": (3.0, 4.0)})
    repo.save_topology_positions(aid, {"a": (9.0, 9.0), "c": (5.0, 6.0)})
    assert repo.load_topology_positions(aid) == {"a": (9.0, 9.0), "c": (5.0, 6.0)}


def test_save_positions_is_atomic(db, monkeypatch):
    repo = Repository()
    aid = _audit(repo)
    repo.save_topology_positions(aid, {"a": (1.0, 1.0)})
    # Un valor no numerico hace fallar a mitad de la escritura: no debe quedar nada a medias.
    try:
        repo.save_topology_positions(aid, {"b": (2.0, 2.0), "c": (object(), 0.0)})
    except Exception:
        pass
    assert repo.load_topology_positions(aid) == {"a": (1.0, 1.0)}


def test_concurrent_saves_do_not_raise_and_last_write_wins(db):
    repo = Repository()
    aid = _audit(repo)
    keys = [f"n{i}" for i in range(200)]
    errors: list[BaseException] = []
    barrier = threading.Barrier(4)

    def worker(val: float):
        try:
            barrier.wait()
            for _ in range(5):
                Repository().save_topology_positions(aid, {k: (val, val) for k in keys})
        except BaseException as exc:  # noqa: BLE001
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(float(i),)) for i in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert errors == []
    stored = repo.load_topology_positions(aid)
    assert set(stored) == set(keys)
    assert len(set(stored.values())) == 1  # una sola escritura completa, nunca mezcla
    repo.save_topology_positions(aid, {k: (42.0, 7.0) for k in keys})
    assert set(repo.load_topology_positions(aid).values()) == {(42.0, 7.0)}
