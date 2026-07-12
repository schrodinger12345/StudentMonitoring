import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate as useRouterNavigate } from 'react-router-dom';
import './Exam.css';

const API = '/api';

export default function Exam() {
  const routerNavigate = useRouterNavigate();

  // --- State ---
  const [assignmentId, setAssignmentId] = useState('');
  const [testId, setTestId] = useState('');
  const [userId, setUserId] = useState('');

  const [test, setTest] = useState(null);
  const [submission, setSubmission] = useState(null);
  const [currentQ, setCurrentQ] = useState(0);
  const [answers, setAnswers] = useState({});
  
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const [videoFrame, setVideoFrame] = useState('');
  const [focus, setFocus] = useState('Unknown');
  const [mood, setMood] = useState('Unknown');
  const [inattentiveSeconds, setInattentiveSeconds] = useState(0);
  const [attentionLogs, setAttentionLogs] = useState([]);

  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [toasts, setToasts] = useState([]);

  // --- Refs ---
  const wsRef = useRef(null);
  const timerRef = useRef(null);
  
  // Use refs for state accessed inside async callbacks/closures to avoid staleness
  const answersRef = useRef(answers);
  const submissionRef = useRef(submission);
  const attentionLogsRef = useRef(attentionLogs);

  useEffect(() => { answersRef.current = answers; }, [answers]);
  useEffect(() => { submissionRef.current = submission; }, [submission]);
  useEffect(() => { attentionLogsRef.current = attentionLogs; }, [attentionLogs]);

  // --- Toasts ---
  const showToast = useCallback((msg, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  }, []);

  // --- Submission ---
  const submitTest = useCallback(async () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setShowSubmitModal(false);

    const currentSubmission = submissionRef.current;
    const currentAnswers = answersRef.current;
    const currentLogs = attentionLogsRef.current;

    try {
      if (currentSubmission && currentLogs.length > 0) {
        await fetch(`${API}/submissions/${currentSubmission.id}/logs`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ logs: currentLogs })
        });
      }

      if (currentSubmission) {
        await fetch(`${API}/submissions/${currentSubmission.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answers: currentAnswers })
        });
      }

      if (wsRef.current) wsRef.current.close();

      showToast('Test submitted successfully!');
      setTimeout(() => {
        routerNavigate('/student');
      }, 1500);
    } catch (e) {
      showToast('Failed to submit: ' + e.message, 'error');
    }
  }, [showToast]);

  // --- Initialization ---
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const aId = params.get('assignment_id');
    const tId = params.get('test_id');
    const uId = sessionStorage.getItem('userId') || 'student1';

    setAssignmentId(aId || '');
    setTestId(tId || '');
    setUserId(uId);

    if (!aId || !tId) {
      showToast('Invalid exam link', 'error');
      return;
    }

    const initTest = async () => {
      try {
        const testRes = await fetch(`${API}/tests/${tId}`);
        const testData = await testRes.json();
        setTest(testData);

        const subRes = await fetch(`${API}/submissions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assignment_id: aId, student_id: uId })
        });
        const subData = await subRes.json();
        setSubmission(subData);

        if (subData.answers && Object.keys(subData.answers).length > 0) {
          setAnswers(subData.answers);
        }

        const tSeconds = (testData.duration_minutes || 60) * 60;
        setTotalSeconds(tSeconds);
        setRemainingSeconds(tSeconds);

      } catch (e) {
        console.error(e);
        showToast('Failed to load test', 'error');
      }
    };

    initTest();
  }, [showToast]);

  // --- Timer ---
  useEffect(() => {
    if (totalSeconds > 0) {
      timerRef.current = setInterval(() => {
        setRemainingSeconds(prev => {
          if (prev <= 1) {
            clearInterval(timerRef.current);
            showToast('Time is up! Auto-submitting...', 'warning');
            submitTest();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(timerRef.current);
  }, [totalSeconds, submitTest, showToast]);

  // --- Face Monitoring (WebSocket) ---
  useEffect(() => {
    if (!submission) return;

    // Adjust ws protocol depending on https/http
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/ws/face?submission_id=${submission.id}`;
    
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.frame) {
          setVideoFrame('data:image/jpeg;base64,' + data.frame);
        }
        
        const newFocus = data.focus || 'Unknown';
        setFocus(newFocus);
        setMood(data.mood || 'Unknown');
        
        const inattSec = data.inattentive_seconds || 0;
        setInattentiveSeconds(inattSec);

        if (data.logs && data.logs.length > 0) {
          setAttentionLogs(data.logs);
        }

        if (inattSec >= 4 && inattSec < 4.1) {
          showToast('Attention alert! Please focus on your test.', 'warning');
        }
      } catch (e) {
        console.error('WS parse error', e);
      }
    };

    ws.onerror = () => {
      console.error('WebSocket error');
      showToast('Camera connection error — monitoring unavailable', 'warning');
    };

    return () => {
      ws.close();
    };
  }, [submission, showToast]);

  // --- Warn Before Unload ---
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (submission && submission.status !== 'completed') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [submission]);

  // --- Handlers ---
  const handleSelectMCQ = (optIdx) => {
    setAnswers(prev => ({ ...prev, [currentQ]: optIdx }));
  };

  const handleWrittenAnswer = (e) => {
    setAnswers(prev => ({ ...prev, [currentQ]: e.target.value }));
  };

  const navigateQuestion = (dir) => {
    if (!test) return;
    const newIdx = currentQ + dir;
    if (newIdx >= 0 && newIdx < test.questions.length) {
      setCurrentQ(newIdx);
    }
  };

  // --- Rendering Helpers ---
  const formatTime = (secs) => {
    const min = Math.floor(secs / 60);
    const sec = secs % 60;
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  const timerPct = totalSeconds > 0 ? (remainingSeconds / totalSeconds) * 100 : 100;
  const isCriticalTime = timerPct <= 10;
  const isWarningTime = timerPct > 10 && timerPct <= 25;

  const currentQuestion = test?.questions?.[currentQ];

  return (
    <>
      {/* Timer Bar */}
      <div className="timer-bar-container">
        <div 
          className={`timer-bar ${isCriticalTime ? 'critical' : isWarningTime ? 'warning' : ''}`} 
          style={{ width: `${timerPct}%` }}
        ></div>
      </div>

      <div className="exam-layout">
        {/* Left Sidebar */}
        <aside className="exam-sidebar">
          <div className="sidebar-header">
            <h3>📷 Live Monitor</h3>
            <div className={`attention-indicator ${focus === 'Forward' ? 'focused' : 'distracted'}`}>
              <span>●</span> {focus === 'Forward' ? 'Focused' : 'Distracted'}
            </div>
          </div>

          <div className="webcam-container">
            {videoFrame ? (
              <img src={videoFrame} alt="Webcam feed" />
            ) : (
              <div style={{ width: '100%', height: '100%', background: '#000' }}></div>
            )}
            <div className="webcam-overlay">
              <span style={{ color: focus === 'Forward' ? '#34d399' : '#f87171', fontSize: '0.8rem', fontWeight: 600 }}>
                {focus}
              </span>
              <span style={{ color: '#fbbf24', fontSize: '0.8rem', fontWeight: 600 }}>
                {mood}
              </span>
            </div>
          </div>

          <div className="status-cards">
            <div className="status-card-mini">
              <span className="label">Focus</span>
              <span className="value">{focus}</span>
            </div>
            <div className="status-card-mini">
              <span className="label">Mood</span>
              <span className="value">{mood}</span>
            </div>
            <div className="status-card-mini">
              <span className="label">Distraction</span>
              <span className="value" style={{ color: inattentiveSeconds > 2 ? 'var(--accent-red)' : 'var(--accent-green)' }}>
                {inattentiveSeconds.toFixed(1)}s
              </span>
            </div>
          </div>

          <div className="attention-log-panel">
            <h4>Attention Alerts</h4>
            <div className="mini-log-list">
              {attentionLogs.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>No alerts yet</p>
              ) : (
                [...attentionLogs].slice(-5).reverse().map((log, i) => {
                  const t = new Date(log.start).toLocaleTimeString();
                  return <div key={i} className="mini-log-item">⚠ {t} — {log.duration_sec}s</div>;
                })
              )}
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <div className="exam-main">
          <div className="exam-topbar">
            <span className="test-title">{test ? test.title : 'Loading…'}</span>
            <div className="topbar-right">
              <div className={`timer-display ${isCriticalTime ? 'critical' : isWarningTime ? 'warning' : ''}`}>
                <span>⏱</span>
                <span>{formatTime(remainingSeconds)}</span>
              </div>
            </div>
          </div>

          <div className="exam-body">
            <div className="question-display">
              {!test ? (
                <p className="text-muted">Loading test…</p>
              ) : currentQuestion ? (
                <>
                  <div className="q-label">
                    Question {currentQ + 1} of {test.questions.length} · {currentQuestion.type.toUpperCase()} · {currentQuestion.max_marks || 1} marks
                  </div>
                  <div className="q-prompt">{currentQuestion.prompt}</div>

                  {currentQuestion.type === 'mcq' ? (
                    <div className="mcq-options">
                      {(currentQuestion.options || []).map((opt, j) => {
                        const selected = answers[currentQ] !== undefined && parseInt(answers[currentQ], 10) === j;
                        const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
                        return (
                          <div 
                            key={j} 
                            className={`mcq-option ${selected ? 'selected' : ''}`} 
                            onClick={() => handleSelectMCQ(j)}
                          >
                            <div className="option-letter">{letters[j]}</div>
                            <span>{opt.text}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="written-answer">
                      <textarea 
                        placeholder="Write your answer here..." 
                        value={answers[currentQ] || ''}
                        onChange={handleWrittenAnswer}
                      />
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>

          <div className="exam-footer">
            <div className="q-nav">
              {test?.questions?.map((_, i) => {
                let cls = 'q-nav-btn';
                if (i === currentQ) cls += ' active';
                else if (answers[i] !== undefined && answers[i] !== '') cls += ' answered';
                
                return (
                  <button key={i} className={cls} onClick={() => setCurrentQ(i)}>
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <div className="nav-buttons">
              <button 
                className="btn btn-secondary" 
                disabled={currentQ === 0} 
                onClick={() => navigateQuestion(-1)}
              >
                ← Previous
              </button>
              {test && currentQ < test.questions.length - 1 ? (
                <button className="btn btn-secondary" onClick={() => navigateQuestion(1)}>
                  Next →
                </button>
              ) : null}
              <button className="btn btn-primary" onClick={() => setShowSubmitModal(true)}>
                Submit Test
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Submit Modal */}
      {showSubmitModal && (
        <div className="modal-overlay" onClick={() => setShowSubmitModal(false)} style={{ display: 'flex' }}>
          <div className="modal-content submit-modal" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-md">Submit Test?</h2>
            <div className="summary">
              <p><strong>Total Questions:</strong> {test?.questions.length}</p>
              <p>
                <strong>Answered:</strong>{' '}
                <span style={{ color: 'var(--accent-green)' }}>
                  {Object.keys(answers).filter(k => answers[k] !== undefined && answers[k] !== '').length}
                </span>
              </p>
              <p>
                <strong>Unanswered:</strong>{' '}
                {(() => {
                  const unans = (test?.questions.length || 0) - Object.keys(answers).filter(k => answers[k] !== undefined && answers[k] !== '').length;
                  return <span style={{ color: unans > 0 ? 'var(--accent-red)' : 'var(--accent-green)' }}>{unans}</span>;
                })()}
              </p>
              <p><strong>Time Remaining:</strong> {formatTime(remainingSeconds)}</p>
            </div>
            <div className="warning-text">⚠️ You cannot change your answers after submission.</div>
            <div className="flex gap-md mt-lg" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setShowSubmitModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={submitTest}>✅ Confirm Submit</button>
            </div>
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="toast-container" id="toastContainer">
        {toasts.map(t => {
          const icons = { success: '✅', error: '❌', warning: '⚠️' };
          return (
            <div key={t.id} className={`toast ${t.type}`}>
              <span>{icons[t.type] || ''}</span>
              <span>{t.msg}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}
