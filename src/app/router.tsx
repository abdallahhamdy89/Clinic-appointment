import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthProvider'
import { useClinic } from '@/features/auth/ClinicProvider'
import { LoginPage } from '@/features/auth/LoginPage'
import { NoClinicPage } from '@/features/auth/NoClinicPage'
import { AppShell } from '@/components/layout/AppShell'
import { Spinner } from '@/components/ui/Card'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { CalendarPage } from '@/features/calendar/CalendarPage'
import { AppointmentsPage } from '@/features/appointments/AppointmentsPage'
import { DoctorsPage } from '@/features/doctors/DoctorsPage'
import { PatientsPage } from '@/features/patients/PatientsPage'
import { PatientDetailPage } from '@/features/patients/PatientDetailPage'
import { WhatsAppPage } from '@/features/whatsapp/WhatsAppPage'
import { SettingsPage } from '@/features/settings/SettingsPage'

function RequireAuth() {
  const { user, loading } = useAuth()
  if (loading) return <Spinner className="h-screen items-center" />
  if (!user) return <Navigate to="/login" replace />
  return <Outlet />
}

function RequireClinic() {
  const { clinic, loading } = useClinic()
  if (loading) return <Spinner className="h-screen items-center" />
  if (!clinic) return <NoClinicPage />
  return <AppShell><Outlet /></AppShell>
}

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <RequireClinic />,
        children: [
          { path: '/', element: <DashboardPage /> },
          { path: '/calendar', element: <CalendarPage /> },
          { path: '/appointments', element: <AppointmentsPage /> },
          { path: '/doctors', element: <DoctorsPage /> },
          { path: '/patients', element: <PatientsPage /> },
          { path: '/patients/:id', element: <PatientDetailPage /> },
          { path: '/whatsapp', element: <WhatsAppPage /> },
          { path: '/whatsapp/:tab', element: <WhatsAppPage /> },
          { path: '/settings', element: <SettingsPage /> },
          { path: '/settings/:tab', element: <SettingsPage /> },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
])
