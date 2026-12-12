import React, { useState } from 'react';
import { View } from 'react-native';
import { gql, useAsync, usePush, useSession, useT, haptic, colors } from '@careq/mfe-sdk';
import { Btn, Card, T, Badge, Page, Cols, Stat, StatRow, EmptyState } from '@careq/mfe-sdk/src/ui.js';

export const manifest = { id: 'labs', title: 'Lab reports', icon: 'flask' };

export default function LabsMFE() {
  const { patientId } = useSession();
  const t = useT();
  const [msg, setMsg] = useState('');
  const [picking, setPicking] = useState(null); // report whose follow-up is being booked
  const labs = useAsync(() => gql('query($p:Int!){labReports(patientId:$p){id testName summary hasAlerts createdAt values{name value unit status range}} appointments(patientId:$p){id slotStart doctorName specialty reason} doctors{id name specialty}}', { p: patientId }), [patientId], 'labs');
  const reload = labs.reload;
  usePush((m) => m.type === 'REPORT_READY' && m.patientId === patientId, () => reload());

  const reports = labs.data?.labReports ?? [];
  const flagged = reports.filter((r) => r.hasAlerts).length;

  const appointments = labs.data?.appointments ?? [];
  const book = async (r, doctor) => {
    haptic('success');
    try {
      await gql('mutation($d:Int!,$s:String!,$r:String){bookAppointment(doctorId:$d,slotStart:$s,reason:$r){id}}',
        { d: doctor.id, s: new Date(Date.now() + 3 * 864e5).toISOString(), r: `Follow-up: ${r.testName}` });
      setMsg(`Follow-up booked with ${doctor.name} for 3 days from now.`);
    } catch (e) { setMsg(e.message); }
    setPicking(null);
    reload();
  };

  return (
    <Page title={t('lab_reports')} loading={labs.loading && !labs.data}>
      <StatRow>
        <Stat label="Reports" value={reports.length} hint="Most recent first" icon="document-text" />
        <Stat label="Need attention" value={flagged} hint={flagged ? 'Please review with your doctor' : 'Everything looks normal'} icon="alert-circle" tone={flagged ? 'bad' : 'ok'} />
      </StatRow>
      {!!msg && <Card tone="ok"><T color={colors.ok}>{msg}</T></Card>}
      {!!appointments.length && (
        <Card>
          <T k="h">{t('upcoming_appts')}</T>
          {appointments.map((x) => (
            <T key={x.id} style={{ marginTop: 6 }}>{new Date(x.slotStart).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {x.doctorName} ({x.specialty})</T>
          ))}
        </Card>
      )}
      {!reports.length && !labs.loading && <EmptyState icon="flask-outline" text="No lab reports yet. You'll be notified as soon as one is ready." />}
      <Cols ratio={[1, 1]}>
        {[0, 1].map((col) => (
          <View key={col}>
            {reports.filter((_r, i) => i % 2 === col).map((r) => (
              <Card key={r.id} tone={r.hasAlerts ? 'warn' : undefined}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <T k="h">{r.testName}</T>
                    <T k="small" color={colors.muted}>{new Date(r.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</T>
                  </View>
                  <Badge tone={r.hasAlerts ? 'warn' : 'ok'} icon={r.hasAlerts ? 'alert-circle' : 'checkmark-circle'} label={r.hasAlerts ? 'Review' : 'Normal'} />
                </View>
                <T style={{ marginVertical: 12 }}>{r.summary}</T>
                {r.values.map((v) => (
                  <View key={v.name} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line }}>
                    <View><T style={{ fontWeight: '600' }}>{v.name}</T>{!!v.range && <T k="small" color={colors.muted}>Normal: {v.range}</T>}</View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <T style={{ fontWeight: '700' }} color={v.status === 'normal' ? colors.ink : colors.bad}>{v.value} {v.unit}</T>
                      <Badge tone={v.status === 'normal' ? 'ok' : 'bad'} label={v.status} />
                    </View>
                  </View>
                ))}
                {r.hasAlerts && picking !== r.id && <Btn icon="calendar" title={t('book_followup')} onPress={() => setPicking(r.id)} />}
                {picking === r.id && (
                  <View style={{ marginTop: 10 }}>
                    <T k="label" color={colors.muted} style={{ marginBottom: 6 }}>{t('choose_doctor')}</T>
                    {(labs.data?.doctors ?? []).map((d) => <Btn key={d.id} kind="secondary" title={`${d.name} · ${d.specialty}`} onPress={() => book(r, d)} />)}
                  </View>
                )}
              </Card>
            ))}
          </View>
        ))}
      </Cols>
    </Page>
  );
}
