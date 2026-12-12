// Clinician console: live queues for every doctor + walk-in registration. Same data and push channel as the patient app,
// but every action here is checked server-side for the doctor/nurse role.
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { gql, useAsync, usePush, useSession, subscribePush, colors, AVAILABILITY_REASONS, EMERGENCY_REASONS, translate, reasonIcon, fmtTime, minutesFromNow } from '@careq/mfe-sdk';
import { Btn, Card, T, Badge, Avatar, Page, Stat, StatRow, SectionTitle, EmptyState, Field, Chip } from '@careq/mfe-sdk/src/ui.js';

export const manifest = { id: 'clinic-queue', title: 'Queue control', icon: 'git-network' };

const FIELDS = 'doctor{id name specialty room} avgConsultMin nowServing{number} waiting{tokenId number patientName ahead etaMinutes priority emergencyReason triageLevel triageStatus} availability{ state current{id reason note startsAt endsAt setBy setByRole} upcoming{id reason note startsAt endsAt setBy setByRole} }';

export default function ClinicQueueMFE() {
  const { user, lang } = useSession();
  const [msg, setMsg] = useState('');
  const doctors = useAsync(() => gql('{ doctors { id name } }').then((d) => d.doctors), [], 'cq-doctors');
  const ids = (doctors.data ?? []).map((d) => d.id);
  const queues = useAsync(async () => {
    if (!ids.length) return [];
    const d = await gql(`{ ${ids.map((i) => `q${i}: queue(doctorId:${i}){ ${FIELDS} }`).join(' ')} }`);
    return ids.map((i) => d[`q${i}`]);
  }, [ids.join(',')], 'cq-queues');
  const reload = queues.reload;

  useEffect(() => { if (ids.length) subscribePush({ doctorIds: ids }); }, [ids.join(',')]);
  usePush((m) => m.type === 'QUEUE_BOARD' || m.type === 'EMERGENCY_ALERT', useCallback(() => reload(), [reload]));
  useEffect(() => { const h = setInterval(reload, 15000); return () => clearInterval(h); }, [reload]);

  const manages = (id) => (user.doctorIds ?? []).includes(id);
  // your own queue (or your assigned doctors) first; the others are view-only
  const qs = [...(queues.data ?? [])].sort((a, b) => manages(b.doctor.id) - manages(a.doctor.id));
  const totalWaiting = qs.reduce((n, q) => n + q.waiting.length, 0);
  const inRoom = qs.filter((q) => q.nowServing).length;
  const avg = qs.length ? Math.round(qs.reduce((n, q) => n + q.avgConsultMin, 0) / qs.length) : 0;

  const act = async (q, v, okMsg) => { try { await gql(q, v); setMsg(okMsg); } catch (e) { setMsg(e.message); } reload(); };

  return (
    <Page title="Queue control" subtitle="Live doctor queues" loading={queues.loading && !queues.data}>
      <StatRow>
        <Stat label="Patients waiting" value={totalWaiting} hint="Across all doctors" icon="people" />
        <Stat label="Consultations running" value={`${inRoom}/${qs.length}`} hint="Doctors with a patient inside" icon="medkit" tone="ok" />
        <Stat label="Avg consult time" value={`${avg} min`} hint="Learned from completed visits" icon="time" tone="warn" />
      </StatRow>
      {!!msg && <Card tone="info"><T>{msg}</T></Card>}

      <SectionTitle>Doctor queues</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        {qs.map((q) => (
          <View key={q.doctor.id} style={{ flexGrow: 1, flexBasis: 320, minWidth: 280 }}>
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Avatar name={q.doctor.name.replace('Dr. ', '')} tone={colors.teal} dim={42} />
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <T k="h">{q.doctor.name}</T>
                  <T k="small" color={colors.muted}>{q.doctor.specialty} · {q.doctor.room}</T>
                </View>
                <Badge tone={q.availability.state === 'unavailable' ? 'warn' : q.nowServing ? 'ok' : 'neutral'} label={q.availability.state === 'unavailable' ? 'Away' : q.nowServing ? `In room #${q.nowServing.number}` : 'Free'} />
              </View>
              <Availability q={q} canManage={manages(q.doctor.id)} act={act} />
              {manages(q.doctor.id) ? (
                <Btn icon="play" title={q.availability.state === 'unavailable' ? 'Doctor is away' : 'Call next patient'} onPress={() => act('mutation($d:Int!){advanceQueue(doctorId:$d){number}}', { d: q.doctor.id }, `Called next patient for ${q.doctor.name}.`)} disabled={q.availability.state === 'unavailable' || (!q.waiting.length && !q.nowServing)} />
              ) : <View style={{ marginTop: 10 }}><Badge tone="neutral" icon="eye" label="View only" /></View>}
              <View style={{ marginTop: 14 }}>
                {!q.waiting.length && <EmptyState text="No one waiting." />}
                {q.waiting.map((w) => (
                  <View key={w.tokenId} style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line, ...(w.emergencyReason && w.triageStatus !== 'downgraded' ? { backgroundColor: colors.badSoft, marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 10 } : {}) }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Badge tone={w.emergencyReason ? 'bad' : w.priority ? 'warn' : 'info'} label={`#${w.number}`} />
                      <T style={{ flex: 1, marginLeft: 10 }} numberOfLines={1}>{w.patientName}</T>
                      <T k="small" color={colors.muted} style={{ marginRight: 8 }}>~{w.etaMinutes}m</T>
                      {manages(q.doctor.id) && <Btn compact kind="danger" title="No-show" onPress={() => act('mutation($t:Int!){markNoShow(tokenId:$t)}', { t: w.tokenId }, `Marked ${w.patientName} as no-show.`)} />}
                    </View>
                    {!!w.emergencyReason && (
                      <View style={{ marginTop: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                          <Ionicons name="alert-circle" size={16} color={colors.bad} />
                          <T k="small" style={{ fontWeight: '700' }} color={colors.bad}>{translate(lang, `em_${w.emergencyReason}`)}</T>
                          <Badge tone={w.triageLevel === 1 ? 'bad' : 'warn'} label={w.triageLevel === 1 ? 'Immediate' : 'Urgent'} />
                          {w.triageStatus !== 'pending' && <Badge tone={w.triageStatus === 'confirmed' ? 'ok' : 'neutral'} label={w.triageStatus === 'confirmed' ? 'Confirmed' : 'Downgraded'} />}
                        </View>
                        {w.triageStatus === 'pending' && manages(q.doctor.id) && (
                          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                            <Btn compact kind="emergency" icon="checkmark" title="Confirm emergency" onPress={() => act('mutation($t:Int!,$c:Boolean!){reviewEmergency(tokenId:$t,confirm:$c)}', { t: w.tokenId, c: true }, `Confirmed emergency for ${w.patientName}.`)} />
                            <Btn compact kind="ghost" title="Not an emergency" onPress={() => act('mutation($t:Int!,$c:Boolean!){reviewEmergency(tokenId:$t,confirm:$c)}', { t: w.tokenId, c: false }, `${w.patientName} moved to the regular queue. They were told.`)} />
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                ))}
              </View>
            </Card>
          </View>
        ))}
      </View>

      {user.role === 'nurse' && <WalkIn doctors={(doctors.data ?? []).filter((d) => manages(d.id))} onDone={(m) => { setMsg(m); reload(); }} />}
    </Page>
  );
}

const LABEL = { rounds: 'Rounds', break: 'Short break', meal: 'Meal', emergency: 'Emergency', surgery: 'Surgery', meeting: 'Meeting', other: 'Other' };
const DURATIONS = [10, 15, 20, 30, 45, 60, 90];
const STARTS = [['Now', 0], ['In 15 min', 15], ['In 30 min', 30], ['In 1 hour', 60]];

/**
 * Real life: doctors go on rounds, eat, get called to emergencies. The doctor - or a nurse assigned to them -
 * marks it here; waiting patients are told why, when the doctor is back, and their wait updates.
 */
function Availability({ q, canManage, act }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('rounds');
  const [mins, setMins] = useState(30);
  const [startIn, setStartIn] = useState(0);
  const [note, setNote] = useState('');
  const { current, upcoming } = q.availability;
  const doctor = q.doctor.name;

  const pick = (key) => { setReason(key); setMins(AVAILABILITY_REASONS.find((r) => r.key === key).mins); };
  const submit = async () => {
    const startsAt = startIn ? new Date(Date.now() + startIn * 60000).toISOString() : null;
    await act('mutation($d:Int!,$r:String!,$m:Int!,$s:String,$n:String){setAvailability(doctorId:$d,reason:$r,minutes:$m,startsAt:$s,note:$n){id}}',
      { d: q.doctor.id, r: reason, m: mins, s: startsAt, n: note || null },
      startIn ? `${LABEL[reason]} scheduled for ${doctor}. Waiting patients were told.` : `${doctor} marked away (${LABEL[reason].toLowerCase()}). Waiting patients were told.`);
    setOpen(false); setNote(''); setStartIn(0);
  };

  return (
    <View style={{ marginTop: 12 }}>
      {current && (
        <View style={{ backgroundColor: colors.warnSoft, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: colors.warnLine }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name={reasonIcon(current.reason)} size={20} color={colors.warn} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <T style={{ fontWeight: '700' }}>{LABEL[current.reason]} until {fmtTime(current.endsAt)} ({minutesFromNow(current.endsAt)} min)</T>
              <T k="small" color={colors.muted}>Set by {current.setBy}{current.note ? ` · ${current.note}` : ''}</T>
            </View>
          </View>
          {canManage && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <Btn compact kind="secondary" title="+10 min" onPress={() => act('mutation($i:Int!,$a:Int!){extendAvailability(id:$i,addMinutes:$a){id}}', { i: current.id, a: 10 }, `Extended by 10 minutes. Patients were told.`)} />
              <Btn compact kind="secondary" title="+30 min" onPress={() => act('mutation($i:Int!,$a:Int!){extendAvailability(id:$i,addMinutes:$a){id}}', { i: current.id, a: 30 }, `Extended by 30 minutes. Patients were told.`)} />
              <Btn compact icon="checkmark" title="Doctor is back" onPress={() => act('mutation($i:Int!){endAvailability(id:$i)}', { i: current.id }, `${doctor} is back. Patients were told.`)} />
            </View>
          )}
        </View>
      )}

      {upcoming.map((b) => (
        <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
          <Ionicons name={reasonIcon(b.reason)} size={16} color={colors.muted} />
          <T k="small" color={colors.muted} style={{ flex: 1, marginLeft: 8 }}>{LABEL[b.reason]} {fmtTime(b.startsAt)}–{fmtTime(b.endsAt)} · by {b.setBy}</T>
          {canManage && <Btn compact kind="ghost" title="Cancel" onPress={() => act('mutation($i:Int!){endAvailability(id:$i)}', { i: b.id }, 'Scheduled break cancelled.')} />}
        </View>
      ))}

      {!current && canManage && !open && <Btn compact kind="secondary" icon="cafe" title="Doctor away: rounds, meal, emergency…" onPress={() => setOpen(true)} style={{ marginTop: 8 }} />}
      {current === null && !canManage && <T k="small" color={colors.muted} style={{ marginTop: 8 }}>Availability is managed by {doctor} and assigned nurses.</T>}
      {current && !canManage && <T k="small" color={colors.muted} style={{ marginTop: 8 }}>Only {doctor} or an assigned nurse can change this.</T>}

      {open && canManage && (
        <View style={{ marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: colors.soft }}>
          <T k="label" color={colors.muted} style={{ marginBottom: 6 }}>Reason</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {AVAILABILITY_REASONS.map((r) => <Chip key={r.key} label={LABEL[r.key]} active={reason === r.key} onPress={() => pick(r.key)} />)}
          </View>
          <T k="label" color={colors.muted} style={{ marginVertical: 6 }}>For how long</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {DURATIONS.map((m) => <Chip key={m} label={`${m} min`} active={mins === m} onPress={() => setMins(m)} />)}
          </View>
          <T k="label" color={colors.muted} style={{ marginVertical: 6 }}>Starts</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {STARTS.map(([label, v]) => <Chip key={label} label={label} active={startIn === v} onPress={() => setStartIn(v)} />)}
          </View>
          <Field label="Note for patients (optional)" value={note} onChangeText={setNote} placeholder="e.g. Ward 3 rounds" autoCapitalize="sentences" maxLength={120} />
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Btn icon="notifications" title={startIn ? 'Schedule and notify patients' : 'Set away and notify patients'} onPress={submit} />
            <Btn kind="ghost" title="Cancel" onPress={() => setOpen(false)} />
          </View>
        </View>
      )}
    </View>
  );
}

/** Desk work, so nurses only: register a patient who arrived without using the app. */
function WalkIn({ doctors, onDone }) {
  const { lang } = useSession();
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [patient, setPatient] = useState(null);
  const [chosen, setDoctorId] = useState(null);
  const doctorId = doctors.length === 1 ? doctors[0].id : chosen; // only one queue to choose: preselect it
  const [priority, setPriority] = useState(false);
  const [emergency, setEmergency] = useState(null);

  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return undefined; }
    const h = setTimeout(() => gql('query($q:String){searchPatients(q:$q){id name cardNumber age}}', { q }).then((d) => setFound(d.searchPatients)).catch(() => setFound([])), 250);
    return () => clearTimeout(h);
  }, [q]);

  const register = async () => {
    try {
      await gql('mutation($d:Int!,$p:Int,$pr:Boolean,$e:String){takeToken(doctorId:$d,patientId:$p,priority:$pr,emergencyReason:$e){number}}', { d: doctorId, p: patient.id, pr: priority, e: emergency });
      onDone(`Registered ${patient.name} in the queue${emergency ? ' as an emergency' : priority ? ' (priority)' : ''}.`);
      setPatient(null); setQ(''); setFound([]); setPriority(false); setEmergency(null);
    } catch (e) { onDone(e.message); }
  };

  return (
    <>
      <SectionTitle>Register a walk-in patient</SectionTitle>
      <Card>
        {!patient ? (
          <>
            <Field label="Find patient" icon="search" value={q} onChangeText={setQ} placeholder="Name or card number" autoCapitalize="none" />
            {found.map((p) => (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line }}>
                <Avatar name={p.name} dim={32} tone="#C2A0B1" />
                <View style={{ flex: 1, marginLeft: 10 }}><T>{p.name}</T><T k="small" color={colors.muted}>{p.cardNumber} · age {p.age}</T></View>
                <Btn compact kind="secondary" title="Select" onPress={() => setPatient(p)} />
              </View>
            ))}
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
              <Avatar name={patient.name} dim={36} />
              <T style={{ flex: 1, marginLeft: 10, fontWeight: '700' }}>{patient.name} · {patient.cardNumber}</T>
              <Btn compact kind="ghost" title="Change" onPress={() => setPatient(null)} />
            </View>
            <T k="label" color={colors.muted} style={{ marginBottom: 8 }}>Doctor</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {doctors.map((d) => <Chip key={d.id} label={d.name} active={doctorId === d.id} onPress={() => setDoctorId(d.id)} />)}
            </View>
            <T k="label" color={colors.muted} style={{ marginVertical: 6 }}>Emergency reason (optional)</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {EMERGENCY_REASONS.map((r) => <Chip key={r.key} label={translate(lang, `em_${r.key}`)} active={emergency === r.key} onPress={() => setEmergency(emergency === r.key ? null : r.key)} />)}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <Chip label={priority ? 'Priority: on' : 'Priority: off'} active={priority} onPress={() => setPriority((v) => !v)} />
              <Btn icon="person-add" title="Add to queue" onPress={register} disabled={!doctorId} />
            </View>
          </>
        )}
      </Card>
    </>
  );
}
