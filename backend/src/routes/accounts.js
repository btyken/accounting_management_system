const router = require('express').Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');
const upload = require('../middleware/upload');
const XLSX = require('xlsx');

const VALID_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'];

router.use(auth);

// GET /api/accounts
router.get('/', async (req, res) => {
  try {
    const { type, active } = req.query;
    let query = `
      SELECT a.*, p.name AS parent_name
      FROM accounts a
      LEFT JOIN accounts p ON a.parent_id = p.id
      WHERE 1=1
    `;
    const params = [];
    if (type) { params.push(type.toUpperCase()); query += ` AND a.type = $${params.length}`; }
    if (active !== undefined) { params.push(active === 'true'); query += ` AND a.is_active = $${params.length}`; }
    query += ' ORDER BY a.code';
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/accounts/:id
router.get('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM accounts WHERE id = $1',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Account not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/accounts
router.post('/', async (req, res) => {
  const { code, name, type, subtype, description, parent_id } = req.body;
  if (!code || !name || !type) {
    return res.status(400).json({ error: 'code, name, and type are required' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO accounts (code, name, type, subtype, description, parent_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [code, name, type.toUpperCase(), subtype || null, description || null, parent_id || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Account code already exists' });
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/accounts/:id
router.put('/:id', async (req, res) => {
  const { code, name, type, subtype, description, parent_id, is_active } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE accounts SET
        code = COALESCE($1, code),
        name = COALESCE($2, name),
        type = COALESCE($3, type),
        subtype = COALESCE($4, subtype),
        description = COALESCE($5, description),
        parent_id = $6,
        is_active = COALESCE($7, is_active)
       WHERE id = $8 RETURNING *`,
      [code, name, type ? type.toUpperCase() : null, subtype, description, parent_id ?? null, is_active, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Account not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/accounts/:id
router.delete('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'DELETE FROM accounts WHERE id = $1 RETURNING id',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Account not found' });
    res.json({ message: 'Account deleted' });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(409).json({ error: 'Account is in use and cannot be deleted. Deactivate it instead.' });
    }
    res.status(500).json({ error: err.message });
  }
});

// POST /api/accounts/import  — Excel/CSV import
// Expected columns: code, name, type, subtype (optional), description (optional)
router.post('/import', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  try {
    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

    if (!rows.length) return res.status(400).json({ error: 'File is empty or has no data rows' });

    const results = { imported: 0, skipped: 0, errors: [] };

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      // Normalize keys to lowercase
      const r = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase().trim(), String(v).trim()]));
      const code = r['code'] || r['account code'] || r['acct code'] || '';
      const name = r['name'] || r['account name'] || r['acct name'] || '';
      const type = (r['type'] || r['account type'] || '').toUpperCase();
      const subtype = r['subtype'] || r['sub type'] || r['sub-type'] || '';
      const description = r['description'] || r['desc'] || '';

      if (!code || !name) {
        results.errors.push({ row: i + 2, message: 'Missing required fields: code, name' });
        results.skipped++;
        continue;
      }
      if (!VALID_TYPES.includes(type)) {
        results.errors.push({ row: i + 2, message: `Invalid type "${type}". Must be one of: ${VALID_TYPES.join(', ')}` });
        results.skipped++;
        continue;
      }
      try {
        await pool.query(
          `INSERT INTO accounts (code, name, type, subtype, description)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (code) DO UPDATE SET
             name = EXCLUDED.name,
             type = EXCLUDED.type,
             subtype = EXCLUDED.subtype,
             description = EXCLUDED.description`,
          [code, name, type, subtype || null, description || null]
        );
        results.imported++;
      } catch (err) {
        results.errors.push({ row: i + 2, message: err.message });
        results.skipped++;
      }
    }
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: `Failed to parse file: ${err.message}` });
  }
});

module.exports = router;
