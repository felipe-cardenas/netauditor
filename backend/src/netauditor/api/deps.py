from fastapi.requests import HTTPConnection

from netauditor.api.jobs import JobManager
from netauditor.db.repository import Repository


def get_job_manager(conn: HTTPConnection) -> JobManager:
    return conn.app.state.job_manager


def get_repo() -> Repository:
    return Repository()
