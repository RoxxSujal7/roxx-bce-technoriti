import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ArrowLeft, Download, Search, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { callEdgeFunction } from '../lib/supabaseClient';
import { formatDateTime } from '../components/RegistrationDetailsPanel';

const STAFF_ROLES = new Set(['admin', 'super_admin', 'coordinator']);

function escapeCsvCell(val) {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

const StaffList = () => {
  const location = useLocation();
  const { loading: authLoading, session, profile } = useAuth();
  const role = String(profile?.role || '').toLowerCase();
  const isStaff = Boolean(session && profile?.is_active !== false && STAFF_ROLES.has(role));
  const isCoordinator = role === 'coordinator';
  const isAdmin = role === 'admin' || role === 'super_admin';

  const [checkpoint, setCheckpoint] = useState(isCoordinator ? 'competition' : 'gate');
  const [dayLabel, setDayLabel] = useState('day1');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [data, setData] = useState({ expected_count: 0, checked_in_count: 0, rows: [] });

  useEffect(() => {
    if (isCoordinator) setCheckpoint('competition');
  }, [isCoordinator]);

  const fetchList = useCallback(async () => {
    if (!isStaff) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const cp = isCoordinator ? 'competition' : checkpoint;
      const res = await callEdgeFunction('verify-pass', {
        method: 'POST',
        body: {
          action: 'list',
          checkpoint: cp,
          day_label: cp === 'mess' || cp === 'hostel' ? dayLabel : null,
        },
      });
      setData({
        expected_count: Number(res?.expected_count || 0),
        checked_in_count: Number(res?.checked_in_count || 0),
        rows: Array.isArray(res?.rows) ? res.rows : [],
      });
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to load attendance list.');
    } finally {
      setLoading(false);
    }
  }, [isStaff, isCoordinator, checkpoint, dayLabel]);

  useEffect(() => {
    if (!authLoading && isStaff) {
      void fetchList();
    }
  }, [authLoading, isStaff, fetchList]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data.rows;
    return data.rows.filter((r) =>
      [r.holder_name, r.college, r.pass_code, r.competition_title, r.staff_name, r.checked_in_at]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [data.rows, search]);

  const handleExportCsv = () => {
    if (!isAdmin) return;
    const headers = ['Pass ID', 'Name', 'College', 'Role', 'Checkpoint', 'Day', 'Competition', 'Status', 'Checked In At', 'Staff'];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...filteredRows.map((r) =>
        [
          r.pass_code,
          r.holder_name,
          r.college,
          r.role,
          r.checkpoint,
          r.day_label || '',
          r.competition_title || '',
          r.checked_in ? 'Checked In' : 'Pending',
          r.checked_in_at || '',
          r.staff_name || '',
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `technoriti-attendance-${checkpoint}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading) {
    return (
      <div className="container py-5" style={{ minHeight: '72vh', paddingTop: '110px' }}>
        <div className="mx-auto text-center text-white-50" style={{ maxWidth: 520, paddingTop: '48px' }}>
          Checking staff authorization...
        </div>
      </div>
    );
  }

  if (!isStaff) {
    if (session && profile?.is_active !== false && role === 'gate_staff') {
      return <Navigate to="/staff" replace />;
    }
    return (
      <div className="container px-3 pb-5" style={{ minHeight: '72vh', paddingTop: '96px' }}>
        <div
          className="mx-auto rounded-4 border p-4 p-md-5 text-center"
          style={{
            maxWidth: 480,
            marginTop: '36px',
            background: 'var(--site-card-bg, #16141d)',
            borderColor: 'var(--site-border, rgba(255,255,255,0.14))',
          }}
        >
          <ShieldAlert size={36} className="text-warning mb-3" aria-hidden="true" />
          <h1 className="h5 fw-bold text-white mb-2">Staff only</h1>
          <p className="text-white-50 mb-4">Staff only</p>
          <Link
            to={`/admin-login?redirect=${encodeURIComponent(location.pathname)}`}
            className="btn btn-primary rounded-pill px-4 d-inline-flex align-items-center justify-content-center fw-semibold"
            style={{ minHeight: 48 }}
          >
            Staff Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container px-3 pb-5" style={{ minHeight: '80vh', paddingTop: '96px' }}>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div className="d-flex align-items-center gap-2">
          <Link
            to="/staff"
            className="btn btn-outline-light rounded-pill px-3 d-inline-flex align-items-center gap-1"
            style={{ minHeight: 48 }}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Scanner</span>
          </Link>
          <div>
            <h1 className="h4 fw-bold text-white mb-0">Attendance List</h1>
            <div className="text-white-50 small">
              {data.checked_in_count} / {data.expected_count} checked in
            </div>
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRows.length === 0}
            className="btn btn-success rounded-pill px-4 d-inline-flex align-items-center gap-2 fw-semibold"
            style={{ minHeight: 48 }}
          >
            <Download size={16} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        )}
      </div>

      <div className="row g-2 mb-3">
        <div className="col-12 col-sm-4">
          <select
            aria-label="Checkpoint filter"
            className="form-select"
            value={isCoordinator ? 'competition' : checkpoint}
            disabled={isCoordinator}
            onChange={(e) => setCheckpoint(e.target.value)}
            style={{ minHeight: 48 }}
          >
            {!isCoordinator && <option value="gate">Gate</option>}
            <option value="competition">Competition</option>
            {!isCoordinator && <option value="mess">Mess</option>}
            {!isCoordinator && <option value="hostel">Hostel</option>}
          </select>
        </div>

        {(checkpoint === 'mess' || checkpoint === 'hostel') && !isCoordinator && (
          <div className="col-12 col-sm-3">
            <select
              aria-label="Day filter"
              className="form-select"
              value={dayLabel}
              onChange={(e) => setDayLabel(e.target.value)}
              style={{ minHeight: 48 }}
            >
              {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                <option key={d} value={`day${d}`}>
                  Day {d}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="col-12 col-sm">
          <div className="input-group">
            <span className="input-group-text">
              <Search size={16} aria-hidden="true" />
            </span>
            <input
              type="search"
              className="form-control"
              aria-label="Search attendance"
              placeholder="Search name, college, pass ID, staff..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ minHeight: 48 }}
            />
          </div>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="alert alert-danger rounded-4">
          {errorMsg}
        </div>
      )}

      <div
        className="rounded-4 border overflow-hidden"
        style={{
          background: 'var(--site-card-bg, #16141d)',
          borderColor: 'var(--site-border, rgba(255,255,255,0.14))',
        }}
      >
        <div className="table-responsive">
          <table className="table table-dark table-hover align-middle mb-0 small">
            <thead>
              <tr>
                <th>Name</th>
                <th>College</th>
                <th>Pass ID</th>
                <th>Status</th>
                <th>Time</th>
                <th>Staff</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={6} className="text-center text-white-50 py-4">
                    Loading attendance...
                  </td>
                </tr>
              )}
              {!loading && filteredRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center text-white-50 py-4">
                    No matching records.
                  </td>
                </tr>
              )}
              {!loading &&
                filteredRows.map((row, idx) => (
                  <tr key={`${row.pass_code}-${row.holder_name}-${row.competition_id || ''}-${idx}`}>
                    <td className="fw-semibold">
                      {row.holder_name}
                      {row.competition_title ? (
                        <div className="text-white-50" style={{ fontSize: '0.72rem' }}>
                          {row.competition_title}
                        </div>
                      ) : null}
                    </td>
                    <td>{row.college || '—'}</td>
                    <td className="font-monospace">{row.pass_code}</td>
                    <td>
                      <span
                        className="rounded-pill px-2 py-1 fw-bold"
                        style={
                          row.checked_in
                            ? { background: 'rgba(245,158,11,0.18)', color: '#fcd34d', fontSize: '0.7rem' }
                            : { background: 'rgba(34,197,94,0.18)', color: '#86efac', fontSize: '0.7rem' }
                        }
                      >
                        {row.checked_in ? 'CHECKED IN' : 'EXPECTED'}
                      </span>
                    </td>
                    <td>{row.checked_in_at ? formatDateTime(row.checked_in_at) || row.checked_in_at : '—'}</td>
                    <td>{row.staff_name || '—'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default StaffList;
