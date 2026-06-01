# Accounting & Finance System

A full-featured web-based accounting system built with React + Node.js + PostgreSQL.

## Features
- **General Ledger** — Chart of Accounts, double-entry Journal Entries
- **Accounts Receivable** — Customers, Invoices, AR Payments, auto journal entries
- **Accounts Payable** — Vendors, Bills, AP Payments, auto journal entries
- **Reports** — Profit & Loss, Balance Sheet, Cash Flow, AR Aging, AP Aging, AR Summary, AP Summary
- **Dashboard** — KPIs, recent invoices, recent bills, monthly revenue vs expenses chart

---

## Prerequisites
- Node.js 18+
- PostgreSQL 14+
- npm

---

## Setup

### 1. Database

Create the database and run the migration:

```bash
createdb accounting_db
psql accounting_db -f backend/migrations/001_schema.sql
```

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env
# Edit .env with your database credentials and a secure JWT_SECRET
npm run dev
```

The API server starts on **http://localhost:3001**

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

The app opens at **http://localhost:5173**

---

## Default Login

| Field    | Value              |
|----------|--------------------|
| Username | `admin`            |
| Password | `admin123`         |

**Change the password immediately after first login** via the backend:
```bash
# Generate a new bcrypt hash (cost 10):
node -e "require('bcrypt').hash('yourNewPassword', 10, (e,h) => console.log(h))"
# Then update in the DB:
psql accounting_db -c "UPDATE users SET password_hash = '<hash>' WHERE username = 'admin';"
```

---

## Environment Variables (backend/.env)

| Variable          | Description                              | Default        |
|-------------------|------------------------------------------|----------------|
| `DATABASE_URL`    | PostgreSQL connection string             | (required)     |
| `JWT_SECRET`      | Secret key for JWT signing               | (required)     |
| `JWT_EXPIRES_IN`  | Token expiry                             | `24h`          |
| `PORT`            | API server port                          | `3001`         |
| `DEFAULT_TAX_RATE`| Default tax rate (e.g. 0.085 = 8.5%)    | `0.085`        |

---

## Project Structure

```
├── backend/
│   ├── migrations/001_schema.sql   # Database schema + seed data
│   ├── src/
│   │   ├── config/db.js            # PostgreSQL connection pool
│   │   ├── middleware/auth.js      # JWT authentication
│   │   ├── routes/
│   │   │   ├── auth.js
│   │   │   ├── accounts.js         # Chart of Accounts
│   │   │   ├── journalEntries.js
│   │   │   ├── customers.js
│   │   │   ├── vendors.js
│   │   │   ├── invoices.js         # AR
│   │   │   ├── bills.js            # AP
│   │   │   └── reports.js
│   │   └── server.js
│   └── package.json
└── frontend/
    ├── src/
    │   ├── api/client.js           # Axios + JWT interceptor
    │   ├── context/AuthContext.jsx
    │   ├── components/             # Layout, Modal, Table, StatusBadge
    │   └── pages/
    │       ├── Dashboard.jsx
    │       ├── ChartOfAccounts.jsx
    │       ├── JournalEntries.jsx
    │       ├── Customers.jsx / Vendors.jsx
    │       ├── Invoices.jsx / InvoiceDetail.jsx
    │       ├── Bills.jsx / BillDetail.jsx
    │       └── reports/            # 7 report pages
    └── package.json
```

---

## How Invoices & Bills Work

1. **Create** an invoice/bill (status: DRAFT)
2. **Mark as Sent/Received** → auto-creates a posted journal entry (AR debit / Revenue credit for invoices; Expense debit / AP credit for bills)
3. **Record Payment** → auto-creates a posted journal entry (Cash debit / AR credit for AR; AP debit / Cash credit for AP)

---

## Aging Buckets
AR and AP Aging reports use these buckets based on days past due date:
- **Current** — not yet due
- **1–30 Days**
- **31–60 Days**  
- **61–90 Days**
- **90+ Days**
# accounting_management_system
