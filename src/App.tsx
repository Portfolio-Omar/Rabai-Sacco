import { useState } from 'react'
import {
  Activity, ArrowDownLeft, ArrowUpRight, Bell, BookOpen,
  CalendarDays, ChevronDown, CircleHelp, CreditCard, FileBarChart,
  HandCoins, LayoutDashboard, LogOut, Menu, Search, Settings,
  ShieldCheck, Users, Wallet, X
} from 'lucide-react'
import { isSupabaseConfigured } from './lib/supabase'

type Section = 'Overview' | 'Members' | 'Contributions' | 'Withdrawals' | 'Loans' | 'Transactions' | 'Reports' | 'Settings'

const navigation: { label: Section; icon: typeof LayoutDashboard; group: string }[] = [
  { label: 'Overview', icon: LayoutDashboard, group: 'WORKSPACE' },
  { label: 'Members', icon: Users, group: 'WORKSPACE' },
  { label: 'Contributions', icon: Wallet, group: 'MONEY MANAGEMENT' },
  { label: 'Withdrawals', icon: ArrowUpRight, group: 'MONEY MANAGEMENT' },
  { label: 'Loans', icon: HandCoins, group: 'MONEY MANAGEMENT' },
  { label: 'Transactions', icon: Activity, group: 'MONEY MANAGEMENT' },
  { label: 'Reports', icon: FileBarChart, group: 'INSIGHTS' },
  { label: 'Settings', icon: Settings, group: 'SYSTEM' },
]

const stats = [
  { label: 'Total members', value: '—', note: 'Member records', icon: Users, tone: 'green' },
  { label: 'Total savings', value: '—', note: 'Member contributions', icon: Wallet, tone: 'blue' },
  { label: 'Active loans', value: '—', note: 'Currently outstanding', icon: HandCoins, tone: 'orange' },
  { label: 'Available funds', value: '—', note: 'Calculated from ledger', icon: CreditCard, tone: 'violet' },
]

