import { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  Radio,
  Users,
  Shield,
  Send,
  Terminal,
  MessageSquare,
  ChevronRight,
  Megaphone,
  Bot,
  User,
  Sun,
  Moon,
  Image,
  Camera,
  Map,
  Upload,
  Trophy,
  RefreshCw,
} from 'lucide-react';

const INITIAL_GATES = [
  { id: 'north', name: 'North Gate', capacity: 2000, currentCount: 1200, status: 'GREEN' },
  { id: 'south', name: 'South Gate', capacity: 2500, currentCount: 1900, status: 'AMBER' },
  { id: 'east', name: 'East Gate', capacity: 1500, currentCount: 1400, status: 'RED' },
  { id: 'west', name: 'West Gate', capacity: 2000, currentCount: 500, status: 'GREEN' },
];

const INITIAL_FEED = [
  {
    id: 1,
    text: 'System initialized. Monitoring crowd flow across all gates.',
    timestamp: new Date().toLocaleTimeString(),
    type: 'ai',
  },
];

const INITIAL_ADVISORY =
  'All gates operating normally. East gate showing heavy traffic. Consider West Gate for faster entry.';

const FAN_MESSAGES = [
  "North gate is totally blocked! Can't move at all.",
  'Walked right into the West stand, very fast entry.',
  'South gate is getting really crowded now.',
  'East gate is a nightmare, been waiting 20 mins.',
  'West gate is smooth sailing, recommend it!',
  'North gate queue has barely moved.',
  "There's a bottleneck near South gate food stalls.",
  'East gate security check is very slow today.',
  'Anyone know which gate is fastest right now?',
  'Just entered via West gate - zero wait time!',
  'North gate entry getting worse by the minute.',
  'South gate has improved a bit, moving slowly.',
  'The crowd near East gate is intense right now!',
  'West gate still the best option, people!',
  'Is North gate even open? Feels closed.',
];

const ORGANIZER_MESSAGES = [
  'Toss update: India won the toss and elected to bat first.',
  'Opening ceremony begins in 15 minutes at the main pavilion.',
  'Food stalls at West wing are now open with match-day specials.',
  'Please keep your tickets ready for verification at entry.',
  'Match begins at 2:30 PM. Gates close 30 minutes after start.',
  'VIP lounge access now available through South Gate only.',
  'India 45/0 after 5 overs - Rohit looking in great form.',
  'Weather update: Clear skies expected throughout the match.',
  'Wicket update: first breakthrough and crowd noise is rising.',
  'Halftime refreshments available at all concession stands.',
];

const IMAGE_REQUESTS = [
  {
    title: 'Stadium Hero',
    detail: 'A clean wide shot of the stadium exterior or seating bowl for the top visual area.',
    icon: Camera,
  },
  {
    title: 'Gate Photos',
    detail: 'North, South, East, and West gate photos so each crowd card can feel real.',
    icon: Image,
  },
  {
    title: 'Venue Map',
    detail: 'A map or top-down layout showing entrances, stands, parking, and walking routes.',
    icon: Map,
  },
  {
    title: 'Brand Assets',
    detail: 'Logo, sponsor marks, team colors, or match-day graphics for a polished command look.',
    icon: Upload,
  },
];

const CRICBUZZ_LIVE_MATCHES_URL = 'https://cricbuzz-live.vercel.app/v1/matches/live?type=international';
const CRICBUZZ_SCORE_URL = 'https://cric-api.vercel.app/s?id=';
const SCORE_POLL_MS = 30000;

function computeStatus(currentCount, capacity) {
  const pct = (currentCount / capacity) * 100;
  if (pct > 85) return 'RED';
  if (pct >= 60) return 'AMBER';
  return 'GREEN';
}

