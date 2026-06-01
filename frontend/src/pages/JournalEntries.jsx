import React, { useEffect, useState } from 'react';
import api from '../api/client';
import Modal from '../components/Modal';
import ImportModal from '../components/ImportModal';
import StatusBadge from '../components/StatusBadge';
import { format } from 'date-fns';

const IMPORT_COLUMNS = [
  { key: 'date', label: 'Entry date', required: true, notes: 'e.g. 2024-01-15' },
  { key: 'description', label: 'Description / memo', required: true },
  { key: 'reference', label: 'Reference number' },
  { key: 'account_code', label: 'Account code', required: true, notes: 'Must match an existing account code' },
  { key: 'debit', label: 'Debit amount', notes: 'Leave 0 if this line is a credit' },
  { key: 'credit', label: 'Credit amount', notes: 'Leave 0 if this line is a debit' },
];

function fmt(n) {
  return parseFloat(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const emptyLine = { account_id: '', description: '', debit: '', credit: '' };

export default function JournalEntries() {
  const [entries, setEntries] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [viewModal, setViewModal] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [form, setForm] = useState({ date: '', description: '', reference: '', lines: [emptyLine, emptyLine] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [importModal, setImportModal] = useState(false);

  // Delete-all state
  const [deleteModal, setDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteSuccess, setDeleteSuccess] = useState('');

  const load = () => {
    setLoading(true);
    const params = filterStatus ? `?status=${filterStatus}` : '';
    api.get(`/journal-entries${params}`)
      .then(({ data }) => setEntries(data))
      .finally(() => setLoading(false));
  };

  useEffect(load, [filterStatus]);
  useEffect(() => { api.get('/accounts').then(({ data }) => setAccounts(data)); }, []);

  const openNew = () => {
    setForm({ date: new Date().toISOString().slice(0, 10), description: '', reference: '', lines: [emptyLine, emptyLine] });
    setError('');
    setModal(true);
  };

  const updateLine = (i, field, val) => {
    const lines = [...form.lines];
    lines[i] = { ...lines[i], [field]: val };
    setForm({ ...form, lines });
  };

  const addLine = () => setForm({ ...form, lines: [...form.lines, emptyLine] });
  const removeLine = (i) => setForm({ ...form, lines: form.lines.filter((_, idx) => idx !== i) });

  const totalDebit = form.lines.reduce((s, l) => s + parseFloat(l.debit || 0), 0);
  const totalCredit = form.lines.reduce((s, l) => s + parseFloat(l.credit || 0), 0);
  const balanced = Math.abs(totalDebit - totalCredit) < 0.01;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!balanced) return setError('Debits must equal credits');
    setSaving(true);
    setError('');
    try {
      await api.post('/journal-entries', { ...form, lines: form.lines.filter(l => l.account_id) });
      setModal(false);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handlePost = async (id) => {
    if (!confirm('Post this journal entry? This cannot be undone.')) return;
    try {
      await api.post(`/journal-entries/${id}/post`);
      load();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to post');
    }
  };

  const handleView = async (entry) => {
    const { data } = await api.get(`/journal-entries/${entry.id}`);
    setViewing(data);
    setViewModal(true);
  };

  const openDeleteModal = () => {
    setDeletePassword('');
    setDeleteError('');
    setDeleteSuccess('');
    setDeleteModal(true);
  };

  const handleDeleteAll = async (e) => {
    e.preventDefault();
    setDeleting(true);
    setDeleteError('');
    try {
      const { data } = await api.post('/journal-entries/purge', { password: deletePassword });
      setDeleteSuccess(data.message);
      setDeletePassword('');
      load();
    } catch (err) {
      setDeleteError(err.response?.data?.error || `Deletion failed (${err.response?.status || 'no response'})`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="page-title">Journal Entries</h1>
        <div className="flex gap-2">
          <button onClick={openDeleteModal} className="btn btn-sm bg-red-50 text-red-600 border border-red-200 hover:bg-red-100">
            🗑 Delete All
          </button>
          <button onClick={() => setImportModal(true)} className="btn-secondary">↑ Import Excel</button>
          <button onClick={openNew} className="btn-primary">+ New Entry</button>
        </div>
      </div>

      <div className="flex gap-2">
        {['', 'DRAFT', 'POSTED'].map((s) => (
          <button key={s} onClick={() => setFilterStatus(s)} className={`btn btn-sm ${filterStatus === s ? 'btn-primary' : 'btn-secondary'}`}>
            {s || 'All'}
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        {loading ? <div className="p-8 text-center text-gray-400">Loading…</div> : (
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="table-header">Entry #</th>
                <th className="table-header">Date</th>
                <th className="table-header">Description</th>
                <th className="table-header">Reference</th>
                <th className="table-header">Status</th>
                <th className="table-header w-32"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {entries.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">No journal entries found.</td></tr>
              ) : entries.map((e) => (
                <tr key={e.id} className="hover:bg-gray-50">
                  <td className="table-cell font-mono text-xs">{e.entry_number}</td>
                  <td className="table-cell">{format(new Date(e.date), 'MM/dd/yyyy')}</td>
                  <td className="table-cell">{e.description || '—'}</td>
                  <td className="table-cell text-gray-500">{e.reference || '—'}</td>
                  <td className="table-cell"><StatusBadge status={e.status} /></td>
                  <td className="table-cell">
                    <div className="flex gap-2">
                      <button onClick={() => handleView(e)} className="text-xs text-primary-600 hover:underline">View</button>
                      {e.status === 'DRAFT' && (
                        <button onClick={() => handlePost(e.id)} className="text-xs text-green-600 hover:underline">Post</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* New Entry Modal */}
      <Modal open={modal} onClose={() => setModal(false)} title="New Journal Entry" size="xl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="label">Date *</label>
              <input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
            </div>
            <div>
              <label className="label">Description</label>
              <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div>
              <label className="label">Reference</label>
              <input className="input" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="label mb-0">Lines</label>
              <button type="button" onClick={addLine} className="btn btn-sm btn-secondary">+ Add Line</button>
            </div>
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <table className="w-full">
                <thead className="bg-gray-50 text-xs text-gray-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Account</th>
                    <th className="px-3 py-2 text-left font-medium">Description</th>
                    <th className="px-3 py-2 text-right font-medium w-28">Debit</th>
                    <th className="px-3 py-2 text-right font-medium w-28">Credit</th>
                    <th className="w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {form.lines.map((line, i) => (
                    <tr key={i}>
                      <td className="px-2 py-1.5">
                        <select className="input" value={line.account_id} onChange={(e) => updateLine(i, 'account_id', e.target.value)}>
                          <option value="">Select account…</option>
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1.5">
                        <input className="input" value={line.description} onChange={(e) => updateLine(i, 'description', e.target.value)} />
                      </td>
                      <td className="px-2 py-1.5">
                        <input type="number" step="0.01" min="0" className="input text-right" value={line.debit}
                          onChange={(e) => { updateLine(i, 'debit', e.target.value); if (e.target.value) updateLine(i, 'credit', ''); }} />
                      </td>
                      <td className="px-2 py-1.5">
                        <input type="number" step="0.01" min="0" className="input text-right" value={line.credit}
                          onChange={(e) => { updateLine(i, 'credit', e.target.value); if (e.target.value) updateLine(i, 'debit', ''); }} />
                      </td>
                      <td className="px-2">
                        {form.lines.length > 2 && (
                          <button type="button" onClick={() => removeLine(i)} className="text-red-400 hover:text-red-600 text-lg leading-none">&times;</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-gray-50 border-t border-gray-200">
                  <tr>
                    <td colSpan={2} className="px-3 py-2 text-sm font-semibold text-right">Totals</td>
                    <td className="px-3 py-2 text-sm font-semibold text-right">{fmt(totalDebit)}</td>
                    <td className="px-3 py-2 text-sm font-semibold text-right">{fmt(totalCredit)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
            {!balanced && totalDebit > 0 && (
              <p className="text-xs text-red-600 mt-1">Difference: {fmt(Math.abs(totalDebit - totalCredit))}</p>
            )}
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary" disabled={saving || !balanced}>
              {saving ? 'Saving…' : 'Save Draft'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Entry Modal */}
      {viewing && (
        <Modal open={viewModal} onClose={() => setViewModal(false)} title={`Journal Entry — ${viewing.entry_number}`} size="lg">
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div><span className="text-gray-500">Date:</span> <strong>{format(new Date(viewing.date), 'MM/dd/yyyy')}</strong></div>
              <div><span className="text-gray-500">Status:</span> <StatusBadge status={viewing.status} /></div>
              <div><span className="text-gray-500">Reference:</span> {viewing.reference || '—'}</div>
              {viewing.description && <div className="col-span-3"><span className="text-gray-500">Description:</span> {viewing.description}</div>}
            </div>
            <table className="w-full border border-gray-200 rounded-lg overflow-hidden text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="table-header">Account</th>
                  <th className="table-header">Description</th>
                  <th className="table-header text-right">Debit</th>
                  <th className="table-header text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(viewing.lines || []).filter(l => l.id).map((line) => (
                  <tr key={line.id}>
                    <td className="table-cell">{line.account_code} — {line.account_name}</td>
                    <td className="table-cell text-gray-500">{line.description || '—'}</td>
                    <td className="table-cell text-right">{parseFloat(line.debit) > 0 ? fmt(line.debit) : ''}</td>
                    <td className="table-cell text-right">{parseFloat(line.credit) > 0 ? fmt(line.credit) : ''}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-gray-50 border-t border-gray-200 font-semibold">
                <tr>
                  <td colSpan={2} className="table-cell text-right">Total</td>
                  <td className="table-cell text-right">{fmt((viewing.lines || []).reduce((s, l) => s + parseFloat(l.debit || 0), 0))}</td>
                  <td className="table-cell text-right">{fmt((viewing.lines || []).reduce((s, l) => s + parseFloat(l.credit || 0), 0))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Modal>
      )}

      {/* Delete All Modal */}
      <Modal open={deleteModal} onClose={() => setDeleteModal(false)} title="Delete All Journal Entries">
        <form onSubmit={handleDeleteAll} className="space-y-4">
          <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3">
            <p className="text-sm font-semibold text-red-700">⚠ This will permanently delete all journal entries.</p>
            <p className="text-xs text-red-600 mt-1">This action cannot be undone. Enter your password to confirm.</p>
          </div>

          <div>
            <label className="label">Admin Password *</label>
            <input
              type="password"
              className="input"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Enter your password"
              required
              autoFocus
            />
          </div>

          {deleteError && (
            <p className="text-sm text-red-600">{deleteError}</p>
          )}

          {deleteSuccess && (
            <div className="rounded-lg bg-green-50 border border-green-200 px-4 py-3">
              <p className="text-sm text-green-700 font-medium">✔ {deleteSuccess}</p>
              <p className="text-xs text-green-600 mt-1">You can now re-import a clean dataset.</p>
            </div>
          )}

          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setDeleteModal(false)} className="btn-secondary">
              {deleteSuccess ? 'Close' : 'Cancel'}
            </button>
            {!deleteSuccess && (
              <button
                type="submit"
                disabled={deleting || !deletePassword}
                className="btn bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed px-4 py-2 rounded-lg text-sm font-medium"
              >
                {deleting ? 'Deleting…' : 'Delete All Entries'}
              </button>
            )}
          </div>
        </form>
      </Modal>

      <ImportModal
        open={importModal}
        onClose={() => setImportModal(false)}
        onSuccess={load}
        endpoint="/journal-entries/import"
        title="Import Journal Entries"
        columns={IMPORT_COLUMNS}
      />
    </div>
  );
}
