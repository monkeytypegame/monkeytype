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
from fastapi import FastAPI, HTTPException, Query, Request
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


def cover_url(uri: str | None, size: str = "400x400") -> str | None:
    return f"https://{uri.replace('%%', size)}" if uri else None


def track_json(t) -> dict:
    album = t.albums[0] if t.albums else None
    li = t.lyrics_info
    return {
        "id": str(t.id),
        "albumId": str(album.id) if album else None,
        "title": t.title + (f" ({t.version})" if t.version else ""),
        "artists": [a.name for a in t.artists],
        "album": album.title if album else None,
        "durationMs": t.duration_ms,
        "cover": cover_url(t.cover_uri),
        "lyrics": bool(li and (li.has_available_sync_lyrics or li.has_available_text_lyrics)),
        "syncedLyrics": bool(li and li.has_available_sync_lyrics),
        "explicit": t.content_warning == "explicit",
    }


async def get_track(track_id: str):
    tracks = await ym().tracks([track_id])
    if not tracks:
        raise HTTPException(404, "track not found")
    return tracks[0]


@app.get("/api/search")
async def search(q: str = Query(..., min_length=1, max_length=200), page: int = 0):
    res = await ym().search(q, type_="track", page=page)
    if not res or not res.tracks:
        return {"total": 0, "page": page, "tracks": []}
    return {
        "total": res.tracks.total,
        "page": page,
        "tracks": [track_json(t) for t in res.tracks.results if t.available],
    }


@app.get("/api/track/{track_id}")
async def track_meta(track_id: str):
    return track_json(await get_track(track_id))
