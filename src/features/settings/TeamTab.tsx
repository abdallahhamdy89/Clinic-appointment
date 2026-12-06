import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { UserPlus } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { useClinic } from '@/features/auth/ClinicProvider'
import { errorMessage } from '@/lib/supabase'
import type { MemberRole } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, Spinner } from '@/components/ui/Card'
import { Field, Input, Select } from '@/components/ui/Field'
import { Tag } from '@/components/ui/StatusBadge'
import { Table, Td, Th } from '@/components/ui/Table'
import { useToast } from '@/components/ui/Toast'
import { rpcErrorText, useAddMember, useMembers, useSetMemberActive } from './api'

const ADDABLE_ROLES: MemberRole[] = ['admin', 'receptionist', 'doctor']

export function TeamTab() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { clinicId, canManage } = useClinic()
  const { toast } = useToast()
  const members = useMembers(clinicId)
  const addMember = useAddMember(clinicId)
  const setActive = useSetMemberActive(clinicId)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<MemberRole>('receptionist')

  if (!canManage) return <Card><EmptyState>{t('errors.forbidden')}</EmptyState></Card>

  const add = () => {
    const e = email.trim()
    if (!e) return
    addMember.mutate({ email: e, role }, {
      onSuccess: () => { setEmail(''); toast(t('settings.memberAdded')) },
      onError: (err) => toast(/no user/i.test(errorMessage(err)) ? t('settings.memberNotFound') : rpcErrorText(err, t), 'error'),
    })
  }
  const deactivate = (id: string) => setActive.mutate({ id, isActive: false }, {
    onSuccess: () => toast(t('settings.memberDeactivated')),
    onError: (err) => toast(rpcErrorText(err, t), 'error'),
  })

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader title={t('settings.team')} />
        {members.isLoading ? <Spinner /> : !members.data?.length ? (
          <EmptyState>{t('settings.noMembers')}</EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t('settings.member')}</Th>
                <Th>{t('common.role')}</Th>
                <Th className="hidden sm:table-cell">{t('common.status')}</Th>
                <Th className="text-end">{t('common.actions')}</Th>
              </tr>
            </thead>
            <tbody>
              {members.data.map((m) => {
                const isMe = m.user_id === user?.id
                return (
                  <tr key={m.id} className={m.is_active ? undefined : 'text-mut'}>
                    <Td>
                      <span className="font-semibold">{m.full_name || t('common.none')}</span>
                      {isMe && <Tag tone="pri" className="ms-2">{t('settings.you')}</Tag>}
                      <span className="sm:hidden ms-2">{!m.is_active && <Tag tone="mut">{t('common.inactive')}</Tag>}</span>
                    </Td>
                    <Td>{t(`roles.${m.role}`)}</Td>
                    <Td className="hidden sm:table-cell">
                      <Tag tone={m.is_active ? 'ok' : 'mut'}>{m.is_active ? t('common.active') : t('common.inactive')}</Tag>
                    </Td>
                    <Td className="text-end">
                      {m.is_active && m.role !== 'owner' && !isMe && (
                        <Button size="xs" variant="danger" onClick={() => deactivate(m.id)} loading={setActive.isPending && setActive.variables?.id === m.id}>
                          {t('settings.deactivate')}
                        </Button>
                      )}
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title={t('settings.addMember')} />
        <form className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); add() }}>
          <Field label={t('settings.memberEmail')}>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" required autoComplete="off" />
          </Field>
          <Field label={t('common.role')}>
            <Select value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
              {ADDABLE_ROLES.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
            </Select>
          </Field>
          <Button type="submit" variant="primary" disabled={!email.trim()} loading={addMember.isPending}>
            <UserPlus className="size-4" /> {t('common.add')}
          </Button>
        </form>
      </Card>
    </div>
  )
}
