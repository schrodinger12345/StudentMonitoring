import asyncio
import base64
import json
import threading
import time
from collections import deque
import math
import mediapipe as mp
import cv2
import numpy as np
from numpy import append as np_append
from fastapi import FastAPI , WebSocket

app = FastAPI()

mp_face_mesh = mp.solutions.face_mesh.FaceMesh(static_image_mode=False,max_num_faces=1,min_detection_confidence=0.55,min_tracking_confidence=0.55)
mp_drawing = mp.solutions.drawing_utils
webcam = cv2.VideoCapture(1)

@app.websocket("/WS/video")
async def face_monitoring(websocket: WebSocket):
    await websocket.accept()
    while webcam.isOpened():
        success, frame = webcam.read()
        if not success:
            break
        
        start = time.time()
        
        frame = cv2.cvtColor(cv2.flip(frame,1), cv2.COLOR_BGR2RGB)

        frame.flags.writeable = False
        results = mp_face_mesh.process(frame)
        frame.flags.writeable = True
        frame = cv2.cvtColor(frame, cv2.COLOR_RGB2BGR)

        img_h, img_w , img_c = frame.shape
        face_3d = []
        face_2d = []

        if results.multi_face_landmarks:
            for face_landmarks in results.multi_face_landmarks:
                for idx, lm in enumerate(face_landmarks.landmark):
                    if idx == 33 or idx == 263 or idx == 4 or idx == 61 or idx == 291 or idx == 199:
                        if idx == 4:
                            nose_2d = (lm.x * img_w , lm.y * img_h)
                            nose_3d = (lm.x * img_w , lm.y * img_h , lm.z * 3000)
                        x ,y = int(lm.x*img_w) , int(lm.y*img_h)
                        face_2d = np_append(face_2d, [x,y])
                        face_3d = np_append(face_3d, [x,y, lm.z])

                face_2d = np.array(face_2d , dtype=np.float64).reshape(-1, 2)
                face_3d = np.array(face_3d , dtype=np.float64).reshape(-1, 3)

                focal_length = 1 * img_w
                cam_matrix = np.array([[focal_length, 0, img_h / 2],
                                    [0, focal_length, img_w / 2],
                                    [0, 0, 1]])

                #distortion parameters
                dist_matrix = np.zeros((4, 1), dtype=np.float64)

                success, rot_vec, trans_vec = cv2.solvePnP(face_3d, face_2d, cam_matrix, dist_matrix)

                #convert rotation vector to rotation matrix
                rmat, jac = cv2.Rodrigues(rot_vec)

                #get euler angles
                angles, mtxR, mtxQ, qx, qy, qz = cv2.RQDecomp3x3(rmat)
                #print(angles)
                x = angles[0] * 360
                y = angles[1] * 360
                z = angles[2] * 360


                if y < -10:
                    text = "Looking Left"
                elif y > 10:
                    text = "Looking Right"
                elif x < -10:
                    text = "Looking Down"
                elif x > 10:
                    text = "Looking Up"
                else:
                    text = "Forward"

                    
                
                

                #if not forward for more than 4 seconds, alert
                if text != "Forward":
                    start_time = globals().get('start_time', None)
                    if start_time is None:  # First time looking away
                        start_time = time.perf_counter()
                    else:
                        elapsed = time.perf_counter() - start_time
                        if elapsed > 4:
                            cv2.putText(frame, "NOT ATTENTIVE!!", (20, 150), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 255), 2)
                            print(f"Not forward for {elapsed:.1f} seconds")
                elif text == "Forward":
                    start_time = None 
                

                nose_3d_projection, jacobian = cv2.projectPoints(nose_3d, rot_vec, trans_vec, cam_matrix, dist_matrix)
                p1 = (int(nose_2d[0]), int(nose_2d[1]))
                p2 = (int(nose_2d[0] + y * 10), int(nose_2d[1] - x * 10))
                cv2.line(frame, p1, p2, (255, 0, 0), 3)

                cv2.putText(frame ,text, (20, 50), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 255, 0), 2)
        else:
            cv2.putText(frame, "No Face Detected", (20, 50), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 255), 2)       
            start_time = None

        end = time.time()
        total_time = end - start
        fps = 1 / total_time


    # Smoothing buffer (prevents flickering)
        emotion_buffer = deque(maxlen=7)

        def euclidean(p1, p2):
            return math.sqrt((p1.x - p2.x)**2 + (p1.y - p2.y)**2)

        # ---- VIBE TRACKING ----
        if results.multi_face_landmarks:
            for face_landmarks in results.multi_face_landmarks:

                # Key landmarks
                mouth_left = face_landmarks.landmark[61]
                mouth_right = face_landmarks.landmark[291]

                left_eye = face_landmarks.landmark[33]
                right_eye = face_landmarks.landmark[263]

                left_eyebrow = face_landmarks.landmark[107]
                right_eyebrow = face_landmarks.landmark[336]

                # ---- NORMALIZATION REFERENCE ----
                eye_distance = euclidean(left_eye, right_eye)

                if eye_distance == 0:
                    continue  # safety

                # ---- NORMALIZED FEATURES ----
                mouth_width = euclidean(mouth_left, mouth_right) / eye_distance
                eyebrow_height = euclidean(left_eyebrow, right_eyebrow) / eye_distance

                # ---- EMOTION LOGIC ----
                if eyebrow_height < 0.325:
                    emotion = "Confused"
                elif mouth_width > 0.575:
                    emotion = "Happy"
                else:
                    emotion = "Neutral"

                # ---- SMOOTHING ----
                emotion_buffer.append(emotion)
                emotion = max(set(emotion_buffer), key=emotion_buffer.count)

                cv2.putText(frame,f"Emotion: {emotion}",(20, 100),cv2.FONT_HERSHEY_SIMPLEX,1,(0, 255, 0),2)


                # Draw face landmarks
                mp_drawing.draw_landmarks(
                    image=frame,
                    landmark_list=face_landmarks,
                    connections=mp.solutions.face_mesh.FACEMESH_TESSELATION,
                    landmark_drawing_spec=None,
                    connection_drawing_spec=mp_drawing.DrawingSpec(color=(0, 255, 0), thickness=1, circle_radius=1)
                )
                
        _, buffer = cv2.imencode('.jpg', frame)
        jpg_base64 = base64.b64encode(buffer).decode("utf-8")

        await websocket.send_text(jpg_base64)
        await asyncio.sleep(0.03)  # ~30 FPS
        # cv2.imshow("Webcam Feed",frame)
        # if cv2.waitKey(5) & 0xFF == ord("q"):
        #     break

webcam.release()
cv2.destroyAllWindows()



