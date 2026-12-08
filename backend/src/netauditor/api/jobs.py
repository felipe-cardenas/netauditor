"""Trabajos de auditoria en segundo plano (un solo hilo trabajador)."""
import asyncio
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from netauditor.api.schemas import TERMINAL_STATUSES, AuditCreate, JobState
from netauditor.core.audit_runner import AuditRunner
from netauditor.core.clients import resolve_client
from netauditor.db.models import Audit
from netauditor.db.repository import Repository
from netauditor.i18n import Lang, t, translate_stored

MAX_LOG_LINES = 200


class JobManager:
    def __init__(self, data_dir: Path | None = None) -> None:
        self._temp_dir = str(data_dir / "temp") if data_dir is not None else None
        self._rules_user_dir = str(data_dir / "rules") if data_dir is not None else None
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="audit-job")
        self._lock = threading.Lock()
        self._jobs: dict[str, JobState] = {}
        self._runners: dict[str, AuditRunner] = {}
        self._cancel_requested: set[str] = set()
        self._langs: dict[str, Lang] = {}
        self._subs: dict[str, list[tuple[asyncio.AbstractEventLoop, asyncio.Queue]]] = {}

    # ---- API publica ----
    def submit(self, meta: AuditCreate, zip_path: Path, config: dict, lang: Lang = "es") -> str:
        job_id = uuid.uuid4().hex
        with self._lock:
            self._jobs[job_id] = JobState(job_id=job_id)
            self._langs[job_id] = lang
        self._executor.submit(self._run, job_id, meta, str(zip_path), config)
        return job_id

    def get(self, job_id: str) -> JobState:
        with self._lock:
            return self._jobs[job_id].model_copy(deep=True)

    def exists(self, job_id: str) -> bool:
        with self._lock:
            return job_id in self._jobs

    def cancel(self, job_id: str) -> bool:
        """Solicita cancelar. False si el trabajo no existe o ya termino."""
        with self._lock:
            state = self._jobs.get(job_id)
            if state is None or state.status in TERMINAL_STATUSES:
                return False
            self._cancel_requested.add(job_id)
            runner = self._runners.get(job_id)
        if runner is not None:
            runner.cancel()
        return True

    def subscribe(self, job_id: str) -> asyncio.Queue:
        """Debe llamarse desde el event loop. La cola recibe primero el estado actual."""
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue = asyncio.Queue()
        with self._lock:
            state = self._jobs[job_id]
            queue.put_nowait(state.model_copy(deep=True))
            if state.status not in TERMINAL_STATUSES:
                self._subs.setdefault(job_id, []).append((loop, queue))
        return queue

    def unsubscribe(self, job_id: str, queue: asyncio.Queue) -> None:
        with self._lock:
            remaining = [s for s in self._subs.get(job_id, []) if s[1] is not queue]
            if remaining:
                self._subs[job_id] = remaining
            else:
                self._subs.pop(job_id, None)

    def shutdown(self) -> None:
        with self._lock:
            runners = list(self._runners.values())
        for runner in runners:
            runner.cancel()
        self._executor.shutdown(wait=True, cancel_futures=True)

    # ---- interno (hilo trabajador) ----
    def _update(self, job_id: str, **changes) -> None:
        with self._lock:
            state = self._jobs[job_id]
            if state.status in TERMINAL_STATUSES:
                return
            lang = self._langs.get(job_id, "es")
            for key in ("message", "error"):
                if isinstance(changes.get(key), str):
                    changes[key] = translate_stored(changes[key], lang)
            line = changes.pop("log_append", None)
            if line is not None:
                changes["log"] = (state.log + [translate_stored(line, lang)])[-MAX_LOG_LINES:]
            if "progress" in changes:
                changes["progress"] = max(state.progress, min(100, int(changes["progress"])))
            new = state.model_copy(update=changes)
            self._jobs[job_id] = new
            snapshot = new.model_copy(deep=True)
            terminal = new.status in TERMINAL_STATUSES
            subs = list(self._subs.get(job_id, []))
            if terminal:
                self._subs.pop(job_id, None)
        for loop, queue in subs:
            try:
                loop.call_soon_threadsafe(queue.put_nowait, snapshot)
            except RuntimeError:  # el loop ya se cerro
                pass

    def _append_log(self, job_id: str, line: str) -> None:
        self._update(job_id, log_append=line)

    @staticmethod
    def _resolve_client(meta: AuditCreate) -> AuditCreate:
        repo = Repository()
        client_id = resolve_client(repo, meta.client_id, meta.cliente)
        client = repo.get_client(client_id) if client_id is not None else None
        return meta.model_copy(update={"client_id": client_id, "cliente": client.nombre if client else meta.cliente})

    def _run(self, job_id: str, meta: AuditCreate, zip_path: str, config: dict) -> None:
        runner = None
        try:
            with self._lock:
                skip = job_id in self._cancel_requested
            if not skip:
                meta = self._resolve_client(meta)
                runner = AuditRunner(Audit(**meta.model_dump()), zip_path, config, temp_dir=self._temp_dir,
                                     rules_user_dir=self._rules_user_dir)
                with self._lock:
                    self._runners[job_id] = runner
                    if job_id in self._cancel_requested:
                        runner.cancel()
            if runner is None:
                self._update(job_id, status="cancelled", message=t("job_cancelled", "es"))
                return
            self._update(job_id, status="running", message=t("job_start", "es"))
            ok = runner.run(
                progress_callback=lambda pct, msg: self._update(job_id, progress=pct, message=msg),
                log_callback=lambda line: self._append_log(job_id, line),
            )
            audit_id = runner.audit_id or None
            with self._lock:
                cancelled = job_id in self._cancel_requested
                log = list(self._jobs[job_id].log)
            if ok:
                self._update(job_id, status="done", progress=100, message=t("job_done", "es"),
                             audit_id=audit_id)
            elif cancelled:
                self._update(job_id, status="cancelled", message=t("job_cancelled", "es"), audit_id=audit_id)
            else:
                err = next((ln for ln in reversed(log) if ln.startswith("ERROR")), t("job_failed_default", "es"))
                self._update(job_id, status="error", message=t("job_failed", "es"), error=err, audit_id=audit_id)
        except Exception as exc:  # noqa: BLE001 - se reporta en el estado del trabajo
            audit_id = (runner.audit_id or None) if runner is not None else None
            self._update(job_id, status="error", message=t("job_failed", "es"), error=str(exc), audit_id=audit_id)
        finally:
            with self._lock:
                self._runners.pop(job_id, None)
            try:
                Path(zip_path).unlink(missing_ok=True)
            except OSError:
                pass
