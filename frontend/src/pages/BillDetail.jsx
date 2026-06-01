import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../api/client';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { format } from 'date-fns';

function fmt(n) {
  return parseFloat(n || 0).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' });
}

const PAYMENT_METHODS = ['Check', 'ACH', 'Wire', 'Credit Card', 'Cash', 'Other'];

export default function BillDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [bill, setBill] = useState(null);
  const [loading, setLoading] = useState(true);
  const [payModal, setPayModal] = useState(false);
  const [payForm, setPayForm] = useState({ date: new Date().toISOString().slice(0, 10), amount: '', payment_method: 'Check', reference: '', notes: '' });
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');

  const load = () => {
    setLoading(true);
    api.get(`/bills/${id}`).then(({ data }) => setBill(data)).finally(() => setLoading(false));
  };
  useEffect(load, [id]);

  const handleStatusChange = async (status) => {
    if (!confirm(`Mark bill as ${status}?`)) return;
    await api.put(`/bills/${id}`, { status });
    load();
  };

  const handlePayment = async (e) => {
    e.preventDefault();
    setPaying(true);
    setPayError('');
    try {
      await api.post(`/bills/${id}/payments`, { ...payForm, amount: parseFloat(payForm.amount) });
      setPayModal(false);
      load();
    } catch (err) {
      setPayError(err.response?.data?.error || 'Payment failed');
    } finally {
      setPaying(false);
    }
  };

  if (loading) return <div className="text-center py-10 text-gray-400">Loading…</div>;
  if (!bill) return <div className="text-center py-10 text-gray-400">Bill not found.</div>;

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/bills')} className="text-sm text-gray-400 hover:text-gray-600">← Back</button>
        <h1 className="page-title">{bill.bill_number}</h1>
        <StatusBadge status={bill.status} />
      </div>

      <div className="flex gap-2 flex-wrap">
        {bill.status === 'DRAFT' && (
          <button onClick={() => handleStatusChange('RECEIVED')} className="btn-primary">Mark as Received</button>
        )}
        {['RECEIVED', 'PARTIAL', 'OVERDUE'].includes(bill.status) && (
          <button onClick={() => { setPayForm({ date: new Date().toISOString().slice(0, 10), amount: bill.balance_due, payment_method: 'Check', reference: '', notes: '' }); setPayError(''); setPayModal(true); }} className="btn-primary">
            Record Payment
          </button>
        )}
        {bill.status !== 'VOID' && bill.status !== 'PAID' && (
          <button onClick={() => handleStatusChange('VOID')} className="btn-secondary text-red-600">Void Bill</button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-6">
        <div className="card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-gray-700">Vendor</h2>
          <div>
            <p className="font-semibold">{bill.vendor_name}</p>
            {bill.vendor_email && <p className="text-sm text-gray-500">{bill.vendor_email}</p>}
            {bill.vendor_address && <p className="text-sm text-gray-500">{bill.vendor_address}</p>}
            {bill.vendor_city && <p className="text-sm text-gray-500">{bill.vendor_city}, {bill.vendor_state} {bill.vendor_zip}</p>}
          </div>
        </div>
        <div className="card p-5">
          <div className="grid grid-cols-2 gap-y-3 text-sm">
            <span className="text-gray-500">Bill Date</span>
            <span className="font-medium">{format(new Date(bill.date), 'MM/dd/yyyy')}</span>
            <span className="text-gray-500">Due Date</span>
            <span className="font-medium">{format(new Date(bill.due_date), 'MM/dd/yyyy')}</span>
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="table-header">Description</th>
              <th className="table-header text-right">Qty</th>
              <th className="table-header text-right">Unit Price</th>
              <th className="table-header text-right">Amount</th>
              <th className="table-header">Account</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {bill.lines.map((line) => (
              <tr key={line.id}>
                <td className="table-cell">{line.description}</td>
                <td className="table-cell text-right">{parseFloat(line.quantity).toLocaleString()}</td>
                <td className="table-cell text-right">{fmt(line.unit_price)}</td>
                <td className="table-cell text-right font-medium">{fmt(line.amount)}</td>
                <td className="table-cell text-sm text-gray-500">{line.account_code ? `${line.account_code} — ${line.account_name}` : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-gray-200 text-sm">
            <tr>
              <td colSpan={3} className="px-4 py-2 text-right text-gray-500">Subtotal</td>
              <td className="px-4 py-2 text-right">{fmt(bill.subtotal)}</td>
              <td />
            </tr>
            <tr>
              <td colSpan={3} className="px-4 py-2 text-right text-gray-500">Tax ({(parseFloat(bill.tax_rate) * 100).toFixed(2)}%)</td>
              <td className="px-4 py-2 text-right">{fmt(bill.tax_amount)}</td>
              <td />
            </tr>
            <tr className="font-semibold">
              <td colSpan={3} className="px-4 py-2 text-right">Total</td>
              <td className="px-4 py-2 text-right">{fmt(bill.total)}</td>
              <td />
            </tr>
            <tr>
              <td colSpan={3} className="px-4 py-2 text-right text-gray-500">Amount Paid</td>
              <td className="px-4 py-2 text-right text-green-600">{fmt(bill.amount_paid)}</td>
              <td />
            </tr>
            <tr className="font-bold text-base">
              <td colSpan={3} className="px-4 py-3 text-right">Balance Due</td>
              <td className={`px-4 py-3 text-right ${parseFloat(bill.balance_due) > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {fmt(bill.balance_due)}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {bill.payments.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200">
            <h2 className="text-sm font-semibold text-gray-700">Payment History</h2>
          </div>
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="table-header">Date</th>
                <th className="table-header">Method</th>
                <th className="table-header">Reference</th>
                <th className="table-header text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {bill.payments.map((p) => (
                <tr key={p.id}>
                  <td className="table-cell">{format(new Date(p.date), 'MM/dd/yyyy')}</td>
                  <td className="table-cell">{p.payment_method || '—'}</td>
                  <td className="table-cell text-gray-500">{p.reference || '—'}</td>
                  <td className="table-cell text-right font-medium text-green-600">{fmt(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={payModal} onClose={() => setPayModal(false)} title="Record Payment">
        <form onSubmit={handlePayment} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Payment Date *</label>
              <input type="date" className="input" value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} required />
            </div>
            <div>
              <label className="label">Amount *</label>
              <input type="number" step="0.01" min="0.01" className="input" value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} required />
            </div>
          </div>
          <div>
            <label className="label">Payment Method</label>
            <select className="input" value={payForm.payment_method} onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}>
              {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Reference / Check #</label>
            <input className="input" value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} />
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea className="input" rows={2} value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} />
          </div>
          {payError && <p className="text-sm text-red-600">{payError}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setPayModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary" disabled={paying}>{paying ? 'Saving…' : 'Record Payment'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
