const router = require('express').Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');

router.use(auth);

router.get('/', async (req, res) => {
  try {
    const { active } = req.query;
    let query = `
      SELECT v.*,
        COUNT(b.id) AS bill_count,
        COALESCE(SUM(b.balance_due) FILTER (WHERE b.status NOT IN ('PAID','VOID')), 0) AS outstanding_balance
      FROM vendors v
      LEFT JOIN bills b ON v.id = b.vendor_id
      WHERE 1=1
    `;
    const params = [];
    if (active !== undefined) { params.push(active === 'true'); query += ` AND v.is_active = $${params.length}`; }
    query += ' GROUP BY v.id ORDER BY v.name';
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM vendors WHERE id = $1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Vendor not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  const { name, email, phone, address, city, state, zip, country, payment_terms } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  try {
    const { rows } = await pool.query(
      `INSERT INTO vendors (name, email, phone, address, city, state, zip, country, payment_terms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [name, email||null, phone||null, address||null, city||null, state||null, zip||null, country||'US', payment_terms||30]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  const { name, email, phone, address, city, state, zip, country, payment_terms, is_active } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE vendors SET
        name = COALESCE($1, name), email = COALESCE($2, email), phone = COALESCE($3, phone),
        address = COALESCE($4, address), city = COALESCE($5, city), state = COALESCE($6, state),
        zip = COALESCE($7, zip), country = COALESCE($8, country),
        payment_terms = COALESCE($9, payment_terms), is_active = COALESCE($10, is_active)
       WHERE id = $11 RETURNING *`,
      [name, email, phone, address, city, state, zip, country, payment_terms, is_active, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Vendor not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query('DELETE FROM vendors WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Vendor not found' });
    res.json({ message: 'Deleted' });
  } catch (err) {
    if (err.code === '23503') return res.status(409).json({ error: 'Vendor has bills. Deactivate instead.' });
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
