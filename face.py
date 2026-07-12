import asyncio
import base64
import json
import time
from collections import deque
from datetime import datetime
import math
import mediapipe as mp
import cv2
import numpy as np

try:
    import winsound
except ImportError:  # Non-Windows fallback
    winsound = None
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI()

mp_face_mesh = mp.solutions.face_mesh.FaceMesh(
    static_image_mode=False, max_num_faces=1, min_detection_confidence=0.55, min_tracking_confidence=0.55
)
mp_drawing = mp.solutions.drawing_utils

# Lazy webcam — opened on first WebSocket connection, shared across calls
_webcam = None

def _get_webcam():
    global _webcam
    if _webcam is None or not _webcam.isOpened():
        _webcam = cv2.VideoCapture(0)
    return _webcam

@app.websocket("/ws/video")
@app.websocket("/ws/face")
@app.websocket("/WS/video")
@app.websocket("/WS/face")
async def face_monitoring(websocket: WebSocket):
    await websocket.accept()

    # Parse submission_id from query string (if provided by exam page)
    submission_id = websocket.query_params.get("submission_id", None)

    start_time = None
    alert_active = False
    log_start_time = None
    emotion_buffer = deque(maxlen=7)
    inattentive_logs = []  # Store inattentive session logs

    webcam = _get_webcam()
    try:
        while webcam.isOpened():
            try:
                success, frame = webcam.read()
                if not success:
                    break

                frame = cv2.cvtColor(cv2.flip(frame, 1), cv2.COLOR_BGR2RGB)
                frame.flags.writeable = False
                results = mp_face_mesh.process(frame)
                frame.flags.writeable = True
                frame = cv2.cvtColor(frame, cv2.COLOR_RGB2BGR)

                img_h, img_w, _ = frame.shape
                text = "Forward"
                emotion = "Neutral"

                if results.multi_face_landmarks:
                    face_landmarks = results.multi_face_landmarks[0]
                    face_2d = []
                    face_3d = []
                    for idx, lm in enumerate(face_landmarks.landmark):
                        if idx in (33, 263, 4, 61, 291, 199):
                            if idx == 4:
                                nose_2d = (lm.x * img_w, lm.y * img_h)
                                nose_3d = (lm.x * img_w, lm.y * img_h, lm.z * 3000)
                            x, y = int(lm.x * img_w), int(lm.y * img_h)
                            face_2d.extend([x, y])
                            face_3d.extend([x, y, lm.z])

                    face_2d = np.array(face_2d, dtype=np.float64).reshape(-1, 2)
                    face_3d = np.array(face_3d, dtype=np.float64).reshape(-1, 3)

                    focal_length = img_w
                    cam_matrix = np.array(
                        [[focal_length, 0, img_h / 2], [0, focal_length, img_w / 2], [0, 0, 1]]
                    )
                    dist_matrix = np.zeros((4, 1), dtype=np.float64)

                    success_pnp, rot_vec, trans_vec = cv2.solvePnP(face_3d, face_2d, cam_matrix, dist_matrix)
                    if success_pnp:
                        rmat, _ = cv2.Rodrigues(rot_vec)
                        angles, *_ = cv2.RQDecomp3x3(rmat)
                        pitch = angles[0] * 360
                        yaw = angles[1] * 360

                        if yaw < -10:
                            text = "Looking Left"
                        elif yaw > 10:
                            text = "Looking Right"
                        elif pitch < -10:
                            text = "Looking Down"
                        elif pitch > 10:
                            text = "Looking Up"
                        else:
                            text = "Forward"

                        if text != "Forward":
                            if start_time is None:
                                start_time = time.perf_counter()
                            if not alert_active:
                                elapsed = time.perf_counter() - start_time
                                if elapsed >= 4.0:
                                    alert_active = True
                                    log_start_time = time.time()
                                    if winsound:
                                        try:
                                            winsound.Beep(1000, 500)
                                        except Exception:
                                            pass
                        else:
                            if alert_active:
                                duration = 0.0
                                if log_start_time is not None:
                                    duration = time.time() - log_start_time
                                # Store log entry instead of writing to file
                                log_entry = {
                                    "start": datetime.fromtimestamp(log_start_time).isoformat() if log_start_time else "unknown",
                                    "duration_sec": round(duration, 2)
                                }
                                inattentive_logs.append(log_entry)
                                # Keep only last 20 logs
                                if len(inattentive_logs) > 20:
                                    inattentive_logs.pop(0)
                                # Persist to shared store for API access
                                if submission_id:
                                    try:
                                        from api import ATTENTION_LOGS
                                        ATTENTION_LOGS[submission_id] = list(inattentive_logs)
                                    except ImportError:
                                        pass
                            alert_active = False
                            log_start_time = None
                            start_time = None

                        nose_3d_projection, _ = cv2.projectPoints(nose_3d, rot_vec, trans_vec, cam_matrix, dist_matrix)
                        p1 = (int(nose_2d[0]), int(nose_2d[1]))
                        p2 = (int(nose_2d[0] + yaw * 10), int(nose_2d[1] - pitch * 10))
                        cv2.line(frame, p1, p2, (255, 0, 0), 3)

                    def euclidean(p1, p2):
                        return math.sqrt((p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2)

                    mouth_left = face_landmarks.landmark[61]
                    mouth_right = face_landmarks.landmark[291]
                    left_eye = face_landmarks.landmark[33]
                    right_eye = face_landmarks.landmark[263]
                    left_eyebrow = face_landmarks.landmark[107]
                    right_eyebrow = face_landmarks.landmark[336]

                    eye_distance = euclidean(left_eye, right_eye)
                    if eye_distance > 0:
                        mouth_width = euclidean(mouth_left, mouth_right) / eye_distance
                        eyebrow_height = euclidean(left_eyebrow, right_eyebrow) / eye_distance

                        if eyebrow_height < 0.325:
                            emotion = "Confused"
                        elif mouth_width > 0.575:
                            emotion = "Happy"
                        else:
                            emotion = "Neutral"

                        emotion_buffer.append(emotion)
                        emotion = max(set(emotion_buffer), key=emotion_buffer.count)

                    cv2.putText(frame, f"Emotion: {emotion}", (20, 100), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 255, 0), 2)
                    cv2.putText(frame, text, (20, 50), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 255, 0), 2)
                    mp_drawing.draw_landmarks(
                        image=frame,
                        landmark_list=face_landmarks,
                        connections=mp.solutions.face_mesh.FACEMESH_TESSELATION,
                        landmark_drawing_spec=None,
                        connection_drawing_spec=mp_drawing.DrawingSpec(color=(0, 255, 0), thickness=1, circle_radius=1),
                    )
                else:
                    cv2.putText(frame, "No Face Detected", (20, 50), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 255), 2)
                    start_time = None

                inattentive_seconds = 0.0
                if start_time is not None and text != "Forward":
                    inattentive_seconds = time.perf_counter() - start_time

                _, buffer = cv2.imencode(".jpg", frame)
                jpg_base64 = base64.b64encode(buffer).decode("utf-8")

                payload = {
                    "frame": jpg_base64,
                    "focus": text,
                    "mood": emotion,
                    "inattentive_seconds": round(inattentive_seconds, 2),
                    "timestamp": time.time(),
                    "logs": inattentive_logs
                }

                await websocket.send_text(json.dumps(payload))
                await asyncio.sleep(0.03)  # ~30 FPS
            except WebSocketDisconnect:
                # Browser closed; break the loop and clean up.
                break
            except Exception:
                # If anything goes wrong during a frame, skip this iteration instead of dropping the websocket.
                start_time = None
                alert_active = False
                log_start_time = None
                continue
    except WebSocketDisconnect:
        pass
    finally:
        # Don't release the shared webcam here — it's reused across connections
        cv2.destroyAllWindows()



