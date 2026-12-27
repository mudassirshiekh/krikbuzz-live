import { useState } from 'react';
import { oversText, scorecard } from '../../../shared/cricket.js';

function Table({ caption, columns, rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-xs text-muted">
          <tr className="border-b border-line">
            {columns.map((c, i) => (
              <th key={c} scope="col" className={`py-2 font-medium ${i ? 'px-1.5 text-right' : 'text-left'}`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, note, ...cells]) => (
            <tr key={name} className="border-b border-line/50">
              <th scope="row" className="py-2 text-left font-medium">
                {name}
                {note && <span className="block text-xs font-normal text-muted">{note}</span>}
              </th>
              {cells.map((cell, i) => (
                <td key={i} className={`px-1.5 text-right tabular-nums ${i === 0 ? 'font-bold' : 'text-muted'}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Scorecard({ balls }) {
  const [chosen, setChosen] = useState(null);
  const numbers = [...new Set(balls.map((b) => b.innings))];
  const active = numbers.includes(chosen) ? chosen : numbers.at(-1);
  const innings = balls.filter((b) => b.innings === active);
  const last = innings.at(-1);

  if (!last) {
    return (
      <section className="card">
        <h2 className="card-title">Scorecard</h2>
        <p className="mt-2 text-sm text-muted">No deliveries yet.</p>
      </section>
    );
  }
  const card = scorecard(innings);

  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="card-title">Scorecard</h2>
        <div role="group" aria-label="Innings" className="flex gap-1">
          {numbers.map((n) => (
            <button
              key={n}
              aria-pressed={n === active}
              onClick={() => setChosen(n)}
              className={`btn ${n === active ? 'bg-electric' : 'bg-raised'}`}
            >
              {balls.find((b) => b.innings === n).battingTeam.split(' ')[0]}
            </button>
          ))}
        </div>
      </div>
      <p className="mb-2 text-sm text-muted">
        {last.battingTeam} {last.score}/{last.wickets} ({oversText(last.legalBalls)} overs)
      </p>
      <Table
        caption={`${last.battingTeam} batting`}
        columns={['Batter', 'R', 'B', '4s', '6s', 'SR']}
        rows={card.batting.map((p) => [p.name, p.out ?? 'not out', p.runs, p.balls, p.fours, p.sixes, p.strikeRate])}
      />
      <p className="mt-2 text-xs text-muted">
        Extras {card.extras.total} (wd {card.extras.wide}, nb {card.extras.noball}, b {card.extras.bye}, lb{' '}
        {card.extras.legbye})
      </p>
      <div className="mt-4">
        <Table
          caption={`${last.bowlingTeam} bowling`}
          columns={['Bowler', 'W', 'O', 'R', 'Econ']}
          rows={card.bowling.map((p) => [p.name, null, p.wickets, p.overs, p.runs, p.economy])}
        />
      </div>
    </section>
  );
}
