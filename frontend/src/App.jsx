import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Activity, AlertTriangle, ArrowLeft, BarChart3, Bell, BookOpen, Bookmark, CheckCircle2, Clock3, Compass, Eye, EyeOff, FileText, Heart, History, LayoutDashboard, LogIn, LogOut, Menu, MessageSquare, Moon, PenLine, Search, Send, Settings, ShieldCheck, Sparkles, Sun, Tags, TrendingUp, Users, WandSparkles, X, Zap } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
const DEMO_ADMIN_EMAIL = import.meta.env.DEV ? import.meta.env.VITE_DEMO_ADMIN_EMAIL?.trim() || '' : '';
const DEMO_ADMIN_PASSWORD = import.meta.env.DEV ? import.meta.env.VITE_DEMO_ADMIN_PASSWORD || '' : '';
const HAS_DEMO_ADMIN_CREDENTIALS = Boolean(DEMO_ADMIN_EMAIL && DEMO_ADMIN_PASSWORD);
const LazyAnalyticsVisualization = lazy(() => import('./AnalyticsCharts'));

async function apiRequest(path, options = {}) {
  const token = localStorage.getItem('cms-token');
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.message || payload.errors?.[0]?.msg || 'Request failed');
  }

  return response.json();
}

function getChatSocketUrl() {
  const socketUrl = new URL(API_BASE, window.location.origin);
  socketUrl.protocol = socketUrl.protocol === 'https:' ? 'wss:' : 'ws:';
  socketUrl.pathname = '/ws/chat';
  socketUrl.search = '';
  socketUrl.hash = '';
  return socketUrl.toString();
}

