# Student Monitoring System

A real-time student attention and mood monitoring system using computer vision and MediaPipe face detection. The application captures video from a webcam, analyzes head pose and facial expressions, and streams live data to a web interface with audio alerts and session logging.

## Features

- **Head Pose Estimation**: Detects head orientation (Forward, Left, Right, Up, Down)
- **Focus/Attention Tracking**: Monitors continuous off-forward gaze for 4+ seconds and triggers alerts
- **Mood Detection**: Identifies emotional states (Neutral, Happy/Excited, Confused) based on facial landmarks
- **Audio Alerts**: Windows beep notification when student becomes inattentive
- **Live Video Streaming**: Real-time video feed to web browser via WebSocket
- **Session Logging**: Displays inattentive session history with timestamps and duration in web UI
- **Multi-path WebSocket**: Flexible endpoint routing (`/ws/video`, `/WS/video`, `/ws/face`, `/WS/face`)

## Prerequisites

- **Python 3.10+** (tested with 3.12)
- **Webcam** (USB or integrated)
- **Windows** (for audio beep; cross-platform compatible otherwise)

## Installation

### 1. Clone/Navigate to Project

```bash
cd path/to/StudentMonitoring
```

### 2. Create Virtual Environment (Optional but Recommended)

```bash
python -m venv .venv
.venv\Scripts\activate
```

### 3. Install Dependencies

```bash
pip install -r requirements.txt
pip install uvicorn[standard] websockets
```

**requirements.txt** should contain:
```
opencv-python
mediapipe==0.10.14
fastapi
uvicorn[standard]
websockets
```

### 4. Verify Installation

```bash
python -c "import cv2, mediapipe, fastapi; print('All imports OK')"
```

## Running the Application

### Start the Server

```bash
uvicorn face:app --reload
```

**Expected Output:**
```
INFO:     Uvicorn running on http://127.0.0.1:8000 (Press CTRL+C to quit)
INFO:     Application startup complete.
```

### Open Web Interface

Open your browser and navigate to:
```
http://localhost:8000/frontend/test.html
```

Or directly open the HTML file:
```
file:///c:/Users/Aryan Tambe/Desktop/StudentMonitoring/frontend/test.html
```

## Usage

### Web Interface Layout

1. **Video Feed (Left)**
   - Live camera stream with face mesh overlay
   - Head pose indicator line (blue) from nose

2. **Status Display (Left Panel)**
   - **Focus**: Current head orientation
   - **Mood**: Detected emotional state
   - **Inattentive (s)**: Duration of current off-forward gaze

3. **Session Logs (Right Panel)**
   - List of all inattentive sessions during current session
   - Shows start time and duration for each episode
   - Auto-scrolls; keeps last 20 sessions

### How It Works

1. **Camera Capture**: Reads frames from webcam at ~30 FPS
2. **Face Detection**: MediaPipe identifies face and 468 facial landmarks
3. **Head Pose**: Uses solvePnP to calculate pitch/yaw/roll angles
4. **Focus Check**:
   - If head stays forward (±15° tolerance): marks as "Focused"
   - If head turns/tilts: starts timer
   - After 4+ seconds off-forward: triggers audio alert, marks as "Not focused"
5. **Mood Inference**: Analyzes mouth width, eyebrow height, and head roll
6. **WebSocket Stream**: Sends base64 JPEG + metadata every frame
7. **Frontend Display**: Renders video and updates status in real-time

### Mood Detection Logic

| Condition | Emotion |
|-----------|---------|
| Eyebrow gap < 0.325 normalized distance | Confused |
| Head roll > 12° | Confused |
| Mouth width > 0.575 normalized distance | Happy/Excited |
| Otherwise | Neutral |

### Focus Logic

- **Focused**: Head forward within ±15° (yaw/pitch) tolerance
- **Looking Left/Right/Up/Down**: Head turned/tilted beyond threshold
- **Not Focused** (triggered after 4 seconds): Beep sound + logged entry

## Configuration

### Camera Selection

Edit `face.py` line 25:
```python
webcam = cv2.VideoCapture(1)  # Change 1 to 0, 2, etc. for different cameras
```

### Head Pose Thresholds

Edit lines in the `face_monitoring` function:
```python
if yaw < -10:  # Left threshold (degrees)
elif yaw > 10:  # Right threshold
elif pitch < -10:  # Down threshold
elif pitch > 10:  # Up threshold
```

### Inattentive Duration Trigger

Edit line ~102:
```python
if elapsed >= 4.0:  # Change 4.0 to desired seconds
```

### Mood Thresholds

Edit lines in `face_monitoring`:
```python
if eyebrow_height < 0.325:  # Lower = more easily triggered
if mouth_width > 0.575:  # Lower = easier to detect smile
```

## Troubleshooting

### "ModuleNotFoundError: No module named 'cv2'" or 'mediapipe'

**Solution**: Ensure venv is activated and requirements installed:
```bash
.venv\Scripts\activate
pip install -r requirements.txt
```

### Webcam Not Found (VideoCapture Error)

**Solution**: Change camera index in `face.py` line 25:
```python
# Try 0, 1, 2, etc.
webcam = cv2.VideoCapture(0)
```

### "Port 8000 already in use"

**Solution**: Use different port or kill existing process:
```bash
uvicorn face:app --reload --port 8001
```

### WebSocket Connection Fails (403 Forbidden)

**Solution**: Ensure correct path in `test.html`:
```javascript
const ws = new WebSocket("ws://localhost:8000/ws/video");
```

### No Audio Beep on Inattention

**Solution**: 
- Windows only: winsound module should work on Windows 10+
- On other OS: beep silently skipped (no error)
- Check system volume and speaker settings

### Video Stops When Looking Forward

**Solution**: This is now fixed. If it still occurs:
1. Restart browser tab
2. Check server logs for exceptions
3. Increase light in room (improves face detection)

## Project Structure

```
StudentMonitoring/
├── face.py                 # Main FastAPI server + video capture logic
├── frontend/
│   └── test.html          # Web UI (video + logs display)
├── requirements.txt       # Python dependencies
├── README.md             # This file
├── .venv/               # Virtual environment (auto-created)
└── inattentive_log.txt  # Deprecated (now frontend-only)
```

## Performance Notes

- **FPS**: ~30 FPS (configurable via `await asyncio.sleep(0.03)` in face.py)
- **Latency**: ~100-200ms from capture to frontend display
- **CPU Usage**: ~20-30% on modern CPUs
- **Memory**: ~200-300 MB

## Known Limitations

1. **Single Webcam**: Only one camera stream at a time
2. **Single Connection**: One browser tab per server instance
3. **Mood Detection**: Heuristic-based; not ML-trained on diverse faces
4. **Cross-Browser**: Tested on Chrome/Chromium; Firefox/Safari may have WebSocket delays

## Future Enhancements

- Multi-client support via shared state manager
- Multiple camera feeds
- ML-based mood detection (DeepFace, FER)
- Export logs as CSV/JSON
- Real-time analytics dashboard
- Mobile responsive UI

## License

MIT

## Support

For issues or feature requests, check logs:
```bash
# Check console output from uvicorn
# Check browser console (F12 > Console tab)
```

---

**Created**: January 2026  
**Last Updated**: January 6, 2026
