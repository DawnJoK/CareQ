import React, { useState, useCallback, useEffect } from 'react';
import { View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { gql, useAsync, usePush, useSession, useT, subscribePush, speak, haptic, colors, radius, reasonIcon, fmtTime, minutesFromNow, EMERGENCY_REASONS } from '@careq/mfe-sdk';
import { Btn, Card, T, Badge, Chip, Avatar, Page, Cols, SectionTitle, EmptyState } from '@careq/mfe-sdk/src/ui.js';
import { ISSUES, TREATS, emergencySpecialties, suggest } from './suggest.js';

export const manifest = { id: 'queue', title: 'Queue', icon: 'people' };

const QUEUE = `query($d:Int!){ queue(doctorId:$d){ doctor{id name specialty room} avgConsultMin nowServing{number}
  waiting{tokenId number patientName patientId ahead etaMinutes leaveInMinutes priority emergencyReason triageStatus}
  availability{ state current{id reason note startsAt endsAt setBy setByRole} upcoming{id reason note startsAt endsAt setBy setByRole} } } }`;
const MINE = `query($p:Int!){ myTokens(patientId:$p){tokenId number status doctorId doctorName room emergencyReason triageStatus} }`;

/** One doctor's live queue, refreshed whenever the server pushes a change. */
function useQueue(doctorId) {
  const { patientId } = useSession();
  const view = useAsync(() => gql(QUEUE, { d: doctorId }), [doctorId, patientId], 'queue-view');
  const { reload } = view;
  usePush((m) => (m.type === 'QUEUE_BOARD' ? m.doctorId === doctorId : m.patientId === patientId), useCallback(() => reload(), [reload]));
  return { q: view.data?.queue, error: view.error, reload };
}

function LoadError({ error, onRetry }) {
  return (
    <Card tone="warn">
      <T color={colors.bad}>{error.message}</T>
      <Btn compact kind="secondary" icon="refresh" title="Try again" onPress={onRetry} />
    </Card>
  );
}

export default function QueueMFE() {
  const { patientId } = useSession();
  const t = useT();
  const doctors = useAsync(() => gql('{ doctors { id name specialty room } }').then((d) => d.doctors), [], 'doctors');
  const mine = useAsync(() => gql(MINE, { p: patientId }), [patientId], 'my-tokens');
  const [picked, setPicked] = useState(null); // which of my tokens is on screen
  const [booking, setBooking] = useState(false); // booking another visit while already holding a token
  const [msg, setMsg] = useState('');

  const reload = mine.reload;
  useEffect(() => { subscribePush({ doctorIds: (doctors.data ?? []).map((d) => d.id) }); }, [patientId, doctors.data]);

  const tokens = (mine.data?.myTokens ?? []).filter((x) => x.status === 'waiting' || x.status === 'in_consult');
  const token = tokens.find((x) => x.doctorId === picked) ?? tokens[0];
  // also reload when one of my queues moves: that is how "your turn" ends once the doctor calls the next person
  const inMine = (m) => m.patientId === patientId || (m.type === 'QUEUE_BOARD' && tokens.some((x) => x.doctorId === m.doctorId));
  usePush(inMine, useCallback(() => reload(), [reload]));

  const takeToken = async (doctorId, emergencyReason) => {
    haptic('success');
    try {
      await gql('mutation($d:Int!,$e:String){takeToken(doctorId:$d,emergencyReason:$e){tokenId}}', { d: doctorId, e: emergencyReason });
      setMsg(''); setPicked(doctorId); setBooking(false);
    } catch (e) { setMsg(e.message); }
    reload();
  };

  return (
    <Page title={t('live_queue')} subtitle={token ? `${token.doctorName} · ${token.room}` : ''} loading={mine.loading && !mine.data}>
      {!!msg && <Card tone="warn"><T color={colors.bad}>{msg}</T></Card>}
      {!!mine.error && <LoadError error={mine.error} onRetry={reload} />}

      {!!token && !booking && (
        <>
          {tokens.length > 1 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
              {tokens.map((x) => <Chip key={x.tokenId} label={`${x.doctorName} · #${x.number}`} active={x.tokenId === token.tokenId} onPress={() => setPicked(x.doctorId)} />)}
            </View>
          )}
          <MyQueue key={token.doctorId} token={token} />
          <Btn kind="secondary" icon="add" title="Book another visit" onPress={() => setBooking(true)} />
        </>
      )}

      {!!mine.data && (booking || !token) && (
        <NewVisit t={t} doctors={doctors.data ?? []} held={tokens.map((x) => x.doctorId)} onBook={takeToken} onCancel={token ? () => setBooking(false) : null} />
      )}
    </Page>
  );
}

