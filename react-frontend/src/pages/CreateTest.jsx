import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import './CreateTest.css';

const API = '/api';

export default function CreateTest() {
  const navigate = useNavigate();
  const userId = sessionStorage.getItem('userId') || 'teacher1';
  const userName = sessionStorage.getItem('userName') || 'Prof. Sharma';

  // Steps: 1 = Details, 2 = Questions, 3 = Assign
  const [currentStep, setCurrentStep] = useState(1);
  const [testTitle, setTestTitle] = useState('');
  const [testDuration, setTestDuration] = useState(30);
  const [questions, setQuestions] = useState([]);
  const [students, setStudents] = useState([]);
  const [selectedStudents, setSelectedStudents] = useState(new Set());
  const [toasts, setToasts] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [previewQuestion, setPreviewQuestion] = useState(0);

  const showToast = useCallback((msg, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3000);
  }, []);

  useEffect(() => {
    async function loadStudents() {
      try {
        const res = await fetch(`${API}/users?role=student`);
        const data = await res.json();
        setStudents(data);
        setSelectedStudents(new Set(data.map(s => s.id)));
      } catch (e) {
        console.error(e);
      }
    }
    loadStudents();
  }, []);

  // Question management
  const addQuestion = (type) => {
    setQuestions(prev => [
      ...prev,
      { type, prompt: '', options: ['', '', '', ''], correct_option: 0, max_marks: type === 'mcq' ? 1 : 5 }
    ]);
  };

  const removeQuestion = (idx) => {
    setQuestions(prev => prev.filter((_, i) => i !== idx));
    if (previewQuestion >= questions.length - 1 && previewQuestion > 0) {
      setPreviewQuestion(prev => prev - 1);
    }
  };

  const updateQuestion = (idx, field, value) => {
    setQuestions(prev => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], [field]: value };
      return updated;
    });
  };

  const updateOption = (qIdx, optIdx, value) => {
    setQuestions(prev => {
      const updated = [...prev];
      const newOptions = [...updated[qIdx].options];
      newOptions[optIdx] = value;
      updated[qIdx] = { ...updated[qIdx], options: newOptions };
      return updated;
    });
  };

  const toggleStudent = (id) => {
    setSelectedStudents(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllStudents = () => {
    setSelectedStudents(new Set(students.map(s => s.id)));
  };

  const deselectAllStudents = () => {
    setSelectedStudents(new Set());
  };

  // Step validation
  const canProceedStep1 = testTitle.trim().length > 0 && testDuration > 0;
  const canProceedStep2 = questions.length > 0 && questions.every(q => {
    if (!q.prompt.trim()) return false;
    if (q.type === 'mcq') {
      const filled = q.options.filter(o => o.trim());
      return filled.length >= 2;
    }
    return true;
  });
  const canSubmit = selectedStudents.size > 0;

  const goToStep = (step) => {
    if (step === 2 && !canProceedStep1) {
      showToast('Please fill in test title and duration', 'error');
      return;
    }
    if (step === 3 && !canProceedStep2) {
      showToast('Please add at least one valid question', 'error');
      return;
    }
    setCurrentStep(step);
  };

  const handleSubmit = async () => {
    if (!canSubmit) {
      showToast('Select at least one student', 'error');
      return;
    }
    setSubmitting(true);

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

      if (!testRes.ok) {
        throw new Error('Failed to create test');
      }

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
      setTimeout(() => navigate('/teacher'), 1500);
    } catch (e) {
      showToast('Error: ' + e.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const totalMarks = questions.reduce((sum, q) => sum + (q.max_marks || 0), 0);
  const mcqCount = questions.filter(q => q.type === 'mcq').length;
  const writtenCount = questions.filter(q => q.type === 'written').length;

  const initials = userName.split(' ').map(n => n[0]).join('').substring(0, 2);

  return (
    <div className="create-page">
      {/* Top Navigation */}
      <div className="create-topbar">
        <div className="create-topbar-left">
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/teacher')}>
            ← Back to Dashboard
          </button>
          <h2>Create New Test</h2>
        </div>
        <div className="create-topbar-right">
          <div className="user-badge">
            <div className="user-avatar">{initials}</div>
            <div className="user-info">
              <div className="user-name">{userName}</div>
              <div className="user-role">Teacher</div>
            </div>
          </div>
        </div>
      </div>

      {/* Step Progress */}
      <div className="step-progress">
        {[
          { num: 1, label: 'Test Details', icon: '📝' },
          { num: 2, label: 'Add Questions', icon: '❓' },
          { num: 3, label: 'Assign & Create', icon: '🚀' }
        ].map((step, i) => (
          <React.Fragment key={step.num}>
            {i > 0 && <div className={`step-connector ${currentStep > step.num - 1 ? 'completed' : ''}`} />}
            <div 
              className={`step-item ${currentStep === step.num ? 'active' : ''} ${currentStep > step.num ? 'completed' : ''}`}
              onClick={() => {
                if (step.num < currentStep) setCurrentStep(step.num);
                else goToStep(step.num);
              }}
            >
              <div className="step-circle">
                {currentStep > step.num ? '✓' : step.icon}
              </div>
              <div className="step-label">{step.label}</div>
            </div>
          </React.Fragment>
        ))}
      </div>

      <div className="create-body">
        {/* Step 1: Test Details */}
        {currentStep === 1 && (
          <div className="step-panel" key="step1">
            <div className="step-content">
              <div className="step-header">
                <h1><span className="text-gradient">Test Details</span></h1>
                <p>Set up the basic information for your test</p>
              </div>

              <div className="card">
                <div className="form-group">
                  <label>Test Title</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Midterm Exam — Chapter 5"
                    value={testTitle}
                    onChange={e => setTestTitle(e.target.value)}
                    id="test-title-input"
                    autoFocus
                  />
                </div>

                <div className="form-row">
                  <div className="form-group" style={{ flex: 1 }}>
                    <label>Duration (minutes)</label>
                    <input
                      type="number"
                      className="form-input"
                      placeholder="30"
                      min="1"
                      max="300"
                      value={testDuration}
                      onChange={e => setTestDuration(parseInt(e.target.value) || 30)}
                      id="test-duration-input"
                    />
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label>Duration Preview</label>
                    <div className="duration-preview">
                      <span className="duration-icon">⏱</span>
                      <span>{testDuration} minutes</span>
                      <span className="text-muted">({Math.floor(testDuration / 60)}h {testDuration % 60}m)</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="step-actions">
                <div />
                <button
                  className="btn btn-primary btn-lg"
                  onClick={() => goToStep(2)}
                  disabled={!canProceedStep1}
                >
                  Next: Add Questions →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Questions */}
        {currentStep === 2 && (
          <div className="step-panel" key="step2">
            <div className="step-content-wide">
              <div className="questions-layout">
                {/* Left: Question Builder */}
                <div className="questions-builder">
                  <div className="step-header">
                    <div className="flex justify-between items-center" style={{ width: '100%' }}>
                      <div>
                        <h1><span className="text-gradient">Questions</span></h1>
                        <p>{questions.length} question{questions.length !== 1 ? 's' : ''} · {totalMarks} total marks</p>
                      </div>
                      <div className="add-question-buttons">
                        <button className="btn btn-primary btn-sm" onClick={() => addQuestion('mcq')}>+ MCQ</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => addQuestion('written')}>+ Written</button>
                      </div>
                    </div>
                  </div>

                  {questions.length === 0 ? (
                    <div className="empty-state" style={{ padding: 'var(--space-3xl)' }}>
                      <div className="empty-icon">📋</div>
                      <h3>No questions added yet</h3>
                      <p>Click "+ MCQ" or "+ Written" to add your first question</p>
                      <div className="flex gap-md" style={{ marginTop: 'var(--space-lg)' }}>
                        <button className="btn btn-primary" onClick={() => addQuestion('mcq')}>+ Add MCQ</button>
                        <button className="btn btn-secondary" onClick={() => addQuestion('written')}>+ Add Written</button>
                      </div>
                    </div>
                  ) : (
                    <div className="questions-list">
                      {questions.map((q, i) => (
                        <div
                          key={i}
                          className={`question-block ${previewQuestion === i ? 'highlighted' : ''}`}
                          onClick={() => setPreviewQuestion(i)}
                        >
                          <div className="q-header">
                            <div className="flex items-center gap-md">
                              <span className="q-number">Q{i + 1}</span>
                              <span className={`badge ${q.type === 'mcq' ? 'badge-purple' : 'badge-cyan'}`}>
                                {q.type === 'mcq' ? 'MCQ' : 'Written'}
                              </span>
                              <span className="badge badge-blue">{q.max_marks} marks</span>
                            </div>
                            <button className="q-remove" onClick={(e) => { e.stopPropagation(); removeQuestion(i); }} title="Remove question">✕</button>
                          </div>

                          <div className="form-group">
                            <label>Question Prompt</label>
                            <textarea
                              className="form-textarea"
                              placeholder="Enter your question..."
                              value={q.prompt}
                              onChange={e => updateQuestion(i, 'prompt', e.target.value)}
                            />
                          </div>

                          <div className="form-group">
                            <label>Marks</label>
                            <input
                              type="number"
                              className="form-input"
                              style={{ width: '100px' }}
                              value={q.max_marks}
                              min="0.5"
                              step="0.5"
                              onChange={e => updateQuestion(i, 'max_marks', parseFloat(e.target.value) || 1)}
                            />
                          </div>

                          {q.type === 'mcq' && (
                            <div className="form-group">
                              <label>Options (select correct answer)</label>
                              <div className="options-list">
                                {[0, 1, 2, 3].map(j => (
                                  <div key={j} className="option-row">
                                    <input
                                      type="radio"
                                      name={`correct_${i}`}
                                      value={j}
                                      checked={q.correct_option === j}
                                      onChange={() => updateQuestion(i, 'correct_option', j)}
                                    />
                                    <input
                                      type="text"
                                      className="form-input"
                                      placeholder={`Option ${j + 1}`}
                                      value={q.options[j]}
                                      onChange={e => updateOption(i, j, e.target.value)}
                                    />
                                    {q.correct_option === j && (
                                      <span className="correct-indicator">✓</span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="step-actions">
                    <button className="btn btn-secondary btn-lg" onClick={() => setCurrentStep(1)}>
                      ← Back
                    </button>
                    <button
                      className="btn btn-primary btn-lg"
                      onClick={() => goToStep(3)}
                      disabled={!canProceedStep2}
                    >
                      Next: Assign Students →
                    </button>
                  </div>
                </div>

                {/* Right: Live Preview */}
                <div className="preview-panel">
                  <div className="preview-header">
                    <h3>👁 Live Preview</h3>
                    <span className="badge badge-purple">Student View</span>
                  </div>

                  {questions.length === 0 ? (
                    <div className="preview-empty">
                      <p className="text-muted">Add questions to see preview</p>
                    </div>
                  ) : (
                    <div className="preview-body">
                      <div className="preview-title">{testTitle || 'Untitled Test'}</div>
                      <div className="preview-meta">
                        <span>⏱ {testDuration} min</span>
                        <span>❓ {questions.length} questions</span>
                        <span>📊 {totalMarks} marks</span>
                      </div>

                      <div className="preview-question">
                        <div className="preview-q-nav">
                          {questions.map((_, i) => (
                            <button
                              key={i}
                              className={`q-nav-btn ${previewQuestion === i ? 'active' : ''}`}
                              onClick={() => setPreviewQuestion(i)}
                            >
                              {i + 1}
                            </button>
                          ))}
                        </div>

                        {questions[previewQuestion] && (
                          <div className="preview-q-content">
                            <div className="q-label">
                              Question {previewQuestion + 1} of {questions.length} ·{' '}
                              {questions[previewQuestion].type.toUpperCase()} ·{' '}
                              {questions[previewQuestion].max_marks} marks
                            </div>
                            <div className="q-prompt" style={{ fontSize: '1rem' }}>
                              {questions[previewQuestion].prompt || 'Question prompt will appear here...'}
                            </div>

                            {questions[previewQuestion].type === 'mcq' ? (
                              <div className="mcq-options" style={{ gap: 'var(--space-sm)' }}>
                                {questions[previewQuestion].options.filter(o => o.trim()).map((opt, j) => {
                                  const letters = ['A', 'B', 'C', 'D'];
                                  return (
                                    <div key={j} className="mcq-option" style={{ padding: '10px 14px', fontSize: '0.85rem' }}>
                                      <div className="option-letter" style={{ width: '24px', height: '24px', fontSize: '0.75rem' }}>{letters[j]}</div>
                                      <span>{opt}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="preview-textarea-placeholder">
                                Student's written answer area...
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Assign & Submit */}
        {currentStep === 3 && (
          <div className="step-panel" key="step3">
            <div className="step-content">
              <div className="step-header">
                <h1><span className="text-gradient">Assign & Create</span></h1>
                <p>Select students to assign this test to</p>
              </div>

              {/* Test Summary Card */}
              <div className="card mb-lg">
                <h3 className="mb-md">📋 Test Summary</h3>
                <div className="summary-grid">
                  <div className="summary-item">
                    <span className="summary-label">Title</span>
                    <span className="summary-value">{testTitle}</span>
                  </div>
                  <div className="summary-item">
                    <span className="summary-label">Duration</span>
                    <span className="summary-value">{testDuration} minutes</span>
                  </div>
                  <div className="summary-item">
                    <span className="summary-label">Questions</span>
                    <span className="summary-value">{questions.length} ({mcqCount} MCQ, {writtenCount} Written)</span>
                  </div>
                  <div className="summary-item">
                    <span className="summary-label">Total Marks</span>
                    <span className="summary-value">{totalMarks}</span>
                  </div>
                </div>
              </div>

              {/* Student Selection */}
              <div className="card">
                <div className="flex justify-between items-center mb-lg">
                  <h3>🎓 Assign to Students</h3>
                  <div className="flex gap-sm">
                    <button className="btn btn-secondary btn-sm" onClick={selectAllStudents}>Select All</button>
                    <button className="btn btn-secondary btn-sm" onClick={deselectAllStudents}>Deselect All</button>
                  </div>
                </div>
                <div className="students-grid">
                  {students.map(s => {
                    const checked = selectedStudents.has(s.id);
                    const sInitials = s.name.split(' ').map(n => n[0]).join('').substring(0, 2);
                    return (
                      <div
                        key={s.id}
                        className={`student-select-card ${checked ? 'selected' : ''}`}
                        onClick={() => toggleStudent(s.id)}
                      >
                        <div className="student-select-avatar">{sInitials}</div>
                        <div className="student-select-info">
                          <div className="student-select-name">{s.name}</div>
                          <div className="student-select-id">{s.id}</div>
                        </div>
                        <div className={`student-select-check ${checked ? 'checked' : ''}`}>
                          {checked ? '✓' : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-md text-muted" style={{ fontSize: '0.85rem' }}>
                  {selectedStudents.size} of {students.length} students selected
                </div>
              </div>

              <div className="step-actions">
                <button className="btn btn-secondary btn-lg" onClick={() => setCurrentStep(2)}>
                  ← Back
                </button>
                <button
                  className="btn btn-primary btn-lg"
                  onClick={handleSubmit}
                  disabled={!canSubmit || submitting}
                >
                  {submitting ? '⏳ Creating...' : '🚀 Create & Assign Test'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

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
