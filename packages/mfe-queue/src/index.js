import React, { useState, useCallback, useEffect } from 'react';
import { View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { gql, useAsync, usePush, useSession, useT, subscribePush, speak, haptic, colors, radius, reasonIcon, fmtTime, minutesFromNow, EMERGENCY_REASONS } from '@careq/mfe-sdk';
import { Btn, Card, T, Chip, Badge, Avatar, Page, Cols, SectionTitle, EmptyState, Segmented } from '@careq/mfe-sdk/src/ui.js';

export const manifest = { id: 'queue', title: 'Queue', icon: 'people' };

const Q = `query($d:Int!,$p:Int!){ queue(doctorId:$d){ doctor{id name specialty room} avgConsultMin nowServing{number}
  waiting{tokenId number patientName patientId ahead etaMinutes leaveInMinutes priority emergencyReason triageStatus}
  availability{ state current{id reason note startsAt endsAt setBy setByRole} upcoming{id reason note startsAt endsAt setBy setByRole} } } myTokens(patientId:$p){tokenId number status doctorId doctorName room emergencyReason triageStatus} }`;

export default function QueueMFE() {
  const { patientId, lang } = useSession();
  const t = useT();
  const doctors = useAsync(() => gql('{ doctors { id name specialty room } }').then((d) => d.doctors), [], 'doctors');
  const [doctorId, setDoctorId] = useState(1);
  const [msg, setMsg] = useState('');
  const view = useAsync(() => gql(Q, { d: doctorId, p: patientId }), [doctorId, patientId], 'queue-view');

  const reload = view.reload;
  usePush((m) => (m.type === 'QUEUE_BOARD' ? m.doctorId === doctorId : m.patientId === patientId), useCallback(() => reload(), [reload]));
  useEffect(() => { subscribePush({ doctorIds: (doctors.data ?? []).map((d) => d.id) }); }, [patientId, doctors.data]);

  const takeToken = async (emergencyReason) => {
    haptic('success');
    try { await gql('mutation($d:Int!,$e:String){takeToken(doctorId:$d,emergencyReason:$e){tokenId}}', { d: doctorId, e: emergencyReason }); setMsg(''); } catch (e) { setMsg(e.message); }
    reload();
  };

  const q = view.data?.queue;
  const mine = q?.waiting.find((w) => w.patientId === patientId);
  const myTokenHere = view.data?.myTokens.find((t2) => t2.doctorId === doctorId);
  const myTurn = myTokenHere?.status === 'in_consult';

  return (
    <Page title={t('live_queue')} subtitle={q ? `${q.doctor.name} · ${q.doctor.room}` : ''} loading={view.loading && !view.data}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 14 }}>
        {(doctors.data ?? []).map((d) => <Chip key={d.id} label={`${d.name} · ${d.specialty}`} active={d.id === doctorId} onPress={() => setDoctorId(d.id)} />)}
      </View>

      {q && <AwayBanner q={q} t={t} />}

      {q && (
        <Cols ratio={[1, 1]}>
          <View>
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Avatar name={q.doctor.name.replace('Dr. ', '')} dim={44} tone={colors.teal} />
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <T k="h">{q.doctor.name}</T>
                  <T k="small" color={colors.muted}>{q.doctor.specialty} · {q.doctor.room}</T>
                </View>
                <Badge label={`${q.waiting.length} waiting`} tone="info" icon="people" />
              </View>
              <View style={{ marginTop: 16, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <View>
                  <T k="label" color={colors.muted}>{t('now_serving')}</T>
                  <T k="big" color={colors.primary}>{q.nowServing ? `#${q.nowServing.number}` : '—'}</T>
                </View>
                <T k="small" color={colors.muted}>Avg {Math.round(q.avgConsultMin)} min / patient</T>
              </View>
            </Card>

            {myTurn ? (
              <View style={[hero, { backgroundColor: colors.ok }]}>
                <Ionicons name="checkmark-circle" size={30} color="#fff" />
                <T k="h" color="#fff" style={{ marginTop: 8 }}>{t('your_turn', { room: myTokenHere.room })}</T>
              </View>
            ) : mine ? (
              <View style={hero}>
                <T k="label" color="#CFE4F7">{t('your_token')}</T>
                <T k="big" color="#fff">#{mine.number}</T>
                <T k="h" color="#fff">{t('ahead', { n: mine.ahead })}</T>
                {!!myTokenHere?.emergencyReason && (
                  <View style={{ marginTop: 8 }}><Badge tone={myTokenHere.triageStatus === 'downgraded' ? 'neutral' : 'warn'} icon="alert-circle" label={t(`em_status_${myTokenHere.triageStatus}`)} /></View>
                )}
                <T color="#E3EFFA" style={{ marginTop: 4 }}>{t('est_wait', { m: mine.etaMinutes })}</T>
                <View style={{ marginTop: 10 }}><Badge tone={mine.leaveInMinutes > 0 ? 'ok' : 'warn'} icon="walk" label={mine.leaveInMinutes > 0 ? t('leave_in', { m: mine.leaveInMinutes }) : t('come_now')} /></View>
                <Btn kind="onDark" icon="volume-high" title={t('read_aloud')} onPress={() => {
                  const spoken = speak(`${t('your_token')} ${mine.number}. ${t('ahead', { n: mine.ahead })}. ${t('est_wait', { m: mine.etaMinutes })}`, lang);
                  setMsg(spoken ? '' : 'No voice for this language is installed on this device, so it cannot be read aloud.');
                }} />
              </View>
            ) : (
              <BookingCard t={t} onSubmit={takeToken} away={q.availability.state === 'unavailable'} />
            )}
            {!!msg && <T k="small" color={colors.bad}>{msg}</T>}
          </View>

          <View>
            <SectionTitle>{t('waiting_list')}</SectionTitle>
            <Card flush>
              {q.waiting.length === 0 && <EmptyState text="Nobody is waiting right now." />}
              {q.waiting.map((w, i) => (
                <View key={w.tokenId} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderTopWidth: i ? 1 : 0, borderColor: colors.line, backgroundColor: w.patientId === patientId ? colors.soft : 'transparent', borderRadius: i === 0 ? radius.md : 0 }}>
                  <Avatar name={w.patientName} dim={36} tone={w.patientId === patientId ? colors.primary : '#9AA9BA'} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <T style={{ fontWeight: '600' }}>{w.patientId === patientId ? `${w.patientName.split(' ')[0]} (you)` : w.patientName.split(' ')[0]}</T>
                    <T k="small" color={colors.muted}>Token #{w.number}{w.priority ? ' · priority' : ''}</T>
                  </View>
                  <Badge label={`~${w.etaMinutes} min`} tone="neutral" icon="time-outline" />
                </View>
              ))}
            </Card>
          </View>
        </Cols>
      )}
    </Page>
  );
}

