import json
import math
import uuid
from datetime import datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logger_handler import logger
from app.models.note import Note
from app.models.review_record import ReviewRecord

INTERVALS = [1, 2, 4, 7, 15, 30]
VALID_QUALITIES = {"again", "hard", "good", "easy"}


def get_next_interval(review_count: int) -> int:
    """
    Return the next review interval by completed review count.

    review_count = 0 means the note should be reviewed today. After the first
    completed review, the interval moves to INTERVALS[0].
    """
    if review_count <= 0:
        return 0
    if review_count <= len(INTERVALS):
        return INTERVALS[review_count - 1]
    return INTERVALS[-1]


def calculate_review_schedule(review_count: int, current_interval: int | None, quality: str) -> tuple[int, int, datetime]:
    now = datetime.now()
    quality = quality if quality in VALID_QUALITIES else "good"

    if quality == "again":
        return review_count, 1, now + timedelta(hours=6)

    new_count = review_count + 1
    base_interval = get_next_interval(new_count)
    if quality == "hard":
        next_interval = max(1, min(base_interval, current_interval or base_interval))
    elif quality == "easy":
        next_interval = max(base_interval + 1, math.ceil(base_interval * 1.5))
    else:
        next_interval = base_interval

    return new_count, next_interval, now + timedelta(days=next_interval)


class ReviewService:
    async def ensure_note_review(
        self,
        db: AsyncSession,
        note_id: str,
        user_id: str,
        *,
        due_now: bool = False,
    ) -> ReviewRecord | None:
        existing_result = await db.execute(
            select(ReviewRecord).where(
                ReviewRecord.note_id == note_id,
                ReviewRecord.user_id == user_id,
            )
        )
        existing = existing_result.scalars().first()
        if existing:
            return existing

        initial_interval = get_next_interval(0)
        first_due = datetime.now() if due_now else datetime.now() + timedelta(days=initial_interval)
        review = ReviewRecord(
            id=str(uuid.uuid4()),
            note_id=note_id,
            user_id=user_id,
            next_review_at=first_due,
            interval_days=initial_interval,
            review_count=0,
        )
        db.add(review)
        await db.commit()
        return review

    async def ensure_user_reviews(self, db: AsyncSession, user_id: str) -> int:
        notes_result = await db.execute(select(Note.id).where(Note.user_id == user_id))
        note_ids = [row[0] for row in notes_result.all()]
        if not note_ids:
            return 0

        existing_result = await db.execute(
            select(ReviewRecord.note_id).where(
                ReviewRecord.user_id == user_id,
                ReviewRecord.note_id.in_(note_ids),
            )
        )
        existing_note_ids = {row[0] for row in existing_result.all()}
        missing_note_ids = [note_id for note_id in note_ids if note_id not in existing_note_ids]

        for note_id in missing_note_ids:
            db.add(
                ReviewRecord(
                    id=str(uuid.uuid4()),
                    note_id=note_id,
                    user_id=user_id,
                    next_review_at=datetime.now(),
                    interval_days=get_next_interval(0),
                    review_count=0,
                )
            )

        if missing_note_ids:
            await db.commit()
        return len(missing_note_ids)

    async def get_today_reviews(self, db: AsyncSession, user_id: str) -> list[dict]:
        await self.ensure_user_reviews(db, user_id)
        now = datetime.now()

        stmt = (
            select(ReviewRecord, Note.title, Note.content, Note.tags, Note.category, Note.updated_at)
            .join(Note, ReviewRecord.note_id == Note.id)
            .where(
                ReviewRecord.user_id == user_id,
                ReviewRecord.next_review_at <= now,
            )
            .order_by(ReviewRecord.next_review_at.asc(), Note.updated_at.desc())
        )
        result = await db.execute(stmt)

        reviews = []
        seen_note_ids = set()
        for record, title, content, tags, category, updated_at in result.all():
            if record.note_id in seen_note_ids:
                continue
            seen_note_ids.add(record.note_id)
            reviews.append({
                "review_id": record.id,
                "note_id": record.note_id,
                "title": title,
                "content_preview": content[:320] if content else "",
                "tags": tags or [],
                "category": category or "",
                "review_count": record.review_count if record.review_count is not None else 0,
                "last_reviewed_at": str(record.last_reviewed_at) if record.last_reviewed_at else None,
                "next_review_at": str(record.next_review_at) if record.next_review_at else None,
                "interval_days": record.interval_days if record.interval_days is not None else 0,
                "updated_at": str(updated_at) if updated_at else None,
            })

        return reviews

    async def mark_reviewed(self, db: AsyncSession, note_id: str, user_id: str, quality: str = "good") -> dict:
        record_result = await db.execute(
            select(ReviewRecord).where(
                ReviewRecord.note_id == note_id,
                ReviewRecord.user_id == user_id,
            )
        )
        record = record_result.scalars().first()

        if not record:
            record = await self.ensure_note_review(db, note_id, user_id, due_now=True)
            if not record:
                return {"success": False, "message": "回顾记录不存在"}

        new_count, next_interval, next_at = calculate_review_schedule(
            record.review_count if record.review_count is not None else 0,
            record.interval_days if record.interval_days is not None else 0,
            quality,
        )

        await db.execute(
            update(ReviewRecord)
            .where(ReviewRecord.id == record.id)
            .values(
                review_count=new_count,
                interval_days=next_interval,
                last_reviewed_at=datetime.now(),
                next_review_at=next_at,
            )
        )
        await db.commit()

        logger.info(
            "review completed note_id=%s quality=%s review_count=%s next_interval=%s",
            note_id,
            quality,
            new_count,
            next_interval,
        )

        return {
            "success": True,
            "message": "已更新复习计划",
            "quality": quality,
            "review_count": new_count,
            "interval_days": next_interval,
            "next_review_at": str(next_at),
        }

    async def generate_review_question(self, content: str) -> dict:
        raw = ""
        try:
            from langchain_core.messages import HumanMessage

            from app.core.background_init import init_manager
            from app.utils.prompt_loader import load_prompt

            chat_model = init_manager.chat_model
            prompt_template = load_prompt("review_question_prompt")
            prompt = prompt_template.format(content=content[:2000])
            response = await chat_model.ainvoke([HumanMessage(content=prompt)])
            raw = response.content.strip()

            if "```json" in raw:
                raw = raw.split("```json")[1].split("```")[0].strip()
            elif "```" in raw:
                raw = raw.split("```")[1].split("```")[0].strip()

            brace_start = raw.find("{")
            if brace_start > 0:
                raw = raw[brace_start:]

            data = json.loads(raw)
            return {
                "question": data["question"],
                "choices": data["choices"],
                "answer": data["answer"],
            }
        except Exception as e:
            logger.error("failed to generate review question: %s | raw=%s", e, raw[:300])
            return {
                "question": "请回顾这篇笔记的主要内容",
                "choices": ["不太确定", "需要复习", "基本掌握", "完全理解"],
                "answer": "基本掌握",
            }

    async def get_review_question_for_note(
        self, db: AsyncSession, note_id: str, user_id: str
    ) -> dict:
        note = await db.scalar(select(Note).where(Note.id == note_id, Note.user_id == user_id))
        if not note:
            return {
                "question": "笔记不存在",
                "choices": [],
                "answer": "",
            }
        return await self.generate_review_question(note.content or "")


review_service = ReviewService()


def get_review_service() -> ReviewService:
    return review_service
