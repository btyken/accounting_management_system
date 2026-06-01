import React, { useState } from 'react';
import api from '../../api/client';
import { format, startOfMonth, endOfMonth } from 'date-fns';

function fmt(n) {
  return parseFloat(n || 0).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' });
}

export default function ARSummaryReport() {
  const now = new Date();
  const [startDate, setStartDate] = useState(format(startOfMonth(now), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState(format(endOfMonth(now), 'yyyy-MM-dd'));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/reports/ar-summary?start_date=${startDate}&end_date=${endDate}`);
      setData(data);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <h1 className="page-title">AR Summary</h1>

      <div className="card p-4 flex gap-4 items-end flex-wrap">
        <div>
          <label className="label">Start Date</label>
          <input type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div>
          <label className="label">End Date</label>
          <input type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
        <button onClick={run} className="btn-primary" disabled={loading}>{loading ? 'Running…' : 'Run Report'}</button>
      </div>

      {data && (
        <div className="space-y-4">
          <div className="text-center text-sm text-gray-500">
            {format(new Date(startDate), 'MMMM d, yyyy')} – {format(new Date(endDate), 'MMMM d, yyyy')}
          </div>

          <div className="grid grid-cols-4 gap-4">
            {[
              { label: 'Invoices', value: data.totals.invoice_count, currency: false },
              { label: 'Total Invoiced', value: data.totals.total_invoiced, currency: true },
              { label: 'Total Collected', value: data.totals.total_collected, currency: true, color: 'text-green-600' },
              { label: 'Outstanding', value: data.totals.outstanding, currency: true, color: data.totals.outstanding > 0 ? 'text-red-600' : 'text-gray-900' },
            ].map((kpi) => (
              <div key={kpi.label} className="card p-4 text-center">
                <p className="text-xs text-gray-500 font-medium">{kpi.label}</p>
                <p className={`text-xl font-bold mt-1 ${kpi.color || ''}`}>
                  {kpi.currency ? fmt(kpi.value) : kpi.value}
                </p>
              </div>
            ))}
          </div>

          <div className="card overflow-hidden">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="table-header">Customer</th>
                  <th className="table-header text-right"># Invoices</th>
                  <th className="table-header text-right">Total Invoiced</th>
                  <th className="table-header text-right">Collected</th>
                  <th className="table-header text-right">Outstanding</th>
                  <th className="table-header text-right">Collection %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.rows.map((row) => {
                  const pct = parseFloat(row.total_invoiced) > 0 ? (parseFloat(row.total_collected) / parseFloat(row.total_invoiced) * 100).toFixed(1) : '—';
                  return (
                    <tr key={row.customer_id} className="hover:bg-gray-50">
                      <td className="table-cell font-medium">{row.customer_name}</td>
                      <td className="table-cell text-right">{row.invoice_count}</td>
                      <td className="table-cell text-right">{fmt(row.total_invoiced)}</td>
                      <td className="table-cell text-right text-green-600">{fmt(row.total_collected)}</td>
                      <td className={`table-cell text-right font-medium ${parseFloat(row.outstanding) > 0 ? 'text-red-600' : ''}`}>{fmt(row.outstanding)}</td>
                      <td className="table-cell text-right">{pct !== '—' ? `${pct}%` : '—'}</td>
                    </tr>
                  );
                })}
                {data.rows.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">No AR activity in this period.</td></tr>
                )}
              </tbody>
              {data.rows.length > 0 && (
                <tfoot className="bg-gray-50 border-t border-gray-200 font-semibold">
                  <tr>
                    <td className="table-cell">TOTAL</td>
                    <td className="table-cell text-right">{data.totals.invoice_count}</td>
                    <td className="table-cell text-right">{fmt(data.totals.total_invoiced)}</td>
                    <td className="table-cell text-right text-green-600">{fmt(data.totals.total_collected)}</td>
                    <td className={`table-cell text-right ${parseFloat(data.totals.outstanding) > 0 ? 'text-red-700' : ''}`}>{fmt(data.totals.outstanding)}</td>
                    <td className="table-cell text-right">
                      {data.totals.total_invoiced > 0 ? `${(data.totals.total_collected / data.totals.total_invoiced * 100).toFixed(1)}%` : '—'}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
