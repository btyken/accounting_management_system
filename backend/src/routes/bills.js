const router = require('express').Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');
const upload = require('../middleware/upload');
const XLSX = require('xlsx');

router.use(auth);

async function createBillJournalEntry(client, bill, lines, userId) {
  const { rows: [apAccount] } = await client.query(
    "SELECT id FROM accounts WHERE code = '2000' LIMIT 1"
  );
  if (!apAccount) return;

  const { rows: [{ nextval }] } = await client.query(
    "SELECT nextval('journal_entries_id_seq') AS nextval"
  );
  const entryNumber = `JE-${String(nextval).padStart(6, '0')}`;
  const { rows: [entry] } = await client.query(
    `INSERT INTO journal_entries (entry_number, date, description, reference, status, source_type, source_id, created_by)
     VALUES ($1, $2, $3, $4, 'POSTED', 'BILL', $5, $6) RETURNING id`,
    [entryNumber, bill.date, `Bill ${bill.bill_number}`, bill.bill_number, bill.id, userId]
  );

  // Debit expense accounts per line
  for (const line of lines) {
    if (!line.account_id) continue;
    await client.query(
      `INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit)
       VALUES ($1, $2, $3, $4, 0)`,
      [entry.id, line.account_id, line.description, line.amount]
    );
  }

  // Credit AP for total
  await client.query(
    `INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit)
     VALUES ($1, $2, $3, 0, $4)`,
    [entry.id, apAccount.id, `AP - ${bill.bill_number}`, bill.total]
  );
}

async function createAPPaymentJournalEntry(client, payment, bill, userId) {
  const { rows: [apAccount] } = await client.query(
    "SELECT id FROM accounts WHERE code = '2000' LIMIT 1"
  );
  const { rows: [cashAccount] } = await client.query(
    "SELECT id FROM accounts WHERE code = '1010' LIMIT 1"
  );
  if (!apAccount || !cashAccount) return;

  const { rows: [{ nextval }] } = await client.query(
    "SELECT nextval('journal_entries_id_seq') AS nextval"
  );
  const entryNumber = `JE-${String(nextval).padStart(6, '0')}`;
  const { rows: [entry] } = await client.query(
    `INSERT INTO journal_entries (entry_number, date, description, reference, status, source_type, source_id, created_by)
     VALUES ($1, $2, $3, $4, 'POSTED', 'AP_PAYMENT', $5, $6) RETURNING id`,
    [entryNumber, payment.date, `Payment - ${bill.bill_number}`, payment.reference || bill.bill_number, payment.id, userId]
  );

  // Debit AP, Credit Cash
  await client.query(
    `INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit)
     VALUES ($1,$2,$3,$4,0), ($1,$5,$3,0,$4)`,
    [entry.id, apAccount.id, `Payment - ${bill.bill_number}`, payment.amount, cashAccount.id]
  );

  await client.query('UPDATE ap_payments SET journal_entry_id = $1 WHERE id = $2', [entry.id, payment.id]);
}

