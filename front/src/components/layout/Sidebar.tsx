import { NavLink, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  FileText,
  MessageSquare,
  History,
  GraduationCap,
  Library,
  Settings,
  User,
  Info,
  LogOut,
  Columns2,
  BookOpenCheck,
} from 'lucide-react'
import { useUserStore } from '../../stores/useUserStore'
import { authApi } from '../../api/auth'
import AuthImage from '../common/AuthImage'

const navItems = [
  { path: '/notes', icon: FileText, labelKey: 'nav.notes' },
  { path: '/chat', icon: MessageSquare, labelKey: 'nav.chat' },
  { path: '/sessions', icon: History, labelKey: 'nav.sessions' },
  { path: '/review', icon: GraduationCap, labelKey: 'nav.review' },
  { path: '/knowledge', icon: Library, labelKey: 'nav.knowledge' },
]

const bottomItems = [
  { path: '/profile', icon: User, labelKey: 'nav.profile' },
  { path: '/settings', icon: Settings, labelKey: 'nav.settings' },
  { path: '/about', icon: Info, labelKey: 'nav.about' },
]

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
}

function UserAvatar({
  src,
  name,
  size = 'md',
}: {
  src?: string
  name: string
  size?: 'sm' | 'md'
}) {
  const initial = name.slice(0, 1).toUpperCase()
  const sizeClass = size === 'sm' ? 'h-8 w-8 text-xs' : 'h-10 w-10 text-sm'

  return (
    <div className={`relative flex ${sizeClass} shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10 font-semibold text-white ring-1 ring-white/15`}>
      <span>{initial}</span>
      {src && (
        <AuthImage
          src={src}
          alt={name}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </div>
  )
}

export default function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const logout = useUserStore((s) => s.logout)
  const userInfo = useUserStore((s) => s.userInfo)
  const userName = (userInfo?.username as string) || 'User'
  const avatarUrl = typeof userInfo?.avatar === 'string' ? userInfo.avatar : ''

  const handleLogout = async () => {
    try { await authApi.logout() } catch { /* ignore */ }
    logout()
    navigate('/login')
  }

  return (
    <aside
      className={`flex flex-col shrink-0 border-r border-black/10 bg-[var(--color-sidebar)] text-white transition-all duration-300 ${
        collapsed ? 'w-[72px]' : 'w-64'
      }`}
    >
      <div className={`flex items-center h-[72px] ${collapsed ? 'justify-center px-3' : 'justify-between px-4'}`}>
        {!collapsed && (
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 text-white ring-1 ring-white/10">
              <BookOpenCheck size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="font-heading text-sm font-semibold leading-5 text-white truncate">
                {t('app.name')}
              </h1>
              <p className="text-[11px] uppercase tracking-[0.12em] text-[var(--color-sidebar-muted)]">
                Workspace
              </p>
            </div>
          </div>
        )}
        <button
          onClick={onToggle}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--color-sidebar-muted)] hover:bg-white/10 hover:text-white transition-colors"
          title={collapsed ? t('nav.expand') : t('nav.collapse')}
        >
          <Columns2 size={18} className={`transition-transform duration-300 ${collapsed ? 'rotate-180' : ''}`} />
        </button>
      </div>

      <nav className="flex-1 px-3 py-2 space-y-1">
        {navItems.map(({ path, icon: Icon, labelKey }) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/notes'}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                isActive
                  ? 'bg-[var(--color-sidebar-active-bg)] text-[var(--color-sidebar-active)] font-semibold shadow-sm ring-1 ring-white/10'
                  : 'text-[var(--color-sidebar-muted)] hover:bg-white/10 hover:text-white'
              } ${collapsed ? 'justify-center' : ''}`
            }
            title={collapsed ? t(labelKey) : undefined}
          >
            <Icon size={18} className="shrink-0" />
            {!collapsed && <span className="truncate">{t(labelKey)}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="px-3 py-3 border-t border-white/10 space-y-1">
        {collapsed ? (
          <button
            onClick={() => navigate('/profile')}
            className="mb-2 flex w-full justify-center rounded-lg px-2 py-2 hover:bg-white/10 transition-colors"
            title={userName}
          >
            <UserAvatar src={avatarUrl} name={userName} size="sm" />
          </button>
        ) : (
          <button
            onClick={() => navigate('/profile')}
            className="mb-2 flex w-full items-center gap-3 rounded-lg bg-white/[0.06] px-3 py-3 text-left ring-1 ring-white/10 transition-colors hover:bg-white/10"
            title={userName}
          >
            <UserAvatar src={avatarUrl} name={userName} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{userName}</p>
              <p className="text-[11px] text-[var(--color-sidebar-muted)]">Signed in</p>
            </div>
          </button>
        )}
        {bottomItems.map(({ path, icon: Icon, labelKey }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                isActive
                  ? 'bg-[var(--color-sidebar-active-bg)] text-white font-semibold ring-1 ring-white/10'
                  : 'text-[var(--color-sidebar-muted)] hover:bg-white/10 hover:text-white'
              } ${collapsed ? 'justify-center' : ''}`
            }
            title={collapsed ? t(labelKey) : undefined}
          >
            <Icon size={18} className="shrink-0" />
            {!collapsed && <span className="truncate">{t(labelKey)}</span>}
          </NavLink>
        ))}
        <button
          onClick={handleLogout}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-[var(--color-sidebar-muted)] hover:bg-white/10 hover:text-white transition-colors ${
            collapsed ? 'justify-center' : ''
          }`}
          title={collapsed ? t('nav.logout') : undefined}
        >
          <LogOut size={18} className="shrink-0" />
          {!collapsed && <span className="truncate">{t('nav.logout')}</span>}
        </button>
      </div>
    </aside>
  )
}
