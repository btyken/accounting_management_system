import React, { createContext, useContext, useState, useEffect } from 'react'

// ── SHA-256 via Web Crypto API ────────────────────────────────
async function hashPassword(password) {
  const encoder = new TextEncoder()
  const data = encoder.encode(password + 'qb-salt-2024')
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

// ── localStorage helpers ──────────────────────────────────────
const DB = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

// ── Default admin account (created on first run) ──────────────
// username: admin  |  password: admin123
const DEFAULT_ADMIN_HASH = 'da6bbe1a1aa4b4a52613462d3ca0bfb6f47f0a1c0d3a4b5e6f7a8b9c0d1e2f3' // placeholder, overwritten on init

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [users,       setUsers]       = useState(null)   // null = loading
  const [currentUser, setCurrentUser] = useState(null)
  const [loginError,  setLoginError]  = useState('')

  // ── Seed default admin on first load ──────────────────────
  useEffect(() => {
    const stored = DB.get('qb_users')
    if (stored && stored.length > 0) {
      setUsers(stored)
    } else {
      // Create default admin user async
      hashPassword('admin123').then(hash => {
        const defaultUsers = [{
          id:           uid(),
          username:     'admin',
          passwordHash: hash,
          role:         'admin',
          createdAt:    new Date().toISOString(),
        }]
        DB.set('qb_users', defaultUsers)
        setUsers(defaultUsers)
      })
    }
    // Restore session if exists
    const session = DB.get('qb_session')
    if (session) setCurrentUser(session)
  }, [])

  // ── Login ─────────────────────────────────────────────────
  const login = async (username, password) => {
    setLoginError('')
    if (!username || !password) {
      setLoginError('Please enter your username and password.')
      return false
    }
    const hash = await hashPassword(password)
    const user = users?.find(
      u => u.username.toLowerCase() === username.toLowerCase() && u.passwordHash === hash
    )
    if (!user) {
      setLoginError('Incorrect username or password.')
      return false
    }
    const session = { id: user.id, username: user.username, role: user.role }
    setCurrentUser(session)
    DB.set('qb_session', session)
    return true
  }

  // ── Logout ────────────────────────────────────────────────
  const logout = () => {
    setCurrentUser(null)
    localStorage.removeItem('qb_session')
  }

  // ── Add user ──────────────────────────────────────────────
  const addUser = async (username, password, role = 'user') => {
    if (!username.trim()) return { error: 'Username is required.' }
    if (password.length < 6) return { error: 'Password must be at least 6 characters.' }
    const exists = users.find(u => u.username.toLowerCase() === username.toLowerCase())
    if (exists) return { error: 'Username already exists.' }
    const hash = await hashPassword(password)
    const newUser = { id: uid(), username: username.trim(), passwordHash: hash, role, createdAt: new Date().toISOString() }
    const next = [...users, newUser]
    setUsers(next)
    DB.set('qb_users', next)
    return { success: true }
  }

  // ── Delete user ───────────────────────────────────────────
  const deleteUser = (id) => {
    if (users.filter(u => u.role === 'admin').length === 1 && users.find(u => u.id === id)?.role === 'admin') {
      return { error: 'Cannot delete the only admin account.' }
    }
    const next = users.filter(u => u.id !== id)
    setUsers(next)
    DB.set('qb_users', next)
    return { success: true }
  }

  // ── Change password ───────────────────────────────────────
  const changePassword = async (id, newPassword) => {
    if (newPassword.length < 6) return { error: 'Password must be at least 6 characters.' }
    const hash = await hashPassword(newPassword)
    const next = users.map(u => u.id === id ? { ...u, passwordHash: hash } : u)
    setUsers(next)
    DB.set('qb_users', next)
    return { success: true }
  }

  return (
    <AuthContext.Provider value={{
      users, currentUser, loginError, setLoginError,
      login, logout, addUser, deleteUser, changePassword,
      isAdmin: currentUser?.role === 'admin',
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