router.get('/', async (req, res) => {
  try {
    const { status, vendor_id, start_date, end_date } = req.query;
    let query = `
      SELECT b.*, v.name AS vendor_name
      FROM bills b JOIN vendors v ON b.vendor_id = v.id
      WHERE 1=1
    `;
    const params = [];
    if (status) { params.push(status.toUpperCase()); query += ` AND b.status = $${params.length}`; }
    if (vendor_id) { params.push(vendor_id); query += ` AND b.vendor_id = $${params.length}`; }
    if (start_date) { params.push(start_date); query += ` AND b.date >= $${params.length}`; }
    if (end_date) { params.push(end_date); query += ` AND b.date <= $${params.length}`; }
    query += ' ORDER BY b.date DESC, b.id DESC';
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT b.*, v.name AS vendor_name, v.email AS vendor_email,
        v.address AS vendor_address, v.city AS vendor_city,
        v.state AS vendor_state, v.zip AS vendor_zip
       FROM bills b JOIN vendors v ON b.vendor_id = v.id WHERE b.id = $1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Bill not found' });
    const bill = rows[0];
    const { rows: lines } = await pool.query(
      `SELECT bl.*, a.name AS account_name, a.code AS account_code
       FROM bill_lines bl LEFT JOIN accounts a ON bl.account_id = a.id
       WHERE bl.bill_id = $1 ORDER BY bl.id`,
      [req.params.id]
    );
    const { rows: payments } = await pool.query(
      'SELECT * FROM ap_payments WHERE bill_id = $1 ORDER BY date DESC',
      [req.params.id]
    );
    res.json({ ...bill, lines, payments });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  const { vendor_id, date, due_date, tax_rate, notes, lines } = req.body;
  if (!vendor_id || !date || !due_date || !lines || !lines.length) {
    return res.status(400).json({ error: 'vendor_id, date, due_date, and lines are required' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const subtotal = lines.reduce((s, l) => s + (parseFloat(l.quantity || 1) * parseFloat(l.unit_price || 0)), 0);
    const taxRateVal = parseFloat(tax_rate || 0);
    const taxAmount = subtotal * taxRateVal;
    const total = subtotal + taxAmount;

    const { rows: [{ max }] } = await client.query("SELECT MAX(CAST(SUBSTRING(bill_number FROM 5) AS INT)) AS max FROM bills WHERE bill_number ~ '^BILL'");
    const nextNum = (max || 0) + 1;
    const billNumber = `BILL-${String(nextNum).padStart(6, '0')}`;

    const { rows: [bill] } = await client.query(
      `INSERT INTO bills (bill_number, vendor_id, date, due_date, tax_rate, tax_amount, subtotal, total, balance_due, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [billNumber, vendor_id, date, due_date, taxRateVal, taxAmount, subtotal, total, total, notes || null]
    );

    for (const line of lines) {
      const amount = parseFloat(line.quantity || 1) * parseFloat(line.unit_price || 0);
      await client.query(
        `INSERT INTO bill_lines (bill_id, description, quantity, unit_price, amount, account_id)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [bill.id, line.description, parseFloat(line.quantity || 1), parseFloat(line.unit_price || 0), amount, line.account_id || null]
      );
    }
    await client.query('COMMIT');
    res.status(201).json(bill);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

router.put('/:id', async (req, res) => {
  const { status, due_date, notes, lines, tax_rate } = req.body;
  const client = await pool.connect();
  try {
    const { rows: existing } = await client.query('SELECT * FROM bills WHERE id = $1', [req.params.id]);
    if (!existing.length) return res.status(404).json({ error: 'Not found' });
    const bill = existing[0];

    await client.query('BEGIN');
    let subtotal = bill.subtotal, taxAmount = bill.tax_amount, total = bill.total;
    if (lines) {
      subtotal = lines.reduce((s, l) => s + (parseFloat(l.quantity || 1) * parseFloat(l.unit_price || 0)), 0);
      const taxRateVal = parseFloat(tax_rate ?? bill.tax_rate);
      taxAmount = subtotal * taxRateVal;
      total = subtotal + taxAmount;
      await client.query('DELETE FROM bill_lines WHERE bill_id = $1', [req.params.id]);
      for (const line of lines) {
        const amount = parseFloat(line.quantity || 1) * parseFloat(line.unit_price || 0);
        await client.query(
          `INSERT INTO bill_lines (bill_id, description, quantity, unit_price, amount, account_id)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [bill.id, line.description, parseFloat(line.quantity || 1), parseFloat(line.unit_price || 0), amount, line.account_id || null]
        );
      }
    }

    const balanceDue = total - parseFloat(bill.amount_paid);
    const { rows: [updated] } = await client.query(
      `UPDATE bills SET
        status = COALESCE($1, status), due_date = COALESCE($2, due_date),
        notes = COALESCE($3, notes), subtotal = $4, tax_amount = $5,
        total = $6, balance_due = $7, tax_rate = COALESCE($8, tax_rate)
       WHERE id = $9 RETURNING *`,
      [status ? status.toUpperCase() : null, due_date, notes, subtotal, taxAmount, total, balanceDue, tax_rate, req.params.id]
    );

    // Auto-post journal entry when status changes to RECEIVED
    if (status === 'RECEIVED' && bill.status === 'DRAFT') {
      const { rows: lineRows } = await client.query('SELECT * FROM bill_lines WHERE bill_id = $1', [req.params.id]);
      await createBillJournalEntry(client, updated, lineRows, req.user.id);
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

router.post('/:id/payments', async (req, res) => {
  const { date, amount, payment_method, reference, notes } = req.body;
  if (!date || !amount) return res.status(400).json({ error: 'date and amount are required' });
  const client = await pool.connect();
  try {
    const { rows: [bill] } = await client.query('SELECT * FROM bills WHERE id = $1', [req.params.id]);
    if (!bill) return res.status(404).json({ error: 'Bill not found' });
    if (bill.status === 'VOID') return res.status(400).json({ error: 'Cannot pay a voided bill' });
    if (parseFloat(amount) > parseFloat(bill.balance_due) + 0.01) {
      return res.status(400).json({ error: 'Payment exceeds balance due' });
    }

    await client.query('BEGIN');
    const { rows: [payment] } = await client.query(
      `INSERT INTO ap_payments (bill_id, vendor_id, date, amount, payment_method, reference, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [bill.id, bill.vendor_id, date, parseFloat(amount), payment_method || null, reference || null, notes || null]
    );

    const newAmountPaid = parseFloat(bill.amount_paid) + parseFloat(amount);
    const newBalanceDue = parseFloat(bill.total) - newAmountPaid;
    const newStatus = newBalanceDue <= 0.01 ? 'PAID' : 'PARTIAL';

    await client.query(
      'UPDATE bills SET amount_paid = $1, balance_due = $2, status = $3 WHERE id = $4',
      [newAmountPaid, Math.max(0, newBalanceDue), newStatus, bill.id]
    );

    bill.amount_paid = newAmountPaid;
    await createAPPaymentJournalEntry(client, payment, bill, req.user.id);

    await client.query('COMMIT');
    res.status(201).json(payment);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// POST /api/bills/import — Excel/CSV import
// Expected columns: vendor_name, date, due_date, description, quantity, unit_price,
//   tax_rate (optional), notes (optional), account_code (optional), bill_number (optional)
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
        bill_number: r['bill_number'] || r['bill_#'] || r['bill_no'] || '',
        vendor_name: r['vendor_name'] || r['vendor'] || r['supplier'] || '',
        vendor_email: r['vendor_email'] || r['email'] || '',
        date: r['date'] || r['bill_date'] || '',
        due_date: r['due_date'] || r['due'] || '',
        description: r['description'] || r['item'] || r['desc'] || '',
        quantity: parseFloat(r['quantity'] || r['qty'] || 1) || 1,
        unit_price: parseFloat(r['unit_price'] || r['price'] || r['rate'] || r['amount'] || 0) || 0,
        tax_rate: parseFloat(r['tax_rate'] || r['tax'] || 0) || 0,
        notes: r['notes'] || r['memo'] || '',
        account_code: r['account_code'] || r['account'] || r['expense_account'] || '',
      };
    });

    const billMap = new Map();
    for (const row of normalized) {
      const key = row.bill_number || `${row.vendor_name}|${row.date}|${row.due_date}`;
      if (!billMap.has(key)) billMap.set(key, { ...row, lines: [] });
      billMap.get(key).lines.push(row);
    }

    const results = { imported: 0, skipped: 0, errors: [] };

    await client.query('BEGIN');
    for (const [, bill] of billMap) {
      if (!bill.vendor_name) {
        results.errors.push({ message: `Bill skipped: missing vendor_name` });
        results.skipped++; continue;
      }
      if (!bill.date || !bill.due_date) {
        results.errors.push({ message: `Bill for "${bill.vendor_name}" skipped: missing date or due_date` });
        results.skipped++; continue;
      }

      // Find or create vendor
      let vendorId;
      const { rows: existing } = await client.query('SELECT id FROM vendors WHERE name = $1', [bill.vendor_name]);
      if (existing.length) {
        vendorId = existing[0].id;
      } else {
        const { rows: [newVend] } = await client.query(
          `INSERT INTO vendors (name, email) VALUES ($1, $2) RETURNING id`,
          [bill.vendor_name, bill.vendor_email || null]
        );
        vendorId = newVend.id;
      }

      const subtotal = bill.lines.reduce((s, l) => s + (l.quantity * l.unit_price), 0);
      const taxRateVal = bill.tax_rate / (bill.tax_rate > 1 ? 100 : 1);
      const taxAmount = subtotal * taxRateVal;
      const total = subtotal + taxAmount;

      let billNumber = bill.bill_number;
      if (!billNumber) {
        const { rows: [{ max }] } = await client.query("SELECT MAX(CAST(SUBSTRING(bill_number FROM 5) AS INT)) AS max FROM bills WHERE bill_number ~ '^BILL'");
        billNumber = `BILL-${String((max || 0) + 1).padStart(6, '0')}`;
      }

      try {
        const { rows: [billRec] } = await client.query(
          `INSERT INTO bills (bill_number, vendor_id, date, due_date, tax_rate, tax_amount, subtotal, total, balance_due, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
          [billNumber, vendorId, bill.date, bill.due_date, taxRateVal, taxAmount, subtotal, total, total, bill.notes || null]
        );
        for (const line of bill.lines) {
          let accountId = null;
          if (line.account_code) {
            const { rows: accts } = await client.query('SELECT id FROM accounts WHERE code = $1', [line.account_code]);
            if (accts.length) accountId = accts[0].id;
          }
          await client.query(
            `INSERT INTO bill_lines (bill_id, description, quantity, unit_price, amount, account_id)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [billRec.id, line.description, line.quantity, line.unit_price, line.quantity * line.unit_price, accountId]
          );
        }
        results.imported++;
      } catch (err) {
        results.errors.push({ message: `Bill "${billNumber}": ${err.message}` });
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
