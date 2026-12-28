from __future__ import annotations

import base64
import json
import time
from pathlib import Path
from typing import Any

import cv2
import httpx

from ..config import WorkerSettings
from ..models import PipelineContext, StageTelemetry, resolve_contained_path


def build_telemetry_json(sensors_doc: dict[str, Any]) -> dict[str, Any]:
    compass = sensors_doc.get("compass_north_alignment") or {}
    samples_out: list[dict[str, Any]] = []
    for sample in sensors_doc.get("samples") or []:
        pos = sample.get("position") or {}
        cellular = sample.get("cellular") or {}
        wifi = sample.get("wifi") or {}
        samples_out.append(
            {
                "x": round(float(pos.get("x", 0.0)), 3),
                "y": round(float(pos.get("y", 0.12)), 3),
                "z": round(float(pos.get("z", 0.0)), 3),
                "network_type": str(cellular.get("network_type", "UNKNOWN")),
                "rsrp_dbm": float(cellular.get("rsrp_dbm", -95.0)),
                "wifi_rssi_dbm": float(wifi["rssi_dbm"]) if "rssi_dbm" in wifi else None,
            }
        )

    return {
        "compass_north_deg": float(compass.get("true_north_offset_deg", 0.0)),
        "magnetic_declination_deg": float(compass.get("magnetic_declination_deg", 0.0)),
        "samples": samples_out,
    }


def build_hd_hotspots(ctx: PipelineContext) -> list[dict[str, Any]]:
    hotspots: list[dict[str, Any]] = []
    if not ctx.hd_photo_paths or not ctx.sharp_frames:
        return hotspots

    sorted_rel = sorted(ctx.hd_photo_paths.keys())
    for idx, rel_path in enumerate(sorted_rel):
        anchor_frame = ctx.sharp_frames[min(idx, len(ctx.sharp_frames) - 1)]
        pos = anchor_frame["pose_6dof"]["position"]
        stem = Path(rel_path).stem.replace("_", " ").replace("-", " ").title()
        hotspots.append(
            {
                "id": f"hs-{idx + 1}",
                "label": stem[:60] or f"Detalle HD {idx + 1}",
                "relative_path": rel_path,
                "position": {
                    "x": round(float(pos["x"]), 2),
                    "y": round(float(pos["y"]), 2),
                    "z": round(float(pos["z"]), 2),
                },
                "description": f"Fotografía de detalle HD capturada en frame {anchor_frame['frame_index']}.",
            }
        )
    return hotspots


def _encode_keyframe_jpeg_b64(img_path: Path) -> str | None:
    img = cv2.imread(str(img_path))
    if img is None:
        return None
    h, w = img.shape[:2]
    max_side = 512
    if max(h, w) > max_side:
        scale = max_side / float(max(h, w))
        img = cv2.resize(img, (max(1, int(w * scale)), max(1, int(h * scale))))
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 70])
    if not ok:
        return None
    return base64.b64encode(buf.tobytes()).decode("ascii")


def _label_rooms_with_gemini(
    ctx: PipelineContext,
    settings: WorkerSettings,
) -> tuple[bool, str]:
    """
    Calls Gemini API with already-measured polygons + 2-4 keyframes strictly to
    assign room labels and a short commercial summary. NEVER mutates `area_m2` or `polygon`.
    """
    if not settings.gemini_api_key or not ctx.floorplan_json:
        return False, "GEMINI_API_KEY not configured; kept deterministic geometric labels."

    rooms = ctx.floorplan_json.get("rooms", [])
    room_summary = [
        {"id": r["id"], "measured_area_m2": r["area_m2"]}
        for r in rooms
    ]

    parts: list[dict[str, Any]] = [
        {
            "text": (
                "Eres un asistente inmobiliario. Etiqueta cada habitación de la lista "
                "según las fotos y redacta una descripción comercial breve (máx 2 frases). "
                "PROHIBIDO inventar o cambiar metros cuadrados. "
                "Responde SOLO en JSON válido con el esquema: "
                '{"rooms":[{"id":"room-1","label":"Sala"}],"summary":"..."}. '
                f"Habitaciones medidas: {json.dumps(room_summary)}"
            )
        }
    ]

    keyframes = ctx.sharp_frames[:4]
    for kf in keyframes:
        img_path = resolve_contained_path(ctx.input_dir, kf["image_file"])
        b64 = _encode_keyframe_jpeg_b64(img_path)
        if b64:
            parts.append({"inline_data": {"mime_type": "image/jpeg", "data": b64}})

    endpoint = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }

    try:
        with httpx.Client(timeout=settings.http_timeout_seconds) as client:
            resp = client.post(
                endpoint,
                headers={"x-goog-api-key": settings.gemini_api_key},
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()

        text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        label_map = {
            str(item["id"]): str(item["label"]).strip()[:60]
            for item in parsed.get("rooms", [])
            if isinstance(item, dict) and item.get("id") and item.get("label")
        }

        # Strictly update ONLY `name`; geometry and `area_m2` remain untouched
        for room in rooms:
            if room["id"] in label_map and label_map[room["id"]]:
                room["name"] = label_map[room["id"]]

        summary = parsed.get("summary")
        if isinstance(summary, str) and summary.strip():
            ctx.commercial_summary = summary.strip()[:400]

        return True, f"Gemini ({settings.gemini_model}) labeled {len(label_map)} room(s)."
    except Exception as exc:
        return False, f"Gemini labeling degraded cleanly ({exc.__class__.__name__})."


def run_semantics_stage(ctx: PipelineContext, settings: WorkerSettings) -> StageTelemetry:
    started = time.monotonic()
    ctx.telemetry_json = build_telemetry_json(ctx.sensors_doc or {})
    ctx.hd_hotspots_json = build_hd_hotspots(ctx)

    gemini_ok, gemini_note = _label_rooms_with_gemini(ctx, settings)
    status = "ok" if (gemini_ok or not settings.gemini_api_key) else "degraded"

    return StageTelemetry(
        stage="semantics",
        status=status,
        duration_ms=int((time.monotonic() - started) * 1000),
        detail=(
            f"Telemetry built ({len(ctx.telemetry_json['samples'])} samples, "
            f"{len(ctx.hd_hotspots_json)} HD hotspots). {gemini_note}"
        ),
        metrics={
            "telemetry_samples": len(ctx.telemetry_json["samples"]),
            "hd_hotspots": len(ctx.hd_hotspots_json),
            "gemini_labeled": gemini_ok,
        },
    )
