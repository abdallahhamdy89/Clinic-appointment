import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { useClinic } from '@/features/auth/ClinicProvider'
import { supabase } from '@/lib/supabase'
import { keys, useBusinessHours } from '@/lib/queries'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, Spinner } from '@/components/ui/Card'
import { Checkbox, Input } from '@/components/ui/Field'
import { Table, Td, Th } from '@/components/ui/Table'
import { useToast } from '@/components/ui/Toast'
import { rpcErrorText } from './api'

interface Row { weekday: number; is_closed: boolean; opens_at: string; closes_at: string }
const hhmm = (t: string) => t.slice(0, 5)

export function HoursTab() {
  const { t } = useTranslation()
  const { clinicId, canManage } = useClinic()
  const { toast } = useToast()
  const qc = useQueryClient()
  const hours = useBusinessHours(clinicId)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [saving, setSaving] = useState(false)
  const weekdays = t('common.weekdays', { returnObjects: true }) as string[]

  useEffect(() => {
    if (!hours.data) return
    setRows(Array.from({ length: 7 }, (_, wd) => {
      const r = hours.data.find((h) => h.weekday === wd)
      return r
        ? { weekday: wd, is_closed: r.is_closed, opens_at: hhmm(r.opens_at), closes_at: hhmm(r.closes_at) }
        : { weekday: wd, is_closed: false, opens_at: '09:00', closes_at: '21:00' }
    }))
  }, [hours.data])

  if (hours.isLoading || !rows) return <Spinner />
  const update = (wd: number, patch: Partial<Row>) => setRows((rs) => rs!.map((r) => (r.weekday === wd ? { ...r, ...patch } : r)))

  const save = async () => {
    if (rows.some((r) => !r.is_closed && (!r.opens_at || !r.closes_at || r.closes_at <= r.opens_at))) {
      toast(t('settings.invalidHours'), 'error'); return
    }
    setSaving(true)
    const { error } = await supabase.from('clinic_business_hours').upsert(
      rows.map((r) => ({ clinic_id: clinicId, weekday: r.weekday, is_closed: r.is_closed, opens_at: `${r.opens_at}:00`, closes_at: `${r.closes_at}:00` })),
      { onConflict: 'clinic_id,weekday' },
    )
    setSaving(false)
    if (error) { toast(rpcErrorText(error, t), 'error'); return }
    qc.invalidateQueries({ queryKey: keys.businessHours(clinicId) })
    qc.invalidateQueries({ queryKey: ['slots'] })
    toast(t('common.saved'))
  }

  return (
    <Card>
      <CardHeader title={t('settings.hours')} subtitle={t('settings.businessHoursHint')} />
      {!canManage && <p className="text-sm text-mut mb-3">{t('settings.readOnly')}</p>}
      <Table>
        <thead>
          <tr>
            <Th>{t('settings.day')}</Th>
            <Th>{t('common.status')}</Th>
            <Th>{t('settings.opensAt')}</Th>
            <Th>{t('settings.closesAt')}</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.weekday} className={r.is_closed ? 'text-mut' : undefined}>
              <Td className="font-semibold">{weekdays[r.weekday]}</Td>
              <Td>
                <Checkbox label={t('common.closed')} checked={r.is_closed} disabled={!canManage}
                  onChange={(e) => update(r.weekday, { is_closed: e.target.checked })} />
              </Td>
              <Td>
                <Input type="time" value={r.opens_at} disabled={!canManage || r.is_closed} className="ctl-sm max-w-[140px]"
                  onChange={(e) => update(r.weekday, { opens_at: e.target.value })} aria-label={`${weekdays[r.weekday]} ${t('settings.opensAt')}`} />
              </Td>
              <Td>
                <Input type="time" value={r.closes_at} disabled={!canManage || r.is_closed} className="ctl-sm max-w-[140px]"
                  onChange={(e) => update(r.weekday, { closes_at: e.target.value })} aria-label={`${weekdays[r.weekday]} ${t('settings.closesAt')}`} />
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {canManage && (
        <div className="flex justify-end mt-4">
          <Button variant="primary" onClick={save} loading={saving}>{t('common.save')}</Button>
        </div>
      )}
    </Card>
  )
}
