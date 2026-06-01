import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';
import Modal from '../components/Modal';
import ImportModal from '../components/ImportModal';
import StatusBadge from '../components/StatusBadge';

const IMPORT_COLUMNS = [
  { key: 'vendor_name', label: 'Vendor name', required: true },
  { key: 'date', label: 'Bill date', required: true, notes: 'e.g. 2024-01-15' },
  { key: 'due_date', label: 'Due date', required: true },
  { key: 'description', label: 'Line item description', required: true },
  { key: 'quantity', label: 'Quantity', notes: 'Defaults to 1' },
  { key: 'unit_price', label: 'Unit price / amount' },
  { key: 'tax_rate', label: 'Tax rate', notes: 'e.g. 0.085 or 8.5 (both work)' },
  { key: 'account_code', label: 'Expense account code', notes: 'e.g. 6000' },
  { key: 'bill_number', label: 'Bill number', notes: 'Optional — auto-generated if blank' },
  { key: 'notes', label: 'Notes / memo' },
];
import { format } from 'date-fns';

function fmt(n) {
  return parseFloat(n || 0).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' });
}

const emptyLine = { description: '', quantity: 1, unit_price: '', account_id: '' };

export default function Bills() {
  const navigate = useNavigate();
  const [bills, setBills] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');
  const [form, setForm] = useState({
    vendor_id: '', date: new Date().toISOString().slice(0, 10),
    due_date: '', tax_rate: '0', notes: '', lines: [emptyLine],
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [importModal, setImportModal] = useState(false);

  const load = () => {
    setLoading(true);
    const params = filterStatus ? `?status=${filterStatus}` : '';
    api.get(`/bills${params}`).then(({ data }) => setBills(data)).finally(() => setLoading(false));
  };

  useEffect(load, [filterStatus]);
  useEffect(() => {
    api.get('/vendors?active=true').then(({ data }) => setVendors(data));
    api.get('/accounts?type=EXPENSE').then(({ data }) => setAccounts(data));
  }, []);

  const updateLine = (i, field, val) => {
    const lines = [...form.lines];
    lines[i] = { ...lines[i], [field]: val };
    setForm({ ...form, lines });
  };

  const subtotal = form.lines.reduce((s, l) => s + (parseFloat(l.quantity || 0) * parseFloat(l.unit_price || 0)), 0);
  const taxAmount = subtotal * parseFloat(form.tax_rate || 0);
  const total = subtotal + taxAmount;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...form,
        tax_rate: parseFloat(form.tax_rate || 0),
        lines: form.lines.filter(l => l.description && parseFloat(l.unit_price || 0) > 0),
      };
      await api.post('/bills', payload);
      setModal(false);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const STATUSES = ['', 'DRAFT', 'RECEIVED', 'PARTIAL', 'PAID', 'OVERDUE', 'VOID'];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="page-title">Bills</h1>
        <div className="flex gap-2">
          <button onClick={() => setImportModal(true)} className="btn-secondary">↑ Import Excel</button>
          <button onClick={() => { setForm({ vendor_id: '', date: new Date().toISOString().slice(0, 10), due_date: '', tax_rate: '0', notes: '', lines: [emptyLine] }); setError(''); setModal(true); }} className="btn-primary">
            + New Bill
          </button>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        {STATUSES.map((s) => (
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
                <th className="table-header">Bill #</th>
                <th className="table-header">Vendor</th>
                <th className="table-header">Date</th>
                <th className="table-header">Due Date</th>
                <th className="table-header text-right">Total</th>
                <th className="table-header text-right">Balance Due</th>
                <th className="table-header">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {bills.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-gray-400">No bills found.</td></tr>
              ) : bills.map((bill) => (
                <tr key={bill.id} onClick={() => navigate(`/bills/${bill.id}`)} className="cursor-pointer hover:bg-gray-50">
                  <td className="table-cell font-mono text-xs text-primary-600 font-medium">{bill.bill_number}</td>
                  <td className="table-cell font-medium">{bill.vendor_name}</td>
                  <td className="table-cell">{format(new Date(bill.date), 'MM/dd/yyyy')}</td>
                  <td className="table-cell">{format(new Date(bill.due_date), 'MM/dd/yyyy')}</td>
                  <td className="table-cell text-right">{fmt(bill.total)}</td>
                  <td className="table-cell text-right font-medium">
                    {parseFloat(bill.balance_due) > 0 ? <span className="text-red-600">{fmt(bill.balance_due)}</span> : fmt(0)}
                  </td>
                  <td className="table-cell"><StatusBadge status={bill.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={modal} onClose={() => setModal(false)} title="New Bill" size="xl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Vendor *</label>
              <select className="input" value={form.vendor_id} onChange={(e) => setForm({ ...form, vendor_id: e.target.value })} required>
                <option value="">Select vendor…</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Bill Date *</label>
                <input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
              </div>
              <div>
                <label className="label">Due Date *</label>
                <input type="date" className="input" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} required />
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="label mb-0">Line Items</label>
              <button type="button" onClick={() => setForm({ ...form, lines: [...form.lines, emptyLine] })} className="btn btn-sm btn-secondary">+ Add Line</button>
            </div>
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <table className="w-full">
                <thead className="bg-gray-50 text-xs text-gray-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Description</th>
                    <th className="px-3 py-2 text-right font-medium w-20">Qty</th>
                    <th className="px-3 py-2 text-right font-medium w-28">Unit Price</th>
                    <th className="px-3 py-2 text-right font-medium w-28">Amount</th>
                    <th className="px-3 py-2 text-left font-medium">Expense Account</th>
                    <th className="w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {form.lines.map((line, i) => (
                    <tr key={i}>
                      <td className="px-2 py-1.5">
                        <input className="input" value={line.description} onChange={(e) => updateLine(i, 'description', e.target.value)} placeholder="Description" required />
                      </td>
                      <td className="px-2 py-1.5">
                        <input type="number" step="0.0001" min="0" className="input text-right" value={line.quantity} onChange={(e) => updateLine(i, 'quantity', e.target.value)} />
                      </td>
                      <td className="px-2 py-1.5">
                        <input type="number" step="0.01" min="0" className="input text-right" value={line.unit_price} onChange={(e) => updateLine(i, 'unit_price', e.target.value)} required />
                      </td>
                      <td className="px-2 py-1.5 text-right text-sm font-medium">
                        {fmt(parseFloat(line.quantity || 0) * parseFloat(line.unit_price || 0))}
                      </td>
                      <td className="px-2 py-1.5">
                        <select className="input" value={line.account_id} onChange={(e) => updateLine(i, 'account_id', e.target.value)}>
                          <option value="">Select…</option>
                          {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
                        </select>
                      </td>
                      <td className="px-2">
                        {form.lines.length > 1 && (
                          <button type="button" onClick={() => setForm({ ...form, lines: form.lines.filter((_, idx) => idx !== i) })} className="text-red-400 hover:text-red-600 text-lg leading-none">&times;</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-between items-end">
            <div className="w-64">
              <label className="label">Notes</label>
              <textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <div className="text-right space-y-1 text-sm">
              <div className="flex justify-between gap-8">
                <span className="text-gray-500">Subtotal</span>
                <span>{fmt(subtotal)}</span>
              </div>
              <div className="flex justify-between gap-8 items-center">
                <span className="text-gray-500">Tax Rate</span>
                <input type="number" step="0.001" min="0" max="1" className="input w-24 text-right" value={form.tax_rate}
                  onChange={(e) => setForm({ ...form, tax_rate: e.target.value })} placeholder="0.085" />
              </div>
              <div className="flex justify-between gap-8">
                <span className="text-gray-500">Tax</span>
                <span>{fmt(taxAmount)}</span>
              </div>
              <div className="flex justify-between gap-8 font-semibold border-t pt-1">
                <span>Total</span>
                <span>{fmt(total)}</span>
              </div>
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Create Bill'}</button>
          </div>
        </form>
      </Modal>

      <ImportModal
        open={importModal}
        onClose={() => setImportModal(false)}
        onSuccess={load}
        endpoint="/bills/import"
        title="Import Bills"
        columns={IMPORT_COLUMNS}
      />
    </div>
  );
}
