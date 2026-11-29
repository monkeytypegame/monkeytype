"""karaoke-api: Yandex Music proxy for the karaoke typing mode.

Nothing is persisted: data is fetched on demand and only lives in a small
in-memory LRU for the lifetime of the process.
"""

from __future__ import annotations

import logging
import os
from collections import OrderedDict
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from yandex_music import ClientAsync
from yandex_music.exceptions import NotFoundError, UnauthorizedError, YandexMusicError

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

log = logging.getLogger("karaoke-api")
TOKEN = os.getenv("YANDEX_MUSIC_TOKEN", "").strip()
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
AUDIO_CACHE_SIZE = int(os.getenv("AUDIO_CACHE_SIZE", "4"))
STATIC_DIR = os.getenv("STATIC_DIR", "")



class LRU(OrderedDict):
    """Tiny bounded cache: lyrics and audio are kept in RAM only, never on disk."""

    def __init__(self, size: int):
        super().__init__()
        self.size = size

    def get_(self, key):
        if key in self:
            self.move_to_end(key)
            return self[key]
        return None

    def put(self, key, value):
        self[key] = value
        self.move_to_end(key)
        while len(self) > self.size:
            self.popitem(last=False)


audio_cache: LRU = LRU(AUDIO_CACHE_SIZE)
lyrics_cache: LRU = LRU(64)
state: dict = {}


@asynccontextmanager
async def lifespan(_: FastAPI):
    state["http"] = httpx.AsyncClient(timeout=10, headers={"User-Agent": "karaoke-api (self-hosted)"})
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
    await state["http"].aclose()


app = FastAPI(title="karaoke-api", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["GET"],
    allow_headers=["*"],
    expose_headers=["X-Preview", "Content-Length"],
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


async def yandex_lyrics(track_id: str, fmt: str) -> str | None:
    try:
        lyr = await ym().tracks_lyrics(track_id, format_=fmt)
        return await lyr.fetch_lyrics_async() if lyr else None
    except YandexMusicError:
        return None


async def lrclib_lyrics(t) -> tuple[str | None, bool]:
    """Exact match by artist/title/duration first, then a looser search."""
    params = {"artist_name": ", ".join(a.name for a in t.artists), "track_name": t.title}
    if t.duration_ms:
        params["duration"] = round(t.duration_ms / 1000)
    try:
        r = await state["http"].get("https://lrclib.net/api/get", params=params)
        if r.status_code == 200:
            data = r.json()
        else:
            loose = {k: params[k] for k in ("artist_name", "track_name")}
            r = await state["http"].get("https://lrclib.net/api/search", params=loose)
            items = r.json() if r.status_code == 200 else []
            data = next((i for i in items if i.get("syncedLyrics")), items[0] if items else None)
        if not data:
            return None, False
        if data.get("syncedLyrics"):
            return data["syncedLyrics"], True
        return data.get("plainLyrics"), False
    except (httpx.HTTPError, ValueError):
        return None, False


@app.get("/api/track/{track_id}/lrc")
async def track_lrc(track_id: str):
    """Returns {source, synced, lrc}. synced=false means plain text without timings."""
    if cached := lyrics_cache.get_(track_id):
        return cached
    t = await get_track(track_id)
    result = None
    if text := await yandex_lyrics(track_id, "LRC"):
        result = {"source": "yandex", "synced": True, "lrc": text}
    else:
        text, synced = await lrclib_lyrics(t)
        if text and synced:
            result = {"source": "lrclib", "synced": True, "lrc": text}
        else:
            plain = await yandex_lyrics(track_id, "TEXT")
            if plain or text:
                result = {"source": "yandex" if plain else "lrclib", "synced": False, "lrc": plain or text}
    if not result:
        raise HTTPException(404, "no lyrics for this track")
    lyrics_cache.put(track_id, result)
    return result


@app.get("/api/track/{track_id}/audio")
async def track_audio(track_id: str):
    """Whole audio file (for decodeAudioData). X-Preview: 1 if only a ~30 s preview is available."""
    if not (hit := audio_cache.get_(track_id)):
        infos = await (await get_track(track_id)).get_download_info_async()
        if not infos:
            raise HTTPException(404, "no download info")
        mp3 = [i for i in infos if i.codec == "mp3"] or infos
        best = max(mp3, key=lambda i: (not i.preview, i.bitrate_in_kbps))
        data = await best.download_bytes_async()
        mime = "audio/mpeg" if best.codec == "mp3" else "audio/aac" if "aac" in best.codec else "application/octet-stream"
        hit = (data, mime, best.preview)
        audio_cache.put(track_id, hit)
    data, mime, preview = hit
    return Response(
        data,
        media_type=mime,
        headers={"X-Preview": "1" if preview else "0", "Cache-Control": "private, max-age=3600"},
    )


# Mounted last so /api/* routes win over static files.
if STATIC_DIR and Path(STATIC_DIR).is_dir():
    app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