/** The queue I am in: my position, when to leave, and everyone ahead. */
function MyQueue({ token }) {
  const { patientId, lang } = useSession();
  const t = useT();
  const { q, error, reload } = useQueue(token.doctorId);
  const [msg, setMsg] = useState('');
  if (!q) return error ? <LoadError error={error} onRetry={reload} /> : null;
  const mine = q.waiting.find((w) => w.patientId === patientId);
  const myTokenHere = token;
  const myTurn = token.status === 'in_consult';

  return (
    <>
      <AwayBanner q={q} t={t} />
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
              <View style={[hero, { backgroundColor: colors.primary }]}>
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
                  setMsg(spoken ? '' : 'This browser has no voice for this language. Open CareQ in Microsoft Edge to hear it.');
                }} />
              </View>
            ) : null}
            {!!msg && <T k="small" color={colors.bad}>{msg}</T>}
          </View>

          <View>
            <SectionTitle>{t('waiting_list')}</SectionTitle>
            <Card flush>
              {q.waiting.length === 0 && <EmptyState text="Nobody is waiting right now." />}
              {q.waiting.map((w, i) => (
                <View key={w.tokenId} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderTopWidth: i ? 1 : 0, borderColor: colors.line, backgroundColor: w.patientId === patientId ? colors.soft : 'transparent', borderRadius: i === 0 ? radius.md : 0 }}>
                  <Avatar name={w.patientName} dim={36} tone={w.patientId === patientId ? colors.primary : '#C2A0B1'} />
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
    </>
  );
}

