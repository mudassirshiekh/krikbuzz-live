// Deterministic factual commentary, available immediately for every delivery.

export function templateCommentary(b) {
  const lead = `${b.bowler} to ${b.striker},`;
  const runs = (n) => `${n} run${n === 1 ? '' : 's'}`;

  if (b.wicket) {
    const how = b.wicket === 'runout' ? 'run out' : b.wicket;
    return `${lead} OUT! ${b.dismissed} is ${how}.`;
  }
  if (b.extraType === 'wide') return `${lead} wide, ${runs(b.extras)} added.`;
  if (b.extraType === 'noball') {
    return `${lead} no ball${b.runsBat ? `, ${runs(b.runsBat)} off the bat` : ''}. Free hit to follow.`;
  }
  if (b.extraType === 'bye') return `${lead} ${runs(b.extras)} as byes.`;
  if (b.extraType === 'legbye') return `${lead} ${runs(b.extras)} as leg byes.`;
  if (b.runsBat === 6) return `${lead} SIX! Cleared the rope.`;
  if (b.runsBat === 4) return `${lead} FOUR! Finds the boundary.`;
  if (b.runsBat === 0) return `${lead} no run.`;
  return `${lead} ${runs(b.runsBat)}.`;
}
