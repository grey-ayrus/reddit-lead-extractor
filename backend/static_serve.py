"""Optional SPA static file serving for Docker production deployment.
Only activates when the static/ directory exists (built frontend).
"""
from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse


STATIC_DIR = os.path.join(os.path.dirname(__file__), "static")


def mount_static(app: FastAPI):
    if not os.path.isdir(STATIC_DIR):
        return

    assets_dir = os.path.join(STATIC_DIR, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="static-assets")

    @app.get("/{path:path}")
    async def serve_spa(path: str):
        file_path = os.path.join(STATIC_DIR, path)
        if os.path.isfile(file_path):
            return FileResponse(file_path)
        return FileResponse(os.path.join(STATIC_DIR, "index.html"))
