import { Outlet } from 'react-router-dom'

export default function AuthLayout() {
  return (
    <div className="app-shell min-h-screen flex items-center justify-center px-6 py-10">
      <div className="surface w-full max-w-[440px] mx-auto p-8">
        <Outlet />
      </div>
    </div>
  )
}
