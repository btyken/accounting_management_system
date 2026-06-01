const router = require('express').Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');
const upload = require('../middleware/upload');
const XLSX = require('xlsx');

router.use(auth);

// Helper: auto-create journal entry for invoice posting
async function createInvoiceJournalEntry(client, invoice, lines, userId) {
  const { rows: [arAccount] } = await client.query(
    "SELECT id FROM accounts WHERE code = '1100' LIMIT 1"
  );
  if (!arAccount) return;

  const { rows: [{ nextval }] } = await client.query(
    "SELECT nextval('journal_entries_id_seq') AS nextval"
  );
  const entryNumber = `JE-${String(nextval).padStart(6, '0')}`;
  const { rows: [entry] } = await client.query(
    `INSERT INTO journal_entries (entry_number, date, description, reference, status, source_type, source_id, created_by)
     VALUES ($1, $2, $3, $4, 'POSTED', 'INVOICE', $5, $6) RETURNING id`,
    [entryNumber, invoice.date, `Invoice ${invoice.invoice_number}`, invoice.invoice_number, invoice.id, userId]
  );

  // Debit AR for total
  await client.query(
    `INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit)
     VALUES ($1, $2, $3, $4, 0)`,
    [entry.id, arAccount.id, `AR - ${invoice.invoice_number}`, invoice.total]
  );

  // Credit revenue accounts per line
  for (const line of lines) {
    if (!line.account_id) continue;
    await client.query(
      `INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit)
       VALUES ($1, $2, $3, 0, $4)`,
      [entry.id, line.account_id, line.description, line.amount]
    );
  }

  // Credit tax payable if any
  if (parseFloat(invoice.tax_amount) > 0) {
    const { rows: [taxAccount] } = await client.query(
      "SELECT id FROM accounts WHERE code = '2200' LIMIT 1"
    );
    if (taxAccount) {
      await client.query(
        `INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit)
         VALUES ($1, $2, 'Sales Tax Payable', 0, $3)`,
        [entry.id, taxAccount.id, invoice.tax_amount]
      );
    }
  }
}

// Helper: auto-create journal entry for AR payment
async function createARPaymentJournalEntry(client, payment, invoice, userId) {
  const { rows: [arAccount] } = await client.query(
    "SELECT id FROM accounts WHERE code = '1100' LIMIT 1"
  );
  const { rows: [cashAccount] } = await client.query(
    "SELECT id FROM accounts WHERE code = '1010' LIMIT 1"
  );
  if (!arAccount || !cashAccount) return;

  const { rows: [{ nextval }] } = await client.query(
    "SELECT nextval('journal_entries_id_seq') AS nextval"
  );
  const entryNumber = `JE-${String(nextval).padStart(6, '0')}`;
  const { rows: [entry] } = await client.query(
    `INSERT INTO journal_entries (entry_number, date, description, reference, status, source_type, source_id, created_by)
     VALUES ($1, $2, $3, $4, 'POSTED', 'AR_PAYMENT', $5, $6) RETURNING id`,
    [entryNumber, payment.date, `Payment - ${invoice.invoice_number}`, payment.reference || invoice.invoice_number, payment.id, userId]
  );

  await client.query(
    `INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit)
     VALUES ($1,$2,$3,$4,0), ($1,$5,$3,0,$4)`,
    [entry.id, cashAccount.id, `Payment - ${invoice.invoice_number}`, payment.amount, arAccount.id]
  );

  await client.query('UPDATE ar_payments SET journal_entry_id = $1 WHERE id = $2', [entry.id, payment.id]);
}

