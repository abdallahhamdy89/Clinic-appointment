import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CalendarPlus, Mail, MessageCircle, Pencil, Phone } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, Kpi, Spinner } from '@/components/ui/Card'
import { StatusBadge, Tag } from '@/components/ui/StatusBadge'
import { Table, Th, Td } from '@/components/ui/Table'
import { useClinic } from '@/features/auth/ClinicProvider'
import { AppointmentModal } from '@/features/appointments/AppointmentModal'
import { keys, useAppointments } from '@/lib/queries'
import { errorMessage, supabase } from '@/lib/supabase'
import { fmtDateTime } from '@/lib/time'
import type { AppointmentWithRefs, Patient } from '@/lib/types'
import { PatientModal } from './PatientModal'
import './locales'

const YEAR_MS = 365 * 24 * 60 * 60 * 1000

export function PatientDetailPage() {
  const { id = '' } = useParams<{ id: string }>()
  const { t } = useTranslation()
  const { clinicId, tz, locale, canOperate } = useClinic()
  const [editOpen, setEditOpen] = useState(false)
  const [booking, setBooking] = useState(false)
  const [selected, setSelected] = useState<AppointmentWithRefs | null>(null)

  // Fixed range per mount so the query key stays stable
  const [range] = useState(() => {
    const now = Date.now()
    return { now, from: new Date(now - 2 * YEAR_MS).toISOString(), to: new Date(now + YEAR_MS).toISOString() }
  })

  const patient = useQuery({
    queryKey: keys.patient(id),
    enabled: !!id && !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.from('patients').select('*').eq('id', id).eq('clinic_id', clinicId).single()
      if (error) throw error
      return data as Patient
    },
  })
  const appts = useAppointments(clinicId, range.from, range.to, { patientId: id })

  const { upcoming, past, stats } = useMemo(() => {
    const list = appts.data ?? []
    const now = range.now
    const upcoming = list.filter((a) => new Date(a.starts_at).getTime() >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    const past = list.filter((a) => new Date(a.starts_at).getTime() < now).sort((a, b) => b.starts_at.localeCompare(a.starts_at))
    return {
      upcoming, past,
      stats: {
        total: list.length,
        completed: list.filter((a) => a.status === 'completed').length,
        noShow: list.filter((a) => a.status === 'no_show').length,
      },
    }
  }, [appts.data, range.now])

  if (patient.isLoading) return <Spinner />
  if (patient.isError || !patient.data) {
    return (
      <Card>
        <EmptyState>
          <p>{patient.isError && (patient.error as { code?: string })?.code !== 'PGRST116' ? errorMessage(patient.error) : t('patients.notFound')}</p>
          <Link to="/patients" className="inline-flex items-center gap-1 text-pri underline mt-3">{t('patients.backToList')}</Link>
        </EmptyState>
      </Card>
    )
  }
  const p = patient.data

  return (
    <div className="space-y-4">
      <Link to="/patients" className="inline-flex items-center gap-1 text-sm text-mut hover:text-pri">
        <ArrowRight className="size-4 rtl:rotate-0 ltr:rotate-180" />{t('patients.backToList')}
      </Link>

      <Card>
        <div className="flex flex-wrap gap-3 items-start">
          <div className="min-w-0 flex-1">
            <h2 className="text-[22px] font-bold flex items-center gap-2 flex-wrap">
              {p.full_name}
              {p.whatsapp_opt_out ? <Tag tone="warn">{t('patients.optOut')}</Tag> : <Tag tone="ok">{t('patients.whatsappOn')}</Tag>}
            </h2>
            <div className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              <div className="flex items-center gap-2"><Phone className="size-4 text-mut shrink-0" /><span dir="ltr" className="tabular">{p.phone}</span></div>
              <div className="flex items-center gap-2"><Mail className="size-4 text-mut shrink-0" />{p.email ? <span dir="ltr" className="truncate">{p.email}</span> : <span className="text-mut">{t('common.none')}</span>}</div>
              <div className="flex items-center gap-2"><MessageCircle className="size-4 text-mut shrink-0" /><span className="text-mut">{t('patients.preferredLanguage')}:</span> {p.preferred_language === 'en' ? t('common.english') : t('common.arabic')}</div>
            </div>
            {p.notes && <p className="mt-3 text-sm whitespace-pre-wrap border-s-2 border-line ps-3 text-mut">{p.notes}</p>}
          </div>
          {canOperate && (
            <div className="flex gap-2 flex-wrap">
              <Button size="sm" onClick={() => setEditOpen(true)}><Pencil className="size-4" />{t('common.edit')}</Button>
              <Button size="sm" variant="primary" onClick={() => setBooking(true)}><CalendarPlus className="size-4" />{t('patients.book')}</Button>
            </div>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-3 gap-3">
        <Kpi label={t('patients.totalVisits')} value={stats.total} />
        <Kpi label={t('patients.completedVisits')} value={stats.completed} tone="ok" />
        <Kpi label={t('patients.noShows')} value={stats.noShow} tone={stats.noShow ? 'acc' : 'default'} />
      </div>

      <Card>
        <CardHeader title={t('appointments.upcoming')} subtitle={upcoming.length || undefined} />
        {appts.isLoading ? <Spinner /> : !upcoming.length ? <EmptyState>{t('patients.noUpcoming')}</EmptyState> : (
          <ApptTable rows={upcoming} tz={tz} locale={locale} onPick={setSelected} />
        )}
      </Card>

      <Card>
        <CardHeader title={t('patients.history')} subtitle={past.length || undefined} />
        {appts.isLoading ? <Spinner /> : !past.length ? <EmptyState>{t('patients.noHistory')}</EmptyState> : (
          <ApptTable rows={past} tz={tz} locale={locale} onPick={setSelected} />
        )}
      </Card>

      {editOpen && <PatientModal patient={p} onClose={() => setEditOpen(false)} />}
      {booking && <AppointmentModal mode="create" defaults={{ patientId: p.id }} onClose={() => setBooking(false)} />}
      {selected && <AppointmentModal mode="edit" appointment={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}

function ApptTable({ rows, tz, locale, onPick }: { rows: AppointmentWithRefs[]; tz: string; locale: 'ar' | 'en'; onPick: (a: AppointmentWithRefs) => void }) {
  const { t } = useTranslation()
  return (
    <Table>
      <thead>
        <tr>
          <Th>{t('common.date')}</Th>
          <Th>{t('common.doctor')}</Th>
          <Th>{t('common.status')}</Th>
          <Th className="hidden md:table-cell">{t('common.notes')}</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((a) => (
          <tr key={a.id} onClick={() => onPick(a)} className="cursor-pointer hover:bg-bg" tabIndex={0} role="button"
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(a) } }}>
            <Td className="tabular whitespace-nowrap">{fmtDateTime(a.starts_at, tz, locale)}</Td>
            <Td>
              <span className="inline-flex items-center gap-2">
                {a.doctor?.color && <span className="inline-block size-2.5 rounded-full shrink-0" style={{ background: a.doctor.color }} aria-hidden />}
                {a.doctor?.full_name ?? t('common.none')}
              </span>
            </Td>
            <Td><StatusBadge status={a.status} /></Td>
            <Td className="hidden md:table-cell text-mut text-sm max-w-[320px]"><span className="block truncate" title={a.notes ?? undefined}>{a.notes ?? ''}</span></Td>
          </tr>
        ))}
      </tbody>
    </Table>
  )
}
