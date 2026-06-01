import React, { useEffect, useState } from 'react';
import api from '../api/client';
import Table from '../components/Table';
import Modal from '../components/Modal';
import ImportModal from '../components/ImportModal';
import StatusBadge from '../components/StatusBadge';

const IMPORT_COLUMNS = [
  { key: 'code', label: 'Account code', required: true },
  { key: 'name', label: 'Account name', required: true },
  { key: 'type', label: 'Account type', required: true, notes: 'Must be: ASSET, LIABILITY, EQUITY, REVENUE, or EXPENSE' },
  { key: 'subtype', label: 'Subtype', notes: 'e.g. Current Asset, Operating Expense' },
  { key: 'description', label: 'Description' },
];

const TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'];

const emptyForm = { code: '', name: '', type: 'ASSET', subtype: '', description: '', parent_id: '' };

export default function ChartOfAccounts() {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState('');
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [importModal, setImportModal] = useState(false);

  const load = () => {
    setLoading(true);
    const params = filterType ? `?type=${filterType}` : '';
    api.get(`/accounts${params}`)
      .then(({ data }) => setAccounts(data))
      .finally(() => setLoading(false));
  };

  useEffect(load, [filterType]);

  const openNew = () => { setEditing(null); setForm(emptyForm); setError(''); setModal(true); };
  const openEdit = (row) => { setEditing(row); setForm({ ...row, parent_id: row.parent_id || '' }); setError(''); setModal(true); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) {
        await api.put(`/accounts/${editing.id}`, form);
      } else {
        await api.post('/accounts', form);
      }
      setModal(false);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async (row) => {
    if (!confirm(`${row.is_active ? 'Deactivate' : 'Activate'} account "${row.name}"?`)) return;
    await api.put(`/accounts/${row.id}`, { is_active: !row.is_active });
    load();
  };

  const grouped = TYPES.map((type) => ({
    type,
    rows: accounts.filter((a) => a.type === type),
  })).filter((g) => g.rows.length > 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="page-title">Chart of Accounts</h1>
        <div className="flex gap-2">
          <button onClick={() => setImportModal(true)} className="btn-secondary">↑ Import Excel</button>
          <button onClick={openNew} className="btn-primary">+ New Account</button>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        <button onClick={() => setFilterType('')} className={`btn btn-sm ${!filterType ? 'btn-primary' : 'btn-secondary'}`}>All</button>
        {TYPES.map((t) => (
          <button key={t} onClick={() => setFilterType(t)} className={`btn btn-sm ${filterType === t ? 'btn-primary' : 'btn-secondary'}`}>{t}</button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-10 text-gray-400">Loading…</div>
      ) : (
        <div className="space-y-6">
          {grouped.map(({ type, rows }) => (
            <div key={type} className="card overflow-hidden">
              <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
                <h2 className="text-sm font-semibold text-gray-700">{type}</h2>
              </div>
              <table className="w-full">
                <thead className="border-b border-gray-100">
                  <tr>
                    <th className="table-header">Code</th>
                    <th className="table-header">Name</th>
                    <th className="table-header">Subtype</th>
                    <th className="table-header">Status</th>
                    <th className="table-header w-24"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-gray-50">
                      <td className="table-cell font-mono text-xs">{row.code}</td>
                      <td className="table-cell font-medium">{row.name}</td>
                      <td className="table-cell text-gray-500">{row.subtype || '—'}</td>
                      <td className="table-cell">
                        <StatusBadge status={row.is_active ? 'ACTIVE' : 'INACTIVE'} />
                      </td>
                      <td className="table-cell">
                        <div className="flex gap-2">
                          <button onClick={() => openEdit(row)} className="text-xs text-primary-600 hover:underline">Edit</button>
                          <button onClick={() => handleDeactivate(row)} className="text-xs text-gray-400 hover:underline">
                            {row.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? 'Edit Account' : 'New Account'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Code *</label>
              <input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
            </div>
            <div>
              <label className="label">Type *</label>
              <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Name *</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div>
            <label className="label">Subtype</label>
            <input className="input" value={form.subtype} onChange={(e) => setForm({ ...form, subtype: e.target.value })} placeholder="e.g. Current Asset" />
          </div>
          <div>
            <label className="label">Description</label>
            <textarea className="input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      </Modal>

      <ImportModal
        open={importModal}
        onClose={() => setImportModal(false)}
        onSuccess={load}
        endpoint="/accounts/import"
        title="Import Chart of Accounts"
        columns={IMPORT_COLUMNS}
      />
    </div>
  );
}