function appendChatMessage(messages, message) {
  if (messages.some((item) => item.id === message.id)) return messages;
  return [...messages, message].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

function isStoredArticleDraft(value) {
  const form = value?.form;
  const quiz = form?.quiz;
  return Boolean(
    value &&
    value.version === 1 &&
    typeof value.savedAt === 'string' &&
    !Number.isNaN(Date.parse(value.savedAt)) &&
    form &&
    typeof form.title === 'string' &&
    typeof form.summary === 'string' &&
    typeof form.content === 'string' &&
    typeof form.tags === 'string' &&
    Array.isArray(form.categoryIds) &&
    typeof form.coverImage === 'string' &&
    (quiz === null || (
      quiz &&
      Array.isArray(quiz.questions) &&
      quiz.questions.every((question) =>
        question &&
        typeof question.prompt === 'string' &&
        Array.isArray(question.options) &&
        question.options.every((option) => typeof option === 'string') &&
        Number.isInteger(question.correctOptionIndex)
      )
    ))
  );
}

function readStoredArticleDraft(storageKey) {
  try {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return { draft: null, error: '' };
    const parsed = JSON.parse(saved);
    if (!isStoredArticleDraft(parsed)) {
      return { draft: null, error: 'A saved local draft could not be read. It has been left untouched.' };
    }
    return { draft: parsed, error: '' };
  } catch {
    return { draft: null, error: 'Could not access the saved local draft in this browser.' };
  }
}

function getCloudAutosavePayload(form) {
  const title = form.title.trim();
  const content = form.content.trim();
  const summary = form.summary.trim();
  const tags = form.tags.split(',').map((tag) => tag.trim()).filter(Boolean);
  const categoryIds = form.categoryIds;
  const coverImage = form.coverImage.trim();

  if (
    title.length < 4 ||
    title.length > 180 ||
    content.length < 30 ||
    content.length > 100000 ||
    summary.length > 500 ||
    tags.length > 20 ||
    tags.some((tag) => tag.length > 50) ||
    categoryIds.length > 10 ||
    categoryIds.some((categoryId) => typeof categoryId !== 'string')
  ) return null;

  if (coverImage) {
    try {
      if (!['http:', 'https:'].includes(new URL(coverImage).protocol)) return null;
    } catch {
      return null;
    }
  }

  if (form.quiz) {
    const questions = form.quiz.questions;
    if (
      !Array.isArray(questions) ||
      questions.length < 1 ||
      questions.length > 20 ||
      questions.some((question) =>
        question.prompt.trim().length < 5 ||
        question.prompt.length > 300 ||
        question.options.length < 2 ||
        question.options.length > 6 ||
        question.options.some((option) => !option.trim() || option.length > 200) ||
        !Number.isInteger(question.correctOptionIndex) ||
        question.correctOptionIndex < 0 ||
        question.correctOptionIndex >= question.options.length
      )
    ) return null;
  }

  return { ...form, title, summary, content, tags, categoryIds, coverImage };
}

function App() {
  const [token, setToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') || localStorage.getItem('cms-token') || '');
  const [user, setUser] = useState(null);
  const [themeMode, setThemeMode] = useState(() => {
    const savedTheme = localStorage.getItem('signal-theme');
    return ['system', 'light', 'dark'].includes(savedTheme) ? savedTheme : 'light';
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const [accent, setAccent] = useState(() => {
    const savedAccent = localStorage.getItem('signal-accent');
    return ['sage', 'violet', 'ocean', 'berry'].includes(savedAccent) ? savedAccent : 'sage';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const oauthAuthPending = useRef(Boolean(new URLSearchParams(window.location.hash.slice(1)).get('token')));
  const navigate = useNavigate();
  const location = useLocation();
  const theme = themeMode === 'system' ? systemPrefersDark ? 'dark' : 'light' : themeMode;

  useEffect(() => {
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
    const updateSystemTheme = () => setSystemPrefersDark(colorScheme.matches);
    colorScheme.addEventListener('change', updateSystemTheme);
    return () => colorScheme.removeEventListener('change', updateSystemTheme);
  }, []);

  useEffect(() => {
    localStorage.setItem('signal-theme', themeMode);
    localStorage.setItem('signal-accent', accent);
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.accent = accent;
  }, [themeMode, theme, accent]);

  useEffect(() => {
    const fragment = new URLSearchParams(location.hash.slice(1));
    if (!fragment.get('token')) return;
    navigate({ pathname: location.pathname, search: location.search }, { replace: true });
  }, [location.hash, location.pathname, location.search, navigate]);

  useEffect(() => {
    if (token) {
      localStorage.setItem('cms-token', token);
    } else {
      localStorage.removeItem('cms-token');
    }
  }, [token]);

  useEffect(() => {
    if (!oauthAuthPending.current || !user) return;
    oauthAuthPending.current = false;
    navigate(user.role === 'reader' ? '/for-you' : user.role === 'admin' ? '/admin' : '/author', { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    let cancelled = false;
    if (!token) {
      return undefined;
    }
    apiRequest('/auth/me')
      .then((payload) => {
        if (!cancelled) setUser(payload.user);
      })
      .catch(() => {
        if (!cancelled) {
          setToken('');
          setUser(null);
        }
      });
    return () => { cancelled = true; };
  }, [token]);

  function handleLogout() {
    localStorage.removeItem('cms-token');
    setToken('');
    setUser(null);
    navigate('/');
  }

  function handleLogin(nextToken) {
    localStorage.setItem('cms-token', nextToken);
    setToken(nextToken);
  }

  const isAuthPage = ['/auth', '/forgot-password', '/reset-password'].includes(location.pathname);
  const readerLinks = user?.role === 'admin' || !token ? [] : [
    { to: '/app', label: 'Home', icon: LayoutDashboard },
    ...(token ? [{ to: '/for-you', label: 'For you', icon: Sparkles }] : []),
    { to: '/trending', label: 'Trending', icon: TrendingUp },
    { to: '/explore', label: 'Explore', icon: Compass },
    { to: '/categories', label: 'Categories', icon: Tags },
    { to: '/authors', label: 'Authors', icon: Users },
    ...(token ? [
    { to: '/reader/analytics', label: 'Reading insights', icon: Activity },
    { to: '/saved', label: 'Saved articles', icon: Bookmark },
    { to: '/history', label: 'Reading history', icon: History },
    ] : []),
  ];
  const workspaceLinks = user?.role === 'admin' || !token
    ? [
      { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/admin/articles', label: 'Posts', icon: FileText },
      { to: '/admin/categories', label: 'Categories', icon: Tags },
      { to: '/admin/users', label: 'Users', icon: Users },
      { to: '/admin/reports', label: 'Reports & comments', icon: MessageSquare },
      { to: '/admin/review', label: 'Review queue', icon: ShieldCheck },
      { to: '/admin/abuse', label: 'Abuse signals', icon: AlertTriangle },
      { to: '/admin/audit', label: 'Audit history', icon: History },
      { to: '/admin/settings', label: 'Settings', icon: Settings },
    ]
    : ['author', 'admin'].includes(user?.role)
      ? [
        { to: '/author', label: 'Author overview', icon: BarChart3 },
        { to: '/author/articles', label: 'My articles', icon: FileText },
        { to: '/author/new', label: 'Write an article', icon: PenLine },
        { to: '/author/analytics', label: 'Analytics', icon: Activity },
        { to: '/author/freshness', label: 'Freshness alerts', icon: Clock3 },
      ]
      : [];
  const utilityLinks = user?.role === 'admin' || !token ? [] : [
    { to: '/ai-tools', label: 'AI tools', icon: WandSparkles },
    ...(token ? [
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/settings', label: 'Settings', icon: Settings },
    ] : []),
  ];
  const communityLinks = token ? [
    { to: '/members', label: 'Members', icon: Users },
    { to: '/messages', label: 'Messages', icon: MessageSquare },
  ] : [];
  const isAdminDashboard = user?.role === 'admin' && ['/app', '/admin'].includes(location.pathname);
  const profileName = isAdminDashboard ? 'Admin' : user?.name || 'Account';

  if (location.pathname === '/') {
    return <LandingPage user={user} token={token} theme={theme} setThemeMode={setThemeMode} />;
  }

  return (
    <div className={`app-shell${isAuthPage ? ' auth-shell' : ''}`} data-theme={theme}>
      {!isAuthPage && (
        <aside className={`app-sidebar${mobileMenuOpen ? ' open' : ''}`}>
          <Link to="/" className="brand-wrap sidebar-brand" onClick={() => setMobileMenuOpen(false)}>
            <div className="brand-mark">C</div>
            <div><div className="brand-name">ContentCMS</div><div className="brand-subtitle">Create • Manage • Grow</div></div>
          </Link>
          <nav className="sidebar-nav" aria-label="Workspace navigation">
            {readerLinks.length > 0 && <><span className="nav-section-label">DISCOVER</span>{readerLinks.map((item) => <SidebarLink key={item.to} item={item} onNavigate={() => setMobileMenuOpen(false)} />)}</>}
            {workspaceLinks.length > 0 && <>{user?.role !== 'admin' && token && <span className="nav-section-label">WORKSPACE</span>}{workspaceLinks.map((item) => <SidebarLink key={`${item.to}-${item.label}`} item={item} onNavigate={() => setMobileMenuOpen(false)} />)}</>}
            {communityLinks.length > 0 && <><span className="nav-section-label">COMMUNITY</span>{communityLinks.map((item) => <SidebarLink key={item.to} item={item} onNavigate={() => setMobileMenuOpen(false)} />)}</>}
            {utilityLinks.length > 0 && <span className="nav-section-label">TOOLS</span>}
            {utilityLinks.map((item) => <SidebarLink key={item.to} item={item} onNavigate={() => setMobileMenuOpen(false)} />)}
            {!isAuthPage && <AppearanceControls themeMode={themeMode} onThemeModeChange={setThemeMode} accent={accent} onAccentChange={setAccent} />}
          </nav>
          <div className="sidebar-promo">
            <Sparkles size={17} />
            <strong>Make every story count</strong>
            <span>Explore AI-powered editorial tools.</span>
            <Link to="/ai-tools" className="text-link">Explore tools</Link>
          </div>
        </aside>
      )}

      <div className="workspace-main">
        <header className="topbar">
          <button type="button" className="mobile-menu-button ghost-button" aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
          {!isAuthPage && (
            <form className="global-search" onSubmit={(event) => { event.preventDefault(); navigate(`/search?q=${encodeURIComponent(searchQuery)}`); }}>
              <Search size={17} aria-hidden="true" />
              <input aria-label="Search articles" placeholder="Search stories, topics, authors..." value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} />
              <button type="submit" aria-label="Submit search"><Search size={16} /></button>
            </form>
          )}
          <div className="topbar-actions">
            {isAuthPage && <ThemeToggleButton className="auth-theme-toggle" theme={theme} onToggle={() => setThemeMode(theme === 'light' ? 'dark' : 'light')} />}
            {token && <Link to="/notifications" className="ghost-button notification-link" aria-label="Notifications"><Bell size={17} /></Link>}
            {token ? (
              <div className="profile-menu">
                <Link to="/settings" className="profile-chip">
                  <span className="avatar-circle">{(isAdminDashboard ? 'A' : user?.name || 'U').slice(0, 1).toUpperCase()}</span>
                  <span className="profile-identity"><strong>{profileName}</strong><small>{user?.role || 'Member'}</small></span>
                </Link>
                <button type="button" className="ghost-button logout-button" onClick={handleLogout} aria-label="Logout"><LogOut size={16} /></button>
              </div>
            ) : ['/app', '/admin'].includes(location.pathname) || location.pathname.startsWith('/admin/') ? (
              <>
                <Link to="/notifications" className="ghost-button notification-link" aria-label="Notifications"><Bell size={17} /><span className="notification-count">3</span></Link>
                <Link to="/auth" className="profile-chip dashboard-profile-chip" aria-label="Open account">
                  <span className="avatar-circle"><ShieldCheck size={16} /></span>
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </Link>
              </>
            ) : (
              <Link to="/auth" className="primary-button"><LogIn size={16} />Login</Link>
            )}
          </div>
        </header>

        <div className="workspace-grid">
          <div className="workspace-route">
            <Routes>
              <Route path="/app" element={!token || user?.role === 'admin' ? <AdminDashboardPage user={user} /> : <HomePage user={user} />} />
              <Route path="/auth" element={<AuthPage onLogin={handleLogin} />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/article/:id" element={<ArticlePage token={token} />} />
              <Route path="/for-you" element={<ArticleCollectionPage title="For you" endpoint="/recommendations" authenticated />} />
              <Route path="/trending" element={<ArticleCollectionPage title="Trending now" endpoint="/trending" />} />
              <Route path="/explore" element={<SearchPage />} />
              <Route path="/search" element={<SearchPage key={location.search} />} />
              <Route path="/categories" element={<CategoriesPage />} />
              <Route path="/categories/:id" element={<SearchPage key={location.pathname} />} />
              <Route path="/authors" element={<AuthorsPage />} />
              <Route path="/authors/:id" element={<AuthorProfilePage />} />
              <Route path="/members" element={token ? <MembersPage user={user} /> : <AccessNotice message="Sign in to browse member profiles." />} />
              <Route path="/members/:id" element={token ? <MemberProfilePage key={location.pathname} user={user} /> : <AccessNotice message="Sign in to view this member profile." />} />
              <Route path="/messages" element={token ? <MessagesPage key="messages-inbox" user={user} /> : <AccessNotice message="Sign in to view your messages." />} />
              <Route path="/messages/:id" element={token ? <MessagesPage key={location.pathname} user={user} /> : <AccessNotice message="Sign in to start a chat." />} />
              <Route path="/saved" element={<ArticleCollectionPage title="Saved articles" endpoint="/me/bookmarks" authenticated />} />
              <Route path="/history" element={<ArticleCollectionPage title="Reading history" endpoint="/me/history" authenticated />} />
              <Route path="/reader/analytics" element={<ReaderAnalyticsPage user={user} />} />
              <Route path="/notifications" element={<NotificationsPage user={user} />} />
              <Route path="/settings" element={<SettingsPage user={user} />} />
              <Route path="/author" element={<AuthorDashboardPage user={user} />} />
              <Route path="/author/articles" element={<AuthorArticlesPage user={user} />} />
              <Route path="/author/new" element={<ArticleEditorPage key={`${location.pathname}:${user?.id || 'loading'}`} user={user} token={token} />} />
              <Route path="/author/edit/:id" element={<ArticleEditorPage key={`${location.pathname}:${user?.id || 'loading'}`} user={user} token={token} />} />
              <Route path="/author/analytics" element={<AuthorAnalyticsPage user={user} />} />
              <Route path="/author/freshness" element={<FreshnessPage />} />
              <Route path="/ai-tools" element={<AIToolsPage />} />
              <Route path="/admin" element={<AdminDashboardPage user={user} />} />
              <Route path="/admin/review" element={<ReviewQueuePage />} />
              <Route path="/admin/articles" element={<AdminArticlesPage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/admin/categories" element={<AdminTaxonomyPage />} />
              <Route path="/admin/reports" element={<AdminReportsPage />} />
              <Route path="/admin/abuse" element={<AdminAbusePage />} />
              <Route path="/admin/audit" element={<AuditPage />} />
              <Route path="/admin/settings" element={<AdminSettingsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </div>
          {!isAuthPage && <WorkspaceRail user={user} />}
        </div>
      </div>
    </div>
  );
}

function AppearanceControls({ themeMode, onThemeModeChange, accent, onAccentChange }) {
  const themes = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];
  const accents = [
    { value: 'sage', label: 'Sage' },
    { value: 'violet', label: 'Violet' },
    { value: 'ocean', label: 'Ocean' },
    { value: 'berry', label: 'Berry' },
  ];

  return (
    <section className="sidebar-appearance" aria-label="Appearance settings">
      <span className="appearance-title">APPEARANCE</span>
      <div className="appearance-theme-options" role="group" aria-label="Theme">
        {themes.map((option) => (
          <button
            key={option.value}
            type="button"
            className={themeMode === option.value ? 'active' : ''}
            onClick={() => onThemeModeChange(option.value)}
            aria-pressed={themeMode === option.value}
          >
            {option.label}
          </button>
        ))}
      </div>
      <div className="appearance-accent-options" role="group" aria-label="Accent color">
        {accents.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`accent-swatch accent-swatch-${option.value}${accent === option.value ? ' active' : ''}`}
            onClick={() => onAccentChange(option.value)}
            aria-label={`${option.label} accent`}
            aria-pressed={accent === option.value}
            title={`${option.label} accent`}
          />
        ))}
      </div>
    </section>
  );
}

function ThemeToggleButton({ theme, onToggle, className = 'landing-theme-toggle' }) {
  return (
    <button
      type="button"
      className={className}
      onClick={onToggle}
      aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
      title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
    >
      {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
      <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
    </button>
  );
}

function LandingPage({ user, token, theme, setThemeMode }) {
  const appPath = !token ? '/app' : user?.role === 'admin' ? '/admin' : user?.role === 'author' ? '/author' : '/app';

  return (
    <main className="landing-page" data-theme={theme}>
      <section className="cms-hero">
        <header className="landing-nav">
          <Link to="/" className="landing-brand cms-brand" aria-label="ContentCMS home">
            <span className="cms-brand-mark"><span /><span /><span /></span>
            <span className="cms-brand-text">Content<span>CMS</span><small>Create • Manage • Grow</small></span>
          </Link>
          <nav className="cms-nav" aria-label="Main navigation">
            <a href="#features">Features</a>
            <a href="#about">About</a>
            <a href="#how-it-works">How it works</a>
            <a href="#contact">Contact</a>
          </nav>
          <div className="landing-nav-actions">
            <ThemeToggleButton theme={theme} onToggle={() => setThemeMode(theme === 'light' ? 'dark' : 'light')} />
            {!token && <Link to="/auth" className="cms-login">Sign in</Link>}
            <Link to={token ? appPath : '/auth'} className="landing-enter cms-signup">Start for free <span aria-hidden="true">→</span></Link>
          </div>
        </header>

        <div className="cms-hero-content">
          <article className="cms-copy">
            <span className="cms-eyebrow"><Sparkles size={15} /> THE EDITORIAL WORKSPACE</span>
            <h1>Make room for <em>great content.</em></h1>
            <p>Plan, create, review and publish from one calm, connected workspace. ContentCMS gives your team the tools to do its best work.</p>
            <div className="landing-actions">
              <Link to={token ? appPath : '/auth'} className="landing-primary cms-primary">Explore ContentCMS <span aria-hidden="true">→</span></Link>
              <a href="#features" className="landing-secondary cms-demo">See what you can do <span aria-hidden="true">↓</span></a>
            </div>
            <div className="cms-proof-row">
              <span><CheckCircle2 size={15} /> Built for real editorial workflows</span>
              <span><ShieldCheck size={15} /> Thoughtful moderation tools</span>
            </div>
          </article>

          <div className="cms-hero-visual">
            <img src="/contentcms-hero.jpeg" alt="Colorful CMS letters representing a creative content management system" />
            <div className="cms-image-note"><span className="cms-image-note-mark">C</span><span><strong>Ideas to impact</strong><small>Every story, in good hands.</small></span></div>
            <span className="cms-image-caption">CREATE WITH CLARITY</span>
          </div>
        </div>
        <div className="cms-hero-bottom">
          <span>ONE WORKSPACE, FROM FIRST IDEA TO PUBLISHED STORY</span>
          <a href="#features" aria-label="Scroll to features">↓</a>
        </div>
      </section>

      <section className="cms-feature-section" id="features">
        <div className="cms-section-heading">
          <span>LESS BUSYWORK. MORE GOOD WORK.</span>
          <h2>Everything your content needs,<br />all in one place.</h2>
          <p>Bring your publishing workflow together with practical tools for creators and the people who support them.</p>
        </div>
        <div className="cms-feature-grid">
          <article className="cms-feature-card">
            <span className="cms-feature-icon"><PenLine size={21} /></span>
            <span className="cms-feature-index">01 / CREATE</span>
            <h3>A better place to write</h3>
            <p>Shape drafts, organize ideas and keep every article moving forward.</p>
          </article>
          <article className="cms-feature-card">
            <span className="cms-feature-icon blue"><ShieldCheck size={21} /></span>
            <span className="cms-feature-index">02 / REVIEW</span>
            <h3>Review with confidence</h3>
            <p>Clear moderation workflows help teams keep quality and trust in focus.</p>
          </article>
          <article className="cms-feature-card">
            <span className="cms-feature-icon green"><Zap size={21} /></span>
            <span className="cms-feature-index">03 / PUBLISH</span>
            <h3>Publish without friction</h3>
            <p>Manage content status and take stories from draft to live with ease.</p>
          </article>
          <article className="cms-feature-card">
            <span className="cms-feature-icon orange"><TrendingUp size={21} /></span>
            <span className="cms-feature-index">04 / LEARN</span>
            <h3>Understand what works</h3>
            <p>See useful engagement signals and make more informed decisions.</p>
          </article>
        </div>
      </section>

      <section className="cms-about" id="about">
        <div className="cms-about-copy">
          <span className="cms-section-kicker">MADE FOR THE WHOLE TEAM</span>
          <h2>Good publishing is a team effort.</h2>
          <p>ContentCMS brings authors, editors and administrators into the same clear process—so every contribution has a path from idea to audience.</p>
          <Link to={appPath} className="cms-about-button">Take a look inside <span>→</span></Link>
        </div>
        <div className="cms-about-panel">
          <div className="cms-about-panel-header"><span>THE CONTENT CYCLE</span><span className="cms-live-dot">CONNECTED</span></div>
          <div className="cms-cycle-row"><span className="cms-cycle-number">01</span><span className="cms-cycle-icon"><PenLine size={18} /></span><span><strong>Create</strong><small>Give good ideas a place to grow</small></span><CheckCircle2 size={17} /></div>
          <div className="cms-cycle-row"><span className="cms-cycle-number">02</span><span className="cms-cycle-icon"><ShieldCheck size={18} /></span><span><strong>Review</strong><small>Keep quality and trust in view</small></span><CheckCircle2 size={17} /></div>
          <div className="cms-cycle-row"><span className="cms-cycle-number">03</span><span className="cms-cycle-icon"><Send size={18} /></span><span><strong>Publish</strong><small>Share your work with the world</small></span><CheckCircle2 size={17} /></div>
          <div className="cms-panel-footer"><span>One thoughtful workflow</span><span>→</span></div>
        </div>
      </section>

      <section className="cms-steps" id="how-it-works">
        <div className="cms-steps-heading"><span>GET STARTED, STAY IN FLOW</span><h2>Simple from day one.</h2><p>Everything you need to get moving, without a complicated setup.</p></div>
        <div className="cms-step"><b>1</b><Users size={23} /><h3>Join your workspace</h3><p>Set up your account</p></div>
        <div className="cms-step"><b>2</b><PenLine size={23} /><h3>Build your workflow</h3><p>Create and review</p></div>
        <div className="cms-step"><b>3</b><Activity size={23} /><h3>Publish with purpose</h3><p>Share and learn</p></div>
      </section>

      <footer className="cms-footer" id="contact">
        <Link to="/" className="landing-brand cms-brand">
          <span className="cms-brand-mark"><span /><span /><span /></span>
          <span className="cms-brand-text">Content<span>CMS</span><small>Create • Manage • Grow</small></span>
        </Link>
        <span className="cms-footer-note">Thoughtful tools for the stories you want to tell.</span>
        <nav aria-label="Footer navigation"><a href="#features">Features</a><a href="#about">About</a><Link to="/auth">Sign in</Link></nav>
        <small>© {new Date().getFullYear()} ContentCMS</small>
      </footer>
    </main>
  );
}

function LandingIllustration() {
  return (
    <svg className="landing-illustration" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="landing-wall" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e9f8ff" />
          <stop offset="1" stopColor="#b9e3f7" />
        </linearGradient>
        <linearGradient id="landing-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4e3bf" />
          <stop offset="1" stopColor="#e6c997" />
        </linearGradient>
        <pattern id="landing-dots" width="28" height="28" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="2" fill="#ffffff" opacity=".55" />
        </pattern>
      </defs>
      <rect width="1600" height="900" fill="url(#landing-wall)" />
      <path d="M0 0h1600v122H0z" fill="#f8fcff" opacity=".72" />
      <path d="M0 690h1600v210H0z" fill="url(#landing-floor)" />
      <path d="M0 685h1600" stroke="#d3bd96" strokeWidth="8" />
      <path d="M90 88h320l-84 54H90zM490 85h220l-78 48H430zM880 75h350l-104 61H827z" fill="#d2edfa" stroke="#97cce5" strokeWidth="7" strokeLinejoin="round" />
      <rect x="1240" y="115" width="290" height="350" rx="34" fill="#4aabdf" />
      <rect x="1257" y="132" width="256" height="316" rx="25" fill="url(#landing-dots)" />
      <path d="M1296 182c52-76 83 63 130-4s69-54 80-10M1285 244c53-74 85 60 136-9s72-48 83-6" fill="none" stroke="#ffcf4f" strokeWidth="18" strokeLinecap="round" />
      <rect x="875" y="208" width="250" height="190" rx="30" fill="#152f55" />
      <path d="M900 340c29-72 72-15 93-78s73-42 102 2 65 21 80-20v123H900z" fill="#24a4e7" />
      <circle cx="963" cy="270" r="23" fill="#64c8f3" />
      <circle cx="1051" cy="300" r="15" fill="#64c8f3" />
      <circle cx="1096" cy="262" r="13" fill="#64c8f3" />
      <rect x="563" y="300" width="200" height="160" rx="22" fill="#f4d2ec" stroke="#d58bc4" strokeWidth="7" />
      <path d="M570 340h186M570 378h186M570 416h186M610 305v150M650 305v150M690 305v150M730 305v150" stroke="#d88dc5" strokeWidth="4" opacity=".8" />
      <circle cx="790" cy="404" r="66" fill="#ffffff" opacity=".8" />
      <circle cx="790" cy="404" r="48" fill="#51c2d0" />
      <path d="M744 397c25-26 64-26 92 0M751 421c23 23 54 25 79 0" fill="none" stroke="#ffe46a" strokeWidth="13" strokeLinecap="round" />
      <path d="M104 330c-60-48-36-129 25-132 0-77 87-98 120-30 65-10 97 52 66 103 41 45 4 106-54 103H137c-44 0-64-22-33-44z" fill="#f25d3f" />
      <path d="M96 287c-34-40-8-92 32-89-3-57 63-75 87-28 47-8 71 38 46 74 31 33 4 74-38 74H124c-28 0-47-10-28-31z" fill="#e5549a" />
      <rect y="640" width="1600" height="56" fill="#f6e5c4" />
      <ellipse cx="535" cy="728" rx="356" ry="38" fill="#c59e68" opacity=".28" />
      <ellipse cx="1158" cy="738" rx="370" ry="42" fill="#c59e68" opacity=".28" />
      <path d="M0 626c208-40 410-15 590 28 218 51 469 37 700-16 120-27 214-43 310-20v78H0z" fill="#fff1d2" />
      <path d="M725 640h570l-48 49H760z" fill="#a96c45" />
      <path d="M795 689l-30 168M1238 689l45 168" stroke="#89573c" strokeWidth="18" strokeLinecap="round" />
      <path d="M258 666l350 10-12 30-350-12z" fill="#40526a" />
      <path d="M288 669l296 9-9 17-296-9z" fill="#a9bfce" />
      <path d="M394 454c-12-52 10-96 52-103 43-7 75 28 65 75l-11 38z" fill="#402a2c" />
      <ellipse cx="448" cy="438" rx="47" ry="58" fill="#9d5a42" />
      <path d="M402 428c-4-48 23-83 62-79 32 4 45 23 48 52-26-12-35-29-39-45-7 27-35 42-71 43z" fill="#211e27" />
      <path d="M366 568c24-68 139-76 173-4l34 106H338z" fill="#44a6db" />
      <path d="M364 571c-37 16-61 47-82 74l-84-5c-19-1-24 19-4 28l108 22c18 4 37-3 50-17l38-43" fill="#9d5a42" />
      <path d="M356 662l-23 96M525 665l34 91" stroke="#27364d" strokeWidth="28" strokeLinecap="round" />
      <path d="M750 494c-5-47 20-84 61-85 39 0 64 34 56 77l-9 26-101 2z" fill="#30202a" />
      <ellipse cx="807" cy="470" rx="45" ry="54" fill="#c47a59" />
      <path d="M762 464c6-53 34-82 76-69 27 9 38 29 32 54-22-6-44-24-51-44-5 25-30 43-57 46z" fill="#1f202b" />
      <path d="M755 545c25-37 89-39 117-2l34 109H714z" fill="#eb72bd" />
      <path d="M758 558l-68 79-47 2M850 561l51 82" fill="none" stroke="#c47a59" strokeWidth="22" strokeLinecap="round" />
      <path d="M753 648l-15 121M853 648l33 119" stroke="#34465a" strokeWidth="22" strokeLinecap="round" />
      <path d="M1072 512c-7-51 17-88 60-92 47-4 72 35 59 81l-10 37-99 4z" fill="#29212a" />
      <ellipse cx="1127" cy="486" rx="46" ry="56" fill="#a7664d" />
      <path d="M1082 478c2-48 28-79 68-72 31 5 46 25 43 54-25-3-43-17-55-39-8 27-28 43-56 49z" fill="#252127" />
      <path d="M1058 563c28-50 120-60 158-3l36 90h-230z" fill="#50a866" />
      <path d="M1082 573l-63 63-47-14M1181 576l61 52" fill="none" stroke="#a7664d" strokeWidth="24" strokeLinecap="round" />
      <path d="M1095 646l-4 100M1200 646l27 98" stroke="#364f46" strokeWidth="25" strokeLinecap="round" />
      <circle cx="1160" cy="324" r="49" fill="#f9da55" />
      <path d="M1120 325c26-20 53-18 80 1M1127 346c23 18 42 17 64-1" fill="none" stroke="#58b9ce" strokeWidth="13" strokeLinecap="round" />
      <circle cx="1490" cy="555" r="74" fill="#f2a35e" />
      <path d="M1421 534c8-57 50-85 91-59 35 22 44 66 22 100-23-8-41-22-53-48-9 26-29 41-56 47z" fill="#593b34" />
      <path d="M1409 620c27-57 104-63 147-10l44 55h-218z" fill="#ec6687" />
      <path d="M1344 690l216-10" stroke="#f8f2e7" strokeWidth="22" strokeLinecap="round" />
    </svg>
  );
}

function SidebarLink({ item, onNavigate }) {
  const Icon = item.icon;
  return <NavLink to={item.to} end={item.to === '/app' || item.to === '/admin'} onClick={onNavigate} className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}><Icon size={17} /><span>{item.label}</span></NavLink>;
}

function WorkspaceRail({ user }) {
  const isAdmin = !user || user.role === 'admin';
  const isAuthor = user?.role === 'author';
  const quickLinks = isAdmin
    ? [
      { to: '/admin/review', label: 'Review submissions', icon: ShieldCheck },
      { to: '/admin/articles', label: 'Manage posts', icon: FileText },
      { to: '/admin/reports', label: 'Community reports', icon: MessageSquare },
    ]
    : isAuthor
      ? [
        { to: '/author/new', label: 'Write an article', icon: PenLine },
        { to: '/author/articles', label: 'My articles', icon: FileText },
        { to: '/author/analytics', label: 'Performance', icon: TrendingUp },
      ]
      : [
        { to: '/trending', label: 'Trending stories', icon: TrendingUp },
        { to: '/categories', label: 'Browse topics', icon: Tags },
        { to: '/authors', label: 'Meet the authors', icon: Users },
      ];
  const checklist = isAdmin
    ? ['Review drafts before publishing', 'Keep reports documented', 'Use consistent categories']
    : isAuthor
      ? ['Use a clear headline', 'Add a useful summary', 'Check sources and links']
      : ['Follow topics you enjoy', 'Save stories for later', 'Discover new writers'];

  return (
    <aside className="workspace-rail" aria-label="Workspace shortcuts and guidance">
      <section className="rail-card">
        <div className="rail-card-heading">
          <h2>{isAdmin ? 'Workspace shortcuts' : isAuthor ? 'Writing desk' : 'Explore Signal'}</h2>
          <span className="rail-indicator" aria-hidden="true" />
        </div>
        <nav className="rail-link-list" aria-label="Quick links">
          {quickLinks.map(({ to, label, icon: Icon }) => (
            <Link className="rail-link" to={to} key={to}>
              <span className="rail-link-icon"><Icon size={16} /></span>
              <span>{label}</span>
              <span className="rail-arrow" aria-hidden="true">→</span>
            </Link>
          ))}
        </nav>
      </section>

      <section className="rail-card rail-feature">
        <span className="rail-eyebrow"><Sparkles size={14} /> EDITORIAL NOTE</span>
        <h2>{isAdmin ? 'Trust is built in the details.' : isAuthor ? 'Good stories earn attention.' : 'Make room for good ideas.'}</h2>
        <p>{isAdmin ? 'Clear review notes and consistent decisions help every contributor understand what comes next.' : isAuthor ? 'Strong structure, reliable sources, and a thoughtful summary help readers stay with your story.' : 'Explore a different perspective, follow a topic, or save a story to revisit.'}</p>
        <Link to={isAdmin ? '/admin/audit' : isAuthor ? '/author/analytics' : '/explore'} className="rail-feature-link">
          {isAdmin ? 'View audit history' : isAuthor ? 'View performance' : 'Explore stories'} <span aria-hidden="true">→</span>
        </Link>
      </section>

      <section className="rail-card rail-checklist">
        <div className="rail-card-heading"><h2>{isAdmin ? 'Editorial standards' : 'A quick checklist'}</h2></div>
        <ul>
          {checklist.map((item) => <li key={item}><CheckCircle2 size={15} />{item}</li>)}
        </ul>
      </section>
    </aside>
  );
}

function HomePage({ user }) {
  const [home, setHome] = useState(null);
  const [readingInsights, setReadingInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadHome() {
      try {
        const data = await apiRequest('/articles/home');
        setHome(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadHome();
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    apiRequest('/me/reading-insights')
      .then(setReadingInsights)
      .catch((insightsError) => setError(insightsError.message));
  }, [user?.id]);

  if (loading) return <div className="page-panel">Loading editorial home…</div>;
  if (error) return <div className="page-panel error-panel">Unable to load home: {error}</div>;

  return (
    <main className="content-stack">
      <section className="hero-panel">
        <div className="hero-copy">
          <span className="eyebrow">AI-Powered editorial engine</span>
          <h1>Good stories deserve a thoughtful home.</h1>
          <p>
            Write, review, and share useful work with a clear editorial process from first draft to publication.
          </p>
          <div className="hero-actions">
            {!user && <Link to="/auth" className="primary-button">Create an account</Link>}
            <Link to={home?.featured?.[0] ? `/article/${home.featured[0].id}` : '/explore'} className="secondary-button">Explore stories</Link>
          </div>

          <div className="mini-stats">
            <div>
              <strong>{(home?.trending || []).length}</strong>
              <span>stories trending</span>
            </div>
            <div>
              <strong>{home?.categories?.length || 0}</strong>
              <span>editorial categories</span>
            </div>
            <div>
              <strong>{user ? 'Personalized' : 'Open'}</strong>
              <span>reader discovery</span>
            </div>
          </div>
        </div>

        {home?.featured?.[0] && <Link className="hero-preview featured-preview" to={`/article/${home.featured[0].id}`}>
          {home.featured[0].coverImage && <img src={home.featured[0].coverImage} alt="" />}
          <div className="featured-preview-copy">
            <span className="eyebrow">A story to start with</span>
            <h2>{home.featured[0].title}</h2>
            <p>{home.featured[0].summary}</p>
            <span className="text-link">Read the story</span>
          </div>
        </Link>}
      </section>

      <section className="section-card">
        <div className="section-header">
          <div>
            <span className="eyebrow">Featured</span>
            <h2>Editorial picks</h2>
          </div>
          <Link to="/explore" className="text-link">Browse all stories</Link>
        </div>

        <div className="card-grid three-up">
          {(home?.featured || []).map((article) => (
            <article className="story-card" key={article.id}>
              <img src={article.coverImage} alt={article.title} />
              <div className="story-body">
                <span className="badge">{article.tags?.[0] || 'Article'}</span>
                <h3>{article.title}</h3>
                <p>{article.summary}</p>
                <Link to={`/article/${article.id}`} className="text-link">Read article</Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="two-column-layout">
        <div className="section-card">
          <div className="section-header">
            <div>
              <span className="eyebrow">Trending</span>
              <h2>Most active stories</h2>
            </div>
          </div>
          <div className="list-stack">
            {(home?.trending || []).map((article, idx) => (
              <div key={article.id} className="rank-row">
                <span className="rank-pill">#{idx + 1}</span>
                <div>
                  <strong>{article.title}</strong>
                  <small>{article.views.toLocaleString()} views</small>
                </div>
                <span className="score-tag">{article.score}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="section-card">
          <div className="section-header">
            <div>
              <span className="eyebrow">For you</span>
              <h2>Recommended reading</h2>
            </div>
          </div>
          <div className="list-stack compact-list">
            {(home?.recommendations || []).map((article) => (
              <div key={article.id} className="mini-card">
                <div>
                  <strong>{article.title}</strong>
                  <small>{article.summary}</small>
                </div>
                <Link to={`/article/${article.id}`} className="text-link">Open</Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section-card">
        <div className="section-header">
          <div>
            <span className="eyebrow">Signals</span>
            <h2>Trending categories</h2>
          </div>
        </div>
        <div className="tag-grid">
          {(home?.topics?.categories || []).map((category) => (
            <span key={category.name} className="category-pill">{category.name}</span>
          ))}
        </div>
      </section>

      <section className="dashboard-three-up">
        <div className="section-card">
          <div className="section-header">
            <div><span className="eyebrow">Signals</span><h2>Trending topics</h2></div>
          </div>
          <div className="topic-list">
            {(home?.topics?.keywords || []).slice(0, 6).map((topic, index) => (
              <Link key={topic.name} to={`/search?q=${encodeURIComponent(topic.name)}`} className="topic-row">
                <span className="rank-pill">#{index + 1}</span><span>{topic.name}</span><small>{topic.count} stories</small>
              </Link>
            ))}
          </div>
          <p className="muted-copy">Measured from published stories in the last 30 days.</p>
        </div>
        <div className="section-card reading-insights">
          <div className="section-header">
            <div><span className="eyebrow">Reading insights</span><h2>Your reading, at a glance</h2></div>
          </div>
          {user ? (
            <>
              <div className="reading-metrics">
                <div><strong>{readingInsights?.articlesRead || 0}</strong><span>stories read</span></div>
                <div><strong>{readingInsights?.completed || 0}</strong><span>completed</span></div>
                <div><strong>{readingInsights?.estimatedMinutes || 0}</strong><span>est. minutes</span></div>
              </div>
              <div className="reading-chart" aria-label="Reading activity over the last seven days">
                {(readingInsights?.timeline || []).map((day) => {
                  const maximum = Math.max(1, ...(readingInsights?.timeline || []).map((item) => item.reads));
                  return <div className="reading-chart-day" key={day.date} title={`${day.reads} reads`}><span style={{ height: `${Math.max(6, day.reads / maximum * 100)}%` }} /><small>{new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</small></div>;
                })}
              </div>
            </>
          ) : (
            <div className="insight-card"><Sparkles size={20} /><div><strong>Recommendations get smarter</strong><span>Sign in and choose your interests to personalize your For You feed.</span></div></div>
          )}
          <div className="button-row">
            <Link to={user ? '/reader/analytics' : '/auth'} className="text-link">{user ? 'View reading insights' : 'Create a reader profile'}</Link>
            {user && <Link to="/settings" className="text-link">Set your interests</Link>}
          </div>
        </div>
        <div className="section-card ai-assistant-card">
          <div className="section-header">
            <div><span className="eyebrow">AI studio</span><h2>Write with a clearer signal</h2></div>
          </div>
          <p className="muted-copy">Summaries, content-quality checks, topic suggestions and moderation analysis—available with the local deterministic engine.</p>
          <Link to="/ai-tools" className="primary-button"><WandSparkles size={16} />Open AI tools</Link>
        </div>
      </section>

      <section className="section-card">
        <div className="section-header">
          <div><span className="eyebrow">Discover</span><h2>Explore categories</h2></div>
          <Link to="/categories" className="text-link">All categories</Link>
        </div>
        <div className="category-card-grid">
          {(home?.categories || []).map((category) => (
            <Link key={category.id} to={`/categories/${category.id}`} className="category-card">
              <span>{category.name}</span><small>{category.description}</small>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}

function ArticlePage({ token }) {
  const { id } = useParams();
  const [article, setArticle] = useState(null);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [readProgress, setReadProgress] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState([]);
  const [quizResult, setQuizResult] = useState(null);
  const [quizError, setQuizError] = useState('');
  const [quizSubmitting, setQuizSubmitting] = useState(false);

  useEffect(() => {
    async function loadArticle() {
      try {
        setQuizAnswers([]);
        setQuizResult(null);
        setQuizError('');
        const data = await apiRequest(`/articles/${id}`);
        setArticle(data);
        const commentData = await apiRequest(`/articles/${id}/comments`);
        setComments(commentData.items || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadArticle();
  }, [id]);

  async function submitQuiz(event) {
    event.preventDefault();
    setQuizSubmitting(true);
    setQuizError('');
    try {
      const result = await apiRequest(`/articles/${id}/quiz/attempt`, {
        method: 'POST',
        body: JSON.stringify({ answers: quizAnswers }),
      });
      setQuizResult(result);
    } catch (submitError) {
      setQuizError(submitError.message);
    } finally {
      setQuizSubmitting(false);
    }
  }

  useEffect(() => {
    if (!token || !article) return undefined;
    let lastSent = -1;
    const updateProgress = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const progress = scrollable <= 0 ? 100 : Math.min(100, Math.floor((window.scrollY / scrollable) * 100));
      setReadProgress(progress);
      if (progress >= lastSent + 10) {
        lastSent = progress;
        apiRequest(`/me/history/${id}`, { method: 'PATCH', body: JSON.stringify({ progress }) })
          .catch((progressError) => setActionMessage(progressError.message));
      }
    };
    window.addEventListener('scroll', updateProgress, { passive: true });
    updateProgress();
    return () => window.removeEventListener('scroll', updateProgress);
  }, [article, id, token]);

  async function engage(type) {
    try {
      const result = await apiRequest(`/articles/${id}/engagement`, {
        method: 'POST',
        body: JSON.stringify({ type }),
      });
      setArticle((current) => ({ ...current, ...result.article }));
      setActionMessage(result.active ? `${type} saved.` : `${type} removed.`);
    } catch (actionError) {
      setActionMessage(actionError.message);
    }
  }

  async function addComment(event) {
    event.preventDefault();
    try {
      const result = await apiRequest(`/articles/${id}/comments`, { method: 'POST', body: JSON.stringify({ body: commentBody }) });
      if (result.comment.status === 'published') setComments((current) => [...current, result.comment]);
      setCommentBody('');
      setActionMessage(result.comment.status === 'published' ? 'Comment posted.' : 'Comment submitted for moderation.');
    } catch (commentError) { setActionMessage(commentError.message); }
  }

  async function reportArticle() {
    const reason = window.prompt('Why are you reporting this article?');
    if (!reason) return;
    try {
      await apiRequest('/reports', { method: 'POST', body: JSON.stringify({ targetType: 'article', targetId: id, reason }) });
      setActionMessage('Report sent to the moderation team.');
    } catch (reportError) { setActionMessage(reportError.message); }
  }

  async function regenerateSummary() {
    try {
      const result = await apiRequest('/ai/tools/summary', { method: 'POST', body: JSON.stringify({ articleId: id, regenerate: true }) });
      setArticle((current) => ({ ...current, aiInsights: result.result }));
      setActionMessage('Article summary refreshed.');
    } catch (summaryError) { setActionMessage(summaryError.message); }
  }

  if (loading) return <div className="page-panel">Loading article…</div>;
  if (error) return <div className="page-panel error-panel">{error}</div>;
  if (!article) return <div className="page-panel">Article unavailable.</div>;

  return (
    <main className="article-page">
      <div className="article-header-panel">
        <div className="article-breadcrumbs">Stories / {article.categoryIds?.join(' / ') || 'General'}</div>
        <h1>{article.title}</h1>
        <p className="article-summary">{article.summary}</p>
        <div className="article-meta">
          <span>By {article.author?.name || 'Staff writer'}</span>
          <span>•</span>
          <span>{new Date(article.publishedAt || article.createdAt).toLocaleDateString()}</span>
          <span>•</span>
          <span>{article.tags?.join(' · ')}</span>
        </div>
      </div>

      <div className="article-image-wrap">
        <img src={article.coverImage} alt={article.title} />
      </div>

      <div className="article-content-grid">
        <article className="article-body-panel">
          <div className="reading-progress">
            <span style={{ width: `${readProgress}%` }} />
          </div>
          <p className="article-content-text">{article.content}</p>
          {article.quiz?.questions?.length > 0 && (
            <section className="article-quiz section-card">
              <h2>Quick knowledge check</h2>
              <p className="muted-copy">Choose one answer for each question to see your score.</p>
              <form onSubmit={submitQuiz}>
                {article.quiz.questions.map((question, questionIndex) => (
                  <fieldset className="quiz-question" key={`${question.prompt}-${questionIndex}`}>
                    <legend>{questionIndex + 1}. {question.prompt}</legend>
                    {question.options.map((option, optionIndex) => (
                      <label className="quiz-option" key={`${option}-${optionIndex}`}>
                        <input
                          type="radio"
                          name={`quiz-${id}-${questionIndex}`}
                          value={optionIndex}
                          checked={quizAnswers[questionIndex] === optionIndex}
                          onChange={() => {
                            setQuizAnswers((current) => {
                              const next = [...current];
                              next[questionIndex] = optionIndex;
                              return next;
                            });
                            setQuizResult(null);
                          }}
                          required
                        />
                        <span>{option}</span>
                      </label>
                    ))}
                  </fieldset>
                ))}
                <button className="primary-button" type="submit" disabled={quizSubmitting}>
                  {quizSubmitting ? 'Checking answers…' : 'Submit quiz'}
                </button>
              </form>
              {quizError && <p className="error-panel inline-error" role="alert">{quizError}</p>}
              {quizResult && (
                <div className="quiz-result" role="status">
                  <h3>Your score: {quizResult.score} / {quizResult.total}</h3>
                  <ul>
                    {quizResult.results.map((result, questionIndex) => (
                      <li key={questionIndex}>
                        {result.isCorrect ? 'Correct' : `Correct answer: ${article.quiz.questions[questionIndex].options[result.correctOptionIndex]}`}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
          <div className="takeaway-box">
            <h3>AI summary</h3>
            <p>{article.aiInsights?.summary}</p>
            <ul>
              {(article.aiInsights?.keyTakeaways || []).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {token && <button type="button" className="secondary-button" onClick={regenerateSummary}><Sparkles size={15} />Regenerate summary</button>}
          </div>
          <section className="comments-section">
            <h2>Discussion <span className="muted-copy">({comments.length})</span></h2>
            {comments.map((comment) => <article className="comment-card" key={comment.id}><p>{comment.body}</p><small>{comment.author?.name || 'Reader'} · {new Date(comment.createdAt).toLocaleDateString()}</small></article>)}
            {token ? <form className="comment-form" onSubmit={addComment}><label htmlFor="comment-body">Add a comment</label><textarea id="comment-body" value={commentBody} required minLength={2} maxLength={5000} onChange={(event) => setCommentBody(event.target.value)} /><button className="primary-button" type="submit">Post comment</button></form> : <Link to="/auth" className="text-link">Sign in to join the discussion</Link>}
            {token && <button type="button" className="report-button" onClick={reportArticle}>Report this article</button>}
          </section>
        </article>

        <aside className="sidebar-panel">
          <div className="stat-card">
            <BookOpen size={18} />
            <div>
              <strong>{article.views?.toLocaleString() || 0}</strong>
              <span>reads</span>
            </div>
          </div>
          <div className="stat-card">
            <Sparkles size={18} />
            <div>
              <strong>{article.moderation?.riskScore ?? '—'}</strong>
              <span>risk score</span>
            </div>
          </div>
          <div className="stat-card">
            <TrendingUp size={18} />
            <div>
              <strong>{article.likes || 0}</strong>
              <span>likes</span>
            </div>
          </div>
          <div className="note-card">
            <h4>Suggested improvements</h4>
            {article.suggestions?.length ? (
              <ul>
                {article.suggestions.slice(0, 3).map((item) => (
                  <li key={`${item.type}-${item.value}`}>{item.type}: {typeof item.value === 'string' ? item.value : item.value.join(', ')}</li>
                ))}
              </ul>
            ) : (
              <p>No suggestions required.</p>
            )}
          </div>
          <div className="article-action-group">
            <button type="button" className="secondary-button" onClick={() => engage('like')} disabled={!token}><Heart size={16} />Like</button>
            <button type="button" className="secondary-button" onClick={() => engage('bookmark')} disabled={!token}><Bookmark size={16} />Save</button>
            <button type="button" className="secondary-button" onClick={() => engage('share')} disabled={!token}><Users size={16} />Share</button>
            {actionMessage && <p className="muted-copy" role="status">{actionMessage}</p>}
            {!token && <Link to="/auth" className="text-link">Sign in to engage</Link>}
          </div>
        </aside>
      </div>

      {article.related?.length > 0 && (
        <section className="section-card">
          <div className="section-header"><div><span className="eyebrow">Continue reading</span><h2>Related articles</h2></div></div>
          <div className="card-grid three-up">
            {article.related.map((related) => (
              <article className="story-card related-story" key={related.id}>
                <div className="story-body">
                  <span className="badge">{related.relatedReasons?.join(' · ') || 'Related'}</span>
                  <h3>{related.title}</h3><p>{related.summary}</p>
                  <Link to={`/article/${related.id}`} className="text-link">Read article</Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function AuthPage({ onLogin }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '', role: 'reader' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(() => new URLSearchParams(location.search).get('oauth_error') || '');
  const [showPassword, setShowPassword] = useState(false);
  const [oauthProviders, setOauthProviders] = useState({ google: false, github: false });

  useEffect(() => {
    apiRequest('/auth/oauth/providers')
      .then(setOauthProviders)
      .catch((providersError) => setError(providersError.message));
  }, []);

  useEffect(() => {
    if (!new URLSearchParams(location.search).get('oauth_error')) return;
    navigate({ pathname: location.pathname }, { replace: true });
  }, [location.pathname, location.search, navigate]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (mode === 'signup' && form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    setError('');

    try {
      const payload = mode === 'login'
        ? await apiRequest('/auth/login', { method: 'POST', body: JSON.stringify({ email: form.email, password: form.password, role: form.role }) })
        : await apiRequest('/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            name: form.name,
            email: form.email,
            password: form.password,
            role: form.role,
            ...(form.role === 'admin' ? { adminInviteCode: form.adminInviteCode } : {}),
          }),
        });

      onLogin(payload.token);
      navigate(payload.user?.role === 'reader' ? '/for-you' : payload.user?.role === 'admin' ? '/admin' : '/author');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function loginAsDemoAdmin() {
    if (!import.meta.env.DEV || !HAS_DEMO_ADMIN_CREDENTIALS) return;
    setLoading(true);
    setError('');
    try {
      const payload = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: DEMO_ADMIN_EMAIL, password: DEMO_ADMIN_PASSWORD, role: 'admin' }),
      });
      onLogin(payload.token);
      navigate('/admin');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function startOAuth(provider) {
    window.location.assign(`${API_BASE}/auth/oauth/${provider}?role=${encodeURIComponent(form.role)}`);
  }

  return (
    <main className="auth-layout">
      <section className="auth-panel auth-visual">
        <div className="auth-badge">AI editorial operations</div>
        <h1>Turn content strategy into a measurable growth engine.</h1>
        <p>Build, moderate, and optimize every article with clear workflows, signals, and AI assistance.</p>
      </section>

      <section className="auth-panel auth-form-panel">
        <div className="auth-toggle">
          <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => {
            setMode('login');
            setForm((current) => ({ ...current, email: '', password: '', confirmPassword: '' }));
            setError('');
          }}>Login</button>
          <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => {
            setMode('signup');
            setForm((current) => ({ ...current, email: '', password: '', confirmPassword: '', adminInviteCode: '', role: current.role === 'admin' ? 'reader' : current.role }));
            setError('');
          }}>Signup</button>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {mode === 'signup' && (
            <label>
              Full name
              <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required minLength={2} maxLength={80} autoComplete="name" />
            </label>
          )}

          <label>
            Account role
            <select value={form.role} onChange={(event) => {
              const role = event.target.value;
              setForm((current) => ({
                ...current,
                role,
                ...(mode === 'login' && role === 'admin' && DEMO_ADMIN_EMAIL ? { email: DEMO_ADMIN_EMAIL } : {}),
                ...(role !== 'admin' ? { adminInviteCode: '' } : {}),
              }));
            }}>
              <option value="reader">Reader</option>
              <option value="author">Author</option>
              <option value="admin">Admin</option>
            </select>
            {mode === 'login' && <small className="muted-copy">Your selection is checked against your account; it does not change your permissions.</small>}
          </label>

          {mode === 'signup' && form.role === 'admin' && (
            <label>
              Admin invitation code
              <input
                name="adminInviteCode"
                type="password"
                value={form.adminInviteCode || ''}
                onChange={(event) => setForm({ ...form, adminInviteCode: event.target.value })}
                required
                minLength={32}
                maxLength={256}
                autoComplete="off"
              />
              <small className="muted-copy">Admin signup is available only with a code configured by the site owner.</small>
            </label>
          )}

          <label>
            Email
            <input name="email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required autoComplete={mode === 'login' ? 'username' : 'email'} />
          </label>

          <label>
            Password
            <span className="password-field">
              <input name="password" type={showPassword ? 'text' : 'password'} value={form.password} onChange={(event) => { setForm({ ...form, password: event.target.value }); setError(''); }} required minLength={mode === 'signup' ? 8 : 1} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
              <button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
            {mode === 'signup' && <small className="muted-copy">Use at least 8 characters.</small>}
          </label>

          {mode === 'signup' && (
            <label>
              Confirm password
              <input
                name="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                value={form.confirmPassword}
                onChange={(event) => { setForm({ ...form, confirmPassword: event.target.value }); setError(''); }}
                required
                minLength={8}
                autoComplete="new-password"
                aria-invalid={Boolean(form.confirmPassword && form.password !== form.confirmPassword)}
              />
              {form.confirmPassword && <small className="muted-copy" role="status">{form.password === form.confirmPassword ? 'Passwords match.' : 'Passwords do not match yet.'}</small>}
            </label>
          )}

          {mode === 'login' && form.role === 'admin' && (HAS_DEMO_ADMIN_CREDENTIALS ? (
            <div className="muted-copy">
              <span>Local development demo account: {DEMO_ADMIN_EMAIL}</span>
              <button type="button" className="text-link" onClick={() => setForm((current) => ({ ...current, email: DEMO_ADMIN_EMAIL, password: DEMO_ADMIN_PASSWORD }))}>Fill demo credentials</button>
              <button type="button" className="secondary-button" disabled={loading} onClick={loginAsDemoAdmin}>Login as demo Admin</button>
            </div>
          ) : (
            <p className="muted-copy">No local Admin demo credentials are configured. Use your existing Admin account or Forgot password if email recovery is configured. If no Admin account exists, ask the database owner to provision one securely; do not promote a regular user.</p>
          ))}

          {error && <div className="error-panel inline-error" role="alert">{error}</div>}

          <button type="submit" className="primary-button full-width" disabled={loading}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Login' : 'Create account'}
          </button>
          {mode === 'login' && <Link className="text-link" to="/forgot-password">Forgot password?</Link>}
        </form>

        {(mode !== 'signup' || form.role !== 'admin') && (oauthProviders.google || oauthProviders.github) && <>
          <div className="auth-divider"><span>or continue with</span></div>
          <div className="oauth-buttons">
            {oauthProviders.google && <button type="button" className="secondary-button" onClick={() => startOAuth('google')}>Continue with Google</button>}
            {oauthProviders.github && <button type="button" className="secondary-button" onClick={() => startOAuth('github')}>Continue with GitHub</button>}
          </div>
        </>}

        <div className="demo-note">
          Demo accounts are listed in the project README.
        </div>
      </section>
    </main>
  );
}

function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function requestReset(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const result = await apiRequest('/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return <main className="auth-layout"><section className="auth-panel auth-form-panel">
    <span className="eyebrow">Account recovery</span>
    <h1>Forgot your password?</h1>
    <p className="muted-copy">Enter your account email. If it is registered, we’ll send a secure reset link.</p>
    <form className="auth-form" onSubmit={requestReset}>
      <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" /></label>
      {error && <div className="error-panel inline-error" role="alert">{error}</div>}
      {message && <p className="success-message" role="status">{message}</p>}
      <button className="primary-button full-width" type="submit" disabled={loading}>{loading ? 'Sending…' : 'Send reset link'}</button>
      <Link className="text-link" to="/auth">Back to login</Link>
    </form>
  </section></main>;
}

function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const resetToken = new URLSearchParams(location.search).get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  async function resetPassword(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const result = await apiRequest('/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, password }),
      });
      setMessage(result.message);
    } catch (resetError) {
      setError(resetError.message);
    } finally {
      setLoading(false);
    }
  }

  return <main className="auth-layout"><section className="auth-panel auth-form-panel">
    <span className="eyebrow">Account recovery</span>
    <h1>Set a new password</h1>
    {resetToken ? <form className="auth-form" onSubmit={resetPassword}>
      <label>New password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} autoComplete="new-password" /></label>
      <label>Confirm new password<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={8} autoComplete="new-password" /></label>
      {error && <div className="error-panel inline-error" role="alert">{error}</div>}
      {message && <p className="success-message" role="status">{message}</p>}
      {message ? <button className="primary-button full-width" type="button" onClick={() => navigate('/auth')}>Go to login</button> : <button className="primary-button full-width" type="submit" disabled={loading}>{loading ? 'Updating…' : 'Update password'}</button>}
    </form> : <div className="error-panel inline-error" role="alert">This reset link is missing or invalid. Request a new one to continue.</div>}
    <Link className="text-link" to="/forgot-password">Request another reset link</Link>
  </section></main>;
}

function AuthorDashboardPage({ user }) {
  const [articles, setArticles] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user?.id) return undefined;
    let cancelled = false;
    async function loadAuthorDashboard() {
      try {
        const [articleData, analytics] = await Promise.all([
          apiRequest(`/articles?authorId=${encodeURIComponent(user.id)}&limit=50`),
          apiRequest('/me/analytics?days=30'),
        ]);
        if (!cancelled) {
          setArticles(articleData.items || []);
          setStats(analytics.stats);
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAuthorDashboard();
    return () => { cancelled = true; };
  }, [user?.id]);

  if (!user) return <AccessNotice message="Sign in with an author or admin account to open the author workspace." />;
  if (loading) return <div className="page-panel">Loading author workspace…</div>;

  return (
    <main className="page-content">
      <PageHeading eyebrow="Author workspace" title="Performance overview" description="A live view of your published work and editorial pipeline." action={<Link to="/author/new" className="primary-button"><PenLine size={16} />Write article</Link>} />
      {error && <div className="page-panel error-panel">{error}</div>}
      <section className="section-card">
        <div className="stats-grid">
          <div className="stat-box"><span>Views (30 days)</span><strong>{(stats?.views || 0).toLocaleString()}</strong></div>
          <div className="stat-box"><span>Engagement rate</span><strong>{stats?.engagementRate || 0}%</strong></div>
          <div className="stat-box"><span>Drafts</span><strong>{articles.filter((item) => item.status === 'draft').length}</strong></div>
          <div className="stat-box"><span>Published</span><strong>{stats?.publishedArticles || 0}</strong></div>
        </div>
      </section>

      <section className="section-card">
        <div className="section-header">
          <div><span className="eyebrow">Content</span><h2>Recent articles</h2></div>
          <Link to="/author/articles" className="text-link">Manage all</Link>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Article</th>
                <th>Status</th>
                <th>Risk</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {articles.slice(0, 8).map((article) => (
                <tr key={article.id}>
                  <td>{article.title}</td>
                  <td><span className="status-badge">{article.status}</span></td>
                  <td>{article.moderation?.riskScore ?? '—'}</td>
                  <td><Link to={article.status === 'published' ? `/article/${article.id}` : `/author/edit/${article.id}`} className="text-link">{article.status === 'published' ? 'Open' : 'Edit'}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!articles.length && <div className="empty-state">Create a draft to get started.</div>}
        </div>
      </section>
    </main>
  );
}

function AdminDashboardPage({ user }) {
  const [moderation, setModeration] = useState(() => localStorage.getItem('cms-token') ? null : {
    overview: { approved: 128, review: 0, blocked: 0, openReports: 1, openAppeals: 0, recentAbuse: 0 },
    analytics: { timeline: [], hasUserHistory: false, hasModerationActivity: false, hasReportActivity: false, hasAppealActivity: false },
    topics: [],
  });
  const [articles, setArticles] = useState(() => localStorage.getItem('cms-token') ? [] : [
    { id: 'preview-1', title: 'Getting Started with React', summary: 'Learn the basics of React.js...', status: 'published', tags: ['Development'], analytics: { views: 12500 } },
    { id: 'preview-2', title: 'The Future of AI', summary: 'Exploring new AI technologies...', status: 'published', tags: ['Technology'], analytics: { views: 8900 } },
    { id: 'preview-3', title: 'Top 10 Travel Destinations', summary: 'Explore the most beautiful places...', status: 'draft', tags: ['Travel'], analytics: { views: 1200 } },
    { id: 'preview-4', title: 'Healthy Eating Tips', summary: 'Simple tips for a healthier lifestyle...', status: 'published', tags: ['Lifestyle'], analytics: { views: 6700 } },
    { id: 'preview-5', title: 'Best Games in 2025', summary: 'Top games you must play...', status: 'published', tags: ['Gaming'], analytics: { views: 9400 } },
  ]);
  const [days, setDays] = useState('30');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadAdminData() {
      if (!localStorage.getItem('cms-token')) {
        setLoading(false);
        setModeration({
          overview: { approved: 128, review: 0, blocked: 0, openReports: 1, openAppeals: 0, recentAbuse: 0 },
          analytics: { timeline: [], hasUserHistory: false, hasModerationActivity: false, hasReportActivity: false, hasAppealActivity: false },
          topics: [],
        });
        return undefined;
      }
      setLoading(true);
      setError('');
      try {
        const [data, articleData] = await Promise.all([
          apiRequest(`/moderation/dashboard?days=${days}`),
          apiRequest('/moderation/articles'),
        ]);
        if (!cancelled) {
          setModeration(data);
          setArticles(articleData.items || []);
        }
      } catch (error) {
        if (!cancelled) {
          if (error.message !== 'Authentication required.') setError(error.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAdminData();
    return () => { cancelled = true; };
  }, [days]);

  if (loading && !moderation) return <div className="page-panel">Loading moderation dashboard…</div>;

  const approved = moderation?.overview?.approved || 0;
  const openReports = moderation?.overview?.openReports || 0;
  const totalUsers = (moderation?.analytics?.userRoles || []).reduce((sum, role) => sum + role.count, 0);
  const totalComments = articles.reduce((sum, article) => sum + (article.comments || article.analytics?.comments || 0), 0);
  const totalViews = articles.reduce((sum, article) => sum + (article.views || article.analytics?.views || 0), 0);
  const topTopics = (moderation?.topics || []).slice(0, 5);
  const recentArticles = articles.slice(0, 5);
  const isPreview = !localStorage.getItem('cms-token');

  return (
    <main className="page-content admin-dashboard-page">
      <div className="dashboard-welcome">
        <div>
          <h1>Welcome to your dashboard <b aria-hidden="true">👋</b></h1>
          <p>Here's what's happening with your content today.</p>
        </div>
        <Link to="/author/new" className="primary-button dashboard-create-button"><span aria-hidden="true">+</span>Create New Post</Link>
      </div>
      {error && <div className="page-panel error-panel">{error}</div>}
      <section className="dashboard-metrics">
        <div className="dashboard-metric metric-purple">
          <div className="metric-icon"><FileText size={23} /></div>
          <div className="metric-copy"><strong>{isPreview ? 128 : articles.length}</strong><span>Total Posts</span><small>{isPreview ? '↑ +12%' : `${articles.filter((article) => article.status === 'published').length} published`}</small></div>
          <div className="metric-sparkline"><i /><i /><i /><i /><i /><i /><i /></div>
        </div>
        <div className="dashboard-metric metric-blue">
          <div className="metric-icon"><Users size={23} /></div>
          <div className="metric-copy"><strong>{isPreview ? '4.8K' : totalUsers.toLocaleString()}</strong><span>Total Users</span><small>{isPreview ? '↑ +8%' : 'registered accounts'}</small></div>
          <div className="metric-sparkline"><i /><i /><i /><i /><i /><i /><i /></div>
        </div>
        <div className="dashboard-metric metric-green">
          <div className="metric-icon"><MessageSquare size={23} /></div>
          <div className="metric-copy"><strong>{isPreview ? '2.1K' : totalComments.toLocaleString()}</strong><span>Comments</span><small>{isPreview ? '↑ +15%' : 'across all posts'}</small></div>
          <div className="metric-sparkline"><i /><i /><i /><i /><i /><i /><i /></div>
        </div>
        <div className="dashboard-metric metric-orange">
          <div className="metric-icon"><Eye size={23} /></div>
          <div className="metric-copy"><strong>{isPreview ? '125K' : totalViews.toLocaleString()}</strong><span>Total Views</span><small>{isPreview ? '↑ +20%' : 'all-time article views'}</small></div>
          <div className="metric-sparkline"><i /><i /><i /><i /><i /><i /><i /></div>
        </div>
      </section>

      <section className="dashboard-middle">
        <div className="dashboard-card analytics-card">
          <div className="dashboard-card-header">
            <h2><BarChart3 size={20} />Analytics Overview</h2>
            <div className="analytics-ranges">
              {[['7','7D'],['30','30D'],['90','90D']].map(([value, label]) => <button type="button" key={value} className={days === value ? 'active' : ''} onClick={() => setDays(value)}>{label}</button>)}
              <button type="button">1Y</button>
            </div>
          </div>
          <TrendChart
            data={moderation?.analytics?.timeline || []}
            lines={[
              { key: 'users', name: 'Views', color: '#7761ed' },
              { key: 'moderation', name: 'Moderation', color: '#7bc4a7' },
            ]}
            empty={!moderation?.analytics?.timeline?.length}
            emptyMessage="No analytics activity is recorded for this period."
          />
        </div>
        <div className="dashboard-card quick-actions-card">
          <div className="dashboard-card-header"><h2><Activity size={20} />Quick Actions</h2><button type="button" className="icon-more" aria-label="More actions">•••</button></div>
          <div className="quick-actions-grid">
            <Link to="/author/new" className="quick-action purple-action"><PenLine size={21} /><span>Create Post</span></Link>
            <Link to="/admin/users" className="quick-action blue-action"><Users size={21} /><span>Manage Users</span></Link>
            <Link to="/admin/review" className="quick-action green-action"><BarChart3 size={21} /><span>View Analytics</span></Link>
            <Link to="/admin/settings" className="quick-action orange-action"><Settings size={21} /><span>Settings</span></Link>
          </div>
        </div>
      </section>

      <section className="dashboard-bottom">
        <div className="dashboard-card recent-posts-card">
          <div className="dashboard-card-header"><h2><FileText size={20} />Recent Posts</h2><Link to="/admin/articles">View All <span>→</span></Link></div>
          <div className="recent-posts-table">
            <div className="recent-posts-head"><span>Title</span><span>Category</span><span>Status</span><span>Views</span><span>Actions</span></div>
            {recentArticles.length ? recentArticles.map((article, index) => (
              <div className="recent-post-row" key={article.id}>
                <div className="recent-post-title">
                  {article.coverImage ? <img src={article.coverImage} alt="" /> : <div className={`post-thumb thumb-${index % 4}`}><FileText size={18} /></div>}
                  <div><strong>{article.title}</strong><small>{article.summary || 'No summary available'}</small></div>
                </div>
                <span className={`category-chip category-${index % 5}`}>{article.tags?.[0] || topTopics[index]?.name || 'General'}</span>
                <span className={`status-chip ${article.status === 'published' ? 'published' : 'draft'}`}>{article.status || 'Draft'}</span>
                <strong>{article.views || article.analytics?.views ? (article.views || article.analytics?.views).toLocaleString() : '—'}</strong>
                <div className="post-actions"><Link to={`/article/${article.id}`} aria-label="Edit post"><PenLine size={17} /></Link><Link to={`/admin/articles`} aria-label="Delete post"><X size={17} /></Link></div>
              </div>
            )) : <div className="empty-state compact-empty">No recent posts available.</div>}
          </div>
        </div>

        <div className="dashboard-card top-categories-card">
          <div className="dashboard-card-header"><h2><Tags size={20} />Top Categories</h2><Link to="/admin/categories">View All <span>→</span></Link></div>
          <div className="top-category-list">
            {(topTopics.length ? topTopics : [
              { name: 'Development', count: 38 },
              { name: 'Technology', count: 34 },
              { name: 'Travel', count: 28 },
              { name: 'Lifestyle', count: 18 },
              { name: 'Gaming', count: 10 },
            ]).map((topic, index) => {
              const width = Math.max(18, 92 - index * 13);
              return <div className="top-category-row" key={topic.name}><span className={`category-symbol symbol-${index}`}><Tags size={16} /></span><strong>{topic.name}</strong><small>{topic.count} posts</small><div className="category-progress"><i style={{ width: `${width}%` }} /></div></div>;
            })}
          </div>
          <Link to="/admin/categories" className="upgrade-card"><div className="upgrade-rocket">🚀</div><div><strong>Grow Your Content</strong><span>Reach more readers and build your audience.</span></div><span className="upgrade-button">Upgrade Now <b>→</b></span></Link>
        </div>
      </section>
    </main>
  );
}

function TrendChart(props) {
  return <Suspense fallback={<div className="empty-state chart-empty">Loading chart…</div>}><LazyAnalyticsVisualization mode="trend" {...props} /></Suspense>;
}

function DistributionChart(props) {
  return <Suspense fallback={<div className="empty-state chart-empty">Loading chart…</div>}><LazyAnalyticsVisualization mode="distribution" {...props} /></Suspense>;
}

function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="page-heading">
      <div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1>{description && <p>{description}</p>}</div>
      {action}
    </div>
  );
}

function AccessNotice({ message = 'Sign in to access this workspace.' }) {
  return <main className="section-card access-notice"><h2>Sign in required</h2><p className="muted-copy">{message}</p><Link to="/auth" className="primary-button"><LogIn size={16} />Sign in</Link></main>;
}

function ArticleCollectionPage({ title, endpoint, authenticated = false }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (authenticated && !localStorage.getItem('cms-token')) {
      return undefined;
    }
    let cancelled = false;
    apiRequest(endpoint).then((payload) => {
      if (cancelled) return;
      const values = payload.items || [];
      setItems(endpoint === '/me/history' ? values.map((entry) => entry.article).filter(Boolean) : values);
    }).catch((loadError) => {
      if (!cancelled) setError(loadError.message);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [endpoint, authenticated]);

  if (authenticated && !localStorage.getItem('cms-token')) return <AccessNotice />;
  if (loading) return <main className="page-panel">Loading {title.toLowerCase()}…</main>;
  if (error) return <main className="page-panel error-panel">{error}</main>;

  return (
    <main className="page-content">
      <PageHeading eyebrow="Discovery" title={title} description="Published stories ranked using measured engagement and reader interests." />
      {items.length ? (
        <div className="card-grid three-up">
          {items.map((article) => (
            <article className="story-card" key={article.id}>
              {article.coverImage && <img src={article.coverImage} alt="" loading="lazy" />}
              <div className="story-body">
                <span className="badge">{article.tags?.[0] || article.categoryIds?.[0] || 'Editorial'}</span>
                <h3><Link to={`/article/${article.id}`}>{article.title}</Link></h3>
                <p>{article.summary}</p>
                {article.recommendationReasons?.map((reason) => <small className="reason-line" key={reason}>{reason}</small>)}
                {article.trendingReasons?.map((reason) => <small className="reason-line" key={reason}>{reason}</small>)}
                {endpoint === '/recommendations' && (
                  <div className="feedback-row">
                    <button type="button" className="secondary-button" onClick={async () => {
                      try {
                        await apiRequest('/recommendations/feedback', { method: 'POST', body: JSON.stringify({ articleId: article.id, helpful: true }) });
                        setFeedback('Thanks — your recommendation feedback was saved.');
                      } catch (feedbackError) { setFeedback(feedbackError.message); }
                    }}>Helpful</button>
                    <button type="button" className="secondary-button" onClick={async () => {
                      try {
                        await apiRequest('/recommendations/feedback', { method: 'POST', body: JSON.stringify({ articleId: article.id, helpful: false }) });
                        setFeedback('Feedback saved.');
                      } catch (feedbackError) { setFeedback(feedbackError.message); }
                    }}>Not for me</button>
                  </div>
                )}
                <Link to={`/article/${article.id}`} className="text-link">Read story</Link>
              </div>
            </article>
          ))}
        </div>
      ) : <div className="empty-state"><BookOpen size={24} /><h2>Nothing here yet</h2><p>Published articles will appear here as they become available.</p><Link to="/explore" className="text-link">Explore stories</Link></div>}
      {feedback && <p className="feedback-message" role="status">{feedback}</p>}
    </main>
  );
}

function SearchPage() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const categoryId = location.pathname.startsWith('/categories/') ? location.pathname.split('/').pop() : '';
  const query = params.get('q') || '';
  const [search, setSearch] = useState(query);
  const [items, setItems] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [sort, setSort] = useState(params.get('sort') || 'relevance');
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');
  const requestKey = `${query}|${categoryId}|${sort}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let cancelled = false;
    const queryParams = new URLSearchParams({ q: query, sort });
    if (categoryId) queryParams.set('categoryId', categoryId);
    apiRequest(`/search?${queryParams}`).then((payload) => {
      if (!cancelled) {
        setItems(payload.items || []);
        setSuggestions(payload.suggestions || []);
        setError('');
      }
    }).catch((loadError) => {
      if (!cancelled) setError(loadError.message);
    }).finally(() => {
      if (!cancelled) setLoadedKey(requestKey);
    });
    return () => { cancelled = true; };
  }, [query, categoryId, sort, requestKey]);

  const navigate = useNavigate();
  return (
    <main className="page-content">
      <PageHeading eyebrow={categoryId ? 'Category' : 'Search'} title={categoryId ? categoryId.replaceAll('-', ' ') : 'Explore stories'} description="Search published titles, full text, topics and categories." />
      <form className="search-toolbar" onSubmit={(event) => { event.preventDefault(); navigate(`/search?q=${encodeURIComponent(search)}`); }}>
        <label className="sr-only" htmlFor="story-search">Search stories</label>
        <input id="story-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search stories, topics, categories…" />
        <label className="sort-select">Sort by
          <select value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="relevance">Relevance</option><option value="newest">Newest</option><option value="popular">Most read</option>
          </select>
        </label>
        <button type="submit" className="primary-button"><Search size={16} />Search</button>
      </form>
      {loading ? <div className="page-panel">Searching published stories…</div> : error ? <div className="page-panel error-panel">{error}</div> : items.length ? (
        <div className="card-grid three-up">
          {items.map((article) => <article className="story-card" key={article.id}>
            {article.coverImage && <img src={article.coverImage} alt="" loading="lazy" />}
            <div className="story-body"><span className="badge">{article.tags?.[0] || 'Editorial'}</span><h3><Link to={`/article/${article.id}`}>{article.title}</Link></h3><p>{article.summary}</p><Link to={`/article/${article.id}`} className="text-link">Read story</Link></div>
          </article>)}
        </div>
      ) : <div className="empty-state"><Search size={24} /><h2>No matching stories</h2><p>Try another phrase or remove a filter.</p></div>}
      {!loading && !error && !items.length && suggestions.length > 0 && <div className="tag-grid search-suggestions">{suggestions.map((suggestion) => <Link key={suggestion} className="category-pill" to={`/search?q=${encodeURIComponent(suggestion)}`}>{suggestion}</Link>)}</div>}
    </main>
  );
}

function CategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { apiRequest('/categories').then(setCategories).catch((loadError) => setError(loadError.message)); }, []);
  return <main className="page-content"><PageHeading eyebrow="Explore" title="Categories" description="Browse stories by editorial topic." />
    {error ? <div className="page-panel error-panel">{error}</div> : <div className="category-card-grid">{categories.map((category) => <Link to={`/categories/${category.id}`} className="category-card" key={category.id}><span>{category.name}</span><small>{category.description}</small><small>{category.articleCount} published stories</small></Link>)}</div>}
  </main>;
}

function AuthorsPage() {
  const [authors, setAuthors] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { apiRequest('/authors').then(setAuthors).catch((loadError) => setError(loadError.message)); }, []);
  return <main className="page-content"><PageHeading eyebrow="Community" title="Authors" description="Meet the writers contributing to Signal CMS." />
    {error ? <div className="page-panel error-panel">{error}</div> : <div className="author-card-grid">{authors.map((author) => <Link className="author-card" to={`/authors/${author.id}`} key={author.id}><span className="avatar-circle large-avatar">{author.avatar || author.name?.slice(0, 1)}</span><div><strong>{author.name}</strong><small>{author.role}</small><small>{author.stats?.publishedArticles || 0} published articles</small></div></Link>)}</div>}
  </main>;
}

function AuthorProfilePage() {
  const { id } = useParams();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { apiRequest(`/authors/${id}`).then(setProfile).catch((loadError) => setError(loadError.message)); }, [id]);
  if (error) return <main className="page-panel error-panel">{error}</main>;
  if (!profile) return <main className="page-panel">Loading author profile…</main>;
  return <main className="page-content"><PageHeading eyebrow="Author profile" title={profile.author.name} description={profile.author.bio || 'Signal CMS contributor'} />
    <section className="stats-grid"><div className="stat-box"><span>Published articles</span><strong>{profile.stats.publishedArticles}</strong></div><div className="stat-box"><span>Reads</span><strong>{profile.stats.views.toLocaleString()}</strong></div><div className="stat-box"><span>Engagement</span><strong>{profile.stats.engagementRate}%</strong></div><div className="stat-box"><span>Topics</span><strong>{profile.stats.topics.length}</strong></div></section>
    <ArticleList items={profile.articles} empty="This author has no published articles yet." />
  </main>;
}

function MembersPage({ user }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/members')
      .then((data) => setItems(data.items || []))
      .catch((loadError) => setError(loadError.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="page-content">
      <PageHeading
        eyebrow="Community"
        title="Members"
        description="Discover writers and readers. Profiles are visible to signed-in members."
        action={<Link to="/messages" className="secondary-button"><MessageSquare size={16} />Messages</Link>}
      />
      {loading ? <div className="page-panel">Loading members…</div> : error ? <div className="page-panel error-panel">{error}</div> : items.length ? (
        <div className="member-card-grid">
          {items.map(({ member, stats }) => (
            <article className="member-card" key={member.id}>
              <Link className="member-card-person" to={`/members/${member.id}`}>
                <span className="avatar-circle large-avatar">{member.avatar || member.name?.slice(0, 1)}</span>
                <span className="member-card-identity">
                  <strong>{member.name}</strong>
                  <small>{member.role}</small>
                </span>
              </Link>
              <p>{member.bio || 'Signal CMS community member.'}</p>
              <div className="member-card-stats">
                <span>{stats.publishedArticles} published {stats.publishedArticles === 1 ? 'article' : 'articles'}</span>
                {stats.topics?.length > 0 && <span>{stats.topics.slice(0, 2).join(' · ')}</span>}
              </div>
              <div className="member-card-actions">
                <Link to={`/members/${member.id}`} className="secondary-button">View profile</Link>
                {member.id !== user?.id && <Link to={`/messages/${member.id}`} className="primary-button"><MessageSquare size={15} />Chat</Link>}
              </div>
            </article>
          ))}
        </div>
      ) : <div className="empty-state"><Users size={24} /><h2>No members yet</h2></div>}
    </main>
  );
}

function MemberProfilePage({ user }) {
  const { id } = useParams();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest(`/members/${encodeURIComponent(id)}`)
      .then(setProfile)
      .catch((loadError) => setError(loadError.message));
  }, [id]);

  if (error) return <main className="page-panel error-panel">{error}</main>;
  if (!profile) return <main className="page-panel">Loading member profile…</main>;

  const { member, stats } = profile;
  return (
    <main className="page-content">
      <Link to="/members" className="member-back-link"><ArrowLeft size={16} />All members</Link>
      <section className="member-profile-card">
        <span className="avatar-circle member-profile-avatar">{member.avatar || member.name?.slice(0, 1)}</span>
        <div className="member-profile-copy">
          <span className="badge">{member.role}</span>
          <h1>{member.name}</h1>
          <p>{member.bio || 'Signal CMS community member.'}</p>
          <small>{member.joinedAt ? `Member since ${new Date(member.joinedAt).toLocaleDateString()}` : 'Signal CMS member'}</small>
        </div>
        {member.id !== user?.id && <Link to={`/messages/${member.id}`} className="primary-button"><MessageSquare size={16} />Chat</Link>}
      </section>
      <section className="stats-grid member-profile-stats">
        <div className="stat-box"><span>Published articles</span><strong>{stats.publishedArticles}</strong></div>
        <div className="stat-box"><span>Reads</span><strong>{stats.views.toLocaleString()}</strong></div>
        <div className="stat-box"><span>Engagement</span><strong>{stats.engagementRate}%</strong></div>
        <div className="stat-box"><span>Topics</span><strong>{stats.topics.length}</strong></div>
      </section>
      <PageHeading eyebrow="Published work" title="Articles" />
      <ArticleList items={profile.articles} empty="This member has no published articles yet." />
    </main>
  );
}

function MessagesPage({ user }) {
  const { id: memberId } = useParams();
  const [conversations, setConversations] = useState([]);
  const [member, setMember] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const messageListRef = useRef(null);

  const refreshConversations = useCallback(async () => {
    const data = await apiRequest('/chat/conversations');
    setConversations(data.items || []);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const requests = [apiRequest('/chat/conversations')];
    if (memberId) {
      requests.push(
        apiRequest(`/members/${encodeURIComponent(memberId)}`),
        apiRequest(`/chat/${encodeURIComponent(memberId)}/messages`)
      );
    }

    Promise.all(requests)
      .then(([conversationData, profileData, messageData]) => {
        if (cancelled) return;
        setConversations(conversationData.items || []);
        if (profileData) setMember(profileData.member);
        if (messageData) setMessages(messageData.items || []);
      })
      .catch((loadError) => {
        if (!cancelled) setError(loadError.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [memberId]);

  useEffect(() => {
    if (!memberId) return undefined;
    const messageList = messageListRef.current;
    if (messageList) messageList.scrollTop = messageList.scrollHeight;
    return undefined;
  }, [memberId, messages]);

  useEffect(() => {
    const token = localStorage.getItem('cms-token');
    if (!token) return undefined;

    let stopped = false;
    let retryTimer;
    let socket;
    function connect() {
      if (stopped) return;
      setConnectionStatus('connecting');
      socket = new WebSocket(getChatSocketUrl());
      socket.addEventListener('open', () => {
        socket.send(JSON.stringify({ type: 'authenticate', token }));
      });
      socket.addEventListener('message', (event) => {
        let payload;
        try {
          payload = JSON.parse(event.data);
        } catch {
          setError('A live chat update could not be read.');
          return;
        }
        if (payload.type === 'authenticated') {
          setConnectionStatus('live');
          return;
        }
        if (payload.type !== 'message') return;

        refreshConversations().catch((loadError) => setError(loadError.message));
        if (!memberId || (payload.message.senderId !== memberId && payload.message.recipientId !== memberId)) return;
        setMessages((current) => appendChatMessage(current, payload.message));
        if (payload.message.senderId === memberId) {
          apiRequest(`/chat/${encodeURIComponent(memberId)}/messages`)
            .then((data) => setMessages(data.items || []))
            .catch((loadError) => setError(loadError.message));
        }
      });
      socket.addEventListener('error', () => setConnectionStatus('offline'));
      socket.addEventListener('close', (event) => {
        if (stopped) return;
        if (event.code === 4401) {
          setConnectionStatus('auth-error');
          return;
        }
        setConnectionStatus('reconnecting');
        retryTimer = setTimeout(connect, 2000);
      });
    }
    connect();

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      socket?.close();
    };
  }, [memberId, refreshConversations]);

  async function sendMessage(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!memberId || !text || sending) return;
    setSending(true);
    setError('');
    try {
      const data = await apiRequest(`/chat/${encodeURIComponent(memberId)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });
      setMessages((current) => appendChatMessage(current, data.message));
      setDraft('');
      await refreshConversations();
    } catch (sendError) {
      setError(sendError.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="page-content">
      <PageHeading eyebrow="Community" title="Messages" description="Private one-to-one chats with Signal CMS members." />
      {error && <div className="page-panel error-panel" role="alert">{error}</div>}
      {loading ? <div className="page-panel">Loading messages…</div> : (
        <section className="chat-layout">
          <aside className="chat-inbox">
            <div className="chat-inbox-heading"><h2>Inbox</h2><Link to="/members">Find members</Link></div>
            {conversations.length ? conversations.map((conversation) => (
              <Link
                key={conversation.member.id}
                to={`/messages/${conversation.member.id}`}
                className={`chat-conversation${conversation.member.id === memberId ? ' active' : ''}`}
              >
                <span className="avatar-circle">{conversation.member.avatar || conversation.member.name?.slice(0, 1)}</span>
                <span className="chat-conversation-copy">
                  <strong>{conversation.member.name}</strong>
                  <small>{conversation.lastMessage.senderId === user?.id ? 'You: ' : ''}{conversation.lastMessage.body}</small>
                </span>
                {conversation.unreadCount > 0 && <span className="chat-unread-count">{conversation.unreadCount}</span>}
              </Link>
            )) : <p className="chat-empty-inbox">No conversations yet. Browse members to start a chat.</p>}
          </aside>

          <section className="chat-thread">
            {member ? (
              <>
                <header className="chat-thread-header">
                  <Link to={`/members/${member.id}`} className="chat-peer">
                    <span className="avatar-circle">{member.avatar || member.name?.slice(0, 1)}</span>
                    <span><strong>{member.name}</strong><small>{member.role}</small></span>
                  </Link>
                  <span className={`chat-connection-status ${connectionStatus}`}>{connectionStatus === 'live' ? 'Live' : connectionStatus === 'auth-error' ? 'Sign in again' : connectionStatus}</span>
                </header>
                <div className="chat-message-list" ref={messageListRef} aria-live="polite">
                  {messages.length ? messages.map((message) => (
                    <article className={`chat-message${message.senderId === memberId ? '' : ' own'}`} key={message.id}>
                      <p>{message.body}</p>
                      <time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
                    </article>
                  )) : <div className="chat-thread-empty"><MessageSquare size={22} /><p>Start the conversation with {member.name}.</p></div>}
                </div>
                <form className="chat-compose" onSubmit={sendMessage}>
                  <textarea
                    aria-label="Write a message"
                    placeholder="Write a message…"
                    maxLength={2000}
                    rows={2}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                  />
                  <button type="submit" className="primary-button" disabled={!draft.trim() || sending} aria-label="Send message">
                    <Send size={17} />Send
                  </button>
                </form>
              </>
            ) : (
              <div className="chat-select-prompt"><MessageSquare size={28} /><h2>Choose a conversation</h2><p>Select a chat or browse members to start a new one.</p><Link to="/members" className="primary-button"><Users size={16} />Browse members</Link></div>
            )}
          </section>
        </section>
      )}
    </main>
  );
}

function ArticleList({ items, empty = 'No articles to display.' }) {
  if (!items?.length) return <div className="empty-state"><BookOpen size={24} /><p>{empty}</p></div>;
  return <div className="card-grid three-up">{items.map((article) => <article className="story-card" key={article.id}><div className="story-body"><span className="badge">{article.status || 'published'}</span><h3><Link to={`/article/${article.id}`}>{article.title}</Link></h3><p>{article.summary}</p><Link className="text-link" to={`/article/${article.id}`}>Open article</Link></div></article>)}</div>;
}

function NotificationsPage({ user }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => { apiRequest('/me/notifications').then((data) => setItems(data.items || [])).catch((loadError) => setError(loadError.message)).finally(() => setLoading(false)); }, []);
  async function markRead(id) {
    try {
      await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
      setItems((current) => current.map((item) => item.id === id ? { ...item, read: true } : item));
    } catch (actionError) {
      if (actionError.message !== 'Authentication required.') setError(actionError.message);
    }
  }
  if (!localStorage.getItem('cms-token')) return <AccessNotice />;
  return <main className="page-content"><PageHeading eyebrow="Updates" title="Notifications" description="Moderation, freshness and account updates." />
    {loading ? <div className="page-panel">Loading notifications…</div> : error ? <div className="page-panel error-panel">{error}</div> : items.length ? <div className="notification-list">{items.map((item) => <article className={`notification-item${item.read ? '' : ' unread'}`} key={item.id}><Bell size={18} /><div><strong>{item.title}</strong><small>{new Date(item.createdAt).toLocaleString()}</small>{user?.role === 'admin' && item.type === 'article_review' && <Link className="text-link" to="/admin/review">Open review queue</Link>}</div>{!item.read && <button className="secondary-button" onClick={() => markRead(item.id)}>Mark read</button>}</article>)}</div> : <div className="empty-state">You’re all caught up.</div>}
  </main>;
}

function SettingsPage({ user }) {
  const [profile, setProfile] = useState(null);
  const [categories, setCategories] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!localStorage.getItem('cms-token')) return;
    Promise.all([apiRequest('/me/profile'), apiRequest('/categories')])
      .then(([data, categoryData]) => { setProfile(data.user); setCategories(categoryData); })
      .catch((loadError) => {
        if (loadError.message !== 'Authentication required.') setError(loadError.message);
      });
  }, [user?.id]);
  if (!localStorage.getItem('cms-token')) return <AccessNotice />;
  if (!profile && !error) return <main className="page-panel">Loading account settings…</main>;
  async function save(event) {
    event.preventDefault();
    try {
      const result = await apiRequest('/me/profile', { method: 'PUT', body: JSON.stringify(profile) });
      setProfile(result.user);
      setMessage('Profile and interests saved.');
      setError('');
    } catch (saveError) { setError(saveError.message); }
  }
  return <main className="page-content"><PageHeading eyebrow="Account" title="Settings" description="Manage your profile and reading interests." />
    {error && <div className="page-panel error-panel">{error}</div>}
    {profile && <form className="section-card editor-form" onSubmit={save}>
      <label>Display name<input value={profile.name || ''} required minLength={2} maxLength={80} onChange={(event) => setProfile({ ...profile, name: event.target.value })} /></label>
      <label>About you<textarea value={profile.bio || ''} maxLength={500} onChange={(event) => setProfile({ ...profile, bio: event.target.value })} /></label>
      <label>Account email<input value={profile.email || ''} disabled /></label>
      <fieldset className="interest-fieldset"><legend>Topics you’re interested in</legend>{categories.map((category) => <label key={category.id} className="checkbox-label"><input type="checkbox" checked={(profile.preferences || []).includes(category.id)} onChange={(event) => setProfile({ ...profile, preferences: event.target.checked ? [...(profile.preferences || []), category.id] : (profile.preferences || []).filter((item) => item !== category.id) })} />{category.name}</label>)}</fieldset>
      {message && <p className="success-message" role="status">{message}</p>}
      <button className="primary-button" type="submit">Save settings</button>
    </form>}
  </main>;
}

function AuthorArticlesPage({ user }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user?.id) return;
    apiRequest(`/articles?authorId=${encodeURIComponent(user.id)}&limit=50`).then((data) => setItems(data.items || [])).catch((loadError) => setError(loadError.message));
  }, [user?.id]);
  if (!user || !['author', 'admin'].includes(user.role)) return <AccessNotice message="Sign in with an author or admin account to manage articles." />;
  return <main className="page-content"><PageHeading eyebrow="Author workspace" title="My articles" action={<Link to="/author/new" className="primary-button"><PenLine size={16} />New article</Link>} />
    {error ? <div className="page-panel error-panel">{error}</div> : <div className="table-wrap section-card"><table><thead><tr><th>Article</th><th>Status</th><th>Risk</th><th>Updated</th><th>Actions</th></tr></thead><tbody>{items.map((article) => <tr key={article.id}><td>{article.title}{article.review?.feedback && <small className="reason-line">Reviewer feedback: {article.review.feedback}</small>}</td><td><span className="status-badge">{article.status}</span></td><td>{article.moderation?.riskScore ?? '—'}</td><td>{new Date(article.updatedAt || article.createdAt).toLocaleDateString()}</td><td><Link className="text-link" to={article.status === 'published' ? `/article/${article.id}` : `/author/edit/${article.id}`}>{article.status === 'published' ? 'View' : 'Edit'}</Link></td></tr>)}</tbody></table>{!items.length && <p className="muted-copy">You haven’t created any articles yet.</p>}</div>}
  </main>;
}

function ArticleEditorPage({ user, token }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const storageKey = `signal-cms:article-draft:${user?.id || 'unknown'}:${id || 'new'}`;
  const [recovery, setRecovery] = useState(() => readStoredArticleDraft(storageKey));
  const recoveryDraft = recovery.draft;
  const recoveryError = recovery.error;
  const [form, setForm] = useState({ title: '', summary: '', content: '', tags: '', categoryIds: [], coverImage: '', quiz: null });
  const [editorLoaded, setEditorLoaded] = useState(!id);
  const [articleReview, setArticleReview] = useState(null);
  const [revisions, setRevisions] = useState([]);
  const [restoringRevisionId, setRestoringRevisionId] = useState('');
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cloudSaveStatus, setCloudSaveStatus] = useState('idle');
  const [cloudSavedAt, setCloudSavedAt] = useState('');
  const [cloudSavedSnapshot, setCloudSavedSnapshot] = useState('');
  const [cloudError, setCloudError] = useState('');
  const [message, setMessage] = useState('');
  const [autoSaveStatus, setAutoSaveStatus] = useState('idle');
  const [localSavedAt, setLocalSavedAt] = useState(recoveryDraft?.savedAt || '');
  const [showPreview, setShowPreview] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [suggesting, setSuggesting] = useState(false);
  const [assistantInput, setAssistantInput] = useState('');
  const [assistantMessages, setAssistantMessages] = useState([]);
  const [assistantLoading, setAssistantLoading] = useState(false);
  const formSnapshot = JSON.stringify(form);
  const lastLocalSnapshotRef = useRef(formSnapshot);
  const latestFormRef = useRef(form);
  const cloudArticleIdRef = useRef(id || '');
  const cloudAttemptedSnapshotRef = useRef('');

  useEffect(() => {
    latestFormRef.current = form;
  }, [form]);

  useEffect(() => {
    let active = true;
    apiRequest('/categories').then(setCategories).catch((loadError) => setError(loadError.message));
    if (id) {
      apiRequest(`/articles/${id}`).then(async (article) => {
        if (!active) return;
        const articleForm = { title: article.title, summary: article.summary, content: article.content, tags: (article.tags || []).join(', '), categoryIds: article.categoryIds || [], coverImage: article.coverImage || '', quiz: article.quiz || null };
        cloudArticleIdRef.current = article.id;
        setCloudSavedSnapshot(JSON.stringify(articleForm));
        setCloudSavedAt(article.updatedAt || '');
        setCloudSaveStatus('saved');
        lastLocalSnapshotRef.current = JSON.stringify(articleForm);
        setForm(articleForm);
        setArticleReview({ status: article.status, review: article.review });
        const revisionData = await apiRequest(`/articles/${id}/revisions`);
        if (active) setRevisions(revisionData.items || []);
      }).catch((loadError) => {
        if (active) setError(loadError.message);
      }).finally(() => {
        if (active) setEditorLoaded(true);
      });
    }
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    if (
      !editorLoaded ||
      recoveryDraft ||
      !token ||
      !user ||
      !['author', 'admin'].includes(user.role) ||
      formSnapshot === lastLocalSnapshotRef.current
    ) return undefined;

    setAutoSaveStatus('pending');
    const timer = setTimeout(() => {
      const savedAt = new Date().toISOString();
      try {
        localStorage.setItem(storageKey, JSON.stringify({ version: 1, savedAt, form }));
        lastLocalSnapshotRef.current = formSnapshot;
        setLocalSavedAt(savedAt);
        setAutoSaveStatus('saved');
        setRecovery((current) => ({ ...current, error: '' }));
      } catch {
        setAutoSaveStatus('error');
        setRecovery((current) => ({ ...current, error: 'Autosave failed. Check browser storage availability and save the draft manually.' }));
      }
    }, 800);

    return () => clearTimeout(timer);
  }, [editorLoaded, form, formSnapshot, recoveryDraft, storageKey, token, user]);

  const cloudPayload = getCloudAutosavePayload(form);
  const canCloudAutosave = !id || ['draft', 'quarantined', 'rejected', 'changes_requested'].includes(articleReview?.status);
  const cloudNeedsSave = Boolean(cloudPayload && formSnapshot !== cloudSavedSnapshot);

  useEffect(() => {
    const payload = getCloudAutosavePayload(form);
    if (
      !editorLoaded ||
      busy ||
      !payload ||
      !canCloudAutosave ||
      !token ||
      !user ||
      !['author', 'admin'].includes(user.role) ||
      formSnapshot === cloudSavedSnapshot ||
      cloudSaveStatus === 'saving' ||
      (cloudSaveStatus === 'error' && cloudAttemptedSnapshotRef.current === formSnapshot)
    ) return undefined;

    const snapshot = formSnapshot;
    let requestStarted = false;
    const timer = setTimeout(async () => {
      requestStarted = true;
      cloudAttemptedSnapshotRef.current = snapshot;
      setCloudSaveStatus('saving');
      setCloudError('');
      const currentArticleId = cloudArticleIdRef.current || id;
      try {
        const result = currentArticleId
          ? await apiRequest(`/articles/${encodeURIComponent(currentArticleId)}/autosave`, { method: 'PUT', body: JSON.stringify(payload) })
          : await apiRequest('/articles', { method: 'POST', body: JSON.stringify(payload) });
        const savedArticle = result.article;
        cloudArticleIdRef.current = savedArticle.id;
        setCloudSavedSnapshot(snapshot);
        setCloudSavedAt(savedArticle.updatedAt || new Date().toISOString());
        setCloudSaveStatus('saved');
        setArticleReview({ status: savedArticle.status, review: savedArticle.review });

        if (JSON.stringify(latestFormRef.current) === snapshot) {
          try {
            localStorage.removeItem(storageKey);
            lastLocalSnapshotRef.current = snapshot;
            setLocalSavedAt('');
            setAutoSaveStatus('idle');
            setRecovery((current) => ({ ...current, draft: null, error: '' }));
          } catch {
            setRecovery((current) => ({ ...current, error: 'The draft is saved to the cloud, but its local backup could not be removed.' }));
          }
        }
      } catch (saveError) {
        setCloudSaveStatus('error');
        setCloudError(saveError.message);
      }
    }, 1500);

    return () => {
      if (!requestStarted) clearTimeout(timer);
    };
  }, [articleReview?.status, busy, canCloudAutosave, cloudSaveStatus, cloudSavedSnapshot, editorLoaded, form, formSnapshot, id, storageKey, token, user]);

  if (!token) return <AccessNotice message="Sign in with an author or admin account to write articles." />;
  if (!user) return <div className="page-panel">Checking your account…</div>;
  if (!['author', 'admin'].includes(user.role)) return <AccessNotice message="Only authors and admins can create or edit articles." />;
  if (!editorLoaded) return <main className="page-content"><div className="page-panel">Loading article editor…</div></main>;

  function restoreLocalDraft() {
    setForm(recoveryDraft.form);
    lastLocalSnapshotRef.current = JSON.stringify(recoveryDraft.form);
    setRecovery((current) => ({ ...current, draft: null, error: '' }));
    setLocalSavedAt(recoveryDraft.savedAt);
    setAutoSaveStatus('saved');
  }

  function discardLocalDraft() {
    try {
      localStorage.removeItem(storageKey);
      lastLocalSnapshotRef.current = formSnapshot;
      setRecovery((current) => ({ ...current, draft: null, error: '' }));
      setLocalSavedAt('');
      setAutoSaveStatus('idle');
    } catch {
      setRecovery((current) => ({ ...current, error: 'Could not remove the saved local draft from this browser.' }));
    }
  }

  async function restoreArticleRevision(revision) {
    if (!window.confirm(`Restore version ${revision.version}? It will be sent for administrator approval before it can be published.`)) return;
    setRestoringRevisionId(revision.id);
    setError('');
    try {
      const result = await apiRequest(`/articles/${encodeURIComponent(id)}/revisions/${encodeURIComponent(revision.id)}/restore`, { method: 'POST' });
      const restoredForm = {
        title: result.article.title,
        summary: result.article.summary,
        content: result.article.content,
        tags: (result.article.tags || []).join(', '),
        categoryIds: result.article.categoryIds || [],
        coverImage: result.article.coverImage || '',
        quiz: result.article.quiz || null,
      };
      setForm(restoredForm);
      setCloudSavedSnapshot(JSON.stringify(restoredForm));
      setCloudSavedAt(result.article.updatedAt);
      setCloudSaveStatus('saved');
      setCloudError('');
      setArticleReview({ status: result.article.status, review: result.article.review });
      setRevisions((current) => [
        result.revision,
        ...current.filter((item) => item.id !== result.revision.id),
      ].sort((left, right) => right.version - left.version).slice(0, 20));
      setMessage(`Version ${revision.version} restored and submitted for admin review.`);
    } catch (restoreError) { setError(restoreError.message); }
    finally { setRestoringRevisionId(''); }
  }

  async function save(event, submitForReview = false) {
    event?.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    const payload = { ...form, tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean) };
    const currentArticleId = cloudArticleIdRef.current || id;
    try {
      const result = currentArticleId
        ? await apiRequest(`/articles/${encodeURIComponent(currentArticleId)}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await apiRequest('/articles', { method: 'POST', body: JSON.stringify(payload) });
      const article = result.article;
      cloudArticleIdRef.current = article.id;
      setCloudSavedSnapshot(JSON.stringify(form));
      setCloudSavedAt(article.updatedAt || new Date().toISOString());
      setCloudSaveStatus('saved');
      setCloudError('');
      if (submitForReview) {
        const submission = await apiRequest(`/articles/${article.id}/submit`, { method: 'POST', body: JSON.stringify({}) });
        const submissionStatus = submission.article.status === 'quarantined'
          ? 'sent to the administrator for review'
          : 'submitted for administrator approval';
        setMessage(`${submissionStatus}. ${submission.moderation.reasons.join(' ')}`);
      } else {
        setMessage(article.status === 'pending' ? 'Changes saved. This article is awaiting admin approval.' : 'Draft saved.');
      }
      if (JSON.stringify(latestFormRef.current) === JSON.stringify(form)) {
        try {
          localStorage.removeItem(storageKey);
          lastLocalSnapshotRef.current = JSON.stringify(form);
          setRecovery((current) => ({ ...current, draft: null, error: '' }));
          setLocalSavedAt('');
          setAutoSaveStatus('idle');
        } catch {
          setRecovery((current) => ({ ...current, error: 'The article was saved, but its local recovery copy could not be removed.' }));
        }
      }
      if (!id || submitForReview) navigate('/author/articles');
    } catch (saveError) { setError(saveError.message); }
    finally { setBusy(false); }
  }

  function updateQuizQuestion(questionIndex, update) {
    setForm((current) => ({
      ...current,
      quiz: {
        ...current.quiz,
        questions: current.quiz.questions.map((question, index) => index === questionIndex ? update(question) : question),
      },
    }));
  }

  function addQuizQuestion() {
    setForm((current) => ({
      ...current,
      quiz: {
        questions: [
          ...(current.quiz?.questions || []),
          { prompt: '', options: ['', ''], correctOptionIndex: 0 },
        ],
      },
    }));
  }

  function removeQuizQuestion(questionIndex) {
    setForm((current) => {
      const questions = current.quiz.questions.filter((_, index) => index !== questionIndex);
      return { ...current, quiz: questions.length ? { questions } : null };
    });
  }

  async function suggestImprovements() {
    setSuggesting(true);
    setError('');
    try {
      const result = await apiRequest('/ai/tools/writing', {
        method: 'POST',
        body: JSON.stringify({
          article: { title: form.title, summary: form.summary, content: form.content, tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean) },
        }),
      });
      setSuggestions(result.result.suggestions || []);
    } catch (suggestionError) { setError(suggestionError.message); }
    finally { setSuggesting(false); }
  }

  function applySuggestion(suggestion) {
    if (suggestion.type === 'title') setForm((current) => ({ ...current, title: suggestion.value }));
    if (suggestion.type === 'summary') setForm((current) => ({ ...current, summary: suggestion.value }));
    if (suggestion.type === 'tags') setForm((current) => ({ ...current, tags: [...new Set([...current.tags.split(',').map((tag) => tag.trim()).filter(Boolean), ...suggestion.value])].join(', ') }));
    setSuggestions((current) => current.filter((item) => item !== suggestion));
  }

  async function askAssistant(event) {
    event?.preventDefault();
    const prompt = assistantInput.trim();
    if (!prompt || assistantLoading) return;
    setAssistantMessages((current) => [...current, { role: 'user', text: prompt }]);
    setAssistantInput('');
    setAssistantLoading(true);
    try {
      const response = await apiRequest('/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          message: prompt,
          article: {
            title: form.title,
            summary: form.summary,
            content: form.content,
            tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
          },
        }),
      });
      setAssistantMessages((current) => [...current, {
        role: 'assistant',
        text: response.text,
        note: response.note,
        action: response.action,
        suggestions: response.suggestions || [],
      }]);
    } catch (assistantError) {
      setAssistantMessages((current) => [...current, { role: 'assistant', text: assistantError.message, error: true }]);
    } finally {
      setAssistantLoading(false);
    }
  }

  return <main className="page-content"><PageHeading eyebrow="Author workspace" title={id ? 'Edit article' : 'Write an article'} description="Submitted articles and quizzes require administrator approval before publication." />
    <form className="section-card editor-form" onSubmit={(event) => save(event)}>
      {articleReview && <div className="note-card"><strong>Current status: {articleReview.status}</strong>{articleReview.review?.feedback && <p>Reviewer feedback: {articleReview.review.feedback}</p>}</div>}
      <div className="editor-cloud-status" role="status">
        <strong>{cloudSaveStatus === 'saving' ? 'Saving draft to cloud…' : cloudSaveStatus === 'error' ? 'Cloud autosave failed' : !canCloudAutosave ? 'Cloud autosave paused for this article status' : !cloudPayload ? 'Cloud autosave waiting for required fields' : cloudNeedsSave ? 'Cloud sync scheduled' : cloudSavedAt ? 'Draft saved to cloud' : 'Cloud autosave is ready'}</strong>
        <span>{cloudSaveStatus === 'error' ? 'Fix the issue below or edit the draft to retry.' : !canCloudAutosave ? 'Use the existing workflow buttons to save or submit this article.' : !cloudPayload ? 'Complete the title and article content; incomplete work remains protected by this browser’s local recovery copy.' : cloudNeedsSave ? 'Changes sync automatically after you pause typing.' : cloudSavedAt ? `Last synced ${new Date(cloudSavedAt).toLocaleString()}.` : 'Valid drafts sync to the server and are available from your author workspace.'}</span>
      </div>
      {cloudSaveStatus === 'error' && cloudError && <p className="error-panel inline-error" role="alert">{cloudError}</p>}
      <div className="editor-autosave" role="status">
        <strong>{autoSaveStatus === 'pending' ? 'Saving locally…' : autoSaveStatus === 'saved' ? 'Draft saved on this device' : autoSaveStatus === 'error' ? 'Local autosave unavailable' : 'Autosave is ready'}</strong>
        <span>{localSavedAt ? `Local recovery copy saved ${new Date(localSavedAt).toLocaleString()}` : 'A local recovery copy is kept until the draft syncs to the cloud.'}</span>
      </div>
      {recoveryDraft && <div className="editor-recovery" role="status">
        <div><strong>Unsaved local draft found</strong><p>Saved on this device {new Date(recoveryDraft.savedAt).toLocaleString()}. Restore it or discard it.</p></div>
        <div className="button-row"><button type="button" className="primary-button" onClick={restoreLocalDraft}>Restore draft</button><button type="button" className="secondary-button" onClick={discardLocalDraft}>Discard</button></div>
      </div>}
      {recoveryError && <p className="error-panel inline-error" role="alert">{recoveryError}</p>}
      <div className="editor-toolbar"><span className="muted-copy">AI suggestions never overwrite your draft automatically.</span><button type="button" className="secondary-button" disabled={suggesting} onClick={suggestImprovements}><Sparkles size={15} />{suggesting ? 'Analyzing…' : 'Suggest improvements'}</button></div>
      <section className="editor-copilot" aria-labelledby="editor-copilot-title">
        <div className="section-header">
          <div><span className="eyebrow">Writing assistant</span><h2 id="editor-copilot-title">Ask about this draft</h2></div>
          <span className="copilot-role">{user.role === 'admin' ? 'Admin tools' : 'Author tools'}</span>
        </div>
        <div className="copilot-thread" aria-live="polite">
          {!assistantMessages.length && <p className="muted-copy">Ask for title ideas, a summary, tags, writing suggestions, or a quality check. Admins can also request an advisory moderation analysis.</p>}
          {assistantMessages.map((entry, index) => <article className={`copilot-message ${entry.role}${entry.error ? ' error' : ''}`} key={`${entry.role}-${index}`}>
            <strong>{entry.role === 'user' ? 'You' : 'Copilot'}{entry.action ? ` · ${entry.action}` : ''}</strong>
            <p>{entry.text}</p>
            {entry.suggestions?.map((suggestion, suggestionIndex) => <div className="copilot-suggestion" key={`${index}-${suggestionIndex}`}>
              <div><strong>{suggestion.type === 'note' ? 'Editorial note' : suggestion.type}</strong><p>{Array.isArray(suggestion.value) ? suggestion.value.join(', ') : suggestion.value}</p>{suggestion.reason && <small>{suggestion.reason}</small>}</div>
              {['title', 'summary', 'tags'].includes(suggestion.type) && <button type="button" className="secondary-button" onClick={() => applySuggestion(suggestion)}>Apply</button>}
            </div>)}
            {entry.note && <small className="copilot-note">{entry.note}</small>}
          </article>)}
          {assistantLoading && <p className="muted-copy" role="status">Copilot is reviewing the draft…</p>}
        </div>
        <div className="copilot-compose">
          <input aria-label="Ask the writing assistant" value={assistantInput} maxLength={1000} placeholder="e.g. Suggest a clearer title" onChange={(event) => setAssistantInput(event.target.value)} onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              askAssistant();
            }
          }} />
          <button type="button" className="primary-button" disabled={!assistantInput.trim() || assistantLoading} onClick={askAssistant}>{assistantLoading ? 'Thinking…' : 'Ask copilot'}</button>
        </div>
        <small className="copilot-note">Suggestions are optional. The copilot cannot publish content or bypass administrator approval.</small>
      </section>
      {suggestions.map((suggestion) => <div className="suggestion-card" key={`${suggestion.type}-${suggestion.value}`}><div><strong>{suggestion.type}</strong><p>{Array.isArray(suggestion.value) ? suggestion.value.join(', ') : suggestion.value}</p><small>{suggestion.reason}</small></div><div className="button-row"><button type="button" className="primary-button" onClick={() => applySuggestion(suggestion)}>Apply</button><button type="button" className="secondary-button" onClick={() => setSuggestions((current) => current.filter((item) => item !== suggestion))}>Dismiss</button></div></div>)}
      <label>Title<input value={form.title} maxLength={180} minLength={4} required onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
      <label>Summary<textarea value={form.summary} maxLength={500} onChange={(event) => setForm({ ...form, summary: event.target.value })} /></label>
      <label>Article content<textarea className="content-editor" value={form.content} minLength={30} maxLength={100000} required onChange={(event) => setForm({ ...form, content: event.target.value })} /></label>
      <div className="editor-preview-actions"><button type="button" className="secondary-button" aria-expanded={showPreview} onClick={() => setShowPreview((current) => !current)}><Eye size={15} />{showPreview ? 'Hide preview' : 'Preview article'}</button></div>
      {showPreview && <section className="editor-preview" aria-labelledby="editor-preview-title">
        <div className="editor-preview-heading"><span className="eyebrow">Live preview</span><h2 id="editor-preview-title">{form.title.trim() || 'Article title preview'}</h2></div>
        {form.coverImage && <div className="article-image-wrap"><img src={form.coverImage} alt="" /></div>}
        <div className="article-header-panel">
          {form.categoryIds.length > 0 && <div className="article-breadcrumbs">{categories.filter((category) => form.categoryIds.includes(category.id)).map((category) => category.name).join(' · ')}</div>}
          <p className="article-summary">{form.summary || 'Your article summary will appear here.'}</p>
          {!!form.tags.trim() && <div className="article-meta">{form.tags.split(',').map((tag) => tag.trim()).filter(Boolean).map((tag) => <span className="category-pill" key={tag}>{tag}</span>)}</div>}
        </div>
        <article className="article-body-panel"><p className="article-content-text">{form.content || 'Your article content will appear here.'}</p></article>
      </section>}
      <section className="quiz-editor">
        <div className="section-header">
          <div><span className="eyebrow">Optional</span><h2>Article quiz</h2><p className="muted-copy">Add up to 20 questions with 2–6 answer options each.</p></div>
          <button type="button" className="secondary-button" disabled={(form.quiz?.questions.length || 0) >= 20} onClick={addQuizQuestion}>Add question</button>
        </div>
        {(form.quiz?.questions || []).map((question, questionIndex) => (
          <fieldset className="quiz-editor-question" key={questionIndex}>
            <div className="quiz-editor-heading">
              <legend>Question {questionIndex + 1}</legend>
              <button type="button" className="text-button" onClick={() => removeQuizQuestion(questionIndex)}>Remove question</button>
            </div>
            <label>Question text<textarea value={question.prompt} minLength={5} maxLength={300} required onChange={(event) => updateQuizQuestion(questionIndex, (current) => ({ ...current, prompt: event.target.value }))} /></label>
            <div className="quiz-editor-options">
              {question.options.map((option, optionIndex) => (
                <div className="quiz-editor-option" key={optionIndex}>
                  <label>
                    <span>Option {optionIndex + 1}{question.correctOptionIndex === optionIndex ? ' · Correct answer' : ''}</span>
                    <input value={option} maxLength={200} required onChange={(event) => updateQuizQuestion(questionIndex, (current) => ({ ...current, options: current.options.map((item, index) => index === optionIndex ? event.target.value : item) }))} />
                  </label>
                  <label className="correct-answer-choice">
                    <input type="radio" name={`correct-answer-${questionIndex}`} checked={question.correctOptionIndex === optionIndex} onChange={() => updateQuizQuestion(questionIndex, (current) => ({ ...current, correctOptionIndex: optionIndex }))} />
                    Correct
                  </label>
                  <button
                    type="button"
                    className="text-button"
                    disabled={question.options.length <= 2}
                    onClick={() => updateQuizQuestion(questionIndex, (current) => {
                      const options = current.options.filter((_, index) => index !== optionIndex);
                      const correctOptionIndex = current.correctOptionIndex === optionIndex
                        ? Math.max(0, optionIndex - 1)
                        : current.correctOptionIndex > optionIndex ? current.correctOptionIndex - 1 : current.correctOptionIndex;
                      return { ...current, options, correctOptionIndex };
                    })}
                  >Remove option</button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="secondary-button"
              disabled={question.options.length >= 6}
              onClick={() => updateQuizQuestion(questionIndex, (current) => ({ ...current, options: [...current.options, ''] }))}
            >Add option</button>
          </fieldset>
        ))}
      </section>
      <label>Tags, comma separated<input value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} placeholder="publishing, analytics, AI" /></label>
      <label>Cover image URL<input type="url" value={form.coverImage} onChange={(event) => setForm({ ...form, coverImage: event.target.value })} placeholder="https://…" /></label>
      <fieldset className="interest-fieldset"><legend>Categories</legend>{categories.map((category) => <label key={category.id} className="checkbox-label"><input type="checkbox" checked={form.categoryIds.includes(category.id)} onChange={(event) => setForm({ ...form, categoryIds: event.target.checked ? [...form.categoryIds, category.id] : form.categoryIds.filter((item) => item !== category.id) })} />{category.name}</label>)}</fieldset>
      {id && <section className="section-card"><div className="section-header"><div><span className="eyebrow">Article history</span><h2>Submitted revisions</h2></div></div>{revisions.length ? <div className="notification-list">{revisions.map((revision) => <article className="notification-item" key={revision.id}><History size={18} /><div><strong>Version {revision.version}</strong><small>{revision.source === 'restore' ? `Restored from version ${revision.restoredFromVersion}` : 'Submitted for review'} · {new Date(revision.createdAt).toLocaleString()}</small><small>{revision.title}</small></div><button type="button" className="secondary-button" disabled={busy || Boolean(restoringRevisionId)} onClick={() => restoreArticleRevision(revision)}>{restoringRevisionId === revision.id ? 'Restoring…' : 'Restore version'}</button></article>)}</div> : <p className="muted-copy">No submitted revisions yet. A version is saved each time you submit the article for review.</p>}</section>}
      {error && <div className="error-panel inline-error">{error}</div>}
      {message && <p className="success-message" role="status">{message}</p>}
      <div className="button-row"><button className="secondary-button" type="submit" disabled={busy || cloudSaveStatus === 'saving'}>{busy || cloudSaveStatus === 'saving' ? 'Saving…' : 'Save draft'}</button><button className="primary-button" type="button" disabled={busy || cloudSaveStatus === 'saving'} onClick={(event) => save(event, true)}>{busy || cloudSaveStatus === 'saving' ? 'Saving…' : 'Submit for admin approval'}</button></div>
    </form>
  </main>;
}

function AuthorAnalyticsPage({ user }) {
  const [stats, setStats] = useState(null);
  const [days, setDays] = useState('30');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user) return;
    apiRequest(`/me/analytics?days=${days}`).then((data) => setStats(data.stats)).catch((loadError) => setError(loadError.message));
  }, [days, user]);
  if (!user) return <AccessNotice />;
  return <main className="page-content"><PageHeading eyebrow="Performance" title="Author analytics" description="Views and engagement for your published articles." />
    <label className="sort-select">Date range<select value={days} onChange={(event) => setDays(event.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></label>
    {error ? <div className="page-panel error-panel">{error}</div> : stats && <>
      <div className="stats-grid">{[['Views', stats.views], ['Likes', stats.likes], ['Shares', stats.shares], ['Comments', stats.comments], ['Engagement rate', `${stats.engagementRate}%`], ['Published', stats.publishedArticles]].map(([label, value]) => <div className="stat-box" key={label}><span>{label}</span><strong>{Number.isFinite(value) ? value.toLocaleString() : value}</strong></div>)}</div>
      <section className="section-card"><h2>Engagement over time</h2><p className="muted-copy">Counts include interactions recorded by this CMS during the selected range.</p><TrendChart data={stats.timeline || []} lines={[
        { key: 'views', name: 'Views', color: '#647b62' },
        { key: 'likes', name: 'Likes', color: '#b45c53' },
        { key: 'comments', name: 'Comments', color: '#6b759e' },
        { key: 'shares', name: 'Shares', color: '#9c6a39' },
      ]} empty={!stats.activityTracked} emptyMessage="No tracked interactions are available in this period yet." /></section>
      <section className="section-card"><h2>Article status</h2><DistributionChart data={stats.statusBreakdown || []} nameKey="status" valueKey="count" /></section>
      <section className="section-card"><h2>Top performing articles</h2>{stats.topArticles?.length ? <div className="table-wrap"><table><thead><tr><th>Article</th><th>Views</th><th>Likes</th><th>Comments</th><th>Shares</th></tr></thead><tbody>{stats.topArticles.map((article) => <tr key={article.id}><td><Link className="text-link" to={`/article/${article.id}`}>{article.title}</Link></td><td>{article.analytics?.views || 0}</td><td>{article.analytics?.likes || 0}</td><td>{article.analytics?.comments || 0}</td><td>{article.analytics?.shares || 0}</td></tr>)}</tbody></table></div> : <div className="empty-state">No published articles yet.</div>}</section>
      <section className="section-card"><h2>Popular topics</h2><div className="tag-grid">{stats.topics.map((topic) => <span className="category-pill" key={topic.name}>{topic.name} · {topic.count}</span>)}</div></section>
    </>}
  </main>;
}

function ReaderAnalyticsPage({ user }) {
  const [insights, setInsights] = useState(null);
  const [days, setDays] = useState('7');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user) return;
    apiRequest(`/me/reading-insights?days=${days}`)
      .then(setInsights)
      .catch((loadError) => setError(loadError.message));
  }, [days, user]);
  if (!user) return <AccessNotice message="Sign in to view your reading activity and estimated reading time." />;
  return <main className="page-content">
    <PageHeading eyebrow="Reader workspace" title="Reading insights" description="Your reading activity and estimated time based on saved progress." />
    <label className="sort-select">Date range<select value={days} onChange={(event) => { setDays(event.target.value); setError(''); }}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></label>
    {error && <div className="page-panel error-panel">{error}</div>}
    {insights && <>
      <section className="stats-grid">
        <div className="stat-box"><span>Articles read</span><strong>{insights.articlesRead}</strong></div>
        <div className="stat-box"><span>Completed reads</span><strong>{insights.completed}</strong></div>
        <div className="stat-box"><span>Estimated reading time</span><strong>{insights.estimatedMinutes} min</strong></div>
      </section>
      <section className="section-card">
        <h2>Reading activity</h2>
        <p className="muted-copy">Daily reading history. Time is an estimate based on article word count and recorded progress, not a timed session.</p>
        <TrendChart data={insights.timeline || []} lines={[{ key: 'reads', name: 'Articles read', color: '#647b62' }]} emptyMessage="No reading activity is recorded for this period yet." />
      </section>
      <section className="section-card"><h2>Top categories</h2>{insights.topCategories?.length ? <div className="tag-grid">{insights.topCategories.map((category) => <span className="category-pill" key={category.name}>{category.name} · {category.reads}</span>)}</div> : <div className="empty-state">Read a published article to see category insights.</div>}</section>
    </>}
  </main>;
}

function FreshnessPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [linkChecks, setLinkChecks] = useState([]);
  async function runCheck() {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest('/freshness/check', { method: 'POST', body: JSON.stringify({}) });
      setLinkChecks(result.linkChecks || []);
      const data = await apiRequest('/me/freshness');
      setItems(data.items || []);
    } catch (checkError) { setError(checkError.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { apiRequest('/me/freshness').then((data) => setItems(data.items || [])).catch((loadError) => setError(loadError.message)); }, []);
  if (!localStorage.getItem('cms-token')) return <AccessNotice />;
  return <main className="page-content"><PageHeading eyebrow="Content health" title="Freshness alerts" description="Find aging articles and safely check external links from your published content." action={<button className="primary-button" type="button" onClick={runCheck} disabled={loading}><Activity size={16} />{loading ? 'Checking…' : 'Run freshness check'}</button>} />
    {error && <div className="page-panel error-panel">{error}</div>}
    <section className="section-card"><h2>Articles needing attention</h2>{items.length ? <div className="notification-list">{items.map((item) => <article className="notification-item" key={item.id}><Clock3 size={18} /><div>    <strong><Link to={`/article/${item.articleId}`}>{item.title}</Link></strong><small>{item.reason}</small></div></article>)}</div> : <div className="empty-state">No open freshness alerts.</div>}</section>
    {linkChecks.length > 0 && <section className="section-card"><h2>External link checks</h2><div className="table-wrap"><table><thead><tr><th>Article</th><th>Link</th><th>Result</th><th>Details</th></tr></thead><tbody>    {linkChecks.map((item) => <tr key={`${item.articleId}-${item.url}`}><td>{item.articleId}</td><td><span className="link-cell">{item.url}</span></td><td>{item.status}</td><td>{item.reason}</td></tr>)}</tbody></table></div></section>}
  </main>;
}

function AIToolsPage() {
  const [tool, setTool] = useState('summary');
  const [form, setForm] = useState({ articleId: '', title: '', summary: '', content: '', tags: '' });
  const [articles, setArticles] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { apiRequest('/articles?limit=50').then((data) => setArticles(data.items || [])).catch((loadError) => setError(loadError.message)); }, []);
  async function run(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const article = { title: form.title, summary: form.summary, content: form.content, tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean) };
      const payload = await apiRequest(`/ai/tools/${tool}`, { method: 'POST', body: JSON.stringify({ articleId: form.articleId || undefined, article }) });
      setResult(payload);
    } catch (runError) { setError(runError.message); }
    finally { setLoading(false); }
  }
  if (!localStorage.getItem('cms-token')) return <AccessNotice message="Sign in to run content and moderation analysis tools." />;
  return <main className="page-content"><PageHeading eyebrow="Editorial studio" title="AI tools" description="Deterministic local tools are available without external AI credentials. Review every result before applying it." />
    <form className="section-card editor-form" onSubmit={run}>
      <label>Tool<select value={tool} onChange={(event) => setTool(event.target.value)}><option value="summary">Article summarizer</option><option value="writing">Writing improvement</option><option value="title">Title suggestions</option><option value="tags">Tag suggestions</option><option value="grammar">Grammar & readability</option><option value="topics">Topic analyzer</option><option value="quality">Content quality & duplicate check</option><option value="moderation">Moderation analysis</option><option value="related">Related article finder</option></select></label>
      {tool === 'related' && <label>Published article<select value={form.articleId} onChange={(event) => setForm({ ...form, articleId: event.target.value })}><option value="">Choose article</option>{articles.filter((article) => article.status === 'published').map((article) => <option value={article.id} key={article.id}>{article.title}</option>)}</select></label>}
      <label>Title<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
      <label>Summary<textarea value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} /></label>
      <label>Content<textarea className="content-editor compact-editor" value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} /></label>
      <label>Tags, comma separated<input value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} /></label>
      {error && <div className="error-panel inline-error">{error}</div>}
      <button className="primary-button" type="submit" disabled={loading}>{loading ? 'Analyzing…' : <><WandSparkles size={16} />Run tool</>}</button>
    </form>
    <section className="section-card ai-result"><h2>Analysis result</h2>{result ? <><p className="muted-copy">{result.providerMessage || 'Local relevance engine'}</p><pre>{JSON.stringify(result.result, null, 2)}</pre></> : <p className="muted-copy">Choose a tool and provide an article to see suggestions.</p>}</section>
  </main>;
}

function ReviewQueuePage() {
  const [items, setItems] = useState(() => localStorage.getItem('cms-token') ? [] : [
    {
      id: 'preview-review-1',
      title: 'A Practical Guide to Responsible AI',
      summary: 'How publishing teams can document AI-assisted work while preserving editorial accountability.',
      content: 'This draft proposes a clear review workflow, source labeling, and human approval requirements for AI-assisted editorial content.',
      status: 'pending',
      moderation: { riskScore: 42, reasons: ['AI-assisted claims', 'External links'] },
      quiz: { questions: [{ prompt: 'What is the primary goal of AI disclosure?', options: ['Increase traffic', 'Protect reader trust'], correctOptionIndex: 1 }] },
    },
  ]);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [reason, setReason] = useState('');
  const load = () => {
    if (!localStorage.getItem('cms-token')) return Promise.resolve();
    return apiRequest('/moderation/queue')
      .then((data) => setItems(data.items || []))
      .catch((loadError) => {
        if (loadError.message !== 'Authentication required.') setError(loadError.message);
      });
  };
  useEffect(() => { load(); }, []);
  async function decide(articleId, decision) {
    if (reason.trim().length < 3) {
      setError('Enter a review reason of at least 3 characters before making a decision.');
      return;
    }
    setBusyId(articleId);
    try {
      await apiRequest(`/moderation/articles/${articleId}/decision`, { method: 'POST', body: JSON.stringify({ decision, reason }) });
      await load();
    } catch (actionError) { setError(actionError.message); }
    finally { setBusyId(''); }
  }
  return <main className="page-content admin-page"><PageHeading eyebrow="Trust & safety" title="Moderation review queue" description="Review pending and quarantined submissions, including their article quizzes. Every decision is recorded in the audit history." />
    <label className="editor-label">Decision reason<textarea value={reason} minLength={3} maxLength={1000} required onChange={(event) => setReason(event.target.value)} /></label>
    {error && <div className="page-panel error-panel">{error}</div>}
    {items.length ? <div className="review-list">{items.map((article) => <article className="section-card review-card" key={article.id}><div><span className="status-badge">{article.status}</span><h2>{article.title}</h2><p>{article.summary}</p><small>Risk {article.moderation?.riskScore ?? 0} · {article.moderation?.reasons?.join(', ')}</small><p className="muted-copy">{article.content}</p>{article.quiz?.questions?.map((question, index) => <div className="note-card" key={`${article.id}-quiz-${index}`}><strong>Quiz {index + 1}: {question.prompt}</strong><p>{question.options.map((option, optionIndex) => `${optionIndex + 1}. ${option}${optionIndex === question.correctOptionIndex ? ' (correct)' : ''}`).join(' · ')}</p></div>)}</div><div className="button-row"><button className="primary-button" disabled={busyId === article.id} onClick={() => decide(article.id, 'approve')}>Approve & publish</button><button className="secondary-button" disabled={busyId === article.id} onClick={() => decide(article.id, 'request_changes')}>Request changes</button><button className="secondary-button" disabled={busyId === article.id} onClick={() => decide(article.id, 'reject')}>Reject</button><button className="secondary-button" disabled={busyId === article.id} onClick={() => decide(article.id, 'quarantine')}>Quarantine</button></div></article>)}</div> : <div className="empty-state">The review queue is clear.</div>}
  </main>;
}

function AdminReportsPage() {
  const [reports, setReports] = useState(() => localStorage.getItem('cms-token') ? [] : [
    { id: 'preview-report-1', reason: 'Misleading headline', targetType: 'article', targetId: 'a-preview', status: 'open', details: 'The headline does not accurately reflect the article summary.' },
    { id: 'preview-report-2', reason: 'Unwanted promotional content', targetType: 'comment', targetId: 'c-preview', status: 'open', details: 'Repeated self-promotion and external links.' },
  ]);
  const [appeals, setAppeals] = useState(() => localStorage.getItem('cms-token') ? [] : [
    { id: 'preview-appeal-1', reason: 'I corrected the reported claim', articleId: 'a-preview', status: 'open', decision: 'The author requests a second editorial review.' },
  ]);
  const [pendingComments, setPendingComments] = useState(() => localStorage.getItem('cms-token') ? [] : [
    { id: 'preview-comment-1', authorName: 'Nora Patel', articleTitle: 'Getting Started with React', body: 'This guide is useful, but the setup section needs one more example.', moderation: { reasons: ['Needs review'] } },
  ]);
  const [tab, setTab] = useState('reports');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!localStorage.getItem('cms-token')) return;
    try {
      const [reportData, appealData, commentData] = await Promise.all([
        apiRequest('/moderation/reports'),
        apiRequest('/moderation/appeals'),
        apiRequest('/moderation/comments?status=pending'),
      ]);
      setReports(reportData.items || []);
      setAppeals(appealData.items || []);
      setPendingComments(commentData.items || []);
    } catch (loadError) {
      if (loadError.message !== 'Authentication required.') setError(loadError.message);
    }
  }, []);
  useEffect(() => {
    if (!localStorage.getItem('cms-token')) return undefined;
    Promise.all([
      apiRequest('/moderation/reports'),
      apiRequest('/moderation/appeals'),
      apiRequest('/moderation/comments?status=pending'),
    ])
      .then(([reportData, appealData, commentData]) => {
        setReports(reportData.items || []);
        setAppeals(appealData.items || []);
        setPendingComments(commentData.items || []);
      })
      .catch((loadError) => setError(loadError.message));
  }, []);
  async function reviewComment(commentId, decision) {
    try {
      setError('');
      await apiRequest(`/moderation/comments/${commentId}`, { method: 'PATCH', body: JSON.stringify({ decision, reason: 'Reviewed by an administrator.' }) });
      await load();
    } catch (reviewError) { setError(reviewError.message); }
  }
  async function review(kind, item, decision) {
    try {
      const endpoint = kind === 'appeal' ? `/moderation/appeals/${item.id}` : `/moderation/reports/${item.id}`;
      const body = kind === 'appeal' ? { decision, reason: 'Reviewed by an administrator.' } : { status: decision, decision: 'Reviewed by an administrator.' };
      await apiRequest(endpoint, { method: 'PATCH', body: JSON.stringify(body) });
      await load();
    } catch (reviewError) { setError(reviewError.message); }
  }
  return <main className="page-content admin-page"><PageHeading eyebrow="Trust & safety" title="Reports and appeals" description="Review community reports and moderation appeals." />
    <div className="auth-toggle"><button className={tab === 'reports' ? 'active' : ''} onClick={() => setTab('reports')}>Reports ({reports.length})</button><button className={tab === 'appeals' ? 'active' : ''} onClick={() => setTab('appeals')}>Appeals ({appeals.length})</button><button className={tab === 'comments' ? 'active' : ''} onClick={() => setTab('comments')}>Comments ({pendingComments.length})</button></div>
    {error && <div className="page-panel error-panel">{error}</div>}
    {tab === 'comments' && (pendingComments.length ? <div className="notification-list">{pendingComments.map((comment) => <article className="notification-item" key={comment.id}><ShieldCheck size={18} /><div><strong>{comment.authorName} on “{comment.articleTitle}”</strong><small>{comment.body}</small><small>Flagged: {comment.moderation?.reasons?.join(', ') || 'Needs review'}</small></div><div className="button-row"><button className="primary-button" onClick={() => reviewComment(comment.id, 'approve')}>Approve</button><button className="secondary-button" onClick={() => reviewComment(comment.id, 'reject')}>Reject</button></div></article>)}</div> : <div className="empty-state">No comments are waiting for review.</div>)}
    {tab !== 'comments' && <div className="notification-list">{(tab === 'reports' ? reports : appeals).map((item) => <article className="notification-item" key={item.id}><ShieldCheck size={18} /><div><strong>{item.reason}</strong><small>{item.targetType ? `${item.targetType} ${item.targetId}` : `Article ${item.articleId}`} · {item.status}</small><small>{item.details || item.decision}</small></div>{item.status === 'open' && <div className="button-row">{tab === 'reports' ? <><button className="secondary-button" onClick={() => review('report', item, 'resolved')}>Resolve</button><button className="secondary-button" onClick={() => review('report', item, 'dismissed')}>Dismiss</button>{item.targetType === 'comment' && <button className="secondary-button" onClick={() => reviewComment(item.targetId, 'remove')}>Remove comment</button>}</> : <><button className="primary-button" onClick={() => review('appeal', item, 'approve')}>Approve appeal</button><button className="secondary-button" onClick={() => review('appeal', item, 'uphold')}>Uphold</button></>}</div>}</article>)}</div>}
  </main>;
}

function AdminArticlesPage() {
  const [items, setItems] = useState(() => localStorage.getItem('cms-token') ? [] : [
    { id: 'preview-1', title: 'Getting Started with React', authorId: 'Ava Moreno', status: 'published', moderation: { riskScore: 12 }, updatedAt: new Date(Date.now() - 86400000).toISOString() },
    { id: 'preview-2', title: 'The Future of AI', authorId: 'Liam Chen', status: 'published', moderation: { riskScore: 18 }, updatedAt: new Date(Date.now() - 172800000).toISOString() },
    { id: 'preview-3', title: 'Top 10 Travel Destinations', authorId: 'Ava Moreno', status: 'draft', moderation: { riskScore: 8 }, updatedAt: new Date(Date.now() - 259200000).toISOString() },
    { id: 'preview-4', title: 'Healthy Eating Tips', authorId: 'Nora Patel', status: 'published', moderation: { riskScore: 10 }, updatedAt: new Date(Date.now() - 345600000).toISOString() },
    { id: 'preview-5', title: 'Best Games in 2025', authorId: 'Liam Chen', status: 'published', moderation: { riskScore: 14 }, updatedAt: new Date(Date.now() - 432000000).toISOString() },
  ]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!localStorage.getItem('cms-token')) return undefined;
    apiRequest(`/moderation/articles${status ? `?status=${encodeURIComponent(status)}` : ''}`)
      .then((data) => setItems(data.items || []))
      .catch((loadError) => {
        if (loadError.message !== 'Authentication required.') setError(loadError.message);
      });
  }, [status]);
  return <main className="page-content admin-page"><PageHeading eyebrow="Administration" title="Article management" description="Inspect all article states, including drafts, pending submissions and quarantined work." />
    <label className="sort-select">Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All articles</option><option value="draft">Drafts</option><option value="pending">Pending</option><option value="changes_requested">Changes requested</option><option value="rejected">Rejected</option><option value="published">Published</option><option value="quarantined">Quarantined</option><option value="archived">Archived</option></select></label>
    {error && <div className="page-panel error-panel">{error}</div>}
    <div className="table-wrap section-card"><table><thead><tr><th>Title</th><th>Author</th><th>Status</th><th>Risk</th><th>Updated</th><th>Open</th></tr></thead><tbody>{items.map((article) => <tr key={article.id}><td>{article.title}</td><td>{article.authorId}</td><td>{article.status}</td><td>{article.moderation?.riskScore ?? '—'}</td><td>{new Date(article.updatedAt || article.createdAt).toLocaleDateString()}</td><td><Link className="text-link" to={article.status === 'published' ? `/article/${article.id}` : `/author/edit/${article.id}`}>View</Link></td></tr>)}</tbody></table>{!items.length && <p className="muted-copy">No matching articles.</p>}</div>
  </main>;
}

function AdminUsersPage() {
  const [users, setUsers] = useState(() => localStorage.getItem('cms-token') ? [] : [
    { id: 'u-admin-preview', name: 'Demo Admin', email: 'admin@signalcms.dev', role: 'admin', status: 'active', reputation: 96, isCurrentUser: true },
    { id: 'u-author-preview', name: 'Liam Chen', email: 'liam@signalcms.dev', role: 'author', status: 'active', reputation: 88 },
    { id: 'u-reader-preview', name: 'Nora Patel', email: 'nora@signalcms.dev', role: 'reader', status: 'active', reputation: 81 },
  ]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [adjustment, setAdjustment] = useState({ delta: 1, reason: '' });
  const load = useCallback(async () => {
    if (!localStorage.getItem('cms-token')) return;
    try {
      const data = await apiRequest('/moderation/users');
      setUsers(data.items || []);
    } catch (loadError) { setError(loadError.message); }
  }, []);
  useEffect(() => {
    if (!localStorage.getItem('cms-token')) return undefined;
    apiRequest('/moderation/users')
      .then((data) => setUsers(data.items || []))
      .catch((loadError) => {
        if (loadError.message !== 'Authentication required.') setError(loadError.message);
      });
  }, []);

  async function updateRole(userId, role) {
    try {
      await apiRequest(`/moderation/users/${userId}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
      await load();
      setMessage('User role updated.');
    } catch (actionError) { setError(actionError.message); }
  }
  async function setRestriction(user) {
    const reason = window.prompt(`Temporary restriction reason for ${user.name}:`, 'Repeated spam activity');
    if (!reason) return;
    try {
      await apiRequest(`/moderation/users/${user.id}/restriction`, { method: 'PUT', body: JSON.stringify({ durationHours: 24, reason }) });
      await load();
    } catch (actionError) { setError(actionError.message); }
  }
  async function clearRestriction(user) {
    try {
      await apiRequest(`/moderation/users/${user.id}/restriction`, { method: 'DELETE' });
      await load();
    } catch (actionError) { setError(actionError.message); }
  }
  async function deleteUser(user) {
    if (!window.confirm(`Schedule ${user.name}'s account for deletion? The account and articles will be hidden immediately and can be restored for 30 days.`)) return;
    try {
      setError('');
      await apiRequest(`/moderation/users/${user.id}`, { method: 'DELETE' });
      setMessage(`${user.name}'s account is scheduled for deletion and can be restored for 30 days.`);
      await load();
    } catch (actionError) { setError(actionError.message); }
  }
  async function restoreUser(user) {
    try {
      setError('');
      await apiRequest(`/moderation/users/${user.id}/restore`, { method: 'POST' });
      setMessage(`${user.name}'s account and articles were restored.`);
      await load();
    } catch (actionError) { setError(actionError.message); }
  }
  async function giveReputation(userId) {
    if (!adjustment.reason.trim()) { setError('Add a reason before changing reputation.'); return; }
    try {
      await apiRequest(`/moderation/users/${userId}/reputation`, { method: 'POST', body: JSON.stringify({ delta: Number(adjustment.delta), reason: adjustment.reason }) });
      await load();
      setMessage('Reputation event recorded.');
    } catch (actionError) { setError(actionError.message); }
  }

  return <main className="page-content admin-page"><PageHeading eyebrow="Administration" title="User management" description="Manage roles, restrictions, reputation, and recoverable account deletion." />
    {error && <div className="page-panel error-panel">{error}</div>}{message && <p className="success-message">{message}</p>}
    <section className="section-card editor-form"><h2>Reputation adjustment</h2><label>Score change<select value={adjustment.delta} onChange={(event) => setAdjustment({ ...adjustment, delta: event.target.value })}><option value="1">+1</option><option value="3">+3</option><option value="-1">−1</option><option value="-3">−3</option></select></label><label>Reason<input value={adjustment.reason} maxLength={500} onChange={(event) => setAdjustment({ ...adjustment, reason: event.target.value })} /></label><p className="muted-copy">Select a user below and click “Record event”; the same reason cannot be recorded twice for a user on the same day.</p></section>
    <div className="table-wrap section-card"><table><thead><tr><th>User</th><th>Email</th><th>Role</th><th>Status</th><th>Reputation</th><th>Actions</th></tr></thead><tbody>{users.map((user) => <tr key={user.id}><td>{user.name}</td><td>{user.email}</td><td><select aria-label={`Role for ${user.name}`} value={user.role} disabled={user.isCurrentUser || user.status === 'deleted'} onChange={(event) => updateRole(user.id, event.target.value)}><option value="reader">Reader</option><option value="author">Author</option><option value="admin">Admin</option></select></td><td>{user.status}{user.restrictedUntil && <small> until {new Date(user.restrictedUntil).toLocaleString()}</small>}{user.status === 'deleted' && user.deletionExpiresAt && <small> · recover until {new Date(user.deletionExpiresAt).toLocaleString()}</small>}</td><td>{user.reputation ?? '—'}</td><td><div className="button-row">{user.status === 'deleted' ? <button className="primary-button" onClick={() => restoreUser(user)}>Restore account</button> : <>{user.status === 'restricted' ? <button className="secondary-button" onClick={() => clearRestriction(user)}>Lift restriction</button> : user.role !== 'admin' && <button className="secondary-button" onClick={() => setRestriction(user)}>Restrict 24h</button>}<button className="secondary-button" onClick={() => giveReputation(user.id)}>Record event</button><button className="secondary-button" disabled={user.isCurrentUser} onClick={() => deleteUser(user)}>Delete account</button></>}</div></td></tr>)}</tbody></table></div>
  </main>;
}

function AdminTaxonomyPage() {
  const [categories, setCategories] = useState([]);
  const [tags, setTags] = useState([]);
  const [form, setForm] = useState({ name: '', description: '' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    try {
      const [categoryData, tagData] = await Promise.all([apiRequest('/categories'), apiRequest('/tags')]);
      setCategories(categoryData);
      setTags(tagData);
    } catch (loadError) { setError(loadError.message); }
  }, []);
  useEffect(() => {
    Promise.all([apiRequest('/categories'), apiRequest('/tags')])
      .then(([categoryData, tagData]) => {
        setCategories(categoryData);
        setTags(tagData);
      })
      .catch((loadError) => setError(loadError.message));
  }, []);
  async function createCategory(event) {
    event.preventDefault();
    try {
      await apiRequest('/categories', { method: 'POST', body: JSON.stringify(form) });
      setForm({ name: '', description: '' });
      setMessage('Category created.');
      await load();
    } catch (createError) { setError(createError.message); }
  }
  async function deleteCategory(category) {
    try {
      await apiRequest(`/categories/${category.id}`, { method: 'DELETE' });
      await load();
    } catch (deleteError) { setError(deleteError.message); }
  }
  async function renameTag(tag) {
    const name = window.prompt(`Rename tag “${tag.name}”:`, tag.name);
    if (!name || name === tag.name) return;
    try {
      await apiRequest(`/tags/${encodeURIComponent(tag.name)}`, { method: 'PUT', body: JSON.stringify({ name }) });
      await load();
    } catch (renameError) { setError(renameError.message); }
  }
  async function deleteTag(tag) {
    try {
      await apiRequest(`/tags/${encodeURIComponent(tag.name)}`, { method: 'DELETE' });
      await load();
    } catch (deleteError) { setError(deleteError.message); }
  }
  return <main className="page-content admin-page"><PageHeading eyebrow="Administration" title="Categories & tags" description="Keep editorial taxonomy consistent across published content." />
    {error && <div className="page-panel error-panel">{error}</div>}{message && <p className="success-message">{message}</p>}
    <form className="section-card editor-form" onSubmit={createCategory}><h2>Create category</h2><label>Name<input required minLength={2} maxLength={80} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label>Description<textarea maxLength={500} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label><button type="submit" className="primary-button">Add category</button></form>
    <section className="section-card"><h2>Categories</h2><div className="notification-list">{categories.map((category) => <article className="notification-item" key={category.id}><Tags size={17} /><div><strong>{category.name}</strong><small>{category.articleCount} published articles · {category.description}</small></div><button className="secondary-button" onClick={() => deleteCategory(category)}>Delete</button></article>)}</div></section>
    <section className="section-card"><h2>Tags</h2><div className="notification-list">{tags.map((tag) => <article className="notification-item" key={tag.name}><span className="category-pill">{tag.name}</span><div><small>{tag.articleCount} published articles</small></div><button className="secondary-button" onClick={() => renameTag(tag)}>Rename</button><button className="secondary-button" onClick={() => deleteTag(tag)}>Remove</button></article>)}</div></section>
  </main>;
}

function AdminAbusePage() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { apiRequest('/moderation/abuse').then((data) => setItems(data.items || [])).catch((loadError) => setError(loadError.message)); }, []);
  return <main className="page-content admin-page"><PageHeading eyebrow="Trust & safety" title="Spam and abuse signals" description="Repeated posts and comments are logged for review. Automated signals do not permanently suspend accounts." />
    {error && <div className="page-panel error-panel">{error}</div>}
    {items.length ? <div className="notification-list">{items.map((item) => <article className="notification-item" key={item.id}><ShieldCheck size={18} /><div><strong>{item.type} · {item.severity}</strong><small>User {item.userId} · {new Date(item.createdAt).toLocaleString()}</small><small>{item.details}</small></div></article>)}</div> : <div className="empty-state">No suspicious activity has been recorded.</div>}
  </main>;
}

function AdminSettingsPage() {
  const [thresholds, setThresholds] = useState({ autoApprove: 29, review: 69 });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!localStorage.getItem('cms-token')) return undefined;
    apiRequest('/moderation/dashboard')
      .then((data) => setThresholds(data.thresholds || { autoApprove: 29, review: 69 }))
      .catch((loadError) => {
        if (loadError.message !== 'Authentication required.') setError(loadError.message);
      });
    return undefined;
  }, []);
  async function save(event) {
    event.preventDefault();
    setError('');
    if (!localStorage.getItem('cms-token')) {
      setError('Sign in as an administrator to save settings.');
      return;
    }
    try {
      await apiRequest('/moderation/settings', { method: 'PUT', body: JSON.stringify({ moderationThresholds: { autoApprove: Number(thresholds.autoApprove), review: Number(thresholds.review) } }) });
      setMessage('Moderation thresholds saved.');
    } catch (saveError) { setError(saveError.message); }
  }
  return <main className="page-content admin-page"><PageHeading eyebrow="Administration" title="System settings" description="Configure deterministic moderation thresholds for new article submissions." />
    <form className="section-card editor-form" onSubmit={save}><label>Maximum risk score for low-risk classification<input type="number" min="0" max="99" value={thresholds.autoApprove} onChange={(event) => setThresholds({ ...thresholds, autoApprove: event.target.value })} /></label><label>Maximum risk score before quarantine<input type="number" min="1" max="100" value={thresholds.review} onChange={(event) => setThresholds({ ...thresholds, review: event.target.value })} /></label><p className="muted-copy">These thresholds classify moderation risk only; every submission still requires administrator approval before publication. Scores above the review threshold are quarantined for closer review.</p>{error && <div className="error-panel inline-error">{error}</div>}{message && <p className="success-message">{message}</p>}<button className="primary-button" type="submit">Save settings</button></form>
  </main>;
}

function AuditPage() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { apiRequest('/moderation/audit').then((data) => setItems(data.items || [])).catch((loadError) => setError(loadError.message)); }, []);
  return <main className="page-content admin-page"><PageHeading eyebrow="Administration" title="Audit history" description="Administrative and content workflow actions with actor, reason, and outcome." />
    {error && <div className="page-panel error-panel">{error}</div>}
    <div className="table-wrap section-card"><table><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Reason</th><th>Outcome</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td>{new Date(item.createdAt).toLocaleString()}</td><td>{item.actorId}</td><td>{item.action}</td><td>{item.targetType} {item.targetId}</td><td>{item.reason}</td><td>{item.outcome}</td></tr>)}</tbody></table>{!items.length && <p className="muted-copy">No audit entries yet.</p>}</div>
  </main>;
}

function NotFoundPage() {
  return (
    <main className="page-panel error-panel">
      <h2>Page not found</h2>
      <Link to="/" className="primary-button">Return home</Link>
    </main>
  );
}

export default App;
