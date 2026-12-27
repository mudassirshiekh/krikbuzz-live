import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { scorecard } from '../../../shared/cricket.js';
import { teamColor } from './TeamCrest.jsx';

/** A red dot above an over's bar for each wicket that fell in it. */
const wicketMarks = (data, key) => ({ x, y, width, index }) => (
  <g>
    {Array.from({ length: data[index]?.[key] ?? 0 }, (_, i) => (
      <circle key={i} cx={x + width / 2} cy={y - 6 - i * 8} r={3} fill="#e8505c" />
    ))}
  </g>
);

export default function Momentum({ balls }) {
  const teams = [...new Set(balls.map((b) => b.innings))].map((n) => {
    const innings = balls.filter((b) => b.innings === n);
    return { team: innings[0].battingTeam, overs: scorecard(innings).overs };
  });
  const data = Array.from({ length: Math.max(0, ...teams.map((t) => t.overs.length)) }, (_, i) => ({
    over: i + 1,
    ...Object.fromEntries(
      teams.flatMap((t) => [
        [t.team, t.overs[i]?.runs],
        [`${t.team} wickets`, t.overs[i]?.wickets ?? 0],
      ]),
    ),
  }));

  return (
    <section className="card">
      <h2 className="card-title">Momentum</h2>
      <p className="mb-2 text-xs text-muted">Runs in each over · red dots are wickets</p>
      {!data.length ? (
        <p className="text-sm text-muted">Appears with the first delivery.</p>
      ) : (
        <div className="h-48" role="img" aria-label="Bar chart of runs and wickets in each over">
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 192 }}>
            <BarChart data={data} margin={{ top: 18, right: 4, bottom: 0, left: -28 }} barGap={2}>
              <CartesianGrid stroke="#273249" vertical={false} />
              <XAxis dataKey="over" stroke="#9aa6bd" fontSize={12} tickLine={false} />
              <YAxis stroke="#9aa6bd" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip
                cursor={{ fill: '#1b2435' }}
                contentStyle={{ background: '#1b2435', border: '1px solid #273249', borderRadius: 8 }}
                itemStyle={{ color: '#fff' }}
                labelFormatter={(over) => `Over ${over}`}
              />
              <Legend formatter={(value) => <span style={{ color: '#fff', fontSize: 12 }}>{value}</span>} />
              {teams.map((t) => (
                <Bar key={t.team} dataKey={t.team} fill={teamColor(t.team)} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                  <LabelList content={wicketMarks(data, `${t.team} wickets`)} />
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
