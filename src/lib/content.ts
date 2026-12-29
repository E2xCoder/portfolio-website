export const focus = [
  {
    shot: 'security',
    side: 'left',
    title: 'Cybersecurity',
    text: 'I like to break things to understand them, and then make them better. SentinelAI, one of my security projects, reads Linux logs and finds attacks.',
    note: 'The attack is a simulation. After five wrong passwords, the address is blocked.',
  },
  {
    shot: 'cloud',
    side: 'right',
    title: 'Cloud',
    text: 'I build web apps and put them online, where anyone can use them. One is FitTrackMe: you create an account and log your workouts and meals.',
    note: 'The button sends a request to this site’s server and measures how long the answer takes.',
  },
  {
    shot: 'ai',
    side: 'left',
    title: 'AI',
    text: 'I build AI into my own projects. In SentinelAI it spots unusual log entries. In Roamora, my trip planner, it looks up opening hours and prices.',
    note: 'Draw a digit in the box. A small neural network tries to read it.',
  },
] as const;

export const projects = [
  {
    shot: 'show1',
    side: 'left',
    title: 'FitTrackMe',
    text: 'A fitness and nutrition tracker with accounts, workout logs and progress charts.',
    tech: ['Next.js', 'TypeScript', 'Prisma', 'Vercel'],
    image: '/board/fittrackme.webp',
    alt: 'FitTrackMe dashboard with a daily score, calories, protein and workout',
    link: 'https://fittrackme.com',
    action: 'Open the app',
  },
  {
    shot: 'show2',
    side: 'right',
    title: 'SentinelAI',
    text: 'Reads Linux logs as they arrive, finds attacks with rules and machine learning, explains the risk and can block the attacker through your firewall.',
    tech: ['Python', 'Machine learning', 'Linux', 'MITRE ATT&CK'],
    image: '/board/sentinelai.webp',
    alt: 'SentinelAI scan in a terminal: nine alerts, one critical, listed by risk score',
    link: 'https://github.com/E2xCoder/SentinelAI',
    action: 'View the code',
  },
  {
    shot: 'show3',
    side: 'left',
    title: 'Roamora',
    text: 'Give it a city and your dates. It checks places, opening hours, prices and weather, then plans every day of the trip.',
    tech: ['Next.js', 'TypeScript', 'Prisma', 'Ollama'],
    image: '/board/roamora.webp',
    alt: 'Roamora start page with fields for the destination, dates and preferences',
    link: 'https://github.com/E2xCoder/roamora',
    action: 'View the code',
  },
] as const;

export const more = [
  {
    title: 'Linux Firewall Automation',
    note: 'Manages UFW ports, blocked IPs and rules from one menu.',
    side: 'Python',
    link: 'https://github.com/E2xCoder/linux-firewall-automation',
  },
  {
    title: 'Password Strength Analyzer',
    note: 'Rates a password and its hash type: MD5, SHA-256, NTLM or bcrypt.',
    side: 'Python',
    link: 'https://github.com/E2xCoder/Password-Strength-Control',
  },
  {
    title: 'Network IP Monitoring',
    note: 'Logs every IP address change and sends a Telegram alert.',
    side: 'Bash',
    link: 'https://github.com/E2xCoder/Network-IP-Monitoring',
  },
];

export const certificates = [
  {
    title: 'Cybersecurity Fundamentals',
    side: 'IBM SkillsBuild',
    image: '/images/cert-ibm.png',
    size: [757, 469],
  },
  {
    title: 'Scan Systems with Nmap',
    side: 'Codecademy',
    image: '/nmap-cert.png',
    size: [764, 605],
  },
  {
    title: 'Introduction to Linux',
    side: 'Codecademy',
    image: '/images/cert-linux.jpg',
    size: [370, 293],
  },
  {
    title: 'Learn Bash Scripting',
    side: 'Codecademy',
    image: '/images/cert-bash.jpg',
    size: [567, 449],
  },
] as const;

/** Order matters: the board shows them in rows of four (two on phones). */
export const skills = [
  'Python', 'C++', 'TypeScript', 'Bash',
  'Linux', 'Nmap', 'Wireshark', 'Nikto',
  'Next.js', 'Prisma', 'MySQL', 'Vercel',
  'Ollama', 'Tableau', 'RStudio', 'Unreal Engine 5',
];

/** The most characters the contact form takes. The server refuses anything longer. */
export const contactLimits = { name: 100, email: 254, message: 10000 };
