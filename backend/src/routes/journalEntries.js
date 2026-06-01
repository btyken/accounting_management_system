const router = require('express').Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');
const upload = require('../middleware/upload');
const XLSX = require('xlsx');
const bcrypt = require('bcryptjs');

router.use(auth);

// POST /api/journal-entries/purge — wipe all entries after admin password check
router.post('/purge', async (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ error: 'Password required' });
  try {
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    if (!rows.length) return res.status(401).json({ error: 'User not found' });
    const valid = await bcrypt.compare(password, rows[0].password_hash);
    if (!valid) return res.status(401).json({ error: 'Incorrect password' });
    const { rowCount } = await pool.query('DELETE FROM journal_entries');
    res.json({ message: `Deleted ${rowCount} journal entries` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/journal-entries
router.get('/', async (req, res) => {
  try {
    const { status, start_date, end_date } = req.query;
    let query = `
      SELECT je.*, u.username AS created_by_name,
        json_agg(json_build_object(
          'id', jel.id,
          'account_id', jel.account_id,
          'account_code', a.code,
          'account_name', a.name,
          'description', jel.description,
          'debit', jel.debit,
          'credit', jel.credit
        ) ORDER BY jel.id) AS lines
      FROM journal_entries je
      LEFT JOIN users u ON je.created_by = u.id
      LEFT JOIN journal_entry_lines jel ON je.id = jel.journal_entry_id
      LEFT JOIN accounts a ON jel.account_id = a.id
      WHERE 1=1
    `;
    const params = [];
    if (status) { params.push(status.toUpperCase()); query += ` AND je.status = $${params.length}`; }
    if (start_date) { params.push(start_date); query += ` AND je.date >= $${params.length}`; }
    if (end_date) { params.push(end_date); query += ` AND je.date <= $${params.length}`; }
    query += ' GROUP BY je.id, u.username ORDER BY je.date DESC, je.id DESC';
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/journal-entries/:id
router.get('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT je.*, u.username AS created_by_name,
        json_agg(json_build_object(
          'id', jel.id,
          'account_id', jel.account_id,
          'account_code', a.code,
          'account_name', a.name,
          'description', jel.description,
          'debit', jel.debit,
          'credit', jel.credit
        ) ORDER BY jel.id) AS lines
      FROM journal_entries je
      LEFT JOIN users u ON je.created_by = u.id
      LEFT JOIN journal_entry_lines jel ON je.id = jel.journal_entry_id
      LEFT JOIN accounts a ON jel.account_id = a.id
      WHERE je.id = $1
      GROUP BY je.id, u.username
    `, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Journal entry not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/journal-entries
router.post('/', async (req, res) => {
  const { date, description, reference, lines } = req.body;
  if (!date || !lines || lines.length < 2) {
    return res.status(400).json({ error: 'date and at least 2 lines are required' });
  }
  const totalDebit = lines.reduce((s, l) => s + parseFloat(l.debit || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + parseFloat(l.credit || 0), 0);
  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    return res.status(400).json({ error: 'Debits must equal credits' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [{ nextval }] } = await client.query(
      "SELECT nextval('journal_entries_id_seq') AS nextval"
    );
    const entryNumber = `JE-${String(nextval).padStart(6, '0')}`;
    const { rows: [entry] } = await client.query(
      `INSERT INTO journal_entries (entry_number, date, description, reference, status, created_by)
       VALUES ($1, $2, $3, $4, 'DRAFT', $5) RETURNING *`,
      [entryNumber, date, description || null, reference || null, req.user.id]
    );
    for (const line of lines) {
      await client.query(
        `INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit)
         VALUES ($1, $2, $3, $4, $5)`,
        [entry.id, line.account_id, line.description || null, parseFloat(line.debit || 0), parseFloat(line.credit || 0)]
      );
    }
    await client.query('COMMIT');
    res.status(201).json(entry);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// POST /api/journal-entries/:id/post
router.post('/:id/post', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `UPDATE journal_entries SET status = 'POSTED' WHERE id = $1 AND status = 'DRAFT' RETURNING *`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Entry not found or already posted' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/journal-entries/:id
router.put('/:id', async (req, res) => {
  const { date, description, reference, lines } = req.body;
  const client = await pool.connect();
  try {
    const { rows: existing } = await client.query('SELECT status FROM journal_entries WHERE id = $1', [req.params.id]);
    if (!existing.length) return res.status(404).json({ error: 'Not found' });
    if (existing[0].status === 'POSTED') return res.status(400).json({ error: 'Cannot edit a posted entry' });
    await client.query('BEGIN');
    const { rows: [entry] } = await client.query(
      `UPDATE journal_entries SET date = COALESCE($1, date), description = $2, reference = $3
       WHERE id = $4 RETURNING *`,
      [date, description || null, reference || null, req.params.id]
    );
    if (lines) {
      const totalDebit = lines.reduce((s, l) => s + parseFloat(l.debit || 0), 0);
      const totalCredit = lines.reduce((s, l) => s + parseFloat(l.credit || 0), 0);
      if (Math.abs(totalDebit - totalCredit) > 0.01) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Debits must equal credits' });
      }
      await client.query('DELETE FROM journal_entry_lines WHERE journal_entry_id = $1', [req.params.id]);
      for (const line of lines) {
        await client.query(
          `INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit)
           VALUES ($1, $2, $3, $4, $5)`,
          [entry.id, line.account_id, line.description || null, parseFloat(line.debit || 0), parseFloat(line.credit || 0)]
        );
      }
    }
    await client.query('COMMIT');
    res.json(entry);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// DELETE /api/journal-entries/:id
router.delete('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT status FROM journal_entries WHERE id = $1', [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    if (rows[0].status === 'POSTED') return res.status(400).json({ error: 'Cannot delete a posted entry' });
    await pool.query('DELETE FROM journal_entries WHERE id = $1', [req.params.id]);
    res.json({ message: 'Deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/journal-entries/import — Excel/CSV import
// Expected columns (one row per line): date, description, reference, account_code, debit, credit
// Rows with the same date+description+reference are grouped into one journal entry.
router.post('/import', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const client = await pool.connect();
  try {
    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
    if (!rows.length) return res.status(400).json({ error: 'File is empty' });

    // Normalize rows
    const normalized = rows.map((row, i) => {
      const r = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase().trim().replace(/\s+/g, '_'), String(v).trim()]));
      return {
        rowNum: i + 2,
        date: r['date'] || r['entry_date'] || '',
        description: r['description'] || r['desc'] || r['memo'] || '',
        reference: r['reference'] || r['ref'] || r['reference_#'] || '',
        account_code: r['account_code'] || r['account'] || r['acct_code'] || r['code'] || '',
        debit: parseFloat(r['debit'] || r['dr'] || 0) || 0,
        credit: parseFloat(r['credit'] || r['cr'] || 0) || 0,
      };
    });

    // Group into entries by date+description+reference
    const entryMap = new Map();
    for (const row of normalized) {
      const key = `${row.date}|${row.description}|${row.reference}`;
      if (!entryMap.has(key)) entryMap.set(key, { date: row.date, description: row.description, reference: row.reference, lines: [] });
      entryMap.get(key).lines.push(row);
    }

    const results = { imported: 0, skipped: 0, errors: [] };

    await client.query('BEGIN');
    for (const [, entry] of entryMap) {
      if (!entry.date) {
        results.errors.push({ message: `Entry "${entry.description}" skipped: missing date` });
        results.skipped += entry.lines.length;
        continue;
      }
      // Validate double-entry balance
      const totalDebit = entry.lines.reduce((s, l) => s + l.debit, 0);
      const totalCredit = entry.lines.reduce((s, l) => s + l.credit, 0);
      if (Math.abs(totalDebit - totalCredit) > 0.01) {
        results.errors.push({ message: `Entry "${entry.description}" (${entry.date}) skipped: debits (${totalDebit.toFixed(2)}) ≠ credits (${totalCredit.toFixed(2)})` });
        results.skipped += entry.lines.length;
        continue;
      }

      // Resolve account codes
      const lineData = [];
      let lineError = false;
      for (const line of entry.lines) {
        const { rows: accts } = await client.query('SELECT id FROM accounts WHERE code = $1', [line.account_code]);
        if (!accts.length) {
          results.errors.push({ message: `Entry "${entry.description}": account code "${line.account_code}" not found` });
          lineError = true; break;
        }
        lineData.push({ account_id: accts[0].id, debit: line.debit, credit: line.credit });
      }
      if (lineError) { results.skipped++; continue; }

      // Generate entry number
      const { rows: [{ nextval }] } = await client.query("SELECT nextval('journal_entries_id_seq') AS nextval");
      const entryNumber = `JE-${String(nextval).padStart(6, '0')}`;

      const { rows: [je] } = await client.query(
        `INSERT INTO journal_entries (entry_number, date, description, reference, status, created_by)
         VALUES ($1, $2, $3, $4, 'POSTED', $5) RETURNING id`,
        [entryNumber, entry.date, entry.description, entry.reference || null, req.user.id]
      );
      for (const line of lineData) {
        await client.query(
          `INSERT INTO journal_entry_lines (journal_entry_id, account_id, debit, credit) VALUES ($1,$2,$3,$4)`,
          [je.id, line.account_id, line.debit, line.credit]
        );
      }
      results.imported++;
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
