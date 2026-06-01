import React, { useState } from 'react';
import api from '../../api/client';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { format, startOfMonth, endOfMonth, subMonths } from 'date-fns';

function fmt(n) {
  return parseFloat(n || 0).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' });
}

export default function CashFlow() {
  const now = new Date();
  const [startDate, setStartDate] = useState(format(startOfMonth(subMonths(now, 5)), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState(format(endOfMonth(now), 'yyyy-MM-dd'));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/reports/cash-flow?start_date=${startDate}&end_date=${endDate}`);
      setData(data);
    } finally {
      setLoading(false);
    }
  };

  const chartData = data ? (() => {
    const months = new Set([...data.inflows.map(r => r.month), ...data.outflows.map(r => r.month)]);
    return Array.from(months).sort().map((month) => ({
      month,
      Inflows: parseFloat(data.inflows.find(r => r.month === month)?.total || 0),
      Outflows: parseFloat(data.outflows.find(r => r.month === month)?.total || 0),
    }));
  })() : [];

  return (
    <div className="space-y-5 max-w-4xl">
      <h1 className="page-title">Cash Flow</h1>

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
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-4">
            <div className="card p-4 text-center">
              <p className="text-sm text-gray-500">Total Inflows</p>
              <p className="text-2xl font-bold text-green-600">{fmt(data.totalInflows)}</p>
            </div>
            <div className="card p-4 text-center">
              <p className="text-sm text-gray-500">Total Outflows</p>
              <p className="text-2xl font-bold text-red-600">{fmt(data.totalOutflows)}</p>
            </div>
            <div className={`card p-4 text-center ${data.netCashFlow >= 0 ? 'bg-green-50' : 'bg-red-50'}`}>
              <p className="text-sm text-gray-500">Net Cash Flow</p>
              <p className={`text-2xl font-bold ${data.netCashFlow >= 0 ? 'text-green-700' : 'text-red-700'}`}>{fmt(data.netCashFlow)}</p>
            </div>
          </div>

          {chartData.length > 0 && (
            <div className="card p-5">
              <h2 className="text-sm font-semibold text-gray-700 mb-4">Monthly Cash Flow</h2>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={chartData}>
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${(v/1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v) => fmt(v)} />
                  <Legend />
                  <Bar dataKey="Inflows" fill="#16a34a" radius={[4,4,0,0]} />
                  <Bar dataKey="Outflows" fill="#dc2626" radius={[4,4,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="card overflow-hidden">
              <div className="px-4 py-3 bg-green-50 border-b border-green-100">
                <h2 className="font-semibold text-green-900">Cash Inflows (AR Payments)</h2>
              </div>
              <table className="w-full">
                <thead className="bg-gray-50 text-xs text-gray-500">
                  <tr>
                    <th className="table-header">Month</th>
                    <th className="table-header text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {data.inflows.map((r) => (
                    <tr key={r.month}>
                      <td className="table-cell">{r.month}</td>
                      <td className="table-cell text-right text-green-700 font-medium">{fmt(r.total)}</td>
                    </tr>
                  ))}
                  {data.inflows.length === 0 && <tr><td colSpan={2} className="px-4 py-3 text-center text-sm text-gray-400">None</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="card overflow-hidden">
              <div className="px-4 py-3 bg-red-50 border-b border-red-100">
                <h2 className="font-semibold text-red-900">Cash Outflows (AP Payments)</h2>
              </div>
              <table className="w-full">
                <thead className="bg-gray-50 text-xs text-gray-500">
                  <tr>
                    <th className="table-header">Month</th>
                    <th className="table-header text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {data.outflows.map((r) => (
                    <tr key={r.month}>
                      <td className="table-cell">{r.month}</td>
                      <td className="table-cell text-right text-red-700 font-medium">{fmt(r.total)}</td>
                    </tr>
                  ))}
                  {data.outflows.length === 0 && <tr><td colSpan={2} className="px-4 py-3 text-center text-sm text-gray-400">None</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
