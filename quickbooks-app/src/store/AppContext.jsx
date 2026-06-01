import React, { createContext, useContext, useState, useCallback } from 'react'
import { DEFAULT_ACCOUNTS } from '../data/defaults'
import { uid, pad } from '../utils/format'

const DB = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
}

function load() {
  return {
    accounts:     DB.get('qb_accounts')     || DEFAULT_ACCOUNTS,
    invoices:     DB.get('qb_invoices')     || [],
    expenses:     DB.get('qb_expenses')     || [],
    transactions: DB.get('qb_transactions') || [],
  }
}

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [data, setData] = useState(load)

  const persist = useCallback((next) => {
    setData(next)
    DB.set('qb_accounts',     next.accounts)
    DB.set('qb_invoices',     next.invoices)
    DB.set('qb_expenses',     next.expenses)
    DB.set('qb_transactions', next.transactions)
  }, [])

  // ── Accounts ────────────────────────────────────────────────
  const addAccount = useCallback((acc) => {
    persist({ ...data, accounts: [...data.accounts, { id: uid(), ...acc }] })
  }, [data, persist])

  const updateAccount = useCallback((id, changes) => {
    persist({ ...data, accounts: data.accounts.map(a => a.id === id ? { ...a, ...changes } : a) })
  }, [data, persist])

  const deleteAccount = useCallback((id) => {
    persist({ ...data, accounts: data.accounts.filter(a => a.id !== id) })
  }, [data, persist])

  const importAccounts = useCallback((records, mode) => {
    let accounts
    if (mode === 'replace') {
      accounts = records
    } else {
      // merge: skip duplicates by code
      const existing = new Set(data.accounts.map(a => a.code))
      accounts = [...data.accounts, ...records.filter(r => !existing.has(r.code))]
    }
    persist({ ...data, accounts })
  }, [data, persist])

  // ── Invoices ─────────────────────────────────────────────────
  const nextInvoiceNum = useCallback(() =>
    'INV-' + pad(data.invoices.length + 1), [data.invoices])

  const addInvoice = useCallback((inv) => {
    const newInv = { id: uid(), number: nextInvoiceNum(), status: 'draft', ...inv }
    persist({ ...data, invoices: [...data.invoices, newInv] })
  }, [data, persist, nextInvoiceNum])

  const updateInvoice = useCallback((id, changes) => {
    const next = { ...data }
    next.invoices = data.invoices.map(i => {
      if (i.id !== id) return i
      const updated = { ...i, ...changes }
      // If marking paid: update Cash and Revenue accounts
      if (changes.status === 'paid' && i.status !== 'paid') {
        next.accounts = data.accounts.map(a => {
          if (a.id === 'a1')  return { ...a, balance: a.balance + i.total }   // Cash
          if (a.id === 'a10') return { ...a, balance: a.balance + i.total }   // Sales Revenue
          return a
        })
      }
      return updated
    })
    persist(next)
  }, [data, persist])

  const deleteInvoice = useCallback((id) => {
    persist({ ...data, invoices: data.invoices.filter(i => i.id !== id) })
  }, [data, persist])

  const importInvoices = useCallback((records, mode) => {
    const invoices = mode === 'replace'
      ? records
      : [...data.invoices, ...records]
    persist({ ...data, invoices })
  }, [data, persist])

  // ── Expenses ─────────────────────────────────────────────────
  const nextExpNum = useCallback(() =>
    'EXP-' + pad(data.expenses.length + 1), [data.expenses])

  const addExpense = useCallback((exp) => {
    const newExp = { id: uid(), number: nextExpNum(), ...exp }
    const next = { ...data }
    next.expenses = [...data.expenses, newExp]
    // Debit expense account, credit Cash
    next.accounts = data.accounts.map(a => {
      if (a.id === exp.accountId) return { ...a, balance: a.balance + exp.amount }
      if (a.id === 'a1')          return { ...a, balance: a.balance - exp.amount }
      return a
    })
    persist(next)
  }, [data, persist, nextExpNum])

  const deleteExpense = useCallback((id) => {
    const exp = data.expenses.find(e => e.id === id)
    if (!exp) return
    const next = { ...data }
    next.expenses = data.expenses.filter(e => e.id !== id)
    next.accounts = data.accounts.map(a => {
      if (a.id === exp.accountId) return { ...a, balance: a.balance - exp.amount }
      if (a.id === 'a1')          return { ...a, balance: a.balance + exp.amount }
      return a
    })
    persist(next)
  }, [data, persist])

  const importExpenses = useCallback((records, mode) => {
    const next = { ...data }
    const toAdd = mode === 'replace' ? records : records
    if (mode === 'replace') next.expenses = []

    // Reset account balances if replacing
    let accounts = [...next.accounts]
    if (mode === 'replace') {
      // Undo all existing expense effects
      data.expenses.forEach(exp => {
        accounts = accounts.map(a => {
          if (a.id === exp.accountId) return { ...a, balance: a.balance - exp.amount }
          if (a.id === 'a1')          return { ...a, balance: a.balance + exp.amount }
          return a
        })
      })
    }

    // Apply new expenses
    toAdd.forEach(exp => {
      accounts = accounts.map(a => {
        if (a.id === exp.accountId) return { ...a, balance: a.balance + exp.amount }
        if (a.id === 'a1')          return { ...a, balance: a.balance - exp.amount }
        return a
      })
    })

    next.accounts = accounts
    next.expenses = mode === 'replace' ? toAdd : [...data.expenses, ...toAdd]
    persist(next)
  }, [data, persist])

  // ── Transactions ─────────────────────────────────────────────
  const addTransaction = useCallback((txn) => {
    const next = { ...data }
    next.transactions = [...data.transactions, txn]
    next.accounts = data.accounts.map(a => {
      const entries = txn.entries.filter(e => e.accountId === a.id)
      if (!entries.length) return a
      const delta = entries.reduce((s, e) => {
        if (a.type === 'Asset' || a.type === 'Expense') return s + e.debit - e.credit
        return s + e.credit - e.debit
      }, 0)
      return { ...a, balance: a.balance + delta }
    })
    persist(next)
  }, [data, persist])

  const deleteTransaction = useCallback((id) => {
    const txn = data.transactions.find(t => t.id === id)
    if (!txn) return
    const next = { ...data }
    next.transactions = data.transactions.filter(t => t.id !== id)
    next.accounts = data.accounts.map(a => {
      const entries = txn.entries.filter(e => e.accountId === a.id)
      if (!entries.length) return a
      const delta = entries.reduce((s, e) => {
        if (a.type === 'Asset' || a.type === 'Expense') return s + e.debit - e.credit
        return s + e.credit - e.debit
      }, 0)
      return { ...a, balance: a.balance - delta }
    })
    persist(next)
  }, [data, persist])

  const importTransactions = useCallback((records, mode) => {
    const next = { ...data }
    let accounts = [...data.accounts]

    if (mode === 'replace') {
      // Undo existing transaction effects
      data.transactions.forEach(txn => {
        txn.entries.forEach(e => {
          accounts = accounts.map(a => {
            if (a.id !== e.accountId) return a
            const delta = (a.type === 'Asset' || a.type === 'Expense')
              ? e.debit - e.credit : e.credit - e.debit
            return { ...a, balance: a.balance - delta }
          })
        })
      })
      next.transactions = []
    }

    records.forEach(txn => {
      txn.entries.forEach(e => {
        accounts = accounts.map(a => {
          if (a.id !== e.accountId) return a
          const delta = (a.type === 'Asset' || a.type === 'Expense')
            ? e.debit - e.credit : e.credit - e.debit
          return { ...a, balance: a.balance + delta }
        })
      })
    })

    next.accounts = accounts
    next.transactions = mode === 'replace' ? records : [...data.transactions, ...records]
    persist(next)
  }, [data, persist])

  const accName = useCallback((id) =>
    (data.accounts.find(a => a.id === id) || {}).name || '—', [data.accounts])

  return (
    <AppContext.Provider value={{
      data,
      accName,
      // accounts
      addAccount, updateAccount, deleteAccount, importAccounts,
      // invoices
      addInvoice, updateInvoice, deleteInvoice, importInvoices, nextInvoiceNum,
      // expenses
      addExpense, deleteExpense, importExpenses, nextExpNum,
      // transactions
      addTransaction, deleteTransaction, importTransactions,
    }}>
      {children}
    </AppContext.Provider>
  )
}

export const useApp = () => useContext(AppContext)
