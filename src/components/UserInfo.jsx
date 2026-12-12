import React, { useMemo, useState } from 'react';
import {
  Award,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Shield,
  Ticket,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from './ui/card';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from './ui/sheet';
import { Skeleton } from './ui/skeleton';

const TABLE_WRAPPER_CLASS = 'overflow-x-auto rounded-lg border border-border bg-card';
const TABLE_CLASS = 'w-full caption-bottom text-left text-sm text-foreground border-collapse';
const THEAD_CLASS = 'border-b border-border bg-muted/60 text-xs font-semibold uppercase tracking-wider text-muted-foreground';
const TBODY_CLASS = 'divide-y divide-border';
const ROW_HOVER_CLASS = 'transition-colors hover:bg-accent/50';
const TH_CLASS = 'px-4 py-3 font-medium whitespace-nowrap';
const TD_CLASS = 'px-4 py-3 align-middle';

function formatRoleLabel(role) {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'admin':
      return 'Admin';
    case 'coordinator':
      return 'Coordinator';
    case 'gate_staff':
      return 'Gate Staff';
    case 'participant':
    default:
      return 'Participant';
  }
}

function roleBadgeClass(role) {
  switch (role) {
    case 'super_admin':
      return 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300';
    case 'admin':
      return 'border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300';
    case 'coordinator':
      return 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    case 'gate_staff':
      return 'border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300';
    case 'participant':
    default:
      return 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300';
  }
}

function statusBadgeClass(status) {
  switch (String(status || '').toLowerCase()) {
    case 'verified':
      return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    case 'rejected':
    case 'cancelled':
      return 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300';
    case 'pending':
    case 'submitted':
    case 'payment_submitted':
      return 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    default:
      return 'border-border bg-muted text-muted-foreground';
  }
}

