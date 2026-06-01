import React, { useEffect, useState } from 'react';
import api from '../api/client';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';

const emptyForm = { name: '', email: '', phone: '', address: '', city: '', state: '', zip: '', country: 'US', payment_terms: 30 };

function fmt(n) {
  return parseFloat(n || 0).toLocaleString('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 0 });
}

export default function Vendors() {
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const load = () => {
    setLoading(true);
    api.get('/vendors').then(({ data }) => setVendors(data)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const openNew = () => { setEditing(null); setForm(emptyForm); setError(''); setModal(true); };
  const openEdit = (row) => { setEditing(row); setForm({ ...row }); setError(''); setModal(true); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) await api.put(`/vendors/${editing.id}`, form);
      else await api.post('/vendors', form);
      setModal(false);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (row) => {
    await api.put(`/vendors/${row.id}`, { is_active: !row.is_active });
    load();
  };

  const filtered = vendors.filter((v) =>
    v.name.toLowerCase().includes(search.toLowerCase()) ||
    (v.email || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="page-title">Vendors</h1>
        <button onClick={openNew} className="btn-primary">+ New Vendor</button>
      </div>

      <div className="flex gap-3">
        <input className="input max-w-xs" placeholder="Search vendors…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="card overflow-hidden">
        {loading ? <div className="p-8 text-center text-gray-400">Loading…</div> : (
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="table-header">Name</th>
                <th className="table-header">Email</th>
                <th className="table-header">Phone</th>
                <th className="table-header">Payment Terms</th>
                <th className="table-header text-right">Outstanding</th>
                <th className="table-header">Status</th>
                <th className="table-header w-24"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-gray-400">No vendors found.</td></tr>
              ) : filtered.map((v) => (
                <tr key={v.id} className="hover:bg-gray-50">
                  <td className="table-cell font-medium">{v.name}</td>
                  <td className="table-cell text-gray-600">{v.email || '—'}</td>
                  <td className="table-cell text-gray-600">{v.phone || '—'}</td>
                  <td className="table-cell">Net {v.payment_terms}</td>
                  <td className="table-cell text-right font-medium">
                    {parseFloat(v.outstanding_balance) > 0 ? (
                      <span className="text-red-600">{fmt(v.outstanding_balance)}</span>
                    ) : fmt(0)}
                  </td>
                  <td className="table-cell"><StatusBadge status={v.is_active ? 'ACTIVE' : 'INACTIVE'} /></td>
                  <td className="table-cell">
                    <div className="flex gap-2">
                      <button onClick={() => openEdit(v)} className="text-xs text-primary-600 hover:underline">Edit</button>
                      <button onClick={() => handleToggle(v)} className="text-xs text-gray-400 hover:underline">
                        {v.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? 'Edit Vendor' : 'New Vendor'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Name *</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Email</label>
              <input type="email" className="input" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label className="label">Phone</label>
              <input className="input" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">Address</label>
            <input className="input" value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="label">City</label>
              <input className="input" value={form.city || ''} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </div>
            <div>
              <label className="label">State</label>
              <input className="input" value={form.state || ''} onChange={(e) => setForm({ ...form, state: e.target.value })} />
            </div>
            <div>
              <label className="label">ZIP</label>
              <input className="input" value={form.zip || ''} onChange={(e) => setForm({ ...form, zip: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">Payment Terms (days)</label>
            <input type="number" className="input max-w-xs" value={form.payment_terms} onChange={(e) => setForm({ ...form, payment_terms: parseInt(e.target.value) })} />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
