import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

const API = '/api';

export default function StudentDashboard() {
  const navigate = useNavigate();
  const userId = sessionStorage.getItem('userId') || 'student1';
  const userName = sessionStorage.getItem('userName') || 'Student';

  const [loading, setLoading] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [pendingAssignments, setPendingAssignments] = useState([]);
  const [completedResults, setCompletedResults] = useState([]);
  const [showResultModal, setShowResultModal] = useState(false);
  const [modalData, setModalData] = useState(null);
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((msg, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  }, []);

  useEffect(() => {
    async function loadAssignments() {
      setLoading(true);
      try {
        // Fetch assignments and all results in parallel (single fetch each)
        const [assignRes, resultsRes] = await Promise.all([
          fetch(`${API}/assignments?student_id=${userId}`),
          fetch(`${API}/results`)
        ]);
        const assignments = await assignRes.json();
        const allResults = await resultsRes.json();

        const pending = assignments.filter(a => a.status === 'pending' || a.status === 'in_progress');
        const completed = assignments.filter(a => a.status === 'completed');

        setPendingCount(pending.length);
        setCompletedCount(completed.length);
        setPendingAssignments(pending);

        // Match completed assignments with their submissions locally
        const completedWithSubs = completed.map(a => {
          const sub = allResults.find(s => s.assignment_id === a.id && s.student_id === userId);
          return { assignment: a, submission: sub || null };
        });
        setCompletedResults(completedWithSubs);
      } catch (e) {
        console.error(e);
        showToast('Failed to load assignments', 'error');
      } finally {
        setLoading(false);
      }
    }
    loadAssignments();
  }, [userId, showToast]);

  const startTest = (assignmentId, testId) => {
    navigate(`/exam?assignment_id=${assignmentId}&test_id=${testId}`);
  };

  const viewResult = async (subId) => {
    try {
      const res = await fetch(`${API}/submissions/${subId}`);
      const sub = await res.json();
      setModalData(sub);
      setShowResultModal(true);
    } catch (e) {
      showToast('Failed to load results', 'error');
    }
  };

  const handleLogout = () => {
    navigate('/');
  };

  const firstName = userName.split(' ')[0];
  const initials = userName.split(' ').map(n => n[0]).join('').substring(0, 2);

  if (loading) {
    return (
      <div className="student-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '80vh' }}>
        <div className="empty-state">
          <div className="empty-icon" style={{ animation: 'float 1.5s ease-in-out infinite' }}>📚</div>
          <h3>Loading your dashboard…</h3>
        </div>
      </div>
    );
  }

  return (
    <div className="student-page">
      {/* Header */}
      <div className="student-header">
        <div className="header-left">
          <div className="header-avatar">{initials}</div>
          <div>
            <h1 style={{ fontSize: '1.5rem' }}>Welcome, <span className="text-gradient">{firstName}</span></h1>
            <p className="text-muted" style={{ fontSize: '0.9rem' }}>Your assigned tests and results</p>
          </div>
        </div>
        <button onClick={handleLogout} className="btn btn-secondary btn-sm">🚪 Switch Role</button>
      </div>

      {/* Pending Tests */}
      <div className="section-title">
        <h2>📋 Assigned Tests</h2>
        <span className="badge badge-amber">{pendingCount} pending</span>
      </div>
      <div className="assignments-list mb-lg">
        {pendingAssignments.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📋</div>
            <h3>No pending tests</h3>
            <p>You're all caught up!</p>
          </div>
        ) : (
          pendingAssignments.map(a => {
            const test = a.test || {};
            const assignedDate = new Date(a.assigned_at).toLocaleDateString();
            return (
              <div key={a.id} className="assignment-card">
                <div className="assignment-info">
                  <h3>{test.title || 'Unknown Test'}</h3>
                  <div className="assignment-meta">
                    <span>⏱ {test.duration_minutes || '?'} minutes</span>
                    <span>❓ {(test.questions || []).length} questions</span>
                    <span>📅 Assigned {assignedDate}</span>
                  </div>
                </div>
                <div className="assignment-actions">
                  <span className="badge badge-amber">{a.status === 'in_progress' ? 'In Progress' : 'Pending'}</span>
                  <button className="btn btn-primary" onClick={() => startTest(a.id, a.test_id)}>
                    {a.status === 'in_progress' ? '▶ Resume' : '🚀 Start Test'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Completed Tests */}
      <div className="section-title mt-lg">
        <h2>✅ Completed Tests</h2>
        <span className="badge badge-green">{completedCount} completed</span>
      </div>
      <div className="assignments-list">
        {completedResults.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">✅</div>
            <h3>No completed tests</h3>
            <p>Complete a test to see your results here</p>
          </div>
        ) : (
          completedResults.map(({ assignment: a, submission: sub }) => {
            const test = a.test || {};
            const scoreText = sub ? `${sub.total_score}/${sub.max_score}` : '—';
            const pct = sub && sub.max_score > 0 ? Math.round(sub.total_score / sub.max_score * 100) : 0;
            const alertCount = sub ? (sub.attention_logs || []).length : 0;

            return (
              <div key={a.id} className="assignment-card">
                <div className="assignment-info">
                  <h3>{test.title || 'Unknown Test'}</h3>
                  <div className="assignment-meta">
                    <span>⏱ {test.duration_minutes || '?'} min</span>
                    <span>❓ {(test.questions || []).length} questions</span>
                    <span>🔔 {alertCount} attention alerts</span>
                  </div>
                </div>
                <div className="assignment-actions">
                  <div className="completed-score">
                    <div className="score-value text-gradient">{pct}%</div>
                    <div className="score-label">{scoreText}</div>
                  </div>
                  {sub && (
                    <button className="btn btn-secondary btn-sm" onClick={() => viewResult(sub.id)}>
                      View Details
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Result Modal */}
      {showResultModal && modalData && (
        <div className="modal-overlay" onClick={() => setShowResultModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '700px' }}>
            <div className="flex justify-between items-center mb-lg">
              <h2>{modalData.test?.title || 'Test Results'}</h2>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowResultModal(false)}>✕ Close</button>
            </div>
            <div className="result-modal-body">
              <div className="stats-grid mb-lg" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div className="stat-card green">
                  <div className="stat-value">{modalData.total_score}/{modalData.max_score}</div>
                  <div className="stat-label">Score</div>
                </div>
                <div className="stat-card amber">
                  <div className="stat-value">{(modalData.attention_logs || []).length}</div>
                  <div className="stat-label">Attention Alerts</div>
                </div>
              </div>

              {modalData.test?.questions?.map((q, i) => {
                const idx = String(i);
                const studentAnswer = (modalData.answers || {})[idx];
                const qScore = (modalData.scores || {})[idx];
                const qFeedback = (modalData.feedback || {})[idx] || '';
                const maxMarks = q.max_marks || 1;

                return (
                  <div key={i} className="answer-block">
                    <div className="flex justify-between items-center">
                      <strong>Q{i + 1}: {q.prompt}</strong>
                      <span className="badge badge-purple">{q.type.toUpperCase()}</span>
                    </div>

                    {q.type === 'mcq' ? (
                      <>
                        <div className="answer-text">
                          {q.options && q.options[parseInt(studentAnswer)] 
                            ? q.options[parseInt(studentAnswer)].text 
                            : 'No answer'}
                        </div>
                        {parseInt(studentAnswer) === q.correct_option ? (
                          <span className="correct-label">✓ Correct ({maxMarks}/{maxMarks})</span>
                        ) : (
                          <span className="incorrect-label">✗ Incorrect (0/{maxMarks})</span>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="answer-text">{studentAnswer || 'No answer'}</div>
                        {qScore !== undefined ? (
                          <>
                            <span className="correct-label">Marks: {qScore}/{maxMarks}</span>
                            {qFeedback && <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '4px' }}>Feedback: {qFeedback}</div>}
                          </>
                        ) : (
                          <span className="badge badge-amber">Awaiting grade</span>
                        )}
                      </>
                    )}
                  </div>
                );
              })}

              {(modalData.attention_logs || []).length > 0 && (
                <>
                  <h3 className="mb-md mt-lg">👁 Attention Alerts</h3>
                  <div className="log-timeline">
                    {modalData.attention_logs.map((log, i) => {
                      const t = new Date(log.start).toLocaleTimeString();
                      return (
                        <div key={i} className="log-item">
                          <span className="log-time">{t}</span>
                          <span className="log-duration">{log.duration_sec}s</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="toast-container">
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
    </div>
  );
}
