import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect

from netauditor.api.deps import get_job_manager
from netauditor.api.jobs import JobManager
from netauditor.api.schemas import TERMINAL_STATUSES, JobState
from netauditor.i18n import Lang, get_lang, t

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


def _require(jobs: JobManager, job_id: str, lang: Lang = "es") -> None:
    if not jobs.exists(job_id):
        raise HTTPException(status_code=404, detail=t("job_not_found", lang))


@router.get("/{job_id}", response_model=JobState)
def get_job(
    job_id: str, jobs: Annotated[JobManager, Depends(get_job_manager)], lang: Annotated[Lang, Depends(get_lang)]
) -> JobState:
    _require(jobs, job_id, lang)
    return jobs.get(job_id)


@router.post("/{job_id}/cancel", response_model=JobState)
def cancel_job(
    job_id: str, jobs: Annotated[JobManager, Depends(get_job_manager)], lang: Annotated[Lang, Depends(get_lang)]
) -> JobState:
    _require(jobs, job_id, lang)
    jobs.cancel(job_id)
    return jobs.get(job_id)


@router.websocket("/{job_id}/ws")
async def job_ws(websocket: WebSocket, job_id: str,
                 jobs: Annotated[JobManager, Depends(get_job_manager)]) -> None:
    if not jobs.exists(job_id):
        await websocket.close(code=4404)
        return
    await websocket.accept()
    queue = jobs.subscribe(job_id)
    receive = asyncio.ensure_future(websocket.receive())
    try:
        while True:
            getter = asyncio.ensure_future(queue.get())
            try:
                await asyncio.wait({getter, receive}, return_when=asyncio.FIRST_COMPLETED)
            finally:
                if not getter.done():
                    getter.cancel()
            if receive.done():
                if receive.result()["type"] == "websocket.disconnect":
                    return
                receive = asyncio.ensure_future(websocket.receive())  # ignorar mensajes del cliente
            if not getter.done() or getter.cancelled():
                continue
            state = getter.result()
            await websocket.send_json(state.model_dump(mode="json"))
            if state.status in TERMINAL_STATUSES:
                break
        await websocket.close()
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        if not receive.done():
            receive.cancel()
        jobs.unsubscribe(job_id, queue)
