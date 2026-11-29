"""karaoke-api: Yandex Music proxy for the karaoke typing mode.

Nothing is persisted: data is fetched on demand for the user who runs the
service with their own token.
"""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from yandex_music import ClientAsync
from yandex_music.exceptions import NotFoundError, UnauthorizedError, YandexMusicError

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

log = logging.getLogger("karaoke-api")
TOKEN = os.getenv("YANDEX_MUSIC_TOKEN", "").strip()
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]

state: dict = {}


@asynccontextmanager
async def lifespan(_: FastAPI):
    state["ym"] = None
    if TOKEN:
        try:
            state["ym"] = await ClientAsync(TOKEN).init()
            acc = state["ym"].me.account if state["ym"].me else None
            log.info("Yandex Music: logged in as %s", getattr(acc, "login", "?"))
        except Exception as e:  # noqa: BLE001
            log.error("Yandex Music init failed: %s", e)
    else:
        log.warning("YANDEX_MUSIC_TOKEN is not set; Yandex endpoints will return 503")
    yield


app = FastAPI(title="karaoke-api", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["GET"],
    allow_headers=["*"],
)


@app.exception_handler(YandexMusicError)
async def ym_error(_: Request, exc: YandexMusicError):
    code = 401 if isinstance(exc, UnauthorizedError) else 404 if isinstance(exc, NotFoundError) else 502
    return JSONResponse({"detail": f"yandex: {exc}"}, status_code=code)


def ym() -> ClientAsync:
    if state.get("ym") is None:
        raise HTTPException(503, "Yandex Music client is not configured (check YANDEX_MUSIC_TOKEN)")
    return state["ym"]


@app.get("/api/health")
async def health():
    client = state.get("ym")
    plus = None
    if client and client.me and client.me.plus:
        plus = bool(client.me.plus.has_plus)
    return {"ok": True, "yandex": client is not None, "plus": plus}
