import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';

function KPICard({ title, value, sub, color = 'text-gray-900', link }) {
  const inner = (
    <div className="card p-5">
      <p className="text-sm text-gray-500 font-medium">{title}</p>
      <p className={`text-2xl font-bold mt-1 ${color}`}>{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </div>
  );
  return link ? <Link to={link}>{inner}</Link> : inner;
}

function fmt(n) {
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 0 }).format(n ?? 0);
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/reports/dashboard')
      .then(({ data }) => setData(data))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="text-gray-400 py-10 text-center">Loading dashboard…</div>;
  if (!data) return null;

  const chartData = [
    { name: 'This Month', Revenue: data.revenueThisMonth, Expenses: data.expensesThisMonth },
  ];

  return (
    <div className="space-y-6">
      <h1 className="page-title">Dashboard</h1>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard title="AR Open" value={fmt(data.arOpen)} sub="Total outstanding invoices" link="/invoices" />
        <KPICard title="AP Open" value={fmt(data.apOpen)} sub="Total outstanding bills" link="/bills" />
        <KPICard
          title="AR Overdue"
          value={fmt(data.arOverdue)}
          sub="Past due invoices"
          color={data.arOverdue > 0 ? 'text-red-600' : 'text-gray-900'}
          link="/reports/ar-aging"
        />
        <KPICard
          title="AP Overdue"
          value={fmt(data.apOverdue)}
          sub="Past due bills"
          color={data.apOverdue > 0 ? 'text-red-600' : 'text-gray-900'}
          link="/reports/ap-aging"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card p-5 lg:col-span-1">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">This Month</h2>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={chartData} barSize={40}>
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${(v/1000).toFixed(0)}k`} />
              <Tooltip formatter={(v) => fmt(v)} />
              <Legend />
              <Bar dataKey="Revenue" fill="#2563eb" radius={[4,4,0,0]} />
              <Bar dataKey="Expenses" fill="#f97316" radius={[4,4,0,0]} />
            </BarChart>
          </ResponsiveContainer>
          <div className="mt-3 flex justify-between text-sm">
            <div>
              <p className="text-gray-500">Revenue</p>
              <p className="font-semibold text-blue-600">{fmt(data.revenueThisMonth)}</p>
            </div>
            <div className="text-right">
              <p className="text-gray-500">Expenses</p>
              <p className="font-semibold text-orange-500">{fmt(data.expensesThisMonth)}</p>
            </div>
            <div className="text-right">
              <p className="text-gray-500">Net</p>
              <p className={`font-semibold ${data.revenueThisMonth - data.expensesThisMonth >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                {fmt(data.revenueThisMonth - data.expensesThisMonth)}
              </p>
            </div>
          </div>
        </div>

        <div className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-gray-700">Recent Invoices</h2>
            <Link to="/invoices" className="text-xs text-primary-600 hover:underline">View all</Link>
          </div>
          <table className="w-full">
            <thead>
              <tr className="text-xs text-gray-500 border-b border-gray-100">
                <th className="pb-2 text-left font-medium">Invoice</th>
                <th className="pb-2 text-left font-medium">Customer</th>
                <th className="pb-2 text-right font-medium">Total</th>
                <th className="pb-2 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {data.recentInvoices.map((inv) => (
                <tr key={inv.invoice_number}>
                  <td className="py-2 text-sm text-primary-600">
                    <Link to={`/invoices`}>{inv.invoice_number}</Link>
                  </td>
                  <td className="py-2 text-sm text-gray-700">{inv.customer_name}</td>
                  <td className="py-2 text-sm text-right">{fmt(inv.total)}</td>
                  <td className="py-2 text-right"><StatusBadge status={inv.status} /></td>
                </tr>
              ))}
              {data.recentInvoices.length === 0 && (
                <tr><td colSpan={4} className="py-4 text-center text-sm text-gray-400">No invoices yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-gray-700">Recent Bills</h2>
          <Link to="/bills" className="text-xs text-primary-600 hover:underline">View all</Link>
        </div>
        <table className="w-full">
          <thead>
            <tr className="text-xs text-gray-500 border-b border-gray-100">
              <th className="pb-2 text-left font-medium">Bill</th>
              <th className="pb-2 text-left font-medium">Vendor</th>
              <th className="pb-2 text-right font-medium">Total</th>
              <th className="pb-2 text-right font-medium">Balance Due</th>
              <th className="pb-2 text-right font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {data.recentBills.map((bill) => (
              <tr key={bill.bill_number}>
                <td className="py-2 text-sm text-primary-600">
                  <Link to="/bills">{bill.bill_number}</Link>
                </td>
                <td className="py-2 text-sm text-gray-700">{bill.vendor_name}</td>
                <td className="py-2 text-sm text-right">{fmt(bill.total)}</td>
                <td className="py-2 text-sm text-right">{fmt(bill.balance_due)}</td>
                <td className="py-2 text-right"><StatusBadge status={bill.status} /></td>
              </tr>
            ))}
            {data.recentBills.length === 0 && (
              <tr><td colSpan={5} className="py-4 text-center text-sm text-gray-400">No bills yet</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
