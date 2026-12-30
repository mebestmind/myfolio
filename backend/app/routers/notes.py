from typing import Optional
from fastapi import APIRouter
from ..database import get_conn
from ..models import NoteCreate

router = APIRouter(prefix="/api/notes", tags=["notes"])


@router.get("")
def list_notes(category: Optional[str] = None):
    with get_conn() as conn:
        if category and category != "전체":
            rows = conn.execute(
                "SELECT * FROM insight_notes WHERE category = ? ORDER BY id DESC", (category,)
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM insight_notes ORDER BY id DESC").fetchall()
    return {"notes": [dict(r) for r in rows]}


@router.post("")
def create_note(payload: NoteCreate):
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO insight_notes (category, title, content, source, source_url, tags)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                payload.category,
                payload.title,
                payload.content,
                payload.source,
                payload.source_url,
                payload.tags,
            ),
        )
        return {"id": cur.lastrowid, "status": "created"}


@router.delete("/{note_id}")
def delete_note(note_id: int):
    with get_conn() as conn:
        conn.execute("DELETE FROM insight_notes WHERE id = ?", (note_id,))
    return {"status": "deleted"}
