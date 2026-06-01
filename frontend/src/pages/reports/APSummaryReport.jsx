import React, { useState } from 'react';
import api from '../../api/client';
import { format, startOfMonth, endOfMonth } from 'date-fns';

function fmt(n) {
  return parseFloat(n || 0).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' });
}

export default function APSummaryReport() {
  const now = new Date();
  const [startDate, setStartDate] = useState(format(startOfMonth(now), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState(format(endOfMonth(now), 'yyyy-MM-dd'));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/reports/ap-summary?start_date=${startDate}&end_date=${endDate}`);
      setData(data);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <h1 className="page-title">AP Summary</h1>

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
              { label: 'Bills', value: data.totals.bill_count, currency: false },
              { label: 'Total Billed', value: data.totals.total_billed, currency: true },
              { label: 'Total Paid', value: data.totals.total_paid, currency: true, color: 'text-green-600' },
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
                  <th className="table-header">Vendor</th>
                  <th className="table-header text-right"># Bills</th>
                  <th className="table-header text-right">Total Billed</th>
                  <th className="table-header text-right">Paid</th>
                  <th className="table-header text-right">Outstanding</th>
                  <th className="table-header text-right">Payment %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.rows.map((row) => {
                  const pct = parseFloat(row.total_billed) > 0 ? (parseFloat(row.total_paid) / parseFloat(row.total_billed) * 100).toFixed(1) : '—';
                  return (
                    <tr key={row.vendor_id} className="hover:bg-gray-50">
                      <td className="table-cell font-medium">{row.vendor_name}</td>
                      <td className="table-cell text-right">{row.bill_count}</td>
                      <td className="table-cell text-right">{fmt(row.total_billed)}</td>
                      <td className="table-cell text-right text-green-600">{fmt(row.total_paid)}</td>
                      <td className={`table-cell text-right font-medium ${parseFloat(row.outstanding) > 0 ? 'text-red-600' : ''}`}>{fmt(row.outstanding)}</td>
                      <td className="table-cell text-right">{pct !== '—' ? `${pct}%` : '—'}</td>
                    </tr>
                  );
                })}
                {data.rows.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">No AP activity in this period.</td></tr>
                )}
              </tbody>
              {data.rows.length > 0 && (
                <tfoot className="bg-gray-50 border-t border-gray-200 font-semibold">
                  <tr>
                    <td className="table-cell">TOTAL</td>
                    <td className="table-cell text-right">{data.totals.bill_count}</td>
                    <td className="table-cell text-right">{fmt(data.totals.total_billed)}</td>
                    <td className="table-cell text-right text-green-600">{fmt(data.totals.total_paid)}</td>
                    <td className={`table-cell text-right ${parseFloat(data.totals.outstanding) > 0 ? 'text-red-700' : ''}`}>{fmt(data.totals.outstanding)}</td>
                    <td className="table-cell text-right">
                      {data.totals.total_billed > 0 ? `${(data.totals.total_paid / data.totals.total_billed * 100).toFixed(1)}%` : '—'}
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
