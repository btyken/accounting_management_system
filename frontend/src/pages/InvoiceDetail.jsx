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

export default function InvoiceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [payModal, setPayModal] = useState(false);
  const [payForm, setPayForm] = useState({ date: new Date().toISOString().slice(0, 10), amount: '', payment_method: 'Check', reference: '', notes: '' });
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');

  const load = () => {
    setLoading(true);
    api.get(`/invoices/${id}`).then(({ data }) => setInvoice(data)).finally(() => setLoading(false));
  };
  useEffect(load, [id]);

  const handleStatusChange = async (status) => {
    if (!confirm(`Mark invoice as ${status}?`)) return;
    await api.put(`/invoices/${id}`, { status });
    load();
  };

  const handlePayment = async (e) => {
    e.preventDefault();
    setPaying(true);
    setPayError('');
    try {
      await api.post(`/invoices/${id}/payments`, { ...payForm, amount: parseFloat(payForm.amount) });
      setPayModal(false);
      load();
    } catch (err) {
      setPayError(err.response?.data?.error || 'Payment failed');
    } finally {
      setPaying(false);
    }
  };

  if (loading) return <div className="text-center py-10 text-gray-400">Loading…</div>;
  if (!invoice) return <div className="text-center py-10 text-gray-400">Invoice not found.</div>;

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/invoices')} className="text-sm text-gray-400 hover:text-gray-600">← Back</button>
        <h1 className="page-title">{invoice.invoice_number}</h1>
        <StatusBadge status={invoice.status} />
      </div>

      {/* Actions */}
      <div className="flex gap-2 flex-wrap">
        {invoice.status === 'DRAFT' && (
          <button onClick={() => handleStatusChange('SENT')} className="btn-primary">Mark as Sent</button>
        )}
        {['SENT', 'PARTIAL', 'OVERDUE'].includes(invoice.status) && (
          <button onClick={() => { setPayForm({ date: new Date().toISOString().slice(0, 10), amount: invoice.balance_due, payment_method: 'Check', reference: '', notes: '' }); setPayError(''); setPayModal(true); }} className="btn-primary">
            Record Payment
          </button>
        )}
        {invoice.status !== 'VOID' && invoice.status !== 'PAID' && (
          <button onClick={() => handleStatusChange('VOID')} className="btn-secondary text-red-600">Void Invoice</button>
        )}
      </div>

      {/* Header info */}
      <div className="grid grid-cols-2 gap-6">
        <div className="card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-gray-700">Bill To</h2>
          <div>
            <p className="font-semibold">{invoice.customer_name}</p>
            {invoice.customer_email && <p className="text-sm text-gray-500">{invoice.customer_email}</p>}
            {invoice.customer_address && <p className="text-sm text-gray-500">{invoice.customer_address}</p>}
            {invoice.customer_city && <p className="text-sm text-gray-500">{invoice.customer_city}, {invoice.customer_state} {invoice.customer_zip}</p>}
          </div>
        </div>
        <div className="card p-5">
          <div className="grid grid-cols-2 gap-y-3 text-sm">
            <span className="text-gray-500">Invoice Date</span>
            <span className="font-medium">{format(new Date(invoice.date), 'MM/dd/yyyy')}</span>
            <span className="text-gray-500">Due Date</span>
            <span className="font-medium">{format(new Date(invoice.due_date), 'MM/dd/yyyy')}</span>
            <span className="text-gray-500">Payment Terms</span>
            <span>Net {invoice.customer_payment_terms}</span>
          </div>
        </div>
      </div>

      {/* Line items */}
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
            {invoice.lines.map((line) => (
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
              <td className="px-4 py-2 text-right">{fmt(invoice.subtotal)}</td>
              <td />
            </tr>
            <tr>
              <td colSpan={3} className="px-4 py-2 text-right text-gray-500">Tax ({(parseFloat(invoice.tax_rate) * 100).toFixed(2)}%)</td>
              <td className="px-4 py-2 text-right">{fmt(invoice.tax_amount)}</td>
              <td />
            </tr>
            <tr className="font-semibold">
              <td colSpan={3} className="px-4 py-2 text-right">Total</td>
              <td className="px-4 py-2 text-right">{fmt(invoice.total)}</td>
              <td />
            </tr>
            <tr>
              <td colSpan={3} className="px-4 py-2 text-right text-gray-500">Amount Paid</td>
              <td className="px-4 py-2 text-right text-green-600">{fmt(invoice.amount_paid)}</td>
              <td />
            </tr>
            <tr className="font-bold text-base">
              <td colSpan={3} className="px-4 py-3 text-right">Balance Due</td>
              <td className={`px-4 py-3 text-right ${parseFloat(invoice.balance_due) > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {fmt(invoice.balance_due)}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Payment history */}
      {invoice.payments.length > 0 && (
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
              {invoice.payments.map((p) => (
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

      {invoice.notes && (
        <div className="card p-5">
          <p className="text-sm font-semibold text-gray-700 mb-1">Notes</p>
          <p className="text-sm text-gray-600">{invoice.notes}</p>
        </div>
      )}

      {/* Payment modal */}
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
