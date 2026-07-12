import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

const API = '/api';

export default function TeacherDashboard() {
  const navigate = useNavigate();
  const userId = sessionStorage.getItem('userId') || 'teacher1';
  const userName = sessionStorage.getItem('userName') || 'Prof. Sharma';

  const [activeTab, setActiveTab] = useState('dashboard');
  const [stats, setStats] = useState({ tests: 0, assignments: 0, completed: 0, pending: 0 });
  const [dashboardTests, setDashboardTests] = useState([]);
  const [students, setStudents] = useState([]);
  const [resultsByTest, setResultsByTest] = useState({});
  const [expandedSubId, setExpandedSubId] = useState(null);

  // Create Test State
  const [testTitle, setTestTitle] = useState('');
  const [testDuration, setTestDuration] = useState(30);
  const [questions, setQuestions] = useState([]);
  const [selectedStudents, setSelectedStudents] = useState(new Set());

  // Toasts
  const [toasts, setToasts] = useState([]);
  const showToast = useCallback((msg, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  }, []);

  // Handlers for switching tabs
  useEffect(() => {
    if (activeTab === 'dashboard') loadDashboard();
    if (activeTab === 'results') loadResults();
    if (activeTab === 'create') loadStudents();
  }, [activeTab]);

  const loadDashboard = async () => {
    try {
      const [testsRes, assignRes, resultsRes] = await Promise.all([
        fetch(`${API}/tests?created_by=${userId}`),
        fetch(`${API}/assignments`),
        fetch(`${API}/results?teacher_id=${userId}`)
      ]);
      const tests = await testsRes.json();
      const assignments = await assignRes.json();
      const results = await resultsRes.json();

      const myAssignments = assignments.filter(a => tests.some(t => t.id === a.test_id));

      setStats({
        tests: tests.length,
        assignments: myAssignments.length,
        completed: results.filter(r => r.status === 'completed').length,
        pending: myAssignments.filter(a => a.status === 'pending').length
      });

      const enrichedTests = tests.map(t => {
        return {
          ...t,
          assignedCount: myAssignments.filter(a => a.test_id === t.id).length,
          completedCount: results.filter(r => r.test_id === t.id && r.status === 'completed').length
        };
      });
      setDashboardTests(enrichedTests);
    } catch (e) {
      console.error(e);
      showToast('Failed to load dashboard', 'error');
    }
  };

  const loadStudents = async () => {
    if (students.length > 0) return;
    try {
      const res = await fetch(`${API}/users?role=student`);
      const data = await res.json();
      setStudents(data);
      // Select all by default
      setSelectedStudents(new Set(data.map(s => s.id)));
    } catch (e) {
      console.error(e);
    }
  };

  const loadResults = async () => {
    try {
      const res = await fetch(`${API}/results?teacher_id=${userId}`);
      const results = await res.json();

      const byTest = {};
      results.forEach(r => {
        const key = r.test_id;
        if (!byTest[key]) byTest[key] = { test: r.test, submissions: [] };
        byTest[key].submissions.push(r);
      });
      setResultsByTest(byTest);
    } catch (e) {
      console.error(e);
      showToast('Failed to load results', 'error');
    }
  };

  // Create test functions
  const handleAddQuestion = (type) => {
    setQuestions(prev => [
      ...prev, 
      { type, prompt: '', options: ['', '', '', ''], correct_option: 0, max_marks: type === 'mcq' ? 1 : 5 }
    ]);
  };

  const handleRemoveQuestion = (idx) => {
    setQuestions(prev => prev.filter((_, i) => i !== idx));
  };

  const updateQuestion = (idx, field, value) => {
    const updated = [...questions];
    updated[idx][field] = value;
    setQuestions(updated);
  };

  const updateOption = (qIdx, optIdx, value) => {
    const updated = [...questions];
    updated[qIdx].options[optIdx] = value;
    setQuestions(updated);
  };

  const handleToggleStudent = (id) => {
    const newSelected = new Set(selectedStudents);
    if (newSelected.has(id)) newSelected.delete(id);
    else newSelected.add(id);
    setSelectedStudents(newSelected);
  };

  const clearForm = () => {
    setTestTitle('');
    setTestDuration(30);
    setQuestions([]);
    if (students.length > 0) {
      setSelectedStudents(new Set(students.map(s => s.id)));
    }
  };

  const handleSubmitTest = async () => {
    if (!testTitle.trim()) { showToast('Please enter a test title', 'error'); return; }
    if (questions.length === 0) { showToast('Add at least one question', 'error'); return; }

    for (let i = 0; i < questions.length; i++) {
      if (!questions[i].prompt.trim()) {
        showToast(`Question ${i + 1} needs a prompt`, 'error'); return;
      }
      if (questions[i].type === 'mcq') {
        const filled = questions[i].options.filter(o => o.trim());
        if (filled.length < 2) {
          showToast(`Question ${i + 1} needs at least 2 options`, 'error'); return;
        }
      }
    }

    if (selectedStudents.size === 0) {
      showToast('Select at least one student', 'error'); return;
    }

    try {
      const testRes = await fetch(`${API}/tests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: testTitle,
          duration_minutes: testDuration,
          questions: questions.map(q => ({
            type: q.type,
            prompt: q.prompt,
            options: q.type === 'mcq' ? q.options.filter(o => o.trim()).map(text => ({ text })) : null,
            correct_option: q.type === 'mcq' ? q.correct_option : null,
            max_marks: q.max_marks
          })),
          created_by: userId
        })
      });
      const test = await testRes.json();

      await fetch(`${API}/assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          test_id: test.id,
          student_ids: Array.from(selectedStudents),
          assigned_by: userId
        })
      });

      showToast(`Test "${testTitle}" created and assigned to ${selectedStudents.size} student(s)!`);
      clearForm();
      setActiveTab('dashboard');
    } catch (e) {
      showToast('Error creating test: ' + e.message, 'error');
    }
  };

  // Grade question
  const gradeQuestion = async (subId, qIdx, maxMarks) => {
    const marksInput = document.getElementById(`grade-${subId}-${qIdx}`);
    const fbInput = document.getElementById(`fb-${subId}-${qIdx}`);
    const marks = parseFloat(marksInput?.value) || 0;
    const fb = fbInput?.value || '';

    if (marks > maxMarks) { showToast(`Max marks for this question: ${maxMarks}`, 'error'); return; }

    try {
      await fetch(`${API}/submissions/${subId}/grade`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_index: qIdx, marks, feedback: fb })
      });
      showToast('Grade saved!');
      loadResults();
    } catch (e) {
      showToast('Failed to save grade', 'error');
    }
  };

  const handleLogout = () => {
    navigate('/');
  };

  return (
    <div className="app-layout">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="logo-icon">🎓</div>
          <div className="logo-text">SMS Teacher</div>
        </div>

        <nav className="sidebar-nav">
          <div className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}>
            <span className="nav-icon">📊</span> Dashboard
          </div>
          <div className={`nav-item ${activeTab === 'create' ? 'active' : ''}`} onClick={() => setActiveTab('create')}>
            <span className="nav-icon">📝</span> Quick Create
          </div>
          <div className="nav-item" onClick={() => navigate('/teacher/create-test')}>
            <span className="nav-icon">🧙</span> Test Wizard
          </div>
          <div className={`nav-item ${activeTab === 'results' ? 'active' : ''}`} onClick={() => setActiveTab('results')}>
            <span className="nav-icon">📋</span> View Results
          </div>
        </nav>

        <div className="sidebar-footer">
          <div className="user-badge">
            <div className="user-avatar" id="sidebarAvatar">{userName.split(' ').map(n=>n[0]).join('').substring(0,2)}</div>
            <div className="user-info">
              <div className="user-name">{userName}</div>
              <div className="user-role">Teacher</div>
            </div>
          </div>
          <div className="nav-item mt-md" style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }} onClick={handleLogout}>
            <span className="nav-icon">🚪</span> Switch Role
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">

        {/* Dashboard Tab */}
        {activeTab === 'dashboard' && (
          <div className="tab-panel active">
            <div className="page-header">
              <h1>Welcome back, <span className="text-gradient">{userName.split(' ')[0]}</span></h1>
              <p>Here's an overview of your classroom activity</p>
            </div>

            <div className="stats-grid mb-lg">
              <div className="stat-card purple">
                <div className="stat-icon">📝</div>
                <div className="stat-value">{stats.tests}</div>
                <div className="stat-label">Tests Created</div>
              </div>
              <div className="stat-card blue">
                <div className="stat-icon">📤</div>
                <div className="stat-value">{stats.assignments}</div>
                <div className="stat-label">Assignments</div>
              </div>
              <div className="stat-card green">
                <div className="stat-icon">✅</div>
                <div className="stat-value">{stats.completed}</div>
                <div className="stat-label">Completed</div>
              </div>
              <div className="stat-card amber">
                <div className="stat-icon">⏳</div>
                <div className="stat-value">{stats.pending}</div>
                <div className="stat-label">Pending</div>
              </div>
            </div>

            <h2 className="mb-lg">Your Tests</h2>
            <div className="test-list-grid">
              {dashboardTests.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">📝</div>
                  <h3>No tests yet</h3>
                  <p>Create your first test to get started</p>
                  <button className="btn btn-primary" style={{ marginTop: '24px' }} onClick={() => navigate('/teacher/create-test')}>
                    🧙 Create Test with Wizard
                  </button>
                </div>
              ) : (
                dashboardTests.map(t => (
                  <div key={t.id} className="test-card">
                    <div className="test-title">{t.title}</div>
                    <div className="test-meta">
                      <span>⏱ {t.duration_minutes} min</span>
                      <span>❓ {t.questions.length} questions</span>
                    </div>
                    <div className="flex gap-md">
                      <span className="badge badge-blue">{t.assignedCount} assigned</span>
                      <span className="badge badge-green">{t.completedCount} completed</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Create Test Tab */}
        {activeTab === 'create' && (
          <div className="tab-panel active">
            <div className="page-header">
              <h1><span className="text-gradient">Create New Test</span></h1>
              <p>Build your test with MCQ and written questions</p>
            </div>

            <div className="create-test-form">
              <div className="card mb-lg">
                <div className="form-group">
                  <label>Test Title</label>
                  <input type="text" className="form-input" placeholder="e.g. Midterm Exam — Chapter 5" value={testTitle} onChange={e => setTestTitle(e.target.value)} />
                </div>
                <div className="form-group">
                  <label>Duration (minutes)</label>
                  <input type="number" className="form-input" placeholder="30" min="1" max="300" value={testDuration} onChange={e => setTestDuration(parseInt(e.target.value) || 30)} />
                </div>
              </div>

              <div className="flex justify-between items-center mb-lg">
                <h2>Questions</h2>
                <div className="add-question-buttons">
                  <button className="btn btn-primary btn-sm" onClick={() => handleAddQuestion('mcq')}>+ MCQ</button>
                  <button className="btn btn-secondary btn-sm" onClick={() => handleAddQuestion('written')}>+ Written</button>
                </div>
              </div>

              <div>
                {questions.length === 0 ? (
                  <div className="empty-state" style={{ padding: 'var(--space-xl)' }}>
                    <div className="empty-icon">📋</div>
                    <h3>No questions added</h3>
                    <p>Click "+ MCQ" or "+ Written" to add questions</p>
                  </div>
                ) : (
                  questions.map((q, i) => (
                    <div key={i} className="question-block">
                      <div className="q-header">
                        <div className="flex items-center gap-md">
                          <span className="q-number">Q{i + 1}</span>
                          <span className={`badge ${q.type === 'mcq' ? 'badge-purple' : 'badge-cyan'}`}>{q.type === 'mcq' ? 'MCQ' : 'Written'}</span>
                        </div>
                        <button className="q-remove" onClick={() => handleRemoveQuestion(i)} title="Remove question">✕</button>
                      </div>
                      
                      <div className="form-group">
                        <label>Question prompt</label>
                        <textarea className="form-textarea" placeholder="Enter your question..." value={q.prompt} onChange={e => updateQuestion(i, 'prompt', e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label>Marks</label>
                        <input type="number" className="form-input" style={{ width: '100px' }} value={q.max_marks} min="0.5" step="0.5" onChange={e => updateQuestion(i, 'max_marks', parseFloat(e.target.value) || 1)} />
                      </div>

                      {q.type === 'mcq' && (
                        <div className="form-group">
                          <label>Options (select correct answer)</label>
                          <div className="options-list">
                            {[0, 1, 2, 3].map(j => (
                              <div key={j} className="option-row">
                                <input type="radio" name={`correct_${i}`} value={j} checked={q.correct_option === j} onChange={() => updateQuestion(i, 'correct_option', j)} />
                                <input type="text" className="form-input" placeholder={`Option ${j + 1}`} value={q.options[j]} onChange={e => updateOption(i, j, e.target.value)} />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="assign-section">
                <h2 className="mb-lg">Assign to Students</h2>
                <div className="students-checkboxes">
                  {students.map(s => (
                    <label key={s.id} className="checkbox-item">
                      <input type="checkbox" value={s.id} checked={selectedStudents.has(s.id)} onChange={() => handleToggleStudent(s.id)} />
                      <span>{s.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="mt-lg flex gap-md">
                <button className="btn btn-primary btn-lg" onClick={handleSubmitTest}>🚀 Create & Assign Test</button>
                <button className="btn btn-secondary btn-lg" onClick={clearForm}>Clear</button>
              </div>
            </div>
          </div>
        )}

        {/* Results Tab */}
        {activeTab === 'results' && (
          <div className="tab-panel active">
            <div className="page-header">
              <h1><span className="text-gradient">Results & Attention Logs</span></h1>
              <p>Review student submissions, grades, and attention analytics</p>
            </div>

            <div>
              {Object.keys(resultsByTest).length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">📊</div>
                  <h3>No submissions yet</h3>
                  <p>Results will appear here once students complete their tests</p>
                </div>
              ) : (
                Object.values(resultsByTest).map(group => {
                  const test = group.test;
                  return (
                    <div key={test.id} className="card mb-lg">
                      <div className="card-header">
                        <div>
                          <h3>{test.title}</h3>
                          <span className="text-muted" style={{ fontSize: '0.85rem' }}>⏱ {test.duration_minutes} min • {test.questions.length} questions</span>
                        </div>
                        <span className="badge badge-blue">{group.submissions.length} submissions</span>
                      </div>

                      <div className="table-container">
                        <table>
                          <thead>
                            <tr>
                              <th>Student</th>
                              <th>Score</th>
                              <th>Status</th>
                              <th>Attention Alerts</th>
                              <th>Submitted</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {group.submissions.map(sub => {
                              const student = sub.student || {};
                              const logs = sub.attention_logs || [];
                              const pct = sub.max_score > 0 ? Math.round(sub.total_score / sub.max_score * 100) : 0;
                              const scoreColor = pct >= 70 ? 'badge-green' : pct >= 40 ? 'badge-amber' : 'badge-red';
                              const submittedAt = sub.submitted_at ? new Date(sub.submitted_at).toLocaleString() : '—';
                              const isExpanded = expandedSubId === sub.id;

                              return (
                                <React.Fragment key={sub.id}>
                                  <tr className="result-row" onClick={() => setExpandedSubId(isExpanded ? null : sub.id)}>
                                    <td><strong>{student.name || sub.student_id}</strong></td>
                                    <td><span className={`score-pill ${scoreColor}`}>{sub.total_score}/{sub.max_score} ({pct}%)</span></td>
                                    <td>{sub.status === 'completed' ? <span className="badge badge-green">Completed</span> : <span className="badge badge-amber">In Progress</span>}</td>
                                    <td><span className="badge badge-amber">{logs.length} alerts</span></td>
                                    <td style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{submittedAt}</td>
                                    <td><button className="btn btn-secondary btn-sm">Details ▾</button></td>
                                  </tr>
                                  {isExpanded && (
                                    <tr>
                                      <td colSpan="6">
                                        <div className="result-detail">
                                          <h3 className="mb-md">📝 Answers</h3>
                                          {test.questions.map((q, i) => {
                                            const idx = String(i);
                                            const studentAnswer = (sub.answers || {})[idx];
                                            const qScore = (sub.scores || {})[idx];
                                            const qFeedback = (sub.feedback || {})[idx] || '';
                                            const maxMarks = q.max_marks || 1;

                                            return (
                                              <div key={i} className="answer-block">
                                                <div className="flex justify-between items-center">
                                                  <strong>Q{i + 1}: {q.prompt}</strong>
                                                  <span className="badge badge-purple">{q.type.toUpperCase()} • {maxMarks} marks</span>
                                                </div>

                                                {q.type === 'mcq' ? (
                                                  <>
                                                    <div className="answer-text">{q.options && q.options[parseInt(studentAnswer)] ? q.options[parseInt(studentAnswer)].text : 'No answer'}</div>
                                                    {parseInt(studentAnswer) === q.correct_option ? (
                                                      <span className="correct-label">✓ Correct ({maxMarks}/{maxMarks})</span>
                                                    ) : (
                                                      <>
                                                        <span className="incorrect-label">✗ Incorrect (0/{maxMarks})</span>
                                                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>Correct: {q.options && q.options[q.correct_option] ? q.options[q.correct_option].text : ''}</div>
                                                      </>
                                                    )}
                                                  </>
                                                ) : (
                                                  <>
                                                    <div className="answer-text">{studentAnswer || 'No answer'}</div>
                                                    <div className="grade-input-group mt-md">
                                                      <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>Grade:</label>
                                                      <input type="number" className="form-input" style={{ width: '80px' }} id={`grade-${sub.id}-${i}`} defaultValue={qScore !== undefined ? qScore : ''} min="0" max={maxMarks} step="0.5" placeholder="0" />
                                                      <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>/ {maxMarks}</span>
                                                      <input type="text" className="form-input" style={{ flex: 1 }} id={`fb-${sub.id}-${i}`} defaultValue={qFeedback} placeholder="Feedback (optional)" />
                                                      <button className="btn btn-success btn-sm" onClick={() => gradeQuestion(sub.id, i, maxMarks)}>Save</button>
                                                    </div>
                                                  </>
                                                )}
                                              </div>
                                            );
                                          })}

                                          <h3 className="mb-md mt-lg">👁 Attention Logs</h3>
                                          {logs.length === 0 ? (
                                            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No attention alerts recorded — student remained focused throughout.</p>
                                          ) : (
                                            <div className="log-timeline">
                                              {logs.map((log, i) => (
                                                <div key={i} className="log-item">
                                                  <span className="log-time">{new Date(log.start).toLocaleTimeString()}</span>
                                                  <span className="log-duration">{log.duration_sec}s distracted</span>
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

      </main>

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
