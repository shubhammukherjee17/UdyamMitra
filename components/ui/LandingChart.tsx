'use client';

import { AreaChart, Area, ResponsiveContainer, XAxis, Tooltip } from 'recharts';

export default function LandingChart() {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={[
        { name: '1st', in: 4000, out: 2400 },
        { name: '5th', in: 3000, out: 1398 },
        { name: '10th', in: 2000, out: 4800 },
        { name: '15th', in: 2780, out: 3908 },
        { name: '20th', in: 1890, out: 4800 },
        { name: '25th', in: 2390, out: 3800 },
        { name: '30th', in: 5500, out: 2300 },
      ]}>
        <defs>
          <linearGradient id="colorIn" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#10B981" stopOpacity={0.15} />
            <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="colorOut" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#52525b" stopOpacity={0.1} />
            <stop offset="95%" stopColor="#52525b" stopOpacity={0} />
          </linearGradient>
        </defs>
        <XAxis dataKey="name" stroke="#333" tick={{ fill: '#71717a', fontSize: 11, fontFamily: 'var(--font-space-grotesk)' }} axisLine={false} tickLine={false} />
        <Tooltip
          contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '8px', fontSize: '12px', fontFamily: 'var(--font-space-grotesk)' }}
          itemStyle={{ color: '#fff' }}
        />
        <Area type="monotone" dataKey="in" stroke="#10B981" strokeWidth={2} fillOpacity={1} fill="url(#colorIn)" />
        <Area type="monotone" dataKey="out" stroke="#52525b" strokeWidth={2} fillOpacity={1} fill="url(#colorOut)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}
