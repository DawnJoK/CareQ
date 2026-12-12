import React, { useState } from 'react';
import { View } from 'react-native';
import { gql, useAsync, useSession, useT, haptic, notifyNow, scheduleMedReminders, colors, bus } from '@careq/mfe-sdk';
import { Btn, Card, T, Badge, Page, Cols, Stat, StatRow, SectionTitle, EmptyState } from '@careq/mfe-sdk/src/ui.js';

export const manifest = { id: 'prescriptions', title: 'Medicines', icon: 'medkit' };
const SLOTS = [['morning', 'sunny-outline', '08:00'], ['afternoon', 'partly-sunny-outline', '14:00'], ['night', 'moon-outline', '21:00']];

export default function PrescriptionsMFE() {
  const { patientId } = useSession();
  const t = useT();
  const [msg, setMsg] = useState('');
  const rx = useAsync(() => gql('query($p:Int!){prescriptions(patientId:$p){id medicine dosage morning afternoon night withFood pillsRemaining daysLeft refillAlert doctorName} todaysCheckins(patientId:$p){prescriptionId slot taken}}', { p: patientId }), [patientId], 'rx');
  const list = rx.data?.prescriptions ?? [];
  const taken = new Set((rx.data?.todaysCheckins ?? []).filter((c) => c.taken).map((c) => `${c.prescriptionId}:${c.slot}`));
  const alerts = list.filter((p) => p.refillAlert);
  const totalDoses = list.reduce((n, p) => n + SLOTS.filter(([sl]) => p[sl]).length, 0);
  const done = [...taken].length;

  const mark = async (p, slot) => {
    haptic('success');
    await gql('mutation($r:Int!,$s:String!){checkInMedication(prescriptionId:$r,slot:$s)}', { r: p.id, s: slot });
    rx.reload();
  };

  return (
    <Page title={t('todays_meds')} loading={rx.loading && !rx.data}>
      <StatRow>
        <Stat label="Doses today" value={`${done}/${totalDoses}`} hint={done >= totalDoses && totalDoses ? 'All done — well done!' : 'Tap "I took it" after each dose'} icon="checkmark-done" tone="ok" />
        <Stat label="Medicines" value={list.length} hint="On your prescription" icon="medkit" />
        <Stat label="Refills due" value={alerts.length} hint={alerts.length ? 'Order within a few days' : 'Nothing to refill'} icon="alert-circle" tone={alerts.length ? 'bad' : 'ok'} />
      </StatRow>

      {alerts.map((p) => (
        <Card key={p.id} tone="bad">
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 220 }}>
              <T k="h" color={colors.bad}>{t('refill_soon', { med: p.medicine })}</T>
              <T color={colors.ink}>{t('days_left', { d: p.daysLeft })}</T>
            </View>
            <Badge label={`${p.pillsRemaining} left`} tone="bad" icon="alert-circle" />
          </View>
        </Card>
      ))}

      {!list.length && !rx.loading && <EmptyState icon="medkit-outline" text="No prescriptions yet." />}

      <Cols ratio={[1, 1, 1]} gap={14}>
        {SLOTS.map(([slot, icon, time]) => {
          const items = list.filter((p) => p[slot]);
          return (
            <View key={slot}>
              <SectionTitle right={<Badge label={time} tone="info" icon={icon} />}>{t(slot)}</SectionTitle>
              {!items.length && <Card><T k="small" color={colors.muted}>Nothing scheduled.</T></Card>}
              {items.map((p) => {
                const isDone = taken.has(`${p.id}:${slot}`);
                return (
                  <Card key={p.id + slot} tone={isDone ? 'ok' : undefined}>
                    <T k="h">{p.medicine}</T>
                    <T k="small" color={colors.muted}>{p.dosage} · {p.withFood ? 'after food' : 'empty stomach'}</T>
                    {isDone ? <View style={{ marginTop: 10 }}><Badge tone="ok" icon="checkmark-circle" label={t('taken_today')} /></View>
                      : <Btn kind="secondary" icon="checkmark" title={t('took_it')} onPress={() => mark(p, slot)} />}
                  </Card>
                );
              })}
            </View>
          );
        })}
      </Cols>

      {!!list.length && (
        <Card>
          <T k="h">Reminders</T>
          <T color={colors.muted} style={{ marginTop: 2 }}>Get a notification at 08:00, 14:00 and 21:00 on this device.</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Btn icon="alarm" title={t('remind_me')} onPress={async () => {
              const r = await scheduleMedReminders(list, { morning: t('morning'), afternoon: t('afternoon'), night: t('night') },
                (title, meds) => bus.emit('push', { type: 'MED_REMINDER', patientId, message: `${title}: ${meds}` }));
              setMsg(r.supported ? t('reminders_set', { n: r.count }) : t('reminders_web', { n: r.count }));
            }} />
            <Btn kind="ghost" icon="notifications-outline" title={t('test_reminder')} onPress={async () => {
              const names = list.map((p) => p.medicine).join(', ');
              // always show it in the app too: the operating system may silence or hide device notifications
              bus.emit('push', { type: 'MED_REMINDER', patientId, message: `${t('todays_meds')}: ${names}` });
              const ok = await notifyNow(t('todays_meds'), names);
              setMsg(ok ? 'Reminder sent. No device notification? Check Do Not Disturb and notification settings.' : 'Shown here only: notifications are blocked for this site.');
            }} />
          </View>
          {!!msg && <T k="small" color={colors.muted} style={{ marginTop: 8 }}>{msg}</T>}
        </Card>
      )}
    </Page>
  );
}