function App() {
  const [active, setActive] = useState<Section>('Overview')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [search, setSearch] = useState('')

  const pageTitle = active === 'Overview' ? 'Good morning, Administrator' : active
  const pageDescription = active === 'Overview'
    ? 'Here is what is happening in your SACCO today.'
    : `Manage your SACCO ${active.toLowerCase()} in one place.`

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><span>R</span></div>
          <div className="brand-copy"><strong>Rabai<span>.</span></strong><small>SACCO MANAGEMENT</small></div>
          <button className="icon-button sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X size={19} /></button>
        </div>

        <div className="workspace-switch">
          <div className="workspace-avatar">RS</div>
          <div className="workspace-text"><strong>Rabai Community</strong><small>Administrator workspace</small></div>
          <ChevronDown size={15} className="muted-icon" />
        </div>

        <nav className="side-nav">
          {['WORKSPACE', 'MONEY MANAGEMENT', 'INSIGHTS', 'SYSTEM'].map(group => (
            <div className="nav-group" key={group}>
              <p className="nav-label">{group}</p>
              {navigation.filter(item => item.group === group).map(item => {
                const Icon = item.icon
                return (
                  <button key={item.label} className={`nav-item ${active === item.label ? 'active' : ''}`} onClick={() => { setActive(item.label); setSidebarOpen(false) }}>
                    <Icon size={18} strokeWidth={1.8} />
                    <span>{item.label}</span>
                    {item.label === 'Withdrawals' && <span className="nav-dot" />}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon"><CircleHelp size={17} /></div>
            <strong>Need a hand?</strong>
            <p>Find help using your SACCO dashboard.</p>
            <button onClick={() => setActive('Settings')}>Help centre <ArrowUpRight size={13} /></button>
          </div>
          <div className="profile-row">
            <div className="profile-avatar">A</div>
            <div className="profile-info"><strong>Administrator</strong><small>Full access</small></div>
            <button className="icon-button" aria-label="Account menu"><LogOut size={17} /></button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button menu-toggle" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={21} /></button>
            <div className="breadcrumb"><span>Rabai SACCO</span><span className="crumb-slash">/</span><strong>{active}</strong></div>
          </div>
          <div className="topbar-actions">
            <label className="search-box"><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search anything..." /><kbd>⌘ K</kbd></label>
            <button className="icon-button notification-button" aria-label="Notifications"><Bell size={19} /><i /></button>
            <div className="topbar-divider" />
            <div className="topbar-user"><div className="profile-avatar small">A</div><ChevronDown size={15} className="muted-icon" /></div>
          </div>
        </header>

        <div className="page-content">
          <div className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> SACCO OVERVIEW</div>
              <h1>{pageTitle}</h1>
              <p className="page-subtitle">{pageDescription}</p>
            </div>
            <div className="date-pill"><CalendarDays size={16} /><span>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date())}</span></div>
          </div>

          {!isSupabaseConfigured && (
            <div className="setup-banner">
              <div className="setup-icon"><ShieldCheck size={19} /></div>
              <div className="setup-copy"><strong>Database connection pending</strong><span>Your dashboard is ready for setup. Connect the dedicated Supabase project to load real SACCO records.</span></div>
              <span className="setup-status">SETUP REQUIRED</span>
            </div>
          )}

          {active === 'Overview' ? (
            <>
              <div className="section-heading"><div><h2>At a glance</h2><p>Your SACCO's key figures in real time</p></div><button className="outline-button"><CalendarDays size={15} /> This month <ChevronDown size={14} /></button></div>
              <div className="stats-grid">
                {stats.map((stat, index) => {
                  const Icon = stat.icon
                  return <article className="stat-card" key={stat.label}>
                    <div className="stat-top"><span>{stat.label}</span><div className={`stat-icon ${stat.tone}`}><Icon size={18} /></div></div>
                    <strong className="stat-value">{stat.value}</strong>
                    <div className="stat-foot"><span className="stat-neutral">{stat.note}</span><span className="stat-index">0{index + 1}</span></div>
                  </article>
                })}
              </div>

              <div className="dashboard-grid">
                <section className="panel activity-panel">
                  <div className="panel-heading"><div><h2>Financial activity</h2><p>Contributions and repayments over time</p></div><button className="more-button">Last 6 months <ChevronDown size={14} /></button></div>
                  <div className="chart-empty"><div className="chart-illustration"><div className="chart-bars"><i /><i /><i /><i /><i /><i /><i /></div><div className="chart-baseline" /></div><strong>Your financial overview will appear here</strong><span>Once transactions are recorded, this chart will show your SACCO's activity.</span></div>
                  <div className="chart-legend"><span><i className="legend-dot savings-dot" /> Contributions</span><span><i className="legend-dot loans-dot" /> Loan repayments</span></div>
                </section>

                <section className="panel quick-panel">
                  <div className="panel-heading"><div><h2>Quick actions</h2><p>Common administrator tasks</p></div></div>
                  <div className="quick-actions">
                    <button onClick={() => setActive('Members')}><span className="quick-icon quick-green"><Users size={18} /></span><span><strong>Register member</strong><small>Add a new SACCO member</small></span><ArrowUpRight size={16} /></button>
                    <button onClick={() => setActive('Contributions')}><span className="quick-icon quick-blue"><Wallet size={18} /></span><span><strong>Record contribution</strong><small>Post a member payment</small></span><ArrowUpRight size={16} /></button>
                    <button onClick={() => setActive('Loans')}><span className="quick-icon quick-orange"><HandCoins size={18} /></span><span><strong>Manage loans</strong><small>Review loan applications</small></span><ArrowUpRight size={16} /></button>
                    <button onClick={() => setActive('Reports')}><span className="quick-icon quick-violet"><FileBarChart size={18} /></span><span><strong>View reports</strong><small>Track SACCO performance</small></span><ArrowUpRight size={16} /></button>
                  </div>
                </section>
              </div>

              <section className="panel recent-panel">
                <div className="panel-heading"><div><h2>Recent transactions</h2><p>The latest financial activity across your SACCO</p></div><button className="text-button" onClick={() => setActive('Transactions')}>View all <ArrowUpRight size={14} /></button></div>
                <div className="empty-state"><div className="empty-icon"><BookOpen size={21} /></div><strong>No transactions yet</strong><span>When you record contributions, repayments or withdrawals, they will appear here.</span></div>
              </section>
            </>
          ) : (
            <section className="module-placeholder panel">
              <div className="module-icon"><Activity size={24} /></div>
              <span className="module-kicker">RABAI SACCO WORKSPACE</span>
              <h2>{active} management</h2>
              <p>This module is part of the administrator workspace. We will connect it to the database and build its workflows next.</p>
              <button className="primary-button" onClick={() => setActive('Overview')}>Return to overview</button>
            </section>
          )}

          <footer className="page-footer"><span>© {new Date().getFullYear()} Rabai SACCO. All rights reserved.</span><span><i className="online-dot" /> Secure administrator workspace</span></footer>
        </div>
      </main>
    </div>
  )
}

export default App