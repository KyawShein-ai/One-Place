import './App.css';
import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import {
  adminLogin,
  adminLogout,
  apiGet,
  apiPatch,
  API_BASE,
  getAdminCsrfToken,
  setAdminCsrfToken,
  setUnauthorizedHandler,
} from './api';

type Row = Record<string, unknown>;

function useAdminSession() {
  const [status, setStatus] = useState<'loading' | 'authed' | 'anon'>(() =>
    getAdminCsrfToken() ? 'authed' : 'loading',
  );

  useEffect(() => {
    let cancelled = false;
    setUnauthorizedHandler(() => {
      setAdminCsrfToken(null);
      setStatus('anon');
    });

    if (getAdminCsrfToken()) {
      setStatus('authed');
      return () => {
        cancelled = true;
      };
    }

    void apiGet<{ csrfToken: string }>('/auth/admin/csrf')
      .then((data) => {
        if (cancelled) return;
        setAdminCsrfToken(data.csrfToken);
        setStatus('authed');
      })
      .catch(() => {
        if (cancelled) return;
        setAdminCsrfToken(null);
        setStatus('anon');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return status;
}

function formatDate(value: unknown): string {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
}

function money(amount: unknown, currency?: unknown): string {
  if (amount == null || amount === '') return '—';
  return `${amount}${currency ? ` ${currency}` : ''}`;
}

function formatOptionGroups(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) return '—';
  return value
    .map((group) => {
      if (!group || typeof group !== 'object') return '';
      const record = group as { name?: unknown; values?: unknown };
      const name = String(record.name ?? '').trim();
      const values = Array.isArray(record.values)
        ? record.values.map((item) => String(item)).filter(Boolean).join(', ')
        : '';
      if (!name) return '';
      return values ? `${name}: ${values}` : name;
    })
    .filter(Boolean)
    .join(' · ') || '—';
}

function formatVariants(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) return '—';
  const active = value.filter((row) => {
    if (!row || typeof row !== 'object') return false;
    return !(row as { retired?: unknown }).retired;
  });
  if (!active.length) return '—';
  return active
    .map((row) => {
      const record = row as {
        selectedOptions?: Array<{ name?: unknown; value?: unknown }>;
        quantity?: unknown;
      };
      const label = Array.isArray(record.selectedOptions)
        ? record.selectedOptions.map((item) => String(item.value ?? '')).filter(Boolean).join(' / ')
        : '';
      return label ? `${label} (${record.quantity ?? 0})` : '';
    })
    .filter(Boolean)
    .join(' · ') || '—';
}

function activityLabel(value: unknown): string {
  return value === 'active' ? 'Active' : 'Unactive';
}

function statusLabel(value: unknown): string {
  const raw = String(value ?? '').toLowerCase();
  const map: Record<string, string> = {
    active: 'Active',
    unactive: 'Unactive',
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    cancelled: 'Cancelled',
    canceled: 'Cancelled',
    expired: 'Expired',
    submitted: 'Pending',
    under_review: 'Under review',
    draft: 'Draft',
    verified: 'Verified',
    unverified: 'Unverified',
    succeeded: 'Succeeded',
    failed: 'Failed',
    paid: 'Paid',
    inactive: 'Unactive',
  };
  return map[raw] || (value ? String(value) : '—');
}

function badgeClass(value: unknown): string {
  const raw = String(value ?? '').toLowerCase();
  if (['active', 'verified', 'approved', 'succeeded', 'paid'].includes(raw)) return 'badge badge-verified';
  if (['unactive', 'unverified', 'rejected', 'failed', 'cancelled', 'canceled', 'expired'].includes(raw)) {
    return 'badge badge-unverified';
  }
  if (['pending', 'submitted', 'under_review'].includes(raw)) return 'badge badge-pending';
  return 'badge badge-neutral';
}

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@oneplace.local');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      let deviceId = localStorage.getItem('op_admin_device');
      if (!deviceId) {
        deviceId = crypto.randomUUID();
        localStorage.setItem('op_admin_device', deviceId);
      }
      const data = await adminLogin({
        email,
        password,
        deviceId,
        deviceName: 'Admin Web',
        platform: 'admin-web',
      });
      if (data.user.role !== 'admin') throw new Error('Admin access required.');
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={onSubmit}>
        <h1>One Place Admin</h1>
        <p>Desktop operations portal</p>
        {error && <div className="error">{error}</div>}
        <label>
          Email
          <input value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button disabled={loading} type="submit">
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div>
          <div className="brand">One Place</div>
          <div className="brand-sub">Administration</div>
        </div>
        <nav className="side-nav">
          <NavLink to="/" end>Revenue</NavLink>
          <NavLink to="/users">Users</NavLink>
          <NavLink to="/sellers">Sellers</NavLink>
          <NavLink to="/products">Products</NavLink>
          <NavLink to="/verifications">Verification</NavLink>
          <NavLink to="/payments">Payments</NavLink>
          <NavLink to="/subscriptions">Subscriptions</NavLink>
          <NavLink to="/flash-drops">Flash Drops</NavLink>
          <NavLink to="/reviews">Reviews</NavLink>
          <NavLink to="/reports">Reports</NavLink>
        </nav>
        <button
          className="ghost"
          onClick={() => {
            void adminLogout().finally(() => navigate('/login'));
          }}
        >
          Sign out
        </button>
      </aside>
      <main className="workspace">{children}</main>
    </div>
  );
}

