const router = require('express').Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');

router.use(auth);

router.get('/', async (req, res) => {
  try {
    const { active } = req.query;
    let query = `
      SELECT c.*,
        COUNT(i.id) AS invoice_count,
        COALESCE(SUM(i.balance_due) FILTER (WHERE i.status NOT IN ('PAID','VOID')), 0) AS outstanding_balance
      FROM customers c
      LEFT JOIN invoices i ON c.id = i.customer_id
      WHERE 1=1
    `;
    const params = [];
    if (active !== undefined) { params.push(active === 'true'); query += ` AND c.is_active = $${params.length}`; }
    query += ' GROUP BY c.id ORDER BY c.name';
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM customers WHERE id = $1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Customer not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  const { name, email, phone, address, city, state, zip, country, payment_terms, credit_limit } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  try {
    const { rows } = await pool.query(
      `INSERT INTO customers (name, email, phone, address, city, state, zip, country, payment_terms, credit_limit)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [name, email||null, phone||null, address||null, city||null, state||null, zip||null, country||'US', payment_terms||30, credit_limit||null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  const { name, email, phone, address, city, state, zip, country, payment_terms, credit_limit, is_active } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE customers SET
        name = COALESCE($1, name), email = COALESCE($2, email), phone = COALESCE($3, phone),
        address = COALESCE($4, address), city = COALESCE($5, city), state = COALESCE($6, state),
        zip = COALESCE($7, zip), country = COALESCE($8, country),
        payment_terms = COALESCE($9, payment_terms), credit_limit = COALESCE($10, credit_limit),
        is_active = COALESCE($11, is_active)
       WHERE id = $12 RETURNING *`,
      [name, email, phone, address, city, state, zip, country, payment_terms, credit_limit, is_active, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Customer not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query('DELETE FROM customers WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Customer not found' });
    res.json({ message: 'Deleted' });
  } catch (err) {
    if (err.code === '23503') return res.status(409).json({ error: 'Customer has invoices. Deactivate instead.' });
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