function cleanText(value) {
  return String(value ?? '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getMatchId(input) {
  const value = input.trim();
  if (!value) return '';
  const scorePathMatch = value.match(/live-cricket-scores\/(\d+)/);
  if (scorePathMatch) return scorePathMatch[1];
  const idParamMatch = value.match(/[?&]id=(\d+)/);
  if (idParamMatch) return idParamMatch[1];
  const firstNumber = value.match(/\d{4,}/);
  return firstNumber ? firstNumber[0] : value;
}

function normalizeLiveMatch(match) {
  const teams = Array.isArray(match?.teams) ? match.teams : [];
  return {
    id: match?.id ? String(match.id) : '',
    title: cleanText(match?.title || 'Live cricket match'),
    status: cleanText(match?.overview || 'Live from Cricbuzz'),
    venue: cleanText(match?.timeAndPlace?.place || match?.venue || ''),
    teams: teams.map((team) => ({
      name: cleanText(team?.team || team?.name),
      score: cleanText(team?.run || team?.score),
    })),
  };
}

function normalizeScoreData(data, fallbackMatchId) {
  const payload = data?.data || data;
  const teams = [];

  if (payload?.liveScore) {
    teams.push({ name: cleanText(payload.liveScore.split(' ')[0]), score: cleanText(payload.liveScore) });
  }

  if (Array.isArray(payload?.score)) {
    payload.score.forEach((entry) => {
      teams.push({
        name: cleanText(entry?.inning || entry?.team || entry?.name),
        score: cleanText(entry?.score || entry?.run || entry?.runs),
      });
    });
  }

  return {
    id: fallbackMatchId,
    title: cleanText(payload?.title || payload?.match || 'Cricbuzz live score'),
    status: cleanText(payload?.update || payload?.status || payload?.result || 'Fetching live score updates'),
    venue: cleanText(payload?.venue || payload?.timeAndPlace?.place || ''),
    teams: teams.filter((team) => team.name || team.score).slice(0, 2),
  };
}

export default function App() {
  const [theme, setTheme] = useState('light');
  const [gates, setGates] = useState(INITIAL_GATES);
  const [feed, setFeed] = useState(INITIAL_FEED);
  const [activeAdvisory, setActiveAdvisory] = useState(INITIAL_ADVISORY);
  const [agentLog, setAgentLog] = useState([
    { time: new Date().toLocaleTimeString(), msg: 'Agent online - crowd analysis engine ready.', level: 'info' },
  ]);
  const [userInput, setUserInput] = useState('');
  const [postType, setPostType] = useState('fan');
  const [imageNote, setImageNote] = useState('');
  const [imageRequestAnswer, setImageRequestAnswer] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [scoreInput, setScoreInput] = useState(() => localStorage.getItem('cricbuzzMatchId') || '');
  const [activeMatchId, setActiveMatchId] = useState(() => localStorage.getItem('cricbuzzMatchId') || '');
  const [scoreState, setScoreState] = useState({
    status: 'loading',
    match: null,
    error: '',
    lastUpdated: null,
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function addLog(msg, level = 'info') {
    setAgentLog((prev) => [...prev, { time: new Date().toLocaleTimeString(), msg, level }]);
  }

  function handleImageRequestSubmit(event) {
    event.preventDefault();
    const trimmed = imageNote.trim();
    if (!trimmed) return;
    setImageRequestAnswer(trimmed);
    setImageNote('');
    addLog('User provided image preferences.', 'info');
  }

  const fetchCricbuzzScore = useCallback(async () => {
    const matchId = getMatchId(activeMatchId);
    setScoreState((prev) => ({ ...prev, status: 'loading', error: '' }));

    try {
      if (matchId) {
        const response = await fetch(`${CRICBUZZ_SCORE_URL}${encodeURIComponent(matchId)}`);
        if (!response.ok) throw new Error(`Score endpoint returned ${response.status}`);
        const data = await response.json();
        const match = normalizeScoreData(data, matchId);
        if (!match.title && match.teams.length === 0) throw new Error('No score data found for that match ID');
        setScoreState({
          status: 'ready',
          match,
          error: '',
          lastUpdated: new Date(),
        });
        return;
      }

      const response = await fetch(CRICBUZZ_LIVE_MATCHES_URL);
      if (!response.ok) throw new Error(`Live matches endpoint returned ${response.status}`);
      const data = await response.json();
      const matches = data?.data?.matches || data?.matches || [];
      const liveMatch = matches.map(normalizeLiveMatch).find((match) => match.title || match.teams.length);
      if (!liveMatch) throw new Error('No live international matches found right now');
      setScoreState({
        status: 'ready',
        match: liveMatch,
        error: '',
        lastUpdated: new Date(),
      });
    } catch (error) {
      setScoreState({
        status: 'error',
        match: null,
        error: error instanceof Error ? error.message : 'Unable to fetch Cricbuzz score',
        lastUpdated: new Date(),
      });
    }
  }, [activeMatchId]);

  useEffect(() => {
    fetchCricbuzzScore();
    const interval = setInterval(fetchCricbuzzScore, SCORE_POLL_MS);
    return () => clearInterval(interval);
  }, [fetchCricbuzzScore]);

  const processWithAgent = useCallback(
    async (messageText) => {
      setIsProcessing(true);
      addLog('Processing incoming message...', 'info');
      await new Promise((resolve) => setTimeout(resolve, 1100));

      const lower = messageText.toLowerCase();
      let decision;

      if (lower.includes('north') && (lower.includes('block') || lower.includes('worse') || lower.includes('closed') || lower.includes('nightmare'))) {
        decision = {
          targetGate: 'north',
          countIncrease: 300,
          advisory: 'Heavy congestion at North Gate. Rerouting traffic to West Gate for faster entry.',
          action: 'REROUTE',
        };
      } else if (lower.includes('south') && (lower.includes('crowd') || lower.includes('bottleneck') || lower.includes('slow'))) {
        decision = {
          targetGate: 'south',
          countIncrease: 200,
          advisory: 'South Gate is experiencing high volume. Consider East or West Gate alternatives.',
          action: 'ADVISORY',
        };
      } else if (lower.includes('east') && (lower.includes('nightmare') || lower.includes('intense') || lower.includes('slow') || lower.includes('waiting'))) {
        decision = {
          targetGate: 'east',
          countIncrease: 150,
          advisory: 'East Gate is critically crowded. Please use West Gate immediately.',
          action: 'CRITICAL_REROUTE',
        };
      } else if (lower.includes('west') && (lower.includes('fast') || lower.includes('smooth') || lower.includes('zero') || lower.includes('best'))) {
        decision = {
          targetGate: 'west',
          countIncrease: -100,
          advisory: 'West Gate remains optimal. Directing additional traffic there.',
          action: 'CONFIRM_OPTIMAL',
        };
      } else {
        decision = {
          targetGate: null,
          countIncrease: 0,
          advisory: activeAdvisory,
          action: 'MONITOR',
        };
      }

      if (decision.targetGate) {
        setGates((prev) => {
          const updated = prev.map((gate) => {
            if (gate.id !== decision.targetGate) return gate;
            const newCount = Math.max(0, Math.min(gate.capacity, gate.currentCount + decision.countIncrease));
            return { ...gate, currentCount: newCount, status: computeStatus(newCount, gate.capacity) };
          });

          const redGates = updated.filter((gate) => gate.status === 'RED');
          const greenGates = updated.filter((gate) => gate.status === 'GREEN');
          if (redGates.length > 0) {
            const redNames = redGates.map((gate) => gate.name).join(', ');
            const bestGate = greenGates.length > 0 ? greenGates[0].name : 'an available alternative';
            setActiveAdvisory(`Alert: ${redNames} critically crowded. Please use ${bestGate} for fastest entry.`);
          }

          return updated;
        });

        addLog(
          `Decision: ${decision.action} for ${decision.targetGate}`,
          decision.action.includes('CRITICAL') ? 'error' : decision.action === 'REROUTE' ? 'warning' : 'info'
        );

        if (decision.action !== 'MONITOR') {
          const isAlert = decision.action.includes('CRITICAL') || decision.action === 'REROUTE';
          setFeed((prev) => [
            ...prev,
            {
              id: Date.now(),
              text: decision.advisory,
              timestamp: new Date().toLocaleTimeString(),
              type: 'ai',
              isAlert,
            },
          ]);
        }
      } else {
        addLog('No gate-specific action required. Continuing monitoring.', 'info');
      }

      setIsProcessing(false);
    },
    [activeAdvisory]
  );

  useEffect(() => {
    const interval = setInterval(() => {
      const randomMsg = FAN_MESSAGES[Math.floor(Math.random() * FAN_MESSAGES.length)];
      setFeed((prev) => [
        ...prev,
        { id: Date.now(), text: randomMsg, timestamp: new Date().toLocaleTimeString(), type: 'fan' },
      ]);
      processWithAgent(randomMsg);
    }, 8000);

    return () => clearInterval(interval);
  }, [processWithAgent]);

  useEffect(() => {
    let orgIdx = 0;
    const interval = setInterval(() => {
      const msg = ORGANIZER_MESSAGES[orgIdx % ORGANIZER_MESSAGES.length];
      orgIdx += 1;
      setFeed((prev) => [
        ...prev,
        { id: Date.now(), text: msg, timestamp: new Date().toLocaleTimeString(), type: 'organizer' },
      ]);
    }, 25000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setGates((prev) =>
        prev.map((gate) => {
          const fluctuation = Math.floor(Math.random() * 80) - 30;
          const newCount = Math.max(0, Math.min(gate.capacity, gate.currentCount + fluctuation));
          return { ...gate, currentCount: newCount, status: computeStatus(newCount, gate.capacity) };
        })
      );
    }, 5000);

    return () => clearInterval(interval);
  }, []);

  function handleSend() {
    const text = userInput.trim();
    if (!text) return;

    setFeed((prev) => [
      ...prev,
      { id: Date.now(), text, timestamp: new Date().toLocaleTimeString(), type: postType },
    ]);
    setUserInput('');

    if (postType === 'fan') {
      processWithAgent(text);
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleScoreSubmit(e) {
    e.preventDefault();
    const matchId = getMatchId(scoreInput);
    localStorage.setItem('cricbuzzMatchId', matchId);
    setActiveMatchId(matchId);
  }

  const totalPeople = gates.reduce((sum, gate) => sum + gate.currentCount, 0);
  const totalCapacity = gates.reduce((sum, gate) => sum + gate.capacity, 0);
  const avgOccupancy = Math.round((totalPeople / totalCapacity) * 100);
  const recommendedGate =
    gates
      .filter((gate) => gate.status === 'GREEN')
      .sort((a, b) => a.currentCount / a.capacity - b.currentCount / b.capacity)[0] ??
    gates.reduce((best, gate) => (gate.currentCount / gate.capacity < best.currentCount / best.capacity ? gate : best), gates[0]);
  const criticalCount = gates.filter((gate) => gate.status === 'RED').length;
  const topStatusLabel = criticalCount > 0 ? `${criticalCount} gate${criticalCount === 1 ? '' : 's'} critical` : 'All gates under control';

  return (
    <div className="app-container">
      <header className="header" id="header">
        <div className="header-left">
          <div className="header-logo">
            <Shield size={22} />
          </div>
          <div>
            <h1 className="header-title">GateFlow</h1>
            <p className="header-subtitle">Apple-style stadium advisory dashboard</p>
          </div>
        </div>

        <div className="header-right">
          <div className="stats-badge">
            <Users size={14} />
            <span className="stat-value">{totalPeople.toLocaleString()}</span> / {totalCapacity.toLocaleString()}
          </div>
          <div className="stats-badge">
            <Activity size={14} />
            Avg <span className="stat-value">{avgOccupancy}%</span>
          </div>
          <div className="live-badge" id="live-badge">
            <span className="live-dot" />
            Live AI
          </div>
          <button className="theme-toggle" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} title="Toggle light and dark mode">
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </header>

      <section className="hero-panel">
        <div className="hero-copy">
          <span className="eyebrow">Image help</span>
          <h2>What images can you use with GateFlow?</h2>
          <p>
            Tell the dashboard which stadium, gate, or event images are available. Use a simple description or paste an image URL — the UI will stay clean and user-friendly.
          </p>
          <form className="image-request-form" onSubmit={handleImageRequestSubmit}>
            <input
              className="image-request-input"
              type="text"
              placeholder="e.g. stadium hero shot, gate entrance photo, venue map"
              value={imageNote}
              onChange={(e) => setImageNote(e.target.value)}
            />
            <button className="image-request-btn" type="submit" disabled={!imageNote.trim()}>
              Save image details
            </button>
          </form>
          {imageRequestAnswer ? (
            <div className="image-request-feedback">
              <strong>Thanks! You can use:</strong>
              <p>{imageRequestAnswer}</p>
            </div>
          ) : null}
        </div>

        <div className="image-request-grid">
          {IMAGE_REQUESTS.map(({ title, detail, icon: Icon }) => (
            <div className="image-request-card" key={title}>
              <div className="image-request-icon">
                <Icon size={18} />
              </div>
              <h3>{title}</h3>
              <p>{detail}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="summary-grid">
        <div className="summary-card live-score-card">
          <div className="score-card-header">
            <span className="summary-label">Cricbuzz Live Score</span>
            <button className="score-refresh-btn" onClick={fetchCricbuzzScore} title="Refresh cricket score">
              <RefreshCw size={14} className={scoreState.status === 'loading' ? 'spin-soft' : ''} />
            </button>
          </div>
          {scoreState.match ? (
            <>
              <h2 className="summary-value score-title">
                <Trophy size={17} />
                {scoreState.match.title}
              </h2>
              <div className="score-teams">
                {scoreState.match.teams.length > 0 ? (
                  scoreState.match.teams.map((team, index) => (
                    <div className="score-team-row" key={`${team.name}-${index}`}>
                      <span>{team.name || `Team ${index + 1}`}</span>
                      <strong>{team.score || '-'}</strong>
                    </div>
                  ))
                ) : (
                  <div className="score-team-row">
                    <span>Current score</span>
                    <strong>Updating</strong>
                  </div>
                )}
              </div>
              <p className="summary-note">{scoreState.match.status}</p>
              <p className="score-meta">
                {scoreState.match.venue ? `${scoreState.match.venue} · ` : ''}
                Updated {scoreState.lastUpdated?.toLocaleTimeString() || 'now'}
              </p>
            </>
          ) : (
            <>
              <h2 className="summary-value score-title">
                <Trophy size={17} />
                Connect a Cricbuzz match
              </h2>
              <p className="summary-note">
                {scoreState.status === 'loading'
                  ? 'Checking Cricbuzz-backed live score feeds...'
                  : 'Paste a Cricbuzz match ID or live score link to show the exact live match here.'}
              </p>
              {scoreState.error && <p className="score-error">{scoreState.error}</p>}
            </>
          )}
          <form className="score-form" onSubmit={handleScoreSubmit}>
            <input
              className="score-input"
              value={scoreInput}
              onChange={(e) => setScoreInput(e.target.value)}
              placeholder="Cricbuzz match ID or link"
            />
            <button className="score-save-btn" type="submit">Use</button>
          </form>
        </div>

        <div className="summary-card">
          <span className="summary-label">Recommended Gate</span>
          <h2 className="summary-value">{recommendedGate.name}</h2>
          <p className="summary-note">
            {Math.round((recommendedGate.currentCount / recommendedGate.capacity) * 100)}% full, {recommendedGate.capacity - recommendedGate.currentCount} spots left
          </p>
        </div>

        <div className={`summary-card ${criticalCount > 0 ? 'alert' : 'accent'}`}>
          <span className="summary-label">AI Advisory</span>
          <h2 className="summary-value">{topStatusLabel}</h2>
          <p className="summary-note">{activeAdvisory}</p>
        </div>

        <div className="summary-card">
          <span className="summary-label">Live Crowd Pulse</span>
          <h2 className="summary-value">{avgOccupancy}% occupancy</h2>
          <p className="summary-note">
            {totalPeople.toLocaleString()} / {totalCapacity.toLocaleString()} total capacity
          </p>
        </div>
      </section>

      <section className="gates-grid" id="gates-section">
        {gates.map((gate) => {
          const pct = Math.round((gate.currentCount / gate.capacity) * 100);
          return (
            <div key={gate.id} className={`gate-card status-${gate.status}`} id={`gate-${gate.id}`}>
              <div className="gate-header">
                <span className="gate-name">{gate.name}</span>
                <span className={`gate-status-chip ${gate.status}`}>{gate.status}</span>
              </div>
              <div className="gate-stats">
                <span className={`gate-count ${gate.status}`}>{gate.currentCount.toLocaleString()}</span>
                <span className="gate-capacity">/ {gate.capacity.toLocaleString()}</span>
              </div>
              <div className="progress-track">
                <div className={`progress-fill ${gate.status}`} style={{ width: `${pct}%` }} />
              </div>
              <div className="gate-percent">{pct}% capacity</div>
            </div>
          );
        })}
      </section>

      <section className="bottom-grid" id="bottom-section">
        <div className="panel" id="feed-panel">
          <div className="panel-header">
            <div className="panel-title">
              <div className="panel-title-icon blue">
                <MessageSquare size={16} />
              </div>
              Live Chatter
            </div>
            <div className="panel-count">{feed.length} messages</div>
          </div>

          <div className="feed-container" id="feed-container">
            {feed.map((msg) => (
              <div key={msg.id} className={`chat-bubble ${msg.type}${msg.isAlert ? ' alert' : ''}`}>
                <div className="chat-meta">
                  {msg.type === 'ai' && <Bot size={12} />}
                  {msg.type === 'fan' && <User size={12} />}
                  {msg.type === 'organizer' && <Megaphone size={12} />}
                  <span className="chat-sender">
                    {msg.type === 'ai' ? 'AI Agent' : msg.type === 'organizer' ? 'Organizer' : 'Fan Report'}
                  </span>
                  {msg.type === 'organizer' && <span className="organizer-badge">Official</span>}
                  <span className="chat-time">{msg.timestamp}</span>
                </div>
                <div className="chat-text">{msg.text}</div>
              </div>
            ))}
          </div>

          <div className="chat-input-area">
            <div className="post-type-selector">
              <button className={`post-type-btn ${postType === 'fan' ? 'active' : ''}`} onClick={() => setPostType('fan')} id="btn-post-fan">
                Fan
              </button>
              <button className={`post-type-btn ${postType === 'organizer' ? 'active' : ''}`} onClick={() => setPostType('organizer')} id="btn-post-organizer">
                Organizer
              </button>
            </div>
            <input
              id="chat-input"
              className="chat-input"
              type="text"
              placeholder={postType === 'fan' ? 'Report crowd conditions...' : 'Post organizer update...'}
              value={userInput}
              onChange={(e) => setUserInput(e.target.value)}
              onKeyDown={handleKeyDown}
            />
            <button className="chat-send-btn" onClick={handleSend} id="btn-send" disabled={!userInput.trim()} aria-disabled={!userInput.trim()} title="Send message">
              <Send size={16} />
            </button>
          </div>
        </div>

        <div className="terminal-panel" id="terminal-panel">
          <div className="terminal-header">
            <div className="terminal-dots">
              <span className="terminal-dot red" />
              <span className="terminal-dot yellow" />
              <span className="terminal-dot green" />
            </div>
            <span className="terminal-title">agent_control_center.sh</span>
            {isProcessing ? <Radio size={14} className="spin-soft" /> : <Terminal size={14} />}
          </div>

          <div className="terminal-body">
            <div className="terminal-section">
              <div className="terminal-label">
                <span className="dot" />
                Active Advisory
              </div>
              <div className={`advisory-text ${activeAdvisory.toLowerCase().includes('alert') ? 'alert' : ''}`}>
                {activeAdvisory}
              </div>
            </div>

            <div className="terminal-section">
              <div className="terminal-label">
                <ChevronRight size={10} />
                Agent Activity Log
              </div>
              <div className="agent-log">
                {agentLog.slice(-12).map((entry, i) => (
                  <div className="log-entry" key={`${entry.time}-${i}`}>
                    <span className="log-time">[{entry.time}]</span>
                    <span className={`log-msg ${entry.level === 'warning' ? 'warning' : entry.level === 'error' ? 'error' : ''}`}>
                      {entry.msg}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
