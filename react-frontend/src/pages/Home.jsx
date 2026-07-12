import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

const API = '/api';

export default function Home() {
  const [activeRole, setActiveRole] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);
  const navigate = useNavigate();

  useEffect(() => {
    async function loadUsers() {
      try {
        const res = await fetch(`${API}/users`);
        const users = await res.json();
        setTeachers(users.filter(u => u.role === 'teacher'));
        setStudents(users.filter(u => u.role === 'student'));
      } catch (e) {
        console.error('Failed to load users:', e);
      }
    }
    loadUsers();
  }, []);

  const toggleRole = (role) => {
    setActiveRole(prev => (prev === role ? null : role));
  };

  const selectUser = (user) => {
    sessionStorage.setItem('userId', user.id);
    sessionStorage.setItem('userName', user.name);
    sessionStorage.setItem('userRole', user.role);

    if (user.role === 'teacher') {
      navigate('/teacher');
    } else {
      navigate('/student');
    }
  };

  const renderUserOption = (user, roleClass) => {
    const initials = user.name.split(' ').map(n => n[0]).join('').toUpperCase();
    return (
      <div key={user.id} className={`user-option ${roleClass}`} onClick={(e) => { e.stopPropagation(); selectUser(user); }}>
        <div className="user-avatar-sm">{initials}</div>
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{user.name}</div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>{user.id}</div>
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="bg-orb orb-1"></div>
      <div className="bg-orb orb-2"></div>
      <div className="bg-orb orb-3"></div>

      <div className="landing-page">
        <div className="landing-header">
          <div className="logo-big">🎓</div>
          <h1 className="text-gradient">Student Monitoring System</h1>
          <p>Real-time attention tracking and intelligent test management for modern classrooms</p>
        </div>

        <div className="role-cards">
          {/* Teacher Card */}
          <div className={`role-card teacher ${activeRole === 'teacher' ? 'active' : ''}`} onClick={() => toggleRole('teacher')}>
            <div className="role-icon">👨‍🏫</div>
            <h2>Teacher</h2>
            <p>Create tests, assign to students, view results and attention logs</p>
            <div className={`user-select ${activeRole === 'teacher' ? 'show' : ''}`}>
              {teachers.map(u => renderUserOption(u, 'teacher'))}
            </div>
          </div>

          {/* Student Card */}
          <div className={`role-card student ${activeRole === 'student' ? 'active' : ''}`} onClick={() => toggleRole('student')}>
            <div className="role-icon">🧑‍🎓</div>
            <h2>Student</h2>
            <p>Take assigned tests with live attention monitoring and timed assessments</p>
            <div className={`user-select ${activeRole === 'student' ? 'show' : ''}`}>
              {students.map(u => renderUserOption(u, 'student'))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
