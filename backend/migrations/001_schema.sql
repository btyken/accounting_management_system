-- Accounting & Finance System — Database Schema
-- Run: psql $DATABASE_URL -f migrations/001_schema.sql

-- Enums
CREATE TYPE account_type AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');
CREATE TYPE entry_status AS ENUM ('DRAFT', 'POSTED');
CREATE TYPE invoice_status AS ENUM ('DRAFT', 'SENT', 'PARTIAL', 'PAID', 'OVERDUE', 'VOID');
CREATE TYPE bill_status AS ENUM ('DRAFT', 'RECEIVED', 'PARTIAL', 'PAID', 'OVERDUE', 'VOID');

-- Users
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(100) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Chart of Accounts
CREATE TABLE accounts (
  id SERIAL PRIMARY KEY,
  code VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  type account_type NOT NULL,
  subtype VARCHAR(100),
  description TEXT,
  parent_id INT REFERENCES accounts(id),
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Journal Entries (General Ledger)
CREATE TABLE journal_entries (
  id SERIAL PRIMARY KEY,
  entry_number VARCHAR(50) UNIQUE NOT NULL,
  date DATE NOT NULL,
  description TEXT,
  reference VARCHAR(100),
  status entry_status DEFAULT 'DRAFT',
  source_type VARCHAR(50),
  source_id INT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE journal_entry_lines (
  id SERIAL PRIMARY KEY,
  journal_entry_id INT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id INT NOT NULL REFERENCES accounts(id),
  description TEXT,
  debit NUMERIC(15,2) NOT NULL DEFAULT 0,
  credit NUMERIC(15,2) NOT NULL DEFAULT 0,
  CONSTRAINT debit_credit_check CHECK (debit >= 0 AND credit >= 0),
  CONSTRAINT one_side_only CHECK (NOT (debit > 0 AND credit > 0))
);

-- Customers
CREATE TABLE customers (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255),
  phone VARCHAR(50),
  address TEXT,
  city VARCHAR(100),
  state VARCHAR(100),
  zip VARCHAR(20),
  country VARCHAR(100) DEFAULT 'US',
  payment_terms INT DEFAULT 30,
  credit_limit NUMERIC(15,2),
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Vendors
CREATE TABLE vendors (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255),
  phone VARCHAR(50),
  address TEXT,
  city VARCHAR(100),
  state VARCHAR(100),
  zip VARCHAR(20),
  country VARCHAR(100) DEFAULT 'US',
  payment_terms INT DEFAULT 30,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Invoices (AR)
CREATE TABLE invoices (
  id SERIAL PRIMARY KEY,
  invoice_number VARCHAR(50) UNIQUE NOT NULL,
  customer_id INT NOT NULL REFERENCES customers(id),
  date DATE NOT NULL,
  due_date DATE NOT NULL,
  status invoice_status DEFAULT 'DRAFT',
  subtotal NUMERIC(15,2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(7,6) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  total NUMERIC(15,2) NOT NULL DEFAULT 0,
  amount_paid NUMERIC(15,2) NOT NULL DEFAULT 0,
  balance_due NUMERIC(15,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE invoice_lines (
  id SERIAL PRIMARY KEY,
  invoice_id INT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity NUMERIC(10,4) NOT NULL DEFAULT 1,
  unit_price NUMERIC(15,2) NOT NULL DEFAULT 0,
  amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  account_id INT REFERENCES accounts(id)
);

CREATE TABLE ar_payments (
  id SERIAL PRIMARY KEY,
  invoice_id INT NOT NULL REFERENCES invoices(id),
  customer_id INT NOT NULL REFERENCES customers(id),
  date DATE NOT NULL,
  amount NUMERIC(15,2) NOT NULL,
  payment_method VARCHAR(50),
  reference VARCHAR(100),
  notes TEXT,
  journal_entry_id INT REFERENCES journal_entries(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Bills (AP)
CREATE TABLE bills (
  id SERIAL PRIMARY KEY,
  bill_number VARCHAR(50) UNIQUE NOT NULL,
  vendor_id INT NOT NULL REFERENCES vendors(id),
  date DATE NOT NULL,
  due_date DATE NOT NULL,
  status bill_status DEFAULT 'DRAFT',
  subtotal NUMERIC(15,2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(7,6) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  total NUMERIC(15,2) NOT NULL DEFAULT 0,
  amount_paid NUMERIC(15,2) NOT NULL DEFAULT 0,
  balance_due NUMERIC(15,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE bill_lines (
  id SERIAL PRIMARY KEY,
  bill_id INT NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity NUMERIC(10,4) NOT NULL DEFAULT 1,
  unit_price NUMERIC(15,2) NOT NULL DEFAULT 0,
  amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  account_id INT REFERENCES accounts(id)
);

CREATE TABLE ap_payments (
  id SERIAL PRIMARY KEY,
  bill_id INT NOT NULL REFERENCES bills(id),
  vendor_id INT NOT NULL REFERENCES vendors(id),
  date DATE NOT NULL,
  amount NUMERIC(15,2) NOT NULL,
  payment_method VARCHAR(50),
  reference VARCHAR(100),
  notes TEXT,
  journal_entry_id INT REFERENCES journal_entries(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_journal_entries_date ON journal_entries(date);
CREATE INDEX idx_journal_entries_status ON journal_entries(status);
CREATE INDEX idx_journal_entry_lines_entry ON journal_entry_lines(journal_entry_id);
CREATE INDEX idx_journal_entry_lines_account ON journal_entry_lines(account_id);
CREATE INDEX idx_invoices_customer ON invoices(customer_id);
CREATE INDEX idx_invoices_status ON invoices(status);
CREATE INDEX idx_invoices_due_date ON invoices(due_date);
CREATE INDEX idx_ar_payments_invoice ON ar_payments(invoice_id);
CREATE INDEX idx_bills_vendor ON bills(vendor_id);
CREATE INDEX idx_bills_status ON bills(status);
CREATE INDEX idx_bills_due_date ON bills(due_date);
CREATE INDEX idx_ap_payments_bill ON ap_payments(bill_id);

-- ============================================================
-- SEED: Default Chart of Accounts
-- ============================================================
INSERT INTO accounts (code, name, type, subtype) VALUES
-- Assets
('1000', 'Cash', 'ASSET', 'Current Asset'),
('1010', 'Checking Account', 'ASSET', 'Current Asset'),
('1020', 'Savings Account', 'ASSET', 'Current Asset'),
('1100', 'Accounts Receivable', 'ASSET', 'Current Asset'),
('1200', 'Inventory', 'ASSET', 'Current Asset'),
('1300', 'Prepaid Expenses', 'ASSET', 'Current Asset'),
('1500', 'Equipment', 'ASSET', 'Fixed Asset'),
('1510', 'Furniture & Fixtures', 'ASSET', 'Fixed Asset'),
('1520', 'Vehicles', 'ASSET', 'Fixed Asset'),
('1590', 'Accumulated Depreciation', 'ASSET', 'Fixed Asset'),
-- Liabilities
('2000', 'Accounts Payable', 'LIABILITY', 'Current Liability'),
('2100', 'Accrued Liabilities', 'LIABILITY', 'Current Liability'),
('2200', 'Sales Tax Payable', 'LIABILITY', 'Current Liability'),
('2300', 'Payroll Liabilities', 'LIABILITY', 'Current Liability'),
('2500', 'Short-Term Loans', 'LIABILITY', 'Current Liability'),
('2700', 'Long-Term Debt', 'LIABILITY', 'Long-Term Liability'),
-- Equity
('3000', 'Owner''s Equity', 'EQUITY', 'Equity'),
('3100', 'Retained Earnings', 'EQUITY', 'Equity'),
('3200', 'Common Stock', 'EQUITY', 'Equity'),
-- Revenue
('4000', 'Sales Revenue', 'REVENUE', 'Revenue'),
('4100', 'Service Revenue', 'REVENUE', 'Revenue'),
('4200', 'Other Income', 'REVENUE', 'Revenue'),
('4300', 'Interest Income', 'REVENUE', 'Revenue'),
-- COGS
('5000', 'Cost of Goods Sold', 'EXPENSE', 'Cost of Goods Sold'),
('5100', 'Direct Labor', 'EXPENSE', 'Cost of Goods Sold'),
('5200', 'Materials & Supplies', 'EXPENSE', 'Cost of Goods Sold'),
-- Operating Expenses
('6000', 'Salaries & Wages', 'EXPENSE', 'Operating Expense'),
('6010', 'Employee Benefits', 'EXPENSE', 'Operating Expense'),
('6020', 'Payroll Taxes', 'EXPENSE', 'Operating Expense'),
('6100', 'Rent Expense', 'EXPENSE', 'Operating Expense'),
('6110', 'Utilities', 'EXPENSE', 'Operating Expense'),
('6120', 'Internet & Phone', 'EXPENSE', 'Operating Expense'),
('6200', 'Office Supplies', 'EXPENSE', 'Operating Expense'),
('6210', 'Computer & Software', 'EXPENSE', 'Operating Expense'),
('6300', 'Marketing & Advertising', 'EXPENSE', 'Operating Expense'),
('6310', 'Travel & Entertainment', 'EXPENSE', 'Operating Expense'),
('6400', 'Insurance', 'EXPENSE', 'Operating Expense'),
('6500', 'Depreciation Expense', 'EXPENSE', 'Operating Expense'),
('6600', 'Professional Services', 'EXPENSE', 'Operating Expense'),
('6700', 'Bank Fees', 'EXPENSE', 'Operating Expense'),
('6800', 'Interest Expense', 'EXPENSE', 'Operating Expense'),
('6900', 'Miscellaneous Expense', 'EXPENSE', 'Operating Expense');

-- Default admin user (password: admin123 — change in production)
INSERT INTO users (username, email, password_hash) VALUES (
  'admin',
  'admin@company.com',
  '$2b$10$ACmiTjEKGvRBVrxqB3mkS.4i.eJW./vG41ggXgeFCajw4rtHrRmHy'
);
