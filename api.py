"""
Student Monitoring System — REST API
=====================================
In-memory data store + REST endpoints for tests, assignments, submissions, grading.
Mounts the face-monitoring WebSocket from face.py and serves static frontend files.
"""

import uuid
import time
from datetime import datetime
from typing import Optional, List

from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# ---------------------------------------------------------------------------
# App setup
# ---------------------------------------------------------------------------
app = FastAPI(title="Student Monitoring System")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include face.py WebSocket routes directly (preserves original /ws/face paths)
from face import app as face_app  # noqa: E402

for route in face_app.routes:
    app.routes.append(route)

import os

# Static files + SPA catch-all are mounted AFTER all API routes (see bottom of file)

# ---------------------------------------------------------------------------
# In-Memory Data Store
# ---------------------------------------------------------------------------
USERS = {
    "teacher1": {"id": "teacher1", "name": "Prof. Sharma", "role": "teacher"},
    "student1": {"id": "student1", "name": "Aarav Patel", "role": "student"},
    "student2": {"id": "student2", "name": "Diya Verma", "role": "student"},
    "student3": {"id": "student3", "name": "Rohan Mehta", "role": "student"},
}

TESTS: dict = {}        # test_id -> test dict
ASSIGNMENTS: dict = {}  # assignment_id -> assignment dict
SUBMISSIONS: dict = {}  # submission_id -> submission dict

# Shared attention log store — face.py writes here
ATTENTION_LOGS: dict = {}  # submission_id -> list of log entries

# ---------------------------------------------------------------------------
# Pydantic Models
# ---------------------------------------------------------------------------

class MCQOption(BaseModel):
    text: str

class Question(BaseModel):
    type: str  # "mcq" or "written"
    prompt: str
    options: Optional[List[MCQOption]] = None  # MCQ only
    correct_option: Optional[int] = None       # MCQ: 0-indexed correct answer
    max_marks: Optional[float] = 1.0           # marks for this question

class CreateTestRequest(BaseModel):
    title: str
    duration_minutes: int
    questions: List[Question]
    created_by: str  # teacher user id

class AssignTestRequest(BaseModel):
    test_id: str
    student_ids: List[str]
    assigned_by: str  # teacher user id

class StartSubmissionRequest(BaseModel):
    assignment_id: str
    student_id: str

class SubmitAnswersRequest(BaseModel):
    answers: dict  # question_index (str) -> answer value

class GradeQuestionRequest(BaseModel):
    question_index: int
    marks: float
    feedback: Optional[str] = ""

class UpdateLogsRequest(BaseModel):
    logs: list

# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------

# ---- Users ----
@app.get("/api/users")
def list_users(role: Optional[str] = Query(None)):
    users = list(USERS.values())
    if role:
        users = [u for u in users if u["role"] == role]
    return users

@app.get("/api/users/{user_id}")
def get_user(user_id: str):
    if user_id not in USERS:
        raise HTTPException(404, "User not found")
    return USERS[user_id]

# ---- Tests ----
@app.get("/api/tests")
def list_tests(created_by: Optional[str] = Query(None)):
    tests = list(TESTS.values())
    if created_by:
        tests = [t for t in tests if t["created_by"] == created_by]
    return tests

@app.get("/api/tests/{test_id}")
def get_test(test_id: str):
    if test_id not in TESTS:
        raise HTTPException(404, "Test not found")
    return TESTS[test_id]

@app.post("/api/tests")
def create_test(req: CreateTestRequest):
    if req.created_by not in USERS or USERS[req.created_by]["role"] != "teacher":
        raise HTTPException(403, "Only teachers can create tests")
    test_id = str(uuid.uuid4())[:8]
    test = {
        "id": test_id,
        "title": req.title,
        "duration_minutes": req.duration_minutes,
        "questions": [q.model_dump() for q in req.questions],
        "created_by": req.created_by,
        "created_at": datetime.now().isoformat(),
    }
    TESTS[test_id] = test
    return test

# ---- Assignments ----
@app.post("/api/assignments")
def assign_test(req: AssignTestRequest):
    if req.test_id not in TESTS:
        raise HTTPException(404, "Test not found")
    created = []
    for sid in req.student_ids:
        if sid not in USERS or USERS[sid]["role"] != "student":
            continue
        # Don't double-assign
        already = any(
            a["test_id"] == req.test_id and a["student_id"] == sid
            for a in ASSIGNMENTS.values()
        )
        if already:
            continue
        aid = str(uuid.uuid4())[:8]
        assignment = {
            "id": aid,
            "test_id": req.test_id,
            "student_id": sid,
            "assigned_by": req.assigned_by,
            "status": "pending",  # pending | in_progress | completed
            "assigned_at": datetime.now().isoformat(),
        }
        ASSIGNMENTS[aid] = assignment
        created.append(assignment)
    return created

@app.get("/api/assignments")
def list_assignments(
    student_id: Optional[str] = Query(None),
    test_id: Optional[str] = Query(None),
):
    result = list(ASSIGNMENTS.values())
    if student_id:
        result = [a for a in result if a["student_id"] == student_id]
    if test_id:
        result = [a for a in result if a["test_id"] == test_id]
    # Enrich with test info
    enriched = []
    for a in result:
        a_copy = dict(a)
        if a["test_id"] in TESTS:
            a_copy["test"] = TESTS[a["test_id"]]
        enriched.append(a_copy)
    return enriched