// GET /api/invoices
router.get('/', async (req, res) => {
  try {
    const { status, customer_id, start_date, end_date } = req.query;
    let query = `
      SELECT i.*, c.name AS customer_name
      FROM invoices i
      JOIN customers c ON i.customer_id = c.id
      WHERE 1=1
    `;
    const params = [];
    if (status) { params.push(status.toUpperCase()); query += ` AND i.status = $${params.length}`; }
    if (customer_id) { params.push(customer_id); query += ` AND i.customer_id = $${params.length}`; }
    if (start_date) { params.push(start_date); query += ` AND i.date >= $${params.length}`; }
    if (end_date) { params.push(end_date); query += ` AND i.date <= $${params.length}`; }
    query += ' ORDER BY i.date DESC, i.id DESC';
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/invoices/:id
router.get('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT i.*, c.name AS customer_name, c.email AS customer_email,
        c.address AS customer_address, c.city AS customer_city,
        c.state AS customer_state, c.zip AS customer_zip,
        c.payment_terms AS customer_payment_terms
      FROM invoices i JOIN customers c ON i.customer_id = c.id
      WHERE i.id = $1
    `, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Invoice not found' });
    const invoice = rows[0];
    const { rows: lines } = await pool.query(
      `SELECT il.*, a.name AS account_name, a.code AS account_code
       FROM invoice_lines il LEFT JOIN accounts a ON il.account_id = a.id
       WHERE il.invoice_id = $1 ORDER BY il.id`,
      [req.params.id]
    );
    const { rows: payments } = await pool.query(
      'SELECT * FROM ar_payments WHERE invoice_id = $1 ORDER BY date DESC',
      [req.params.id]
    );
    res.json({ ...invoice, lines, payments });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/invoices
router.post('/', async (req, res) => {
  const { customer_id, date, due_date, tax_rate, notes, lines } = req.body;
  if (!customer_id || !date || !due_date || !lines || !lines.length) {
    return res.status(400).json({ error: 'customer_id, date, due_date, and lines are required' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const subtotal = lines.reduce((s, l) => s + (parseFloat(l.quantity || 1) * parseFloat(l.unit_price || 0)), 0);
    const taxRateVal = parseFloat(tax_rate || 0);
    const taxAmount = subtotal * taxRateVal;
    const total = subtotal + taxAmount;

    const { rows: [{ max }] } = await client.query("SELECT MAX(CAST(SUBSTRING(invoice_number FROM 4) AS INT)) AS max FROM invoices WHERE invoice_number ~ '^INV'");
    const nextNum = (max || 0) + 1;
    const invoiceNumber = `INV-${String(nextNum).padStart(6, '0')}`;

    const { rows: [invoice] } = await client.query(
      `INSERT INTO invoices (invoice_number, customer_id, date, due_date, tax_rate, tax_amount, subtotal, total, balance_due, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [invoiceNumber, customer_id, date, due_date, taxRateVal, taxAmount, subtotal, total, total, notes || null]
    );

    for (const line of lines) {
      const amount = parseFloat(line.quantity || 1) * parseFloat(line.unit_price || 0);
      await client.query(
        `INSERT INTO invoice_lines (invoice_id, description, quantity, unit_price, amount, account_id)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [invoice.id, line.description, parseFloat(line.quantity || 1), parseFloat(line.unit_price || 0), amount, line.account_id || null]
      );
    }
    await client.query('COMMIT');
    res.status(201).json(invoice);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// PUT /api/invoices/:id
router.put('/:id', async (req, res) => {
  const { status, due_date, notes, lines, tax_rate } = req.body;
  const client = await pool.connect();
  try {
    const { rows: existing } = await client.query('SELECT * FROM invoices WHERE id = $1', [req.params.id]);
    if (!existing.length) return res.status(404).json({ error: 'Not found' });
    const inv = existing[0];

    await client.query('BEGIN');

    let subtotal = inv.subtotal, taxAmount = inv.tax_amount, total = inv.total;
    if (lines) {
      subtotal = lines.reduce((s, l) => s + (parseFloat(l.quantity || 1) * parseFloat(l.unit_price || 0)), 0);
      const taxRateVal = parseFloat(tax_rate ?? inv.tax_rate);
      taxAmount = subtotal * taxRateVal;
      total = subtotal + taxAmount;
      await client.query('DELETE FROM invoice_lines WHERE invoice_id = $1', [req.params.id]);
      for (const line of lines) {
        const amount = parseFloat(line.quantity || 1) * parseFloat(line.unit_price || 0);
        await client.query(
          `INSERT INTO invoice_lines (invoice_id, description, quantity, unit_price, amount, account_id)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [inv.id, line.description, parseFloat(line.quantity || 1), parseFloat(line.unit_price || 0), amount, line.account_id || null]
        );
      }
    }

    const balanceDue = total - parseFloat(inv.amount_paid);
    const { rows: [updated] } = await client.query(
      `UPDATE invoices SET
        status = COALESCE($1, status), due_date = COALESCE($2, due_date),
        notes = COALESCE($3, notes), subtotal = $4, tax_amount = $5,
        total = $6, balance_due = $7,
        tax_rate = COALESCE($8, tax_rate)
       WHERE id = $9 RETURNING *`,
      [status ? status.toUpperCase() : null, due_date, notes, subtotal, taxAmount, total, balanceDue, tax_rate, req.params.id]
    );

    // Auto-post journal entry when status changes to SENT
    if (status === 'SENT' && inv.status === 'DRAFT') {
      const { rows: lineRows } = await client.query('SELECT * FROM invoice_lines WHERE invoice_id = $1', [req.params.id]);
      await createInvoiceJournalEntry(client, updated, lineRows, req.user.id);
    }

    await client.query('COMMIT');
    res.json(updated);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// POST /api/invoices/:id/payments
router.post('/:id/payments', async (req, res) => {
  const { date, amount, payment_method, reference, notes } = req.body;
  if (!date || !amount) return res.status(400).json({ error: 'date and amount are required' });
  const client = await pool.connect();
  try {
    const { rows: [invoice] } = await client.query('SELECT * FROM invoices WHERE id = $1', [req.params.id]);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    if (invoice.status === 'VOID') return res.status(400).json({ error: 'Cannot pay a voided invoice' });
    if (parseFloat(amount) > parseFloat(invoice.balance_due) + 0.01) {
      return res.status(400).json({ error: 'Payment exceeds balance due' });
    }

    await client.query('BEGIN');
    const { rows: [payment] } = await client.query(
      `INSERT INTO ar_payments (invoice_id, customer_id, date, amount, payment_method, reference, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [invoice.id, invoice.customer_id, date, parseFloat(amount), payment_method || null, reference || null, notes || null]
    );

    const newAmountPaid = parseFloat(invoice.amount_paid) + parseFloat(amount);
    const newBalanceDue = parseFloat(invoice.total) - newAmountPaid;
    const newStatus = newBalanceDue <= 0.01 ? 'PAID' : 'PARTIAL';

    await client.query(
      'UPDATE invoices SET amount_paid = $1, balance_due = $2, status = $3 WHERE id = $4',
      [newAmountPaid, Math.max(0, newBalanceDue), newStatus, invoice.id]
    );

    invoice.amount_paid = newAmountPaid;
    invoice.total = invoice.total;
    await createARPaymentJournalEntry(client, payment, invoice, req.user.id);

    await client.query('COMMIT');
    res.status(201).json(payment);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// POST /api/invoices/import — Excel/CSV import
// Expected columns: customer_name (or customer_email), date, due_date,
//   description, quantity, unit_price, tax_rate (optional), notes (optional)
// Rows are grouped into invoices by customer_name+date+due_date (or invoice_number if provided)
router.post('/import', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const client = await pool.connect();
  try {
    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
    if (!rows.length) return res.status(400).json({ error: 'File is empty' });

    const normalized = rows.map((row) => {
      const r = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase().trim().replace(/\s+/g, '_'), String(v).trim()]));
      return {
        invoice_number: r['invoice_number'] || r['invoice_#'] || r['invoice_no'] || '',
        customer_name: r['customer_name'] || r['customer'] || r['client'] || '',
        customer_email: r['customer_email'] || r['email'] || '',
        date: r['date'] || r['invoice_date'] || '',
        due_date: r['due_date'] || r['due'] || '',
        description: r['description'] || r['item'] || r['desc'] || '',
        quantity: parseFloat(r['quantity'] || r['qty'] || 1) || 1,
        unit_price: parseFloat(r['unit_price'] || r['price'] || r['rate'] || 0) || 0,
        tax_rate: parseFloat(r['tax_rate'] || r['tax'] || 0) || 0,
        notes: r['notes'] || r['memo'] || '',
        account_code: r['account_code'] || r['account'] || r['revenue_account'] || '',
      };
    });

    // Group rows into invoices
    const invoiceMap = new Map();
    for (const row of normalized) {
      const key = row.invoice_number || `${row.customer_name}|${row.date}|${row.due_date}`;
      if (!invoiceMap.has(key)) invoiceMap.set(key, { ...row, lines: [] });
      invoiceMap.get(key).lines.push(row);
    }

    const results = { imported: 0, skipped: 0, errors: [] };

    await client.query('BEGIN');
    for (const [, inv] of invoiceMap) {
      if (!inv.customer_name && !inv.customer_email) {
        results.errors.push({ message: `Invoice skipped: missing customer_name` });
        results.skipped++; continue;
      }
      if (!inv.date || !inv.due_date) {
        results.errors.push({ message: `Invoice for "${inv.customer_name}" skipped: missing date or due_date` });
        results.skipped++; continue;
      }

      // Find or create customer
      let customerId;
      const searchVal = inv.customer_email || inv.customer_name;
      const searchField = inv.customer_email ? 'email' : 'name';
      const { rows: existing } = await client.query(`SELECT id FROM customers WHERE ${searchField} = $1`, [searchVal]);
      if (existing.length) {
        customerId = existing[0].id;
      } else {
        const { rows: [newCust] } = await client.query(
          `INSERT INTO customers (name, email) VALUES ($1, $2) RETURNING id`,
          [inv.customer_name, inv.customer_email || null]
        );
        customerId = newCust.id;
      }

      // Calculate totals
      const subtotal = inv.lines.reduce((s, l) => s + (l.quantity * l.unit_price), 0);
      const taxRateVal = inv.tax_rate / (inv.tax_rate > 1 ? 100 : 1); // handle % or decimal
      const taxAmount = subtotal * taxRateVal;
      const total = subtotal + taxAmount;

      // Generate invoice number
      let invoiceNumber = inv.invoice_number;
      if (!invoiceNumber) {
        const { rows: [{ max }] } = await client.query("SELECT MAX(CAST(SUBSTRING(invoice_number FROM 4) AS INT)) AS max FROM invoices WHERE invoice_number ~ '^INV'");
        invoiceNumber = `INV-${String((max || 0) + 1).padStart(6, '0')}`;
      }

      try {
        const { rows: [invoice] } = await client.query(
          `INSERT INTO invoices (invoice_number, customer_id, date, due_date, tax_rate, tax_amount, subtotal, total, balance_due, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
          [invoiceNumber, customerId, inv.date, inv.due_date, taxRateVal, taxAmount, subtotal, total, total, inv.notes || null]
        );
        for (const line of inv.lines) {
          let accountId = null;
          if (line.account_code) {
            const { rows: accts } = await client.query('SELECT id FROM accounts WHERE code = $1', [line.account_code]);
            if (accts.length) accountId = accts[0].id;
          }
          await client.query(
            `INSERT INTO invoice_lines (invoice_id, description, quantity, unit_price, amount, account_id)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [invoice.id, line.description, line.quantity, line.unit_price, line.quantity * line.unit_price, accountId]
          );
        }
        results.imported++;
      } catch (err) {
        results.errors.push({ message: `Invoice "${invoiceNumber}": ${err.message}` });
        results.skipped++;
      }
    }
    await client.query('COMMIT');
    res.json(results);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: `Import failed: ${err.message}` });
  } finally {
    client.release();
  }
});

module.exports = router;