function formatStatusLabel(status) {
  if (!status) return 'Draft';
  return String(status)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatAuthProvider(provider) {
  if (!provider) return 'Email';
  const normalized = String(provider).toLowerCase();
  if (normalized === 'email') return 'Email / Password';
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function matchesActivityFilter(user, activityFilter) {
  if (!activityFilter || activityFilter === 'all') return true;
  const participating = user.participating_events || [];
  const owned = user.owned_registrations || [];
  const joined = user.joined_teams || [];
  const coord = user.coordinator_assignments || [];

  switch (activityFilter) {
    case 'participating':
      return participating.length > 0;
    case 'leaders':
      return owned.length > 0;
    case 'members':
      return joined.length > 0;
    case 'coordinators':
      return coord.length > 0;
    case 'first_pass':
      return Boolean(user.has_paid_first_pass);
    case 'no_events':
      return participating.length === 0 && owned.length === 0 && joined.length === 0;
    default:
      return true;
  }
}

export default function UserInfo({
  users = [],
  pagination = { page: 1, limit: 25, total: 0, total_pages: 1 },
  summary = {},
  filters = { q: '', role: '', page: 1 },
  onFiltersChange,
  loading = false,
  error = null,
  onRefresh,
}) {
  const [activityFilter, setActivityFilter] = useState('all');
  const [selectedUser, setSelectedUser] = useState(null);

  const visibleUsers = useMemo(() => {
    return (users || []).filter((user) => matchesActivityFilter(user, activityFilter));
  }, [users, activityFilter]);

  const summaryStats = useMemo(() => {
    return {
      totalUsers: summary?.total_users ?? pagination?.total ?? users.length,
      participants:
        summary?.participants ??
        users.filter((u) => (u.role || 'participant') === 'participant').length,
      staffCount:
        (summary?.coordinators ??
          users.filter((u) => u.role === 'coordinator').length) +
        (summary?.gate_staff ??
          users.filter((u) => u.role === 'gate_staff').length) +
        (summary?.admins ??
          users.filter((u) => u.role === 'admin' || u.role === 'super_admin').length),
      verifiedFirstPass:
        summary?.verified_first_pass ??
        users.filter((u) => Boolean(u.has_paid_first_pass)).length,
    };
  }, [summary, pagination, users]);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    onFiltersChange?.((prev) => ({ ...prev, q: val, page: 1 }));
  };

  const handleRoleChange = (e) => {
    const val = e.target.value;
    onFiltersChange?.((prev) => ({ ...prev, role: val, page: 1 }));
  };

  const handlePageChange = (nextPage) => {
    onFiltersChange?.((prev) => ({ ...prev, page: nextPage }));
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-medium uppercase tracking-wider">
              <span>Logged-In Accounts</span>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold">{summaryStats.totalUsers}</CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-xs text-muted-foreground">
            Registered profiles in portal
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-medium uppercase tracking-wider">
              <span>Participants</span>
              <Ticket className="h-4 w-4 text-sky-500" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold">{summaryStats.participants}</CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-xs text-muted-foreground">
            Standard student / delegate accounts
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-medium uppercase tracking-wider">
              <span>Admins &amp; Staff</span>
              <Shield className="h-4 w-4 text-violet-500" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold">{summaryStats.staffCount}</CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-xs text-muted-foreground">
            Admins, coordinators &amp; gate staff
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-medium uppercase tracking-wider">
              <span>First-Pass Verified</span>
              <UserCheck className="h-4 w-4 text-emerald-500" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold">{summaryStats.verifiedFirstPass}</CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-xs text-muted-foreground">
            Users with verified festival pass
          </CardContent>
        </Card>
      </div>

      {/* Main Directory Card */}
      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Users Directory &amp; Participation</CardTitle>
              <CardDescription>
                View every user who signed in, their account role, academic profile, and every competition they registered for or joined.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onRefresh?.()}
              disabled={loading}
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>

          {/* Search & Filters */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="flex h-10 items-center gap-2 rounded-md border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 md:col-span-5">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
              <input
                type="text"
                value={filters?.q || ''}
                onChange={handleSearchChange}
                placeholder="Search name, email, roll no, college, phone..."
                className="h-full w-full min-w-0 border-0 bg-transparent p-0 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-0"
                aria-label="Search users"
              />
            </div>

            <div className="md:col-span-3">
              <select
                className="admin-select w-full"
                value={filters?.role || ''}
                onChange={handleRoleChange}
                aria-label="Filter by role"
              >
                <option value="">All Roles</option>
                <option value="participant">Participant</option>
                <option value="coordinator">Coordinator</option>
                <option value="gate_staff">Gate Staff</option>
                <option value="admin">Admin</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>

            <div className="md:col-span-4">
              <select
                className="admin-select w-full"
                value={activityFilter}
                onChange={(e) => setActivityFilter(e.target.value)}
                aria-label="Filter by event participation"
              >
                <option value="all">All Participation States</option>
                <option value="participating">Participating in Events</option>
                <option value="leaders">Registered / Team Leaders</option>
                <option value="members">Joined a Team</option>
                <option value="first_pass">First-Pass Verified</option>
                <option value="coordinators">Assigned Coordinators</option>
                <option value="no_events">No Events Yet</option>
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {error && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((row) => (
                <Skeleton key={row} className="h-16 w-full rounded-lg" />
              ))}
            </div>
          ) : visibleUsers.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border px-6 py-12 text-center">
              <Users className="mx-auto mb-2 h-8 w-8 text-muted-foreground/60" />
              <p className="text-sm font-medium text-foreground">No matching users found</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Try clearing the search term or switching the role / participation filters.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className={`hidden md:block ${TABLE_WRAPPER_CLASS}`}>
                <table className={TABLE_CLASS}>
                  <thead className={THEAD_CLASS}>
                    <tr>
                      <th className={TH_CLASS}>User &amp; Contact</th>
                      <th className={TH_CLASS}>College &amp; Academics</th>
                      <th className={TH_CLASS}>Role &amp; Account</th>
                      <th className={TH_CLASS}>Registered / Joined Events</th>
                      <th className={TH_CLASS}>Last Sign-In</th>
                      <th className={`${TH_CLASS} text-right`}>Action</th>
                    </tr>
                  </thead>
                  <tbody className={TBODY_CLASS}>
                    {visibleUsers.map((user) => {
                      const events = user.participating_events || [];
                      const ownedCount = (user.owned_registrations || []).length;
                      const joinedCount = (user.joined_teams || []).length;
                      const coordCount = (user.coordinator_assignments || []).length;
                      return (
                        <tr
                          key={user.id}
                          className={`${ROW_HOVER_CLASS} cursor-pointer`}
                          onClick={() => setSelectedUser(user)}
                        >
                          <td className={TD_CLASS}>
                            <div className="font-semibold text-foreground">
                              {user.full_name || 'Unnamed User'}
                            </div>
                            <div className="mt-0.5 text-xs text-muted-foreground">
                              {user.email}
                            </div>
                            {user.phone && (
                              <div className="mt-0.5 text-xs text-muted-foreground">
                                {user.phone}
                              </div>
                            )}
                          </td>

                          <td className={TD_CLASS}>
                            <div className="text-sm text-foreground">
                              {user.college || '—'}
                            </div>
                            <div className="mt-0.5 text-xs text-muted-foreground">
                              {[user.branch, user.year_of_study, user.roll_number ? `Roll: ${user.roll_number}` : null, user.tshirt_size ? `T-Shirt: ${user.tshirt_size}` : null]
                                .filter(Boolean)
                                .join(' · ') || 'No academic details'}
                            </div>
                          </td>

                          <td className={TD_CLASS}>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className={roleBadgeClass(user.role)}
                              >
                                {formatRoleLabel(user.role)}
                              </Badge>
                              {user.is_active === false ? (
                                <Badge
                                  variant="outline"
                                  className="border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                >
                                  Inactive
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                >
                                  Active
                                </Badge>
                              )}
                            </div>
                            <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                              {user.has_paid_first_pass ? (
                                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  First Pass Verified
                                </span>
                              ) : (
                                <span className="text-muted-foreground">
                                  Pass Not Verified
                                </span>
                              )}
                            </div>
                          </td>

                          <td className={TD_CLASS}>
                            {events.length === 0 && coordCount === 0 ? (
                              <span className="text-xs text-muted-foreground">
                                Not registered in any event
                              </span>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap gap-1.5">
                                  {events.slice(0, 3).map((ev, idx) => (
                                    <div
                                      key={`${ev.competition_id || ev.title}-${ev.pass_code || idx}`}
                                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs"
                                    >
                                      <span className="font-medium text-foreground">
                                        {ev.title}
                                      </span>
                                      <span className="text-muted-foreground">
                                        ({ev.participation_role})
                                      </span>
                                      <Badge
                                        variant="outline"
                                        className={`h-4 px-1 text-[10px] ${statusBadgeClass(ev.status)}`}
                                      >
                                        {formatStatusLabel(ev.status)}
                                      </Badge>
                                    </div>
                                  ))}
                                  {events.length > 3 && (
                                    <span className="inline-flex items-center rounded-md border border-border px-2 py-0.5 text-xs text-muted-foreground">
                                      +{events.length - 3} more
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  {[
                                    ownedCount > 0 ? `${ownedCount} registered` : null,
                                    joinedCount > 0 ? `${joinedCount} joined` : null,
                                    coordCount > 0 ? `${coordCount} coordinating` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </div>
                            )}
                          </td>

                          <td className={`${TD_CLASS} whitespace-nowrap text-xs text-muted-foreground`}>
                            <div>{formatDateTime(user.last_sign_in_at || user.created_at)}</div>
                            <div className="mt-0.5 text-[11px]">
                              {user.auth_provider
                                ? `Via ${formatAuthProvider(user.auth_provider)}`
                                : 'Registered account'}
                            </div>
                          </td>

                          <td className={`${TD_CLASS} text-right`}>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedUser(user);
                              }}
                            >
                              <Eye className="mr-1.5 h-3.5 w-3.5" />
                              Details
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="space-y-3 md:hidden">
                {visibleUsers.map((user) => {
                  const events = user.participating_events || [];
                  return (
                    <div
                      key={user.id}
                      className="rounded-lg border border-border bg-card p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-foreground">
                            {user.full_name || 'Unnamed User'}
                          </div>
                          <div className="text-xs text-muted-foreground">{user.email}</div>
                        </div>
                        <Badge variant="outline" className={roleBadgeClass(user.role)}>
                          {formatRoleLabel(user.role)}
                        </Badge>
                      </div>

                      <div className="text-xs text-muted-foreground">
                        {[user.college, user.branch, user.roll_number ? `Roll ${user.roll_number}` : null]
                          .filter(Boolean)
                          .join(' · ') || 'No academic profile'}
                      </div>

                      {events.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {events.map((ev, idx) => (
                            <Badge
                              key={`${ev.competition_id || ev.title}-${idx}`}
                              variant="outline"
                              className={statusBadgeClass(ev.status)}
                            >
                              {ev.title} · {ev.participation_role}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <div className="text-xs text-muted-foreground">No events joined yet</div>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-muted-foreground">
                          Last seen: {formatDateTime(user.last_sign_in_at || user.created_at)}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedUser(user)}
                        >
                          View Details
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pagination */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-muted-foreground">
                <span>
                  Showing {visibleUsers.length} user(s) on page {pagination?.page || 1} of{' '}
                  {Math.max(1, pagination?.total_pages || 1)} (Total: {pagination?.total ?? users.length})
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={(pagination?.page || 1) <= 1 || loading}
                    onClick={() => handlePageChange((pagination?.page || 1) - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={
                      (pagination?.page || 1) >= Math.max(1, pagination?.total_pages || 1) || loading
                    }
                    onClick={() => handlePageChange((pagination?.page || 1) + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Full User Info & Event Participation Drawer */}
      <Sheet open={Boolean(selectedUser)} onOpenChange={(open) => !open && setSelectedUser(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {selectedUser && (
            <>
              <SheetHeader className="border-b border-border pb-4 text-left">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className={roleBadgeClass(selectedUser.role)}>
                    {formatRoleLabel(selectedUser.role)}
                  </Badge>
                  {selectedUser.is_active === false ? (
                    <Badge
                      variant="outline"
                      className="border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                    >
                      Inactive Account
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    >
                      Active Account
                    </Badge>
                  )}
                  {selectedUser.has_paid_first_pass && (
                    <Badge
                      variant="outline"
                      className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    >
                      First Pass Verified
                    </Badge>
                  )}
                </div>
                <SheetTitle className="mt-2 text-xl">
                  {selectedUser.full_name || 'Unnamed User'}
                </SheetTitle>
                <SheetDescription>{selectedUser.email}</SheetDescription>
              </SheetHeader>

              <div className="mt-5 space-y-6 text-sm">
                {/* Profile & Login Metadata */}
                <section className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Account &amp; Academic Details
                  </h3>
                  <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/30 p-4 sm:grid-cols-2">
                    <div className="flex items-start gap-2">
                      <Mail className="mt-0.5 h-4 w-4 text-muted-foreground" />
                      <div>
                        <div className="text-xs text-muted-foreground">Email</div>
                        <div className="font-medium break-all">{selectedUser.email || '—'}</div>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <Phone className="mt-0.5 h-4 w-4 text-muted-foreground" />
                      <div>
                        <div className="text-xs text-muted-foreground">Phone</div>
                        <div className="font-medium">{selectedUser.phone || '—'}</div>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <Building2 className="mt-0.5 h-4 w-4 text-muted-foreground" />
                      <div>
                        <div className="text-xs text-muted-foreground">College</div>
                        <div className="font-medium">{selectedUser.college || '—'}</div>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <Award className="mt-0.5 h-4 w-4 text-muted-foreground" />
                      <div>
                        <div className="text-xs text-muted-foreground">Branch / Year / Roll No.</div>
                        <div className="font-medium">
                          {[
                            selectedUser.branch,
                            selectedUser.year_of_study,
                            selectedUser.roll_number ? `Roll ${selectedUser.roll_number}` : null,
                            selectedUser.tshirt_size ? `T-Shirt ${selectedUser.tshirt_size}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <Clock className="mt-0.5 h-4 w-4 text-muted-foreground" />
                      <div>
                        <div className="text-xs text-muted-foreground">
                          {selectedUser.last_sign_in_at ? 'Last Sign-In' : 'Account Registered'}
                        </div>
                        <div className="font-medium">
                          {formatDateTime(selectedUser.last_sign_in_at || selectedUser.created_at)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <Calendar className="mt-0.5 h-4 w-4 text-muted-foreground" />
                      <div>
                        <div className="text-xs text-muted-foreground">Signed Up / Provider</div>
                        <div className="font-medium">
                          {formatDateTime(selectedUser.created_at)}
                          {selectedUser.auth_provider
                            ? ` · ${formatAuthProvider(selectedUser.auth_provider)}`
                            : ''}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Unified Participating Events */}
                <section className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Participating Competitions ({(selectedUser.participating_events || []).length})
                  </h3>
                  {(selectedUser.participating_events || []).length === 0 ? (
                    <div className="flex items-center gap-2 rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
                      <XCircle className="h-4 w-4" />
                      User has not registered for or joined any competition yet.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {(selectedUser.participating_events || []).map((ev, idx) => (
                        <div
                          key={`${ev.competition_id || ev.title}-${ev.pass_code || idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3"
                        >
                          <div>
                            <div className="font-semibold text-foreground">{ev.title}</div>
                            <div className="mt-0.5 text-xs text-muted-foreground">
                              Role: <span className="font-medium text-foreground">{ev.participation_role}</span>
                              {ev.team_name ? ` · Team: ${ev.team_name}` : ''}
                              {ev.pass_code ? ` · Pass: ${ev.pass_code}` : ''}
                            </div>
                          </div>
                          <Badge variant="outline" className={statusBadgeClass(ev.status)}>
                            {formatStatusLabel(ev.status)}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Registered / Owned Registrations */}
                <section className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Created Registrations / Leader ({(selectedUser.owned_registrations || []).length})
                  </h3>
                  {(selectedUser.owned_registrations || []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No primary registrations created by this user.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {(selectedUser.owned_registrations || []).map((reg) => (
                        <div
                          key={reg.id}
                          className="rounded-lg border border-border bg-card p-3.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-semibold text-foreground">
                                {reg.primary_competition?.title || reg.primary_arena_id || 'Registration'}{' '}
                                <span className="font-mono text-xs text-muted-foreground">
                                  ({reg.pass_code})
                                </span>
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {reg.team_name ? `Team ${reg.team_name} · ` : 'Solo Entry · '}
                                Team Size: {reg.team_size || 1} · Total Fee: ₹{reg.computed_total_inr ?? 0}
                              </div>
                            </div>
                            <Badge variant="outline" className={statusBadgeClass(reg.status)}>
                              {formatStatusLabel(reg.status)}
                            </Badge>
                          </div>

                          {(reg.arenas || []).length > 0 && (
                            <div className="text-xs text-muted-foreground">
                              Events:{' '}
                              {(reg.arenas || [])
                                .map((a) => a.competition?.title || a.competition_id)
                                .join(', ')}
                            </div>
                          )}

                          {(reg.members || []).length > 0 && (
                            <div className="rounded-md bg-muted/40 p-2.5 text-xs">
                              <div className="mb-1 font-medium text-foreground">
                                Team Roster ({(reg.members || []).length})
                              </div>
                              <ul className="space-y-1">
                                {(reg.members || []).map((m) => (
                                  <li
                                    key={m.id || `${m.member_user_id}-${m.member_email}`}
                                    className="flex items-center justify-between gap-2"
                                  >
                                    <span>
                                      {m.full_name || m.member_name || m.member_email || 'Member'}
                                      {(m.roll_number || m.member_roll_number)
                                        ? ` (${m.roll_number || m.member_roll_number})`
                                        : ''}
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className={`h-4 px-1.5 text-[10px] ${statusBadgeClass(m.payment_status)}`}
                                    >
                                      {formatStatusLabel(m.payment_status)}
                                    </Badge>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Joined as Team Member */}
                <section className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Joined as Team Member ({(selectedUser.joined_teams || []).length})
                  </h3>
                  {(selectedUser.joined_teams || []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      This user has not joined another leader&apos;s team.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(selectedUser.joined_teams || []).map((membership) => {
                        const reg = membership.registration || {};
                        return (
                          <div
                            key={membership.id}
                            className="rounded-lg border border-border bg-card p-3 space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-semibold text-foreground">
                                {reg.primary_competition?.title || reg.primary_arena_id || 'Team Entry'}{' '}
                                {reg.team_name ? `— Team ${reg.team_name}` : ''}
                              </div>
                              <Badge
                                variant="outline"
                                className={statusBadgeClass(membership.payment_status)}
                              >
                                {formatStatusLabel(membership.payment_status)}
                              </Badge>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Pass: <span className="font-mono">{reg.pass_code || '—'}</span> · Fee: ₹
                              {membership.fee_inr ?? 0}
                              {membership.utr_number ? ` · UTR: ${membership.utr_number}` : ''}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              Joined: {formatDateTime(membership.joined_at)}
                              {membership.verified_at
                                ? ` · Verified: ${formatDateTime(membership.verified_at)}`
                                : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Coordinator Assignments */}
                {(selectedUser.coordinator_assignments || []).length > 0 && (
                  <section className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Coordinator Assignments ({selectedUser.coordinator_assignments.length})
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {selectedUser.coordinator_assignments.map((ca) => (
                        <Badge
                          key={ca.id}
                          variant="outline"
                          className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                        >
                          {ca.competition?.title || ca.competition_id}
                        </Badge>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
