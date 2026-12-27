import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { scorecard } from '../../../shared/cricket.js';
import { teamColor } from './TeamCrest.jsx';

export default function RunRateChart({ balls }) {
  const numbers = [...new Set(balls.map((b) => b.innings))];
  const series = numbers.map((n) => {
    const innings = balls.filter((b) => b.innings === n);
    return { team: innings[0].battingTeam, overs: scorecard(innings).overs };
  });
  const length = Math.max(0, ...series.map((s) => s.overs.length));
  const data = Array.from({ length }, (_, i) => ({
    over: i + 1,
    ...Object.fromEntries(series.map((s) => [s.team, s.overs[i]?.runRate])),
  }));

  return (
    <section className="card">
      <h2 className="card-title mb-3">Run rate by over</h2>
      {!data.length ? (
        <p className="text-sm text-muted">The chart appears with the first delivery.</p>
      ) : (
        <>
          <div className="h-56" role="img" aria-label="Line chart of run rate after each over">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 224 }}>
              <LineChart data={data} margin={{ top: 5, right: 8, bottom: 0, left: -20 }}>
                <CartesianGrid stroke="#273249" vertical={false} />
                <XAxis dataKey="over" stroke="#9aa6bd" fontSize={12} tickLine={false} />
                <YAxis stroke="#9aa6bd" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{ background: '#1b2435', border: '1px solid #273249', borderRadius: 12 }}
                  itemStyle={{ color: '#fff' }}
                  labelFormatter={(over) => `Over ${over}`}
                />
                <Legend formatter={(value) => <span style={{ color: '#fff', fontSize: 12 }}>{value}</span>} />
                {series.map((s) => (
                  <Line
                    key={s.team}
                    dataKey={s.team}
                    stroke={teamColor(s.team)}
                    strokeWidth={2}
                    dot={{ r: 4, fill: teamColor(s.team), stroke: '#131a27', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer py-2 text-muted">View as table</summary>
            <table className="w-full tabular-nums">
              <thead>
                <tr className="text-left text-muted">
                  <th scope="col">Over</th>
                  {series.map((s) => (
                    <th key={s.team} scope="col">{s.team}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.over}>
                    <th scope="row" className="text-left font-normal">{row.over}</th>
                    {series.map((s) => (
                      <td key={s.team}>{row[s.team] ?? '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