/** Why the doctor is away and when they're expected back - shown above the queue so waits make sense. */
function AwayBanner({ q, t }) {
  const { current, upcoming } = q.availability;
  return (
    <>
      {current && (
        <Card tone="warn">
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.warn, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={reasonIcon(current.reason)} size={22} color="#fff" />
            </View>
            <View style={{ flex: 1, marginLeft: 14 }}>
              <T k="h">{q.doctor.name} — {t(`reason_${current.reason}`)}</T>
              <T color={colors.warn} style={{ fontWeight: '700' }}>{t('away_until', { time: fmtTime(current.endsAt), m: minutesFromNow(current.endsAt) })}</T>
              <T k="small" color={colors.muted}>{current.note ? `${current.note} · ` : ''}{t('updated_by', { name: current.setBy })}</T>
            </View>
          </View>
        </Card>
      )}
      {upcoming.map((b) => (
        <Card key={b.id} tone="info">
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name={reasonIcon(b.reason)} size={20} color={colors.primary} />
            <T style={{ marginLeft: 10, flex: 1 }}>{t('upcoming_break', { reason: t(`reason_${b.reason}`), from: fmtTime(b.startsAt), time: fmtTime(b.endsAt) })}</T>
          </View>
        </Card>
      ))}
    </>
  );
}

/** Join the queue: a routine visit, or an emergency with a required reason from a fixed medical list. */
function BookingCard({ t, onSubmit, away }) {
  const [mode, setMode] = useState('routine');
  const [reason, setReason] = useState(null);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async (r) => { setBusy(true); try { await onSubmit(r); } finally { setBusy(false); } };
  const emergency = mode === 'emergency';
  return (
    <Card tone={emergency ? 'bad' : 'info'}>
      <T k="h">{t('book_title')}</T>
      <View style={{ marginTop: 10 }}>
        <Segmented value={mode} onChange={(m) => { setMode(m); setReason(null); setAck(false); }}
          options={[['routine', t('book_routine'), 'calendar'], ['emergency', t('book_emergency'), 'alert-circle']]} />
      </View>
      {!emergency ? (
        <>
          <T color={colors.muted}>Get a token and we'll tell you exactly when to leave home.</T>
          <Btn icon="ticket" title={t('get_token')} onPress={() => go(null)} disabled={busy} />
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bad, borderRadius: 12, padding: 12, marginBottom: 14 }}>
            <Ionicons name="call" size={22} color="#fff" />
            <T color="#fff" style={{ flex: 1, marginLeft: 10, fontWeight: '600' }}>{t('em_call108')}</T>
          </View>
          {away && (
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.warnSoft, borderRadius: 12, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: colors.warn }}>
              <Ionicons name="warning" size={20} color={colors.warn} />
              <T style={{ flex: 1, marginLeft: 10, fontWeight: '600' }}>{t('em_doctor_away')}</T>
            </View>
          )}
          <T k="label" color={colors.muted} style={{ marginBottom: 8 }}>{t('em_pick')}</T>
          {EMERGENCY_REASONS.map((r) => {
            const on = reason === r.key;
            return (
              <Pressable key={r.key} onPress={() => setReason(r.key)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                style={{ flexDirection: 'row', alignItems: 'center', padding: 12, marginBottom: 8, borderRadius: 12, borderWidth: 2, borderColor: on ? colors.bad : colors.line, backgroundColor: on ? '#fff' : 'rgba(255,255,255,0.6)' }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? colors.bad : '#9AA9BA', alignItems: 'center', justifyContent: 'center' }}>
                  {on && <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: colors.bad }} />}
                </View>
                <Ionicons name={r.icon} size={20} color={colors.bad} style={{ marginHorizontal: 10 }} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '700' }}>{t(`em_${r.key}`)}</T>
                  <T k="small" color={colors.muted}>{t(`emd_${r.key}`)}</T>
                </View>
                <Badge tone={r.level === 1 ? 'bad' : 'warn'} label={t(`em_level${r.level}`)} />
              </Pressable>
            );
          })}
          <Pressable onPress={() => setAck((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: ack }} style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 8 }}>
            <Ionicons name={ack ? 'checkbox' : 'square-outline'} size={26} color={ack ? colors.bad : colors.muted} />
            <T style={{ flex: 1, marginLeft: 10 }}>{t('em_confirm')}</T>
          </Pressable>
          <Btn kind="emergency" icon="alert-circle" title={t('em_join')} onPress={() => go(reason)} disabled={!reason || !ack || busy} />
        </>
      )}
    </Card>
  );
}

const hero = { backgroundColor: colors.primary, borderRadius: radius.lg, padding: 22, marginBottom: 14 };
