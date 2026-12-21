export interface TeamConfig {
  code: string;
  name: string;
  color: string;
  accent: string;
  batters: string[];
  bowlers: string[];
}

export interface MatchConfig {
  id: string;
  title: string;
  shortTitle: string;
  series: string;
  venue: string;
  format: string;
  oversLimit: number;
  status: 'live' | 'upcoming' | 'completed';
  teamA: TeamConfig;
  teamB: TeamConfig;
}

export const DEMO_MATCH: MatchConfig = {
  id: 'demo',
  title: 'Mumbai Titans vs Bengaluru Blaze',
  shortTitle: 'MUM vs BLR',
  series: 'Premier T5 Live Challenge',
  venue: 'Wankhede Arena, Mumbai',
  format: 'T5',
  oversLimit: 5,
  status: 'live',
  teamA: {
    code: 'MUM',
    name: 'Mumbai Titans',
    color: '#0ea5e9',
    accent: '#38bdf8',
    batters: [
      'Rohit Verma',
      'Ishan Kulkarni',
      'Suryansh Rao',
      'Tilak Deshmukh',
      'Hardik Joshi',
      'Krunal Mehta',
      'Rohan Sawant',
      'Jasprit Patel',
      'Piyush Nair',
      'Arjun Shetty',
      'Akash Menon',
    ],
    bowlers: [
      'Jasprit Patel',
      'Hardik Joshi',
      'Arjun Shetty',
      'Piyush Nair',
      'Akash Menon',
    ],
  },
  teamB: {
    code: 'BLR',
    name: 'Bengaluru Blaze',
    color: '#ef4444',
    accent: '#fbbf24',
    batters: [
      'Virat Nair',
      'Devdutt Hegde',
      'Rajat Gowda',
      'Glenn Carter',
      'Dinesh Iyer',
      'Swapnil Bhat',
      'Karan Kapoor',
      'Harshal Reddy',
      'Yash Thakur',
      'Mohammed Rafi',
      'Varun Chawla',
    ],
    bowlers: [
      'Mohammed Rafi',
      'Harshal Reddy',
      'Yash Thakur',
      'Varun Chawla',
      'Swapnil Bhat',
    ],
  },
};

export const SECONDARY_MATCH: MatchConfig = {
  id: 'che-vs-kol',
  title: 'Chennai Kings vs Kolkata Knights',
  shortTitle: 'CHE vs KOL',
  series: 'Premier T5 Live Challenge',
  venue: 'Chepauk Stadium, Chennai',
  format: 'T5',
  oversLimit: 5,
  status: 'upcoming',
  teamA: {
    code: 'CHE',
    name: 'Chennai Kings',
    color: '#facc15',
    accent: '#eab308',
    batters: [
      'Ruturaj Pawar',
      'Devon Brooks',
      'Ajinkya More',
      'Shivam Dubey',
      'MS Rawat',
      'Ravindra Jadeja',
      'Deepak Rana',
      'Shardul Kulkarni',
      'Tushar Pandey',
      'Mahesh Solanki',
      'Matheesha Silva',
    ],
    bowlers: ['Deepak Rana', 'Shardul Kulkarni', 'Ravindra Jadeja', 'Mahesh Solanki', 'Tushar Pandey'],
  },
  teamB: {
    code: 'KOL',
    name: 'Kolkata Knights',
    color: '#a855f7',
    accent: '#f59e0b',
    batters: [
      'Shubman Bose',
      'Sunil Charles',
      'Shreyas Sen',
      'Nitish Pal',
      'Rinku Verma',
      'Andre Thomas',
      'Venkatesh Rao',
      'Harshit Malik',
      'Varun Das',
      'Mitchell Cole',
      'Vaibhav Gupta',
    ],
    bowlers: ['Mitchell Cole', 'Harshit Malik', 'Sunil Charles', 'Varun Das', 'Andre Thomas'],
  },
};

export const MATCHES: MatchConfig[] = [DEMO_MATCH, SECONDARY_MATCH];

export function getMatchConfig(matchId: string): MatchConfig | undefined {
  return MATCHES.find((m) => m.id === matchId);
}
