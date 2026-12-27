// Fictional teams and players for the demo match.
export const TEAMS = [
  {
    name: 'Mumbai Mariners',
    players: [
      'Arjun Mehta', 'Kabir Shah', 'Rohan Iyer', 'Dev Malhotra', 'Ishan Kulkarni', 'Vivaan Rao',
      'Aditya Nair', 'Sameer Khan', 'Harsh Vora', 'Neel Desai', 'Farhan Ali',
    ],
  },
  {
    name: 'Bengaluru Blazers',
    players: [
      'Manav Reddy', 'Yash Gowda', 'Karan Bhat', 'Siddharth Menon', 'Ayaan Qureshi', 'Pranav Hegde',
      'Nikhil Shetty', 'Varun Pillai', 'Rehan Mirza', 'Om Prakash', 'Tejas Murthy',
    ],
  },
];

// Players 7-11 of each side bowl, in rotation.
export const bowlersOf = (team) => team.players.slice(6);

export function inningsSetup(inningsNo) {
  const cycle = Math.ceil(inningsNo / 2);
  const half = ((inningsNo - 1) % 2) + 1;
  const battingIndex = (cycle + half) % 2; // sides alternate who bats first
  return { cycle, half, batting: TEAMS[battingIndex], bowling: TEAMS[1 - battingIndex] };
}

export const ALL_PLAYERS = TEAMS.flatMap((t) => t.players);
