const router = require('express').Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');

router.use(auth);

// GET /api/reports/profit-loss?start_date=&end_date=
router.get('/profit-loss', async (req, res) => {
  const { start_date, end_date } = req.query;
  if (!start_date || !end_date) return res.status(400).json({ error: 'start_date and end_date required' });
  try {
    const { rows } = await pool.query(`
      SELECT
        a.id, a.code, a.name, a.type, a.subtype,
        COALESCE(SUM(jel.credit - jel.debit), 0) AS balance
      FROM accounts a
      LEFT JOIN journal_entry_lines jel ON a.id = jel.account_id
      LEFT JOIN journal_entries je ON jel.journal_entry_id = je.id
        AND je.status = 'POSTED'
        AND je.date BETWEEN $1 AND $2
      WHERE a.type IN ('REVENUE', 'EXPENSE') AND a.is_active = true
      GROUP BY a.id, a.code, a.name, a.type, a.subtype
      ORDER BY a.type DESC, a.code
    `, [start_date, end_date]);

    const revenue = rows.filter(r => r.type === 'REVENUE');
    const expenses = rows.filter(r => r.type === 'EXPENSE');
    const totalRevenue = revenue.reduce((s, r) => s + parseFloat(r.balance), 0);
    const totalExpenses = expenses.reduce((s, r) => s + Math.abs(parseFloat(r.balance)), 0);
    const netIncome = totalRevenue - totalExpenses;

    res.json({ start_date, end_date, revenue, expenses, totalRevenue, totalExpenses, netIncome });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/balance-sheet?as_of_date=
router.get('/balance-sheet', async (req, res) => {
  const { as_of_date } = req.query;
  if (!as_of_date) return res.status(400).json({ error: 'as_of_date required' });
  try {
    const { rows } = await pool.query(`
      SELECT
        a.id, a.code, a.name, a.type, a.subtype,
        COALESCE(SUM(
          CASE
            WHEN a.type IN ('ASSET', 'EXPENSE') THEN jel.debit - jel.credit
            ELSE jel.credit - jel.debit
          END
        ), 0) AS balance
      FROM accounts a
      LEFT JOIN journal_entry_lines jel ON a.id = jel.account_id
      LEFT JOIN journal_entries je ON jel.journal_entry_id = je.id
        AND je.status = 'POSTED'
        AND je.date <= $1
      WHERE a.type IN ('ASSET', 'LIABILITY', 'EQUITY') AND a.is_active = true
      GROUP BY a.id, a.code, a.name, a.type, a.subtype
      ORDER BY a.type, a.code
    `, [as_of_date]);

    const assets = rows.filter(r => r.type === 'ASSET');
    const liabilities = rows.filter(r => r.type === 'LIABILITY');
    const equity = rows.filter(r => r.type === 'EQUITY');
    const totalAssets = assets.reduce((s, r) => s + parseFloat(r.balance), 0);
    const totalLiabilities = liabilities.reduce((s, r) => s + parseFloat(r.balance), 0);
    const totalEquity = equity.reduce((s, r) => s + parseFloat(r.balance), 0);

    res.json({ as_of_date, assets, liabilities, equity, totalAssets, totalLiabilities, totalEquity });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/cash-flow?start_date=&end_date=
router.get('/cash-flow', async (req, res) => {
  const { start_date, end_date } = req.query;
  if (!start_date || !end_date) return res.status(400).json({ error: 'start_date and end_date required' });
  try {
    // Cash inflows (AR payments)
    const { rows: inflows } = await pool.query(`
      SELECT
        TO_CHAR(date, 'YYYY-MM') AS month,
        SUM(amount) AS total
      FROM ar_payments
      WHERE date BETWEEN $1 AND $2
      GROUP BY month ORDER BY month
    `, [start_date, end_date]);

    // Cash outflows (AP payments)
    const { rows: outflows } = await pool.query(`
      SELECT
        TO_CHAR(date, 'YYYY-MM') AS month,
        SUM(amount) AS total
      FROM ap_payments
      WHERE date BETWEEN $1 AND $2
      GROUP BY month ORDER BY month
    `, [start_date, end_date]);

    const totalInflows = inflows.reduce((s, r) => s + parseFloat(r.total), 0);
    const totalOutflows = outflows.reduce((s, r) => s + parseFloat(r.total), 0);
    const netCashFlow = totalInflows - totalOutflows;

    res.json({ start_date, end_date, inflows, outflows, totalInflows, totalOutflows, netCashFlow });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/ar-aging?as_of_date=
router.get('/ar-aging', async (req, res) => {
  const { as_of_date } = req.query;
  const asOf = as_of_date || new Date().toISOString().slice(0, 10);
  try {
    const { rows } = await pool.query(`
      SELECT
        c.id AS customer_id,
        c.name AS customer_name,
        i.invoice_number,
        i.date,
        i.due_date,
        i.total,
        i.amount_paid,
        i.balance_due,
        ($1::date - i.due_date) AS days_overdue,
        CASE
          WHEN ($1::date - i.due_date) <= 0 THEN 'current'
          WHEN ($1::date - i.due_date) BETWEEN 1 AND 30 THEN '1_30'
          WHEN ($1::date - i.due_date) BETWEEN 31 AND 60 THEN '31_60'
          WHEN ($1::date - i.due_date) BETWEEN 61 AND 90 THEN '61_90'
          ELSE 'over_90'
        END AS bucket
      FROM invoices i
      JOIN customers c ON i.customer_id = c.id
      WHERE i.status NOT IN ('PAID', 'VOID', 'DRAFT')
        AND i.balance_due > 0
      ORDER BY c.name, i.due_date
    `, [asOf]);

    // Summarize by customer and bucket
    const summary = {};
    for (const row of rows) {
      if (!summary[row.customer_id]) {
        summary[row.customer_id] = {
          customer_id: row.customer_id, customer_name: row.customer_name,
          current: 0, '1_30': 0, '31_60': 0, '61_90': 0, over_90: 0, total: 0
        };
      }
      summary[row.customer_id][row.bucket] += parseFloat(row.balance_due);
      summary[row.customer_id].total += parseFloat(row.balance_due);
    }

    const bucketTotals = { current: 0, '1_30': 0, '31_60': 0, '61_90': 0, over_90: 0, total: 0 };
    for (const s of Object.values(summary)) {
      bucketTotals.current += s.current;
      bucketTotals['1_30'] += s['1_30'];
      bucketTotals['31_60'] += s['31_60'];
      bucketTotals['61_90'] += s['61_90'];
      bucketTotals.over_90 += s.over_90;
      bucketTotals.total += s.total;
    }

    res.json({ as_of_date: asOf, detail: rows, summary: Object.values(summary), totals: bucketTotals });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/ap-aging?as_of_date=
router.get('/ap-aging', async (req, res) => {
  const { as_of_date } = req.query;
  const asOf = as_of_date || new Date().toISOString().slice(0, 10);
  try {
    const { rows } = await pool.query(`
      SELECT
        v.id AS vendor_id,
        v.name AS vendor_name,
        b.bill_number,
        b.date,
        b.due_date,
        b.total,
        b.amount_paid,
        b.balance_due,
        ($1::date - b.due_date) AS days_overdue,
        CASE
          WHEN ($1::date - b.due_date) <= 0 THEN 'current'
          WHEN ($1::date - b.due_date) BETWEEN 1 AND 30 THEN '1_30'
          WHEN ($1::date - b.due_date) BETWEEN 31 AND 60 THEN '31_60'
          WHEN ($1::date - b.due_date) BETWEEN 61 AND 90 THEN '61_90'
          ELSE 'over_90'
        END AS bucket
      FROM bills b
      JOIN vendors v ON b.vendor_id = v.id
      WHERE b.status NOT IN ('PAID', 'VOID', 'DRAFT')
        AND b.balance_due > 0
      ORDER BY v.name, b.due_date
    `, [asOf]);

    const summary = {};
    for (const row of rows) {
      if (!summary[row.vendor_id]) {
        summary[row.vendor_id] = {
          vendor_id: row.vendor_id, vendor_name: row.vendor_name,
          current: 0, '1_30': 0, '31_60': 0, '61_90': 0, over_90: 0, total: 0
        };
      }
      summary[row.vendor_id][row.bucket] += parseFloat(row.balance_due);
      summary[row.vendor_id].total += parseFloat(row.balance_due);
    }

    const bucketTotals = { current: 0, '1_30': 0, '31_60': 0, '61_90': 0, over_90: 0, total: 0 };
    for (const s of Object.values(summary)) {
      bucketTotals.current += s.current;
      bucketTotals['1_30'] += s['1_30'];
      bucketTotals['31_60'] += s['31_60'];
      bucketTotals['61_90'] += s['61_90'];
      bucketTotals.over_90 += s.over_90;
      bucketTotals.total += s.total;
    }

    res.json({ as_of_date: asOf, detail: rows, summary: Object.values(summary), totals: bucketTotals });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/ar-summary?start_date=&end_date=
router.get('/ar-summary', async (req, res) => {
  const { start_date, end_date } = req.query;
  if (!start_date || !end_date) return res.status(400).json({ error: 'start_date and end_date required' });
  try {
    const { rows } = await pool.query(`
      SELECT
        c.id AS customer_id, c.name AS customer_name,
        COUNT(i.id) AS invoice_count,
        COALESCE(SUM(i.total), 0) AS total_invoiced,
        COALESCE(SUM(i.amount_paid), 0) AS total_collected,
        COALESCE(SUM(i.balance_due) FILTER (WHERE i.status NOT IN ('PAID','VOID')), 0) AS outstanding
      FROM customers c
      LEFT JOIN invoices i ON c.id = i.customer_id AND i.date BETWEEN $1 AND $2
      GROUP BY c.id, c.name
      HAVING COUNT(i.id) > 0
      ORDER BY total_invoiced DESC
    `, [start_date, end_date]);
    const totals = {
      invoice_count: rows.reduce((s, r) => s + parseInt(r.invoice_count), 0),
      total_invoiced: rows.reduce((s, r) => s + parseFloat(r.total_invoiced), 0),
      total_collected: rows.reduce((s, r) => s + parseFloat(r.total_collected), 0),
      outstanding: rows.reduce((s, r) => s + parseFloat(r.outstanding), 0),
    };
    res.json({ start_date, end_date, rows, totals });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/ap-summary?start_date=&end_date=
router.get('/ap-summary', async (req, res) => {
  const { start_date, end_date } = req.query;
  if (!start_date || !end_date) return res.status(400).json({ error: 'start_date and end_date required' });
  try {
    const { rows } = await pool.query(`
      SELECT
        v.id AS vendor_id, v.name AS vendor_name,
        COUNT(b.id) AS bill_count,
        COALESCE(SUM(b.total), 0) AS total_billed,
        COALESCE(SUM(b.amount_paid), 0) AS total_paid,
        COALESCE(SUM(b.balance_due) FILTER (WHERE b.status NOT IN ('PAID','VOID')), 0) AS outstanding
      FROM vendors v
      LEFT JOIN bills b ON v.id = b.vendor_id AND b.date BETWEEN $1 AND $2
      GROUP BY v.id, v.name
      HAVING COUNT(b.id) > 0
      ORDER BY total_billed DESC
    `, [start_date, end_date]);
    const totals = {
      bill_count: rows.reduce((s, r) => s + parseInt(r.bill_count), 0),
      total_billed: rows.reduce((s, r) => s + parseFloat(r.total_billed), 0),
      total_paid: rows.reduce((s, r) => s + parseFloat(r.total_paid), 0),
      outstanding: rows.reduce((s, r) => s + parseFloat(r.outstanding), 0),
    };
    res.json({ start_date, end_date, rows, totals });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/dashboard
router.get('/dashboard', async (req, res) => {
  try {
    const now = new Date();
    const firstOfMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const today = now.toISOString().slice(0, 10);

    const [arOpen, apOpen, arOverdue, apOverdue, revenueMonth, expenseMonth, recentInvoices, recentBills] = await Promise.all([
      pool.query("SELECT COALESCE(SUM(balance_due),0) AS total FROM invoices WHERE status NOT IN ('PAID','VOID','DRAFT')"),
      pool.query("SELECT COALESCE(SUM(balance_due),0) AS total FROM bills WHERE status NOT IN ('PAID','VOID','DRAFT')"),
      pool.query("SELECT COALESCE(SUM(balance_due),0) AS total FROM invoices WHERE status NOT IN ('PAID','VOID','DRAFT') AND due_date < $1", [today]),
      pool.query("SELECT COALESCE(SUM(balance_due),0) AS total FROM bills WHERE status NOT IN ('PAID','VOID','DRAFT') AND due_date < $1", [today]),
      pool.query(`
        SELECT COALESCE(SUM(jel.credit - jel.debit),0) AS total
        FROM journal_entry_lines jel
        JOIN journal_entries je ON jel.journal_entry_id = je.id
        JOIN accounts a ON jel.account_id = a.id
        WHERE je.status='POSTED' AND a.type='REVENUE' AND je.date >= $1`, [firstOfMonth]),
      pool.query(`
        SELECT COALESCE(SUM(jel.debit - jel.credit),0) AS total
        FROM journal_entry_lines jel
        JOIN journal_entries je ON jel.journal_entry_id = je.id
        JOIN accounts a ON jel.account_id = a.id
        WHERE je.status='POSTED' AND a.type='EXPENSE' AND je.date >= $1`, [firstOfMonth]),
      pool.query(`
        SELECT i.invoice_number, i.date, i.total, i.status, i.balance_due, c.name AS customer_name
        FROM invoices i JOIN customers c ON i.customer_id = c.id
        ORDER BY i.created_at DESC LIMIT 5`),
      pool.query(`
        SELECT b.bill_number, b.date, b.total, b.status, b.balance_due, v.name AS vendor_name
        FROM bills b JOIN vendors v ON b.vendor_id = v.id
        ORDER BY b.created_at DESC LIMIT 5`),
    ]);

    res.json({
      arOpen: parseFloat(arOpen.rows[0].total),
      apOpen: parseFloat(apOpen.rows[0].total),
      arOverdue: parseFloat(arOverdue.rows[0].total),
      apOverdue: parseFloat(apOverdue.rows[0].total),
      revenueThisMonth: parseFloat(revenueMonth.rows[0].total),
      expensesThisMonth: parseFloat(expenseMonth.rows[0].total),
      recentInvoices: recentInvoices.rows,
      recentBills: recentBills.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
