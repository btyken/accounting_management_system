import React, { useState } from 'react';
import api from '../../api/client';
import { format } from 'date-fns';

function fmt(n) {
  return parseFloat(n || 0).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' });
}

const BUCKETS = [
  { key: 'current', label: 'Current' },
  { key: '1_30', label: '1–30 Days' },
  { key: '31_60', label: '31–60 Days' },
  { key: '61_90', label: '61–90 Days' },
  { key: 'over_90', label: '90+ Days' },
  { key: 'total', label: 'Total' },
];

export default function ARAgingReport() {
  const [asOfDate, setAsOfDate] = useState(new Date().toISOString().slice(0, 10));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/reports/ar-aging?as_of_date=${asOfDate}`);
      setData(data);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <h1 className="page-title">AR Aging Report</h1>

      <div className="card p-4 flex gap-4 items-end flex-wrap">
        <div>
          <label className="label">As of Date</label>
          <input type="date" className="input" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} />
        </div>
        <button onClick={run} className="btn-primary" disabled={loading}>{loading ? 'Running…' : 'Run Report'}</button>
      </div>

      {data && (
        <div className="space-y-4">
          <div className="text-center text-sm text-gray-500">As of {format(new Date(asOfDate), 'MMMM d, yyyy')}</div>

          {/* Summary by customer */}
          <div className="card overflow-hidden">
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
              <h2 className="font-semibold text-gray-700">Summary by Customer</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="table-header">Customer</th>
                    {BUCKETS.map((b) => (
                      <th key={b.key} className={`table-header text-right ${b.key === 'total' ? 'font-bold' : ''}`}>{b.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.summary.map((row) => (
                    <tr key={row.customer_id} className="hover:bg-gray-50">
                      <td className="table-cell font-medium">{row.customer_name}</td>
                      {BUCKETS.map((b) => (
                        <td key={b.key} className={`table-cell text-right ${parseFloat(row[b.key]) > 0 && b.key !== 'current' && b.key !== 'total' ? 'text-red-600' : ''} ${b.key === 'total' ? 'font-semibold' : ''}`}>
                          {fmt(row[b.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {data.summary.length === 0 && (
                    <tr><td colSpan={BUCKETS.length + 1} className="px-4 py-8 text-center text-sm text-gray-400">No outstanding invoices.</td></tr>
                  )}
                </tbody>
                {data.summary.length > 0 && (
                  <tfoot className="bg-gray-50 border-t border-gray-200 font-bold">
                    <tr>
                      <td className="table-cell">TOTAL</td>
                      {BUCKETS.map((b) => (
                        <td key={b.key} className={`table-cell text-right ${b.key !== 'current' && b.key !== 'total' && parseFloat(data.totals[b.key]) > 0 ? 'text-red-700' : ''}`}>
                          {fmt(data.totals[b.key])}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Detail */}
          <div className="card overflow-hidden">
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
              <h2 className="font-semibold text-gray-700">Invoice Detail</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="table-header">Customer</th>
                    <th className="table-header">Invoice</th>
                    <th className="table-header">Date</th>
                    <th className="table-header">Due Date</th>
                    <th className="table-header text-right">Total</th>
                    <th className="table-header text-right">Balance Due</th>
                    <th className="table-header text-right">Days Overdue</th>
                    <th className="table-header">Bucket</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.detail.map((row, i) => (
                    <tr key={i} className="hover:bg-gray-50">
                      <td className="table-cell">{row.customer_name}</td>
                      <td className="table-cell font-mono text-xs">{row.invoice_number}</td>
                      <td className="table-cell">{format(new Date(row.date), 'MM/dd/yyyy')}</td>
                      <td className="table-cell">{format(new Date(row.due_date), 'MM/dd/yyyy')}</td>
                      <td className="table-cell text-right">{fmt(row.total)}</td>
                      <td className={`table-cell text-right font-medium ${parseFloat(row.days_overdue) > 0 ? 'text-red-600' : ''}`}>{fmt(row.balance_due)}</td>
                      <td className="table-cell text-right">{Math.max(0, parseInt(row.days_overdue) || 0)}</td>
                      <td className="table-cell">
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                          row.bucket === 'current' ? 'bg-green-100 text-green-700' :
                          row.bucket === '1_30' ? 'bg-yellow-100 text-yellow-700' :
                          'bg-red-100 text-red-700'
                        }`}>
                          {BUCKETS.find(b => b.key === row.bucket)?.label || row.bucket}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {data.detail.length === 0 && (
                    <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-gray-400">No outstanding invoices.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
