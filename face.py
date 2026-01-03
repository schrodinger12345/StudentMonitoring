import cv2
import mediapipe as mp

mp_face_detection = mp.solutions.face_mesh.FaceMesh(static_image_mode=False,max_num_faces=1,min_detection_confidence=0.55,min_tracking_confidence=0.55)
mp_drawing = mp.solutions.drawing_utils
webcam = cv2.VideoCapture(1)



while webcam.isOpened():
    success, frame = webcam.read()

    #Processing using mp
    frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB) # Convert the BGR(cv2) image to RGB(mp)
    results = mp_face_detection.process(frame)

    #face annotations
    frame = cv2.cvtColor(frame, cv2.COLOR_RGB2BGR) # Convert back to BGR for OpenCV
    if results.multi_face_landmarks:
        for face_landmarks in results.multi_face_landmarks:
            mp_drawing.draw_landmarks(frame, face_landmarks, mp.solutions.face_mesh.FACEMESH_CONTOURS)

    
    cv2.imshow("Webcam Feed", cv2.flip(frame,1))
    if cv2.waitKey(5) & 0xFF == ord('q'):
        break
webcam.release()
cv2.destroyAllWindows()



