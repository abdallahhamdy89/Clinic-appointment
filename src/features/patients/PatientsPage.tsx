import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CalendarPlus, Eye, Pencil, Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, Spinner } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'
import { Tag } from '@/components/ui/StatusBadge'
import { Table, Th, Td } from '@/components/ui/Table'
import { useClinic } from '@/features/auth/ClinicProvider'
import { AppointmentModal } from '@/features/appointments/AppointmentModal'
import { usePatients } from '@/lib/queries'
import { errorMessage } from '@/lib/supabase'
import type { Patient } from '@/lib/types'
import { PatientModal } from './PatientModal'
import './locales'

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}

export function PatientsPage() {
  const { t } = useTranslation()
  const { clinicId, canOperate } = useClinic()
  const [search, setSearch] = useState('')
  const debounced = useDebounced(search, 250)
  const patients = usePatients(clinicId, debounced)
  const [editing, setEditing] = useState<{ patient: Patient | null } | null>(null)
  const [booking, setBooking] = useState<string | null>(null)

  const truncate = (s: string | null, n = 60) => (s ? (s.length > n ? `${s.slice(0, n)}…` : s) : '')

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title={t('patients.title')} subtitle={patients.data ? t('patients.results', { count: patients.data.length }) : undefined}
          actions={canOperate && <Button variant="primary" size="sm" onClick={() => setEditing({ patient: null })}><Plus className="size-4" />{t('patients.add')}</Button>} />
        <div className="relative mb-3 max-w-md">
          <Search className="size-4 text-mut absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('patients.searchPlaceholder')} className="ps-9" type="search" aria-label={t('common.search')} />
        </div>

        {patients.isLoading ? <Spinner /> : patients.isError ? (
          <EmptyState>{errorMessage(patients.error) || t('errors.generic')}</EmptyState>
        ) : !patients.data?.length ? (
          <EmptyState>{debounced.trim() ? t('common.noData') : t('patients.noPatients')}</EmptyState>
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>{t('common.name')}</Th>
                  <Th>{t('common.phone')}</Th>
                  <Th className="hidden md:table-cell">{t('common.email')}</Th>
                  <Th className="hidden sm:table-cell">{t('common.language')}</Th>
                  <Th className="hidden lg:table-cell">{t('common.notes')}</Th>
                  <Th><span className="sr-only">{t('common.actions')}</span></Th>
                </tr>
              </thead>
              <tbody>
                {patients.data.map((p) => (
                  <tr key={p.id}>
                    <Td>
                      <Link to={`/patients/${p.id}`} className="font-semibold text-ink hover:text-pri hover:underline">{p.full_name}</Link>
                      {p.whatsapp_opt_out && <Tag tone="warn" className="ms-2 align-middle">{t('patients.optedOut')}</Tag>}
                    </Td>
                    <Td><span dir="ltr" className="tabular">{p.phone}</span></Td>
                    <Td className="hidden md:table-cell text-mut">{p.email ? <span dir="ltr">{p.email}</span> : t('common.none')}</Td>
                    <Td className="hidden sm:table-cell text-mut">{p.preferred_language === 'en' ? t('common.english') : t('common.arabic')}</Td>
                    <Td className="hidden lg:table-cell text-mut text-sm max-w-[260px]"><span className="block truncate" title={p.notes ?? undefined}>{truncate(p.notes)}</span></Td>
                    <Td className="text-end">
                      <div className="inline-flex gap-1 flex-wrap justify-end">
                        <Link to={`/patients/${p.id}`} className="inline-flex items-center justify-center gap-1.5 font-semibold rounded-md border border-line bg-panel text-ink hover:bg-bg min-h-7 px-2 text-xs whitespace-nowrap">
                          <Eye className="size-3.5" />{t('common.view')}
                        </Link>
                        {canOperate && (
                          <>
                            <Button size="xs" onClick={() => setEditing({ patient: p })}><Pencil className="size-3.5" />{t('common.edit')}</Button>
                            <Button size="xs" variant="primary" onClick={() => setBooking(p.id)}><CalendarPlus className="size-3.5" />{t('patients.book')}</Button>
                          </>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {patients.data.length >= 200 && <p className="text-xs text-mut mt-2">{t('patients.maxResults')}</p>}
          </>
        )}
      </Card>

      {editing && <PatientModal patient={editing.patient} onClose={() => setEditing(null)} />}
      {booking && <AppointmentModal mode="create" defaults={{ patientId: booking }} onClose={() => setBooking(null)} />}
    </div>
  )
}
