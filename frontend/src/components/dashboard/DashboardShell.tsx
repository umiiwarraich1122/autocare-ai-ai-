"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import {
  LayoutDashboard,
  Building2,
  CalendarDays,
  Wrench,
  Package,
  ShoppingBag,
  Receipt,
  MessageSquare,
  Bell,
  LogOut,
  Menu,
  X,
  CarFront,
  ShieldCheck,
  CheckCheck,
  ChevronDown,
  ArrowUpRight,
  Settings,
  ScanEye,
  Mic,
  CloudUpload,
  Loader2,
} from "lucide-react";

import {
  clearAuthSession,
  fetchCurrentUser,
  fetchNotifications,
  fetchWorkshops,
  getAccessToken,
  getStoredUser,
  markAllNotificationsRead,
  triggerSupabaseSync,
} from "@/lib/api";

import type {
  NotificationItem,
  User,
  Workshop,
} from "@/types";

import "./DashboardShell.css";


interface DashboardShellProps {
  children: (ctx: {
    user: User;
    workshops: Workshop[];
    selectedWorkshopId?: number;
    refreshShell: () => void;
  }) => ReactNode;

  title: string | ((user: User) => string);
  subtitle?: string | ((user: User) => string);
}


export default function DashboardShell({
  children,
  title,
  subtitle,
}: DashboardShellProps) {

  const router = useRouter();
  const pathname = usePathname();

  const [user, setUser] = useState<User | null>(null);

  const [workshops, setWorkshops] = useState<Workshop[]>([]);

  const [selectedWorkshopId, setSelectedWorkshopId] =
    useState<number | undefined>(undefined);

  const [notifications, setNotifications] =
    useState<NotificationItem[]>([]);

  const [showNotifs, setShowNotifs] = useState(false);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [loading, setLoading] = useState(true);

  const [readingNotifications, setReadingNotifications] =
    useState(false);

  const [syncingCloud, setSyncingCloud] = useState(false);

  const [syncNotice, setSyncNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);


  // =========================================
  // LOAD USER AND DASHBOARD CONTEXT
  // =========================================

  const loadContext = async () => {

    const token = getAccessToken();

    if (!token) {
      router.replace("/login");
      return;
    }

    try {

      const cached = getStoredUser();

      if (cached) {
        setUser(cached);
      }

      const [me, branchList, notifList] = await Promise.all([
        fetchCurrentUser(),
        fetchWorkshops(),
        fetchNotifications(),
      ]);

      setUser(me);

      setWorkshops(branchList);

      setNotifications(notifList);

      if (me.role !== "owner" && me.workshop_id) {

        setSelectedWorkshopId(me.workshop_id);

      }

    } catch {
      clearAuthSession();
      router.replace("/login");
    } finally {

      setLoading(false);

    }

  };


  useEffect(() => {

    loadContext();

    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchNotifications(true).then(setNotifications).catch(() => {});
      }
    }, 4000);

    return () => clearInterval(timer);

    // eslint-disable-next-line react-hooks/exhaustive-deps

  }, []);


  // =========================================
  // LOGOUT
  // =========================================

  const handleLogout = () => {

    clearAuthSession();

    router.push("/login");

  };


  // =========================================
  // MARK NOTIFICATIONS AS READ
  // =========================================

  const handleReadAll = async () => {

    if (readingNotifications) return;

    setReadingNotifications(true);

    try {

      await markAllNotificationsRead();

      setNotifications((prev) =>
        prev.map((n) => ({
          ...n,
          is_read: true,
        }))
      );

    } catch (error) {

      console.error("Notification update failed:", error);

    } finally {

      setReadingNotifications(false);

    }

  };


  // =========================================
  // SYNC CLOUD (OWNER: ALL / MANAGER: BRANCH)
  // =========================================

  const handleSyncCloud = async () => {
    if (syncingCloud) return;
    setSyncingCloud(true);
    setSyncNotice(null);
    try {
      const res = await triggerSupabaseSync();
      if (res.synced) {
        setSyncNotice({
          ok: true,
          text: res.detail || `Synced ${res.rows_synced ?? 0} new records.`,
        });
      } else {
        setSyncNotice({
          ok: false,
          text: res.detail || res.reason || "Cloud sync skipped (offline).",
        });
      }
    } catch (err) {
      setSyncNotice({
        ok: false,
        text: err instanceof Error ? err.message : "Cloud sync failed.",
      });
    } finally {
      setSyncingCloud(false);
    }
  };


  // =========================================
  // LOADING SCREEN
  // =========================================

  if (loading || !user) {

    return (

      <div className="ac-loading-screen">

        <div className="ac-loading-content">

          <div className="ac-loading-logo overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/Logo.jpeg"
              alt="AutoCare AI Logo"
              className="h-full w-full object-cover"
            />
          </div>

          <div className="ac-loading-spinner" />

          <h2>AutoCare AI</h2>

          <p>Preparing your workspace...</p>

        </div>

      </div>

    );

  }


  // =========================================
  // NAVIGATION ITEMS
  // =========================================

  const navItems = [

    {
      name: "Overview",
      href: "/dashboard",
      icon: LayoutDashboard,
      roles: ["owner", "manager", "employee", "staff", "customer"],
    },

    {
      name: user.role === "manager" ? "Branch Staff" : "Branches & Staff",
      href: "/dashboard/branches",
      icon: Building2,
      roles: ["owner", "manager"],
    },

    {
      name:
        user.role === "customer"
          ? "My Vehicles & Bookings"
          : "Appointments",

      href: "/dashboard/appointments",

      icon: CalendarDays,

      roles: ["manager", "customer"],
    },

    {
      name: "New Car",
      href: "/dashboard/new-car",
      icon: CarFront,
      roles: ["manager"],
    },

    {
      name: "Service Jobs",
      href: "/dashboard/jobs",
      icon: Wrench,
      roles: ["manager", "employee", "staff", "customer"],
    },

    {
      name: "Voice Tracking",
      href: "/dashboard/voice",
      icon: Mic,
      roles: ["employee", "staff"],
    },

    {
      name:
        user.role === "customer"
          ? "Inspection Reports"
          : "Gate Inspections",
      href: "/dashboard/inspections",
      icon: ScanEye,
      roles: ["owner", "manager", "employee", "staff", "customer"],
    },

    {
      name: "Inventory & Stock",
      href: "/dashboard/inventory",
      icon: Package,
      roles: ["owner", "manager"],
    },

    {
      name: "Procurement",
      href: "/dashboard/procurement",
      icon: ShoppingBag,
      roles: ["owner", "manager"],
    },

    {
      name: "Billing & Invoices",
      href: "/dashboard/invoices",
      icon: Receipt,
      roles: ["owner", "manager", "customer"],
    },

    {
      name: "WhatsApp & Audit",
      href: "/dashboard/communications",
      icon: MessageSquare,
      roles: ["owner"],
    },

  ].filter((item) => item.roles.includes(user.role));

  const resolvedTitle = typeof title === "function" ? title(user) : title;
  const resolvedSubtitle = typeof subtitle === "function" ? subtitle(user) : subtitle;


  const unreadCount = notifications.filter(
    (n) => !n.is_read
  ).length;


  const roleName =
    user.role === "employee"
      ? "Mechanic"
      : user.role;


  // =========================================
  // SIDEBAR
  // =========================================

  const SidebarContent = (

    <div className="ac-sidebar-inner">

      {/* BRAND */}

      <div className="ac-brand">

        <div className="ac-brand-icon overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/Logo.jpeg"
            alt="AutoCare AI Logo"
            className="h-full w-full object-cover"
          />
        </div>

        <div className="ac-brand-info">

          <h1>
            AutoCare <span>AI</span>
          </h1>

          <p>WORKSHOP MANAGEMENT</p>

        </div>

      </div>


      {/* WORKSPACE PROFILE */}

      <div className="ac-workspace">

        <div className="ac-workspace-label">

          <span className="ac-online-dot" />

          ACTIVE WORKSPACE

        </div>

        <div className="ac-workspace-card">

          <div className="ac-workspace-avatar">
            <Building2 size={18} />
          </div>

          <div className="ac-workspace-info">

            <p>{user.workshop_name || "My Workshop"}</p>

            <span>
              {user.role === "employee"
                ? "Mechanic Account"
                : `${roleName} Account`}
            </span>

          </div>

        </div>

      </div>


      {/* NAVIGATION */}

      <div className="ac-sidebar-navigation">

        <div className="ac-nav-heading">
          WORKSPACE MODULES
        </div>

        <nav className="ac-nav-list">

          {navItems.map((item) => {

            const Icon = item.icon;

            const active =
              pathname === item.href ||
              (item.href !== "/dashboard" &&
                pathname.startsWith(`${item.href}/`));

            return (

              <Link

                key={item.href}

                href={item.href}

                onClick={() => setMobileMenuOpen(false)}

                className={`ac-nav-item ${
                  active ? "active" : ""
                }`}

              >

                <span className="ac-nav-icon">
                  <Icon size={19} strokeWidth={1.9} />
                </span>

                <span className="ac-nav-label">
                  {item.name}
                </span>

                {active && (
                  <span className="ac-nav-active-indicator" />
                )}

              </Link>

            );

          })}

        </nav>

      </div>


      {/* SIDEBAR FOOTER */}

      <div className="ac-sidebar-footer">

        <div className="ac-security-status">

          <ShieldCheck size={17} />

          <div>

            <p>System Protected</p>

            <span>RBAC & Branch Isolation</span>

          </div>

          <span className="ac-security-dot" />

        </div>


        <button
          onClick={handleLogout}
          className="ac-logout-button"
        >

          <LogOut size={18} />

          <span>Sign Out</span>

        </button>


        <div className="ac-sidebar-version">
          AUTOCARE AI · WORKSPACE
        </div>

      </div>

    </div>

  );


  // =========================================
  // MAIN DASHBOARD
  // =========================================

  return (

    <div className="ac-dashboard-shell">


      {/* DESKTOP SIDEBAR */}

      <aside className="ac-sidebar">

        {SidebarContent}

      </aside>


      {/* MOBILE SIDEBAR */}

      {mobileMenuOpen && (

        <div className="ac-mobile-overlay">

          <div
            className="ac-mobile-backdrop"
            onClick={() => setMobileMenuOpen(false)}
          />

          <aside className="ac-mobile-sidebar">

            {SidebarContent}

          </aside>

          <button

            className="ac-mobile-close"

            onClick={() => setMobileMenuOpen(false)}

            aria-label="Close navigation"

          >

            <X size={21} />

          </button>

        </div>

      )}


      {/* MAIN CONTENT */}

      <div className="ac-main-wrapper">


        {/* TOP HEADER */}

        <header className="ac-topbar">


          {/* LEFT SIDE */}

          <div className="ac-topbar-left">

            <button

              className="ac-mobile-menu-button"

              onClick={() => setMobileMenuOpen(true)}

              aria-label="Open navigation"

            >

              <Menu size={21} />

            </button>


            <div className="ac-page-heading">

              <div className="ac-breadcrumb">
                Workspace <span>/</span> {resolvedTitle}
              </div>

              <h2>{resolvedTitle}</h2>

              {resolvedSubtitle && (
                <p>{resolvedSubtitle}</p>
              )}

            </div>

          </div>


          {/* RIGHT SIDE */}

          <div className="ac-topbar-right">

            {(user.role === "owner" || user.role === "manager") && (
              <div className="relative flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncCloud}
                  disabled={syncingCloud}
                  aria-busy={syncingCloud}
                  title={
                    user.role === "owner"
                      ? "Sync all branches to Supabase Cloud (new records only)"
                      : "Sync your branch data to Supabase Cloud (new records only)"
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold shadow-sm transition ${
                    syncingCloud
                      ? "cursor-wait border-blue-200 bg-blue-50 text-blue-700"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  }`}
                >
                  {syncingCloud ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <CloudUpload size={15} />
                      <span>Sync Cloud</span>
                    </>
                  )}
                </button>
                {syncNotice && (
                  <div
                    className={`absolute right-0 top-12 z-50 flex items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-semibold shadow-lg ${
                      syncNotice.ok
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-amber-200 bg-amber-50 text-amber-800"
                    }`}
                  >
                    <span>{syncNotice.text}</span>
                    <button
                      type="button"
                      onClick={() => setSyncNotice(null)}
                      className="opacity-60 hover:opacity-100"
                      aria-label="Dismiss sync message"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* WORKSHOP SELECTOR */}

            {user.role === "owner" && workshops.length > 0 && (

              <div className="ac-branch-selector">

                <Building2 size={17} />

                <select

                  value={selectedWorkshopId ?? ""}

                  onChange={(e) =>
                    setSelectedWorkshopId(
                      e.target.value
                        ? Number(e.target.value)
                        : undefined
                    )
                  }

                  aria-label="Select workshop branch"

                >

                  <option value="">
                    All Branches ({workshops.length})
                  </option>

                  {workshops.map((w) => (

                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>

                  ))}

                </select>

                <ChevronDown size={15} />

              </div>

            )}


            {/* NOTIFICATIONS */}

            <div className="ac-notification-wrapper">

              <button

                className={`ac-notification-button ${
                  showNotifs ? "active" : ""
                }`}

                onClick={() => setShowNotifs(!showNotifs)}

                aria-label="Notifications"

                aria-expanded={showNotifs}

              >

                <Bell size={19} />

                {unreadCount > 0 && (

                  <span className="ac-notification-count">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>

                )}

              </button>


              {showNotifs && (

                <div className="ac-notification-dropdown">

                  <div className="ac-notification-header">

                    <div>

                      <h3>Notifications</h3>

                      <p>
                        {unreadCount > 0
                          ? `${unreadCount} unread messages`
                          : "You're all caught up"}
                      </p>

                    </div>

                    {unreadCount > 0 && (

                      <button

                        onClick={handleReadAll}

                        disabled={readingNotifications}

                      >

                        <CheckCheck size={15} />

                        Mark all read

                      </button>

                    )}

                  </div>


                  <div className="ac-notification-list">

                    {notifications.length === 0 ? (

                      <div className="ac-empty-notifications">

                        <Bell size={25} />

                        <p>No notifications yet.</p>

                      </div>

                    ) : (

                      notifications.map((n) => (

                        <div

                          key={n.id}

                          className={`ac-notification-item ${
                            n.is_read ? "" : "unread"
                          }`}

                        >

                          <span className="ac-notification-icon">
                            <Bell size={16} />
                          </span>

                          <div>

                            <h4>{n.title}</h4>

                            <p>{n.message}</p>

                          </div>

                          {!n.is_read && (
                            <span className="ac-unread-dot" />
                          )}

                        </div>

                      ))

                    )}

                  </div>

                </div>

              )}

            </div>


            {/* PROFILE */}

            <div className="ac-profile">

              <div className="ac-profile-avatar">

                {user.full_name.charAt(0).toUpperCase()}

              </div>

              <div className="ac-profile-info">

                <p>{user.full_name}</p>

                <span>{roleName}</span>

              </div>

              <Settings
                size={16}
                className="ac-profile-settings"
              />

            </div>

          </div>

        </header>


        {/* PAGE CONTENT */}

        <main className="ac-dashboard-content">

          <div className="ac-dashboard-content-inner">

            {children({

              user,

              workshops,

              selectedWorkshopId,

              refreshShell: loadContext,

            })}

          </div>

        </main>


        {/* FOOTER */}

        <footer className="ac-dashboard-footer">

          <span>
            © {new Date().getFullYear()} AutoCare AI
          </span>

          <span>
            Smart Workshop Management System
          </span>

        </footer>


      </div>

    </div>

  );

}