function Protected({ children }: { children: React.ReactNode }) {
  const status = useAdminSession();
  if (status === 'loading') {
    return <div className="login-page">Checking session…</div>;
  }
  if (status === 'anon') return <Navigate to="/login" replace />;
  return <Shell>{children}</Shell>;
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="metric">
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
    </div>
  );
}

function PrivateDocThumb({ path }: { path?: unknown }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const value = typeof path === 'string' ? path : '';
    if (!value.startsWith('/uploads/private/')) {
      setSrc('');
      return;
    }
    const ctrl = new AbortController();
    fetch(`${API_BASE}/documents?path=${encodeURIComponent(value)}`, {
      credentials: 'include',
      signal: ctrl.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          if (res.status === 401) {
            setAdminCsrfToken(null);
          }
          return;
        }
        const blob = await res.blob();
        setSrc(URL.createObjectURL(blob));
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [path]);
  if (!src) return <span>—</span>;
  return <img className="thumb" src={src} alt="" loading="lazy" />;
}

function MapModal({
  latitude,
  longitude,
  title,
  onClose,
}: {
  latitude: number;
  longitude: number;
  title: string;
  onClose: () => void;
}) {
  const bbox = `${longitude - 0.01},${latitude - 0.01},${longitude + 0.01},${latitude + 0.01}`;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${latitude},${longitude}`;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <strong>{title}</strong>
          <button className="secondary" onClick={onClose}>Close</button>
        </header>
        <iframe title={title} src={src} />
      </div>
    </div>
  );
}

function GpsLink({
  location,
  label = 'View map',
}: {
  location?: { latitude?: number; longitude?: number } | null;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const lat = Number(location?.latitude);
  const lng = Number(location?.longitude);
  const valid = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!valid) return <span>—</span>;
  return (
    <>
      <button className="linkish" type="button" onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <MapModal latitude={lat} longitude={lng} title="Stored GPS location" onClose={() => setOpen(false)} />
      )}
    </>
  );
}

function usePaged<T extends Row>(path: string) {
  const [items, setItems] = useState<T[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [extra, setExtra] = useState<Row>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiGet<Row>(path);
      setItems((data.items as T[]) ?? []);
      setTotal(Number(data.total ?? 0));
      setExtra(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    load();
  }, [load]);

  return { items, error, loading, page, setPage, total, extra, reload: load };
}

function Pager({
  page,
  total,
  limit = 20,
  onPage,
}: {
  page: number;
  total: number;
  limit?: number;
  onPage: (next: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit) || 1);
  return (
    <div className="pager">
      <span>Page {page} of {pages}</span>
      <button className="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <button className="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

function RevenuePage() {
  const [data, setData] = useState<Row | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    apiGet<Row>('/admin/revenue').then(setData).catch((e) => setError(e.message));
  }, []);
  if (error) return <div className="error">{error}</div>;
  if (!data) return <p className="loading">Loading revenue…</p>;
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Revenue</h1>
          <p>Platform totals from internal payment records.</p>
        </div>
      </div>
      <div className="metrics">
        <Metric label="Total Revenue" value={`${data.totalRevenue ?? 0} ${data.currency ?? ''}`} />
        <Metric label="Subscription" value={`${data.subscriptionRevenue ?? 0}`} />
        <Metric label="Flash Drop" value={`${data.flashDropRevenue ?? 0}`} />
        <Metric label="This Month" value={`${data.monthlyRevenue ?? 0}`} />
        <Metric label="This Year" value={`${data.yearlyRevenue ?? 0}`} />
        <Metric label="Active Subscriptions" value={`${data.activeSubscriptions ?? 0}`} />
        <Metric label="Successful Payments" value={`${data.successfulPayments ?? 0}`} />
        <Metric label="Failed Payments" value={`${data.failedPayments ?? 0}`} />
        <Metric label="Cancelled Payments" value={`${data.cancelledPayments ?? 0}`} />
        <Metric label="Expired Subscriptions" value={`${data.expiredSubscriptions ?? 0}`} />
        <Metric label="Active Flash Drops" value={`${data.activeFlashDrops ?? 0}`} />
        <Metric label="Expired Flash Drops" value={`${data.expiredFlashDrops ?? 0}`} />
      </div>
    </div>
  );
}

function UsersPage() {
  const [page, setPage] = useState(1);
  const { items, error, loading, extra, total } = usePaged<Row>(`/admin/users?page=${page}&limit=20`);
  const counts = (extra.counts as Row) || {};
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Users</h1>
          <p>All registered accounts. Activity is calculated on the server from login and usage timestamps.</p>
        </div>
      </div>
      <div className="metrics">
        <Metric label="Total Users" value={Number(counts.totalUsers ?? 0)} />
        <Metric label="Active Users" value={Number(counts.activeUsers ?? 0)} />
        <Metric label="Unactive Users" value={Number(counts.unactiveUsers ?? 0)} />
      </div>
      {error && <div className="error">{error}</div>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={3}>Loading users…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={3}>No users found.</td></tr>
            ) : items.map((row) => (
              <tr key={String(row.id)}>
                <td>{String(row.fullName || '—')}</td>
                <td>{String(row.email || '—')}</td>
                <td>
                  <span className={badgeClass(row.activityStatus)}>{activityLabel(row.activityStatus)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} onPage={setPage} />
    </div>
  );
}

function SellersPage() {
  const [view, setView] = useState<'approved' | 'request'>('approved');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState('');
  const { items, error, loading, total, reload } = usePaged<Row>(`/admin/sellers?view=${view}&page=${page}&limit=20`);

  async function review(userId: string, approved: boolean) {
    setActionError('');
    try {
      await apiPatch('/verification/admin/seller/review', {
        userId,
        approved,
        note: approved ? 'Approved' : 'Cancelled',
      });
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Review failed');
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Sellers</h1>
          <p>Approved sellers and pending seller applications. Approval upgrades the same User account.</p>
        </div>
      </div>
      <div className="toolbar">
        <label>
          View
          <select
            value={view}
            onChange={(e) => {
              setView(e.target.value as 'approved' | 'request');
              setPage(1);
            }}
          >
            <option value="approved">Approved Sellers</option>
            <option value="request">Request Sellers</option>
          </select>
        </label>
      </div>
      {(error || actionError) && <div className="error">{error || actionError}</div>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Seller Name</th>
              <th>Business Phone</th>
              <th>Business Mail</th>
              <th>NRC</th>
              <th>Face</th>
              <th>GPS Location</th>
              {view === 'request' && <th>Address</th>}
              <th>Type</th>
              {view === 'request' && <th>Verification</th>}
              {view === 'request' && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={10}>Loading sellers…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={10}>{view === 'approved' ? 'No approved sellers.' : 'No seller requests.'}</td></tr>
            ) : items.map((row) => (
              <tr key={String(row.id)}>
                <td>{String(row.ownerName || '—')}</td>
                <td>{String(row.businessPhone || '—')}</td>
                <td>{String(row.businessMail || '—')}</td>
                <td><PrivateDocThumb path={row.nrcImagePath} /></td>
                <td><PrivateDocThumb path={row.faceImagePath} /></td>
                <td><GpsLink location={row.location as { latitude?: number; longitude?: number }} /></td>
                {view === 'request' && <td className="wrap">{String(row.address || '—')}</td>}
                <td>{String(row.typeLabel || 'Seller')}</td>
                {view === 'request' && (
                  <td>
                    <span className={badgeClass(row.verification === 'Verified' ? 'verified' : 'unverified')}>
                      {String(row.verification || 'Unverified')}
                    </span>
                  </td>
                )}
                {view === 'request' && (
                  <td className="actions">
                    <button onClick={() => review(String(row.id), true)}>Approve</button>
                    <button className="danger" onClick={() => review(String(row.id), false)}>Cancel</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} onPage={setPage} />
    </div>
  );
}

function ProductsPage() {
  const [view, setView] = useState<'personal' | 'business'>('personal');
  const [page, setPage] = useState(1);
  const { items, error, loading, total } = usePaged<Row>(`/admin/products?view=${view}&page=${page}&limit=20`);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Products</h1>
          <p>Listings grouped by the owner’s seller lifecycle on the same User account.</p>
        </div>
      </div>
      <div className="toolbar">
        <label>
          Seller group
          <select
            value={view}
            onChange={(e) => {
              setView(e.target.value as 'personal' | 'business');
              setPage(1);
            }}
          >
            <option value="personal">Approved Sellers</option>
            <option value="business">Business Sellers</option>
          </select>
        </label>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Title</th>
              <th>Options</th>
              <th>Variants</th>
              <th>Remaining</th>
              <th>Sold</th>
              <th>Price</th>
              <th>Status</th>
              <th>{view === 'business' ? 'Business Seller Face' : 'Seller Face'}</th>
              {view === 'business' && <th>Store Image</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={view === 'business' ? 10 : 9}>Loading products…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={view === 'business' ? 10 : 9}>No products in this group.</td></tr>
            ) : items.map((row) => (
              <tr key={String(row.id)}>
                <td className="wrap">{String(row.title || '—')}</td>
                <td className="wrap">{formatOptionGroups(row.optionGroups)}</td>
                <td className="wrap">{formatVariants(row.variants)}</td>
                <td>{row.quantity != null ? String(row.quantity) : '—'}</td>
                <td>{row.soldQuantity != null ? String(row.soldQuantity) : '—'}</td>
                <td>{money(row.price)}</td>
                <td><span className={badgeClass(row.status)}>{statusLabel(row.status)}</span></td>
                <td><PrivateDocThumb path={row.sellerFacePath} /></td>
                {view === 'business' && <td><PrivateDocThumb path={row.storeImagePath} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} onPage={setPage} />
    </div>
  );
}

function VerificationsPage() {
  const [status, setStatus] = useState('submitted');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState('');
  const query = status ? `&status=${encodeURIComponent(status)}` : '';
  const { items, error, loading, total, reload } = usePaged<Row>(`/business/admin/verifications?page=${page}&limit=20${query}`);

  async function review(id: string, decision: 'approved' | 'rejected') {
    setActionError('');
    try {
      await apiPatch(`/business/admin/verifications/${id}/review`, {
        decision,
        note: decision === 'approved' ? 'Approved' : 'Rejected',
      });
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Review failed');
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Verification</h1>
          <p>Business Seller verification. Verified Badge requires approval and an active subscription.</p>
        </div>
      </div>
      <div className="toolbar">
        <label>
          Status
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="submitted">Pending</option>
            <option value="under_review">Under review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="draft">Draft</option>
          </select>
        </label>
      </div>
      {(error || actionError) && <div className="error">{error || actionError}</div>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Owner Name</th>
              <th>Business Seller Face</th>
              <th>Business Phone</th>
              <th>Business Mail</th>
              <th>Address</th>
              <th>GPS</th>
              <th>NRC</th>
              <th>License</th>
              <th>Store Image</th>
              <th>Status</th>
              <th>Badge</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={12}>Loading verification requests…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={12}>No verification records.</td></tr>
            ) : items.map((row) => {
              const reviewable = row.verificationStatus === 'submitted' || row.verificationStatus === 'under_review';
              return (
                <tr key={String(row.id)}>
                  <td>{String(row.ownerName || '—')}</td>
                  <td><PrivateDocThumb path={row.faceImagePath} /></td>
                  <td>{String(row.businessPhone || row.phone || '—')}</td>
                  <td>{String(row.businessMail || '—')}</td>
                  <td className="wrap">{String(row.storeAddress || '—')}</td>
                  <td><GpsLink location={row.location as { latitude?: number; longitude?: number }} /></td>
                  <td><PrivateDocThumb path={row.nrcImagePath} /></td>
                  <td><PrivateDocThumb path={row.businessLicensePath} /></td>
                  <td><PrivateDocThumb path={row.storePhotoPath} /></td>
                  <td><span className={badgeClass(row.verificationStatus)}>{statusLabel(row.verificationStatus)}</span></td>
                  <td>
                    {row.verifiedBadgeActive ? (
                      <span className="badge badge-verified">Verified ✓</span>
                    ) : (
                      <span className="badge badge-unverified">Unverified</span>
                    )}
                  </td>
                  <td className="actions">
                    {reviewable && (
                      <>
                        <button onClick={() => review(String(row.id), 'approved')}>Approve</button>
                        <button className="danger" onClick={() => review(String(row.id), 'rejected')}>Reject</button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} onPage={setPage} />
    </div>
  );
}

function PaymentsPage() {
  const [page, setPage] = useState(1);
  const { items, error, loading, total } = usePaged<Row>(`/admin/payments?page=${page}&limit=20`);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Payments</h1>
          <p>Financial records without card PAN, CVV, or secrets.</p>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Owner</th>
              <th>Purpose</th>
              <th>Category</th>
              <th>Amount</th>
              <th>Currency</th>
              <th>Status</th>
              <th>Reference</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8}>Loading payments…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={8}>No payments found.</td></tr>
            ) : items.map((row) => (
              <tr key={String(row.id)}>
                <td>{String(row.ownerName || '—')}</td>
                <td>{statusLabel(row.purpose)}</td>
                <td>{String(row.category || '—')}</td>
                <td>{money(row.amount)}</td>
                <td>{String(row.currency || '—')}</td>
                <td><span className={badgeClass(row.status)}>{statusLabel(row.status)}</span></td>
                <td>{String(row.transactionId || '—')}</td>
                <td>{formatDate(row.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} onPage={setPage} />
    </div>
  );
}

function SubscriptionsPage() {
  const [page, setPage] = useState(1);
  const { items, error, loading, total } = usePaged<Row>(`/admin/subscriptions?page=${page}&limit=20`);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Subscriptions</h1>
          <p>Owner and store image resolve from the same User and Business Profile.</p>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Owner Name</th>
              <th>Plan</th>
              <th>Cycle</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Store Image</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6}>Loading subscriptions…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={6}>No subscriptions found.</td></tr>
            ) : items.map((row) => (
              <tr key={String(row.id)}>
                <td>{String(row.ownerName || '—')}</td>
                <td>{String(row.planName || '—')}</td>
                <td>{statusLabel(row.billingCycle)}</td>
                <td>{money(row.amount)}</td>
                <td><span className={badgeClass(row.status)}>{statusLabel(row.status)}</span></td>
                <td><PrivateDocThumb path={row.storeImagePath} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} onPage={setPage} />
    </div>
  );
}

function FlashDropsPage() {
  const [page, setPage] = useState(1);
  const { items, error, loading, total } = usePaged<Row>(`/admin/flash-drops?page=${page}&limit=20`);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Flash Drops</h1>
          <p>Owner is the Flash Drop seller User, not a duplicate identity.</p>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Owner Name</th>
              <th>Package</th>
              <th>Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={4}>Loading Flash Drops…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={4}>No Flash Drops found.</td></tr>
            ) : items.map((row) => (
              <tr key={String(row.id)}>
                <td>{String(row.ownerName || '—')}</td>
                <td>{String(row.packageName || '—')}</td>
                <td>{money(row.amount)}</td>
                <td><span className={badgeClass(row.status)}>{statusLabel(row.status)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} onPage={setPage} />
    </div>
  );
}

function ReviewsPage() {
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const { items, error, loading, total } = usePaged<Row>(`/admin/reviews?page=${page}&limit=20`);
  const open = items.find((row) => String(row.id) === openId);
  const comments = Array.isArray(open?.comments) ? open.comments as Row[] : [];
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Reviews</h1>
          <p>Purchase-verified reviews resolved through existing User and Product relationships.</p>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Product Name</th>
              <th>Owner Name</th>
              <th>Store Name</th>
              <th>Reviewer Name</th>
              <th>Total Likes</th>
              <th>Total Unlikes</th>
              <th>Comments</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7}>Loading reviews…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={7}>No reviews found.</td></tr>
            ) : items.map((row) => {
              const rowComments = Array.isArray(row.comments) ? row.comments as Row[] : [];
              return (
                <tr key={String(row.id)}>
                  <td>{String(row.productName || '—')}</td>
                  <td>{String(row.ownerName || '—')}</td>
                  <td>{String(row.storeName || '—')}</td>
                  <td>{String(row.reviewerName || '—')}{row.reviewerIsOwner ? ' · Owner' : row.reviewerVerifiedPurchase ? ' · Verified purchase' : ''}</td>
                  <td>{String(row.likeCount ?? 0)}</td>
                  <td>{String(row.unlikeCount ?? 0)}</td>
                  <td>
                    <button className="ghost" onClick={() => setOpenId(String(row.id))}>
                      {rowComments.length} comment{rowComments.length === 1 ? '' : 's'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} onPage={setPage} />
      {open && (
        <div className="modal-backdrop" onClick={() => setOpenId(null)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h2>Comments</h2>
            <p>{String(open.productName || '—')} · {String(open.reviewerName || '—')}{open.reviewerIsOwner ? ' · Owner' : open.reviewerVerifiedPurchase ? ' · Verified purchase' : ''}</p>
            {comments.length === 0 ? (
              <p>No comments.</p>
            ) : comments.map((comment) => (
              <div key={String(comment.id)} className="comment-block">
                {comment.isOwner ? <small>Owner</small> : comment.verifiedPurchase ? <small>Verified purchase</small> : null}
                <div>{String(comment.body || '—')}</div>
                <small>{formatDate(comment.createdAt)}</small>
              </div>
            ))}
            <button className="ghost" onClick={() => setOpenId(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

function ReportsPage() {
  const [page, setPage] = useState(1);
  const { items, error, loading, total } = usePaged<Row>(`/admin/reports?page=${page}&limit=20`);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p>User-submitted reports.</p>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Type</th>
              <th>Reason</th>
              <th>Status</th>
              <th>Target</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={4}>Loading reports…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={4}>No reports found.</td></tr>
            ) : items.map((row) => (
              <tr key={String(row.id)}>
                <td>{statusLabel(row.targetType)}</td>
                <td className="wrap">{String(row.reason || '—')}</td>
                <td><span className={badgeClass(row.status)}>{statusLabel(row.status)}</span></td>
                <td>{String(row.targetId || '—')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} onPage={setPage} />
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<Protected><RevenuePage /></Protected>} />
      <Route path="/users" element={<Protected><UsersPage /></Protected>} />
      <Route path="/sellers" element={<Protected><SellersPage /></Protected>} />
      <Route path="/products" element={<Protected><ProductsPage /></Protected>} />
      <Route path="/verifications" element={<Protected><VerificationsPage /></Protected>} />
      <Route path="/payments" element={<Protected><PaymentsPage /></Protected>} />
      <Route path="/subscriptions" element={<Protected><SubscriptionsPage /></Protected>} />
      <Route path="/flash-drops" element={<Protected><FlashDropsPage /></Protected>} />
      <Route path="/reviews" element={<Protected><ReviewsPage /></Protected>} />
      <Route path="/reports" element={<Protected><ReportsPage /></Protected>} />
    </Routes>
  );
}