/** Booking: emergencies first, otherwise say what is wrong and pick from the suggested doctors. */
function NewVisit({ t, doctors, held, onBook, onCancel }) {
  const [emergency, setEmergency] = useState(false);
  const [issue, setIssue] = useState(null);
  const [reason, setReason] = useState(null);
  const [ack, setAck] = useState(false);
  const chosen = ISSUES.find((i) => i.key === issue);
  const specialties = emergency ? (reason ? emergencySpecialties(reason) : null) : chosen?.specialties;
  const suggested = specialties ? suggest(doctors, specialties) : [];
  // in an emergency every doctor stays on offer (best match first), in case the suggested one is away
  const matches = emergency && specialties ? [...suggested, ...doctors.filter((d) => !suggested.includes(d))] : suggested;
  const leaveEmergency = () => { setEmergency(false); setReason(null); setAck(false); };

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}><SectionTitle>{emergency ? 'What is the emergency?' : 'What is your health problem?'}</SectionTitle></View>
        {!!onCancel && <Btn compact kind="ghost" title="Back to my token" onPress={onCancel} />}
      </View>

      {!emergency ? (
        <>
          <Pressable onPress={() => { haptic('warning'); setEmergency(true); setIssue(null); }} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: radius.md, backgroundColor: colors.bad, marginBottom: 14, opacity: pressed ? 0.85 : 1 })}>
            <Ionicons name="alert-circle" size={30} color="#fff" />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <T k="h" color="#fff">This is an emergency</T>
              <T k="small" color="#fff">Chest pain, trouble breathing, stroke signs, heavy bleeding and more</T>
            </View>
            <Ionicons name="chevron-forward" size={22} color="#fff" />
          </Pressable>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
            {ISSUES.map((i) => {
              const on = issue === i.key;
              return (
                <Pressable key={i.key} onPress={() => { haptic(); setIssue(i.key); }} accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={({ pressed, hovered }) => ({ flexGrow: 1, flexBasis: 220, flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: radius.md, borderWidth: 2,
                    borderColor: on || hovered ? colors.primary : colors.line, backgroundColor: on ? colors.soft : colors.surface, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
                  <Ionicons name={i.icon} size={22} color={colors.primary} />
                  <T style={{ flex: 1, marginLeft: 12, fontWeight: '700' }}>{i.label}</T>
                  {on && <Ionicons name="checkmark-circle" size={20} color={colors.primary} />}
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bad, borderRadius: 12, padding: 12, marginBottom: 14 }}>
            <Ionicons name="call" size={22} color="#fff" />
            <T color="#fff" style={{ flex: 1, marginLeft: 10, fontWeight: '600' }}>{t('em_call108')}</T>
          </View>
          <Btn compact kind="ghost" icon="arrow-back" title="Not an emergency? Go back" onPress={leaveEmergency} style={{ alignSelf: 'flex-start', marginBottom: 12 }} />
          {EMERGENCY_REASONS.map((r) => {
            const on = reason === r.key;
            return (
              <Pressable key={r.key} onPress={() => setReason(r.key)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                style={{ flexDirection: 'row', alignItems: 'center', padding: 12, marginBottom: 8, borderRadius: 12, borderWidth: 2, borderColor: on ? colors.bad : colors.line, backgroundColor: on ? colors.surface : colors.glass }}>
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? colors.bad : colors.muted} />
                <Ionicons name={r.icon} size={20} color={colors.bad} style={{ marginHorizontal: 10 }} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '700' }}>{t(`em_${r.key}`)}</T>
                  <T k="small" color={colors.muted}>{t(`emd_${r.key}`)}</T>
                </View>
                <Badge tone={r.level === 1 ? 'bad' : 'warn'} label={t(`em_level${r.level}`)} />
              </Pressable>
            );
          })}
        </>
      )}

      {!!specialties && (
        <>
          <SectionTitle>Suggested doctors</SectionTitle>
          <T k="small" color={colors.muted} style={{ marginBottom: 10 }}>Suggestions follow simple rules and are not a diagnosis. The doctor will decide.</T>
          {!!chosen?.caution && !emergency && (
            <Card tone="bad"><T color={colors.bad} style={{ fontWeight: '700' }}>If it is sudden or severe, use the emergency button above.</T></Card>
          )}
          {emergency && (
            <Pressable onPress={() => setAck((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: ack }} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
              <Ionicons name={ack ? 'checkbox' : 'square-outline'} size={26} color={ack ? colors.bad : colors.muted} />
              <T style={{ flex: 1, marginLeft: 10 }}>{t('em_confirm')}</T>
            </Pressable>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            {matches.map((d, i) => (
              <DoctorQueue key={d.id} doctor={d} best={i === 0 && matches.length > 1 && suggested.length > 0} t={t} held={held.includes(d.id)}
                emergency={emergency} disabled={emergency && !ack} onBook={() => onBook(d.id, emergency ? reason : null)} />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

/** A suggested doctor with their live queue and the button that books them. */
function DoctorQueue({ doctor, best, emergency, held, disabled, onBook, t }) {
  const { q, error, reload } = useQueue(doctor.id);
  const [busy, setBusy] = useState(false);
  const away = q?.availability.current;
  const book = async () => { setBusy(true); try { await onBook(); } finally { setBusy(false); } };

  return (
    <Card wrapStyle={{ flexGrow: 1, flexBasis: 290 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Avatar name={doctor.name.replace('Dr. ', '')} dim={46} />
        <View style={{ flex: 1, marginLeft: 12 }}>
          <T k="h">{doctor.name}</T>
          <T color={colors.primary} style={{ fontWeight: '700' }}>{doctor.specialty}</T>
          <T k="small" color={colors.muted}>{doctor.room}</T>
        </View>
        {best && <Badge tone="ok" icon="star" label="Best match" />}
      </View>
      <T k="small" color={colors.muted} style={{ marginTop: 8 }}>{TREATS[doctor.specialty] ?? ''}</T>

      {!!away && (
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.warnSoft, borderRadius: 10, padding: 10, marginTop: 10 }}>
          <Ionicons name={reasonIcon(away.reason)} size={18} color={colors.warn} />
          <T k="small" color={colors.warn} style={{ flex: 1, marginLeft: 8, fontWeight: '700' }}>{t('away_until', { time: fmtTime(away.endsAt), m: minutesFromNow(away.endsAt) })}</T>
        </View>
      )}

      {!q && !!error && <LoadError error={error} onRetry={reload} />}

      {!!q && (
        <View style={{ marginTop: 12, borderTopWidth: 1, borderColor: colors.line, paddingTop: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <T k="label" color={colors.muted}>{t('waiting_list')}</T>
            <Badge tone="info" icon="people" label={`${q.waiting.length} waiting`} />
          </View>
          {q.waiting.length === 0 && <T k="small" color={colors.muted}>Nobody is waiting right now.</T>}
          {q.waiting.map((w) => (
            <View key={w.tokenId} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
              <T k="small">{`#${w.number} ${w.patientName.split(' ')[0]}`}</T>
              <T k="small" color={colors.muted}>{`~${w.etaMinutes} min`}</T>
            </View>
          ))}
        </View>
      )}

      {held ? (
        <T color={emergency ? colors.bad : colors.ok} style={{ marginTop: 12, fontWeight: '700', textAlign: 'center' }}>{emergency ? 'You already have a token with this doctor. For an emergency, go to the front desk now.' : 'You already have a token with this doctor'}</T>
      ) : (
        <Btn kind={emergency ? 'emergency' : 'primary'} icon={emergency ? 'alert-circle' : 'ticket'} title={emergency ? t('em_join') : t('get_token')} onPress={book} disabled={disabled || busy} />
      )}
    </Card>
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

const hero = { borderRadius: radius.lg, padding: 22, marginBottom: 14 };