# ---- Submissions ----
@app.post("/api/submissions")
def start_submission(req: StartSubmissionRequest):
    if req.assignment_id not in ASSIGNMENTS:
        raise HTTPException(404, "Assignment not found")
    assignment = ASSIGNMENTS[req.assignment_id]
    if assignment["student_id"] != req.student_id:
        raise HTTPException(403, "Assignment does not belong to this student")
    # Check if already submitted
    existing = [
        s for s in SUBMISSIONS.values()
        if s["assignment_id"] == req.assignment_id
    ]
    if existing:
        # Return existing submission if not yet completed
        sub = existing[0]
        if sub["status"] == "completed":
            raise HTTPException(400, "Already submitted")
        return sub

    sub_id = str(uuid.uuid4())[:8]
    submission = {
        "id": sub_id,
        "assignment_id": req.assignment_id,
        "student_id": req.student_id,
        "test_id": assignment["test_id"],
        "answers": {},
        "scores": {},        # question_index -> marks awarded
        "feedback": {},      # question_index -> teacher feedback
        "total_score": 0,
        "max_score": 0,
        "status": "in_progress",
        "started_at": datetime.now().isoformat(),
        "submitted_at": None,
        "attention_logs": [],
    }
    SUBMISSIONS[sub_id] = submission
    ATTENTION_LOGS[sub_id] = []
    # Update assignment status
    ASSIGNMENTS[req.assignment_id]["status"] = "in_progress"
    return submission

@app.put("/api/submissions/{sub_id}")
def submit_answers(sub_id: str, req: SubmitAnswersRequest):
    if sub_id not in SUBMISSIONS:
        raise HTTPException(404, "Submission not found")
    sub = SUBMISSIONS[sub_id]
    if sub["status"] == "completed":
        raise HTTPException(400, "Already submitted")

    sub["answers"] = req.answers
    sub["submitted_at"] = datetime.now().isoformat()
    sub["status"] = "completed"

    # Auto-grade MCQs
    test = TESTS.get(sub["test_id"], {})
    questions = test.get("questions", [])
    total_score = 0
    max_score = 0
    for i, q in enumerate(questions):
        idx = str(i)
        q_max = q.get("max_marks", 1.0) or 1.0
        max_score += q_max
        if q["type"] == "mcq" and q.get("correct_option") is not None:
            student_answer = req.answers.get(idx)
            try:
                if int(student_answer) == q["correct_option"]:
                    sub["scores"][idx] = q_max
                    total_score += q_max
                else:
                    sub["scores"][idx] = 0
            except (TypeError, ValueError):
                sub["scores"][idx] = 0
        # Written questions remain ungraded until teacher grades them

    sub["total_score"] = total_score
    sub["max_score"] = max_score

    # Attach attention logs
    sub["attention_logs"] = ATTENTION_LOGS.get(sub_id, [])

    # Update assignment status
    if sub["assignment_id"] in ASSIGNMENTS:
        ASSIGNMENTS[sub["assignment_id"]]["status"] = "completed"

    return sub

@app.get("/api/submissions/{sub_id}")
def get_submission(sub_id: str):
    if sub_id not in SUBMISSIONS:
        raise HTTPException(404, "Submission not found")
    sub = dict(SUBMISSIONS[sub_id])
    # Enrich
    if sub["test_id"] in TESTS:
        sub["test"] = TESTS[sub["test_id"]]
    if sub["student_id"] in USERS:
        sub["student"] = USERS[sub["student_id"]]
    # Latest attention logs
    sub["attention_logs"] = ATTENTION_LOGS.get(sub_id, sub.get("attention_logs", []))
    return sub

@app.put("/api/submissions/{sub_id}/grade")
def grade_question(sub_id: str, req: GradeQuestionRequest):
    if sub_id not in SUBMISSIONS:
        raise HTTPException(404, "Submission not found")
    sub = SUBMISSIONS[sub_id]
    idx = str(req.question_index)
    sub["scores"][idx] = req.marks
    sub["feedback"][idx] = req.feedback
    # Recalculate total
    sub["total_score"] = sum(sub["scores"].values())
    return sub

@app.put("/api/submissions/{sub_id}/logs")
def update_attention_logs(sub_id: str, req: UpdateLogsRequest):
    ATTENTION_LOGS[sub_id] = req.logs
    if sub_id in SUBMISSIONS:
        SUBMISSIONS[sub_id]["attention_logs"] = req.logs
    return {"status": "ok"}

@app.get("/api/results")
def get_results(teacher_id: Optional[str] = Query(None)):
    """Get all submissions for tests created by this teacher."""
    results = []
    for sub in SUBMISSIONS.values():
        test = TESTS.get(sub["test_id"])
        if not test:
            continue
        if teacher_id and test["created_by"] != teacher_id:
            continue
        entry = dict(sub)
        entry["test"] = test
        entry["student"] = USERS.get(sub["student_id"], {})
        entry["attention_logs"] = ATTENTION_LOGS.get(sub["id"], sub.get("attention_logs", []))
        results.append(entry)
    return results

# ---------------------------------------------------------------------------
# SPA Static File Serving (must be LAST — after all API routes)
# ---------------------------------------------------------------------------
from fastapi.responses import FileResponse

_dist_dir = "react-frontend/dist" if os.path.isdir("react-frontend/dist") else "frontend"

@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    """Serve React SPA — returns index.html for any non-API route (client-side routing)."""
    # Try to serve the exact file first (JS, CSS, images, etc.)
    file_path = os.path.join(_dist_dir, full_path)
    if full_path and os.path.isfile(file_path):
        return FileResponse(file_path)
    # Otherwise return index.html for React Router to handle
    index_path = os.path.join(_dist_dir, "index.html")
    if os.path.isfile(index_path):
        return FileResponse(index_path)
    # Fallback if dist doesn't exist
    return {"error": "Frontend not built. Run 'npm run build' in react-frontend/"}

