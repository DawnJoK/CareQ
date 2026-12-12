// Tiny i18n (English / Malayalam / Hindi). Machine-assisted strings: have a native speaker review medical wording before real use.
import { getLocales } from 'expo-localization';

export const LANGS = {
  en: { label: 'EN', speech: 'en-IN' },
  ml: { label: 'മലയാളം', speech: 'ml-IN' },
  hi: { label: 'हिन्दी', speech: 'hi-IN' },
};

const D = {
  en: {
    tab_queue: 'Queue', tab_meds: 'Medicines', tab_labs: 'Lab reports', live_queue: 'Live queue', now_serving: 'Now serving',
    your_token: 'Your token', ahead: '{n} ahead of you', est_wait: 'Estimated wait: about {m} min', leave_in: 'Leave home in about {m} min',
    come_now: 'Please come to the clinic now', get_token: 'Get my token for this doctor', your_turn: "It's your turn. Please go to {room}",
    waiting_list: 'Waiting list', read_aloud: 'Read aloud', voice_on: 'Voice on', voice_off: 'Voice off', todays_meds: "Today's medicines",
    morning: 'Morning', afternoon: 'Afternoon', night: 'Night', took_it: 'I took it', taken_today: 'Taken today', refill_soon: 'Refill soon: {med}',
    days_left: 'Only {d} day(s) of tablets left', remind_me: 'Remind me on this device', test_reminder: 'Send a test reminder',
    lab_reports: 'Lab reports', book_followup: 'Book follow-up with doctor', report_ready: 'Your report is ready',
    book_title: 'Join the queue', book_routine: 'Routine visit', book_emergency: 'Emergency', em_call108: 'If someone\'s life is in danger, call 108 or go to the nearest emergency room now. This app cannot replace emergency services.',
    em_pick: 'What is the emergency?', em_confirm: 'I confirm this is an emergency. The care team will review my request.', em_join: 'Join queue as emergency', em_level1: 'Immediate', em_level2: 'Urgent',
    em_registered: 'Your emergency request was sent to the care team. If your life is in danger, call 108 now.', triage_confirmed: 'The care team confirmed your priority. Please stay close to the consultation room.',
    triage_downgraded: 'The care team placed you in the regular queue. If you feel worse, tell the front desk or call 108.', em_status_pending: 'The care team is reviewing your emergency request', em_status_confirmed: 'Priority confirmed by the care team', em_status_downgraded: 'Moved to the regular queue by the care team', em_priority: 'Priority',
    em_chest_pain: 'Chest pain or pressure', em_breathing: 'Severe difficulty breathing', em_stroke: 'Stroke signs', em_unconscious: 'Fainting, unconsciousness or seizure', em_bleeding: 'Heavy bleeding', em_allergy: 'Severe allergic reaction', em_infant_fever: 'High fever in a baby under 3 months', em_injury: 'Serious injury or suspected fracture', em_pregnancy: 'Pregnancy emergency', em_diabetic: 'Very high or low blood sugar with confusion',
    emd_chest_pain: 'Pain, tightness or pressure in the chest, maybe spreading to the arm or jaw', emd_breathing: 'Cannot speak full sentences, gasping, or blue lips', emd_stroke: 'Face drooping, arm weakness or slurred speech', emd_unconscious: 'Passed out, not responding, or fitting', emd_bleeding: 'Bleeding that does not stop with firm pressure', emd_allergy: 'Swelling of the face or throat, trouble breathing after a sting, food or medicine', emd_infant_fever: 'Temperature of 38°C (100.4°F) or higher in a very young baby', emd_injury: 'Deep wound, head injury, or a limb that looks deformed', emd_pregnancy: 'Heavy bleeding, severe pain, or the baby has stopped moving', emd_diabetic: 'Confused, very drowsy or sweating with a known high or low reading',
    em_doctor_away: 'This doctor is away right now. For an emergency, go to the front desk at once or choose a doctor who is available.', upcoming_appts: 'Upcoming appointments', choose_doctor: 'Choose a doctor', reason_rounds: 'on rounds', reason_break: 'on a short break', reason_meal: 'on a meal break', reason_emergency: 'attending an emergency', reason_surgery: 'in surgery', reason_meeting: 'in a meeting', reason_other: 'briefly unavailable',
    doctor_delay: '{doctor} is {reason} until about {time}. Your wait is now about {m} min.', doctor_scheduled: '{doctor} will be {reason} from {from} to {time} today.', doctor_back: '{doctor} is back and consultations have resumed.',
    away_until: 'Back about {time} (in {m} min)', updated_by: 'Updated by {name}', upcoming_break: 'Later today: {reason}, {from} to {time}',
    tab_record: 'My record', tab_clinic_queue: 'Queue control', tab_patients: 'Patients', hello: 'Hello, {name}', reminders_set: 'Daily reminders set ({n})', reminders_web: 'Reminders set for {n} times a day. In a browser they ring while this page stays open.',
  },
  ml: {
    tab_queue: 'ക്യൂ', tab_meds: 'മരുന്നുകൾ', tab_labs: 'ലാബ് റിപ്പോർട്ട്', live_queue: 'തത്സമയ ക്യൂ', now_serving: 'ഇപ്പോൾ വിളിക്കുന്നത്',
    your_token: 'നിങ്ങളുടെ ടോക്കൺ', ahead: 'നിങ്ങൾക്ക് മുന്നിൽ {n} പേർ', est_wait: 'കണക്കാക്കിയ കാത്തിരിപ്പ്: ഏകദേശം {m} മിനിറ്റ്',
    leave_in: 'ഏകദേശം {m} മിനിറ്റിനുള്ളിൽ വീട്ടിൽ നിന്ന് ഇറങ്ങുക', come_now: 'ദയവായി ഇപ്പോൾ ക്ലിനിക്കിലേക്ക് വരൂ',
    get_token: 'ഈ ഡോക്ടറുടെ ടോക്കൺ എടുക്കുക', your_turn: 'നിങ്ങളുടെ ഊഴമാണ്. ദയവായി {room} ലേക്ക് പോകൂ', waiting_list: 'കാത്തിരിപ്പ് പട്ടിക',
    read_aloud: 'ഉറക്കെ വായിക്കുക', voice_on: 'ശബ്ദം ഓൺ', voice_off: 'ശബ്ദം ഓഫ്', todays_meds: 'ഇന്നത്തെ മരുന്നുകൾ', morning: 'രാവിലെ',
    afternoon: 'ഉച്ചയ്ക്ക്', night: 'രാത്രി', took_it: 'കഴിച്ചു', taken_today: 'ഇന്ന് കഴിച്ചു', refill_soon: 'ഉടൻ വീണ്ടും വാങ്ങുക: {med}',
    days_left: '{d} ദിവസത്തേക്കുള്ള ഗുളികകൾ മാത്രം ബാക്കി', remind_me: 'ഈ ഉപകരണത്തിൽ ഓർമ്മിപ്പിക്കുക',
    test_reminder: 'ഒരു പരീക്ഷണ ഓർമ്മപ്പെടുത്തൽ അയയ്ക്കുക', lab_reports: 'ലാബ് റിപ്പോർട്ടുകൾ',
    book_followup: 'ഡോക്ടറുമായി ഫോളോ-അപ്പ് ബുക്ക് ചെയ്യുക', report_ready: 'നിങ്ങളുടെ റിപ്പോർട്ട് തയ്യാറാണ്',
    book_title: 'ക്യൂവിൽ ചേരൂ', book_routine: 'സാധാരണ സന്ദർശനം', book_emergency: 'അടിയന്തരം', em_call108: 'ജീവന് അപകടമുണ്ടെങ്കിൽ ഉടൻ 108 വിളിക്കുക അല്ലെങ്കിൽ അടുത്തുള്ള അത്യാഹിത വിഭാഗത്തിലേക്ക് പോകുക. ഈ ആപ്പ് അടിയന്തര സേവനങ്ങൾക്ക് പകരമാകില്ല.',
    em_pick: 'എന്താണ് അടിയന്തരാവസ്ഥ?', em_confirm: 'ഇത് ഒരു അടിയന്തരാവസ്ഥയാണെന്ന് ഞാൻ സ്ഥിരീകരിക്കുന്നു. കെയർ ടീം എന്റെ അഭ്യർത്ഥന പരിശോധിക്കും.', em_join: 'അടിയന്തരമായി ക്യൂവിൽ ചേരൂ', em_level1: 'ഉടൻ', em_level2: 'വേഗത്തിൽ',
    em_registered: 'നിങ്ങളുടെ അടിയന്തര അഭ്യർത്ഥന കെയർ ടീമിന് അയച്ചു. ജീവന് അപകടമുണ്ടെങ്കിൽ ഉടൻ 108 വിളിക്കുക.', triage_confirmed: 'കെയർ ടീം നിങ്ങളുടെ മുൻഗണന സ്ഥിരീകരിച്ചു. ദയവായി പരിശോധനാ മുറിക്ക് സമീപം തുടരുക.',
    triage_downgraded: 'കെയർ ടീം നിങ്ങളെ സാധാരണ ക്യൂവിൽ ഉൾപ്പെടുത്തി. സുഖം കുറഞ്ഞാൽ ഫ്രണ്ട് ഡെസ്കിനോട് പറയുക അല്ലെങ്കിൽ 108 വിളിക്കുക.', em_status_pending: 'കെയർ ടീം നിങ്ങളുടെ അടിയന്തര അഭ്യർത്ഥന പരിശോധിക്കുന്നു', em_status_confirmed: 'കെയർ ടീം മുൻഗണന സ്ഥിരീകരിച്ചു', em_status_downgraded: 'കെയർ ടീം സാധാരണ ക്യൂവിലേക്ക് മാറ്റി', em_priority: 'മുൻഗണന',
    em_chest_pain: 'നെഞ്ചുവേദന അല്ലെങ്കിൽ ഭാരം', em_breathing: 'കഠിനമായ ശ്വാസതടസ്സം', em_stroke: 'പക്ഷാഘാത ലക്ഷണങ്ങൾ', em_unconscious: 'ബോധക്ഷയം, അബോധാവസ്ഥ അല്ലെങ്കിൽ അപസ്മാരം', em_bleeding: 'അമിത രക്തസ്രാവം', em_allergy: 'കഠിനമായ അലർജി', em_infant_fever: '3 മാസത്തിൽ താഴെയുള്ള കുഞ്ഞിന് കടുത്ത പനി', em_injury: 'ഗുരുതരമായ പരിക്ക് അല്ലെങ്കിൽ ഒടിവ് സംശയം', em_pregnancy: 'ഗർഭകാല അടിയന്തരാവസ്ഥ', em_diabetic: 'ഗുരുതരമായി കൂടിയതോ കുറഞ്ഞതോ ആയ പഞ്ചസാരയും ആശയക്കുഴപ്പവും',
    em_doctor_away: 'ഈ ഡോക്ടർ ഇപ്പോൾ ലഭ്യമല്ല. അടിയന്തരാവസ്ഥയിൽ ഉടൻ ഫ്രണ്ട് ഡെസ്കിൽ പോകുക അല്ലെങ്കിൽ ലഭ്യമായ ഒരു ഡോക്ടറെ തിരഞ്ഞെടുക്കുക.', upcoming_appts: 'വരാനിരിക്കുന്ന അപ്പോയിന്റ്മെന്റുകൾ', choose_doctor: 'ഡോക്ടറെ തിരഞ്ഞെടുക്കുക', reason_rounds: 'റൗണ്ട്സിലാണ്', reason_break: 'ഒരു ചെറിയ ഇടവേളയിലാണ്', reason_meal: 'ഭക്ഷണ ഇടവേളയിലാണ്', reason_emergency: 'ഒരു അടിയന്തര കേസിലാണ്', reason_surgery: 'ശസ്ത്രക്രിയയിലാണ്', reason_meeting: 'മീറ്റിംഗിലാണ്', reason_other: 'താൽക്കാലികമായി ലഭ്യമല്ല',
    doctor_delay: '{doctor} {reason}, ഏകദേശം {time} വരെ. നിങ്ങളുടെ കാത്തിരിപ്പ് ഇപ്പോൾ ഏകദേശം {m} മിനിറ്റ്.', doctor_scheduled: '{doctor} ഇന്ന് {from} മുതൽ {time} വരെ {reason}.', doctor_back: '{doctor} തിരിച്ചെത്തി, പരിശോധന പുനരാരംഭിച്ചു.',
    away_until: 'ഏകദേശം {time} ന് തിരിച്ചെത്തും ({m} മിനിറ്റിൽ)', updated_by: '{name} അപ്ഡേറ്റ് ചെയ്തു', upcoming_break: 'ഇന്ന് പിന്നീട്: {reason}, {from} മുതൽ {time} വരെ',
    tab_record: 'എന്റെ രേഖ', tab_clinic_queue: 'ക്യൂ നിയന്ത്രണം', tab_patients: 'രോഗികൾ', hello: 'നമസ്കാരം, {name}', reminders_set: 'ദിവസേനയുള്ള ഓർമ്മപ്പെടുത്തലുകൾ സജ്ജമാക്കി ({n})', reminders_web: 'ദിവസം {n} തവണ ഓർമ്മപ്പെടുത്തൽ സജ്ജമാക്കി. ബ്രൗസറിൽ ഈ പേജ് തുറന്നിരിക്കുമ്പോൾ മാത്രം.',
  },
  hi: {
    tab_queue: 'कतार', tab_meds: 'दवाइयाँ', tab_labs: 'लैब रिपोर्ट', live_queue: 'लाइव कतार', now_serving: 'अभी बुलाया जा रहा है',
    your_token: 'आपका टोकन', ahead: 'आपसे पहले {n} लोग', est_wait: 'अनुमानित प्रतीक्षा: लगभग {m} मिनट', leave_in: 'लगभग {m} मिनट में घर से निकलें',
    come_now: 'कृपया अभी क्लिनिक आइए', get_token: 'इस डॉक्टर के लिए टोकन लें', your_turn: 'आपकी बारी है। कृपया {room} जाइए',
    waiting_list: 'प्रतीक्षा सूची', read_aloud: 'ज़ोर से पढ़ें', voice_on: 'आवाज़ चालू', voice_off: 'आवाज़ बंद', todays_meds: 'आज की दवाइयाँ',
    morning: 'सुबह', afternoon: 'दोपहर', night: 'रात', took_it: 'मैंने ले ली', taken_today: 'आज ले ली', refill_soon: 'जल्द ही दोबारा लें: {med}',
    days_left: 'केवल {d} दिन की गोलियाँ बची हैं', remind_me: 'इस डिवाइस पर याद दिलाएँ', test_reminder: 'टेस्ट रिमाइंडर भेजें',
    lab_reports: 'लैब रिपोर्ट', book_followup: 'डॉक्टर के साथ फॉलो-अप बुक करें', report_ready: 'आपकी रिपोर्ट तैयार है',
    book_title: 'कतार में शामिल हों', book_routine: 'सामान्य विज़िट', book_emergency: 'आपातकाल', em_call108: 'यदि किसी की जान खतरे में है तो तुरंत 108 पर कॉल करें या निकटतम आपातकालीन कक्ष जाएँ। यह ऐप आपातकालीन सेवाओं का विकल्प नहीं है।',
    em_pick: 'आपातकाल क्या है?', em_confirm: 'मैं पुष्टि करता/करती हूँ कि यह आपातकाल है। केयर टीम मेरे अनुरोध की समीक्षा करेगी।', em_join: 'आपातकाल के रूप में कतार में शामिल हों', em_level1: 'तत्काल', em_level2: 'ज़रूरी',
    em_registered: 'आपका आपातकालीन अनुरोध केयर टीम को भेज दिया गया है। यदि जान खतरे में है तो तुरंत 108 पर कॉल करें।', triage_confirmed: 'केयर टीम ने आपकी प्राथमिकता की पुष्टि की है। कृपया परामर्श कक्ष के पास रहें।',
    triage_downgraded: 'केयर टीम ने आपको सामान्य कतार में रखा है। तबीयत बिगड़े तो फ्रंट डेस्क को बताएँ या 108 पर कॉल करें।', em_status_pending: 'केयर टीम आपके आपातकालीन अनुरोध की समीक्षा कर रही है', em_status_confirmed: 'केयर टीम ने प्राथमिकता की पुष्टि की', em_status_downgraded: 'केयर टीम ने सामान्य कतार में रखा है', em_priority: 'प्राथमिकता',
    em_chest_pain: 'सीने में दर्द या दबाव', em_breathing: 'सांस लेने में गंभीर कठिनाई', em_stroke: 'स्ट्रोक के लक्षण', em_unconscious: 'बेहोशी या दौरा', em_bleeding: 'भारी रक्तस्राव', em_allergy: 'गंभीर एलर्जी प्रतिक्रिया', em_infant_fever: '3 महीने से छोटे शिशु को तेज़ बुखार', em_injury: 'गंभीर चोट या फ्रैक्चर का संदेह', em_pregnancy: 'गर्भावस्था में आपात स्थिति', em_diabetic: 'बहुत ऊँची या नीची शुगर के साथ भ्रम',
    em_doctor_away: 'यह डॉक्टर अभी उपलब्ध नहीं हैं। आपात स्थिति में तुरंत फ्रंट डेस्क पर जाएँ या उपलब्ध डॉक्टर चुनें।', upcoming_appts: 'आने वाले अपॉइंटमेंट', choose_doctor: 'डॉक्टर चुनें', reason_rounds: 'राउंड पर हैं', reason_break: 'थोड़े ब्रेक पर हैं', reason_meal: 'भोजन अवकाश पर हैं', reason_emergency: 'आपात मामले में हैं', reason_surgery: 'सर्जरी में हैं', reason_meeting: 'मीटिंग में हैं', reason_other: 'कुछ देर के लिए उपलब्ध नहीं हैं',
    doctor_delay: '{doctor} {reason}, लगभग {time} तक। आपकी प्रतीक्षा अब लगभग {m} मिनट है।', doctor_scheduled: '{doctor} आज {from} से {time} तक {reason}।', doctor_back: '{doctor} वापस आ गए हैं और परामर्श फिर शुरू हो गया है।',
    away_until: 'लगभग {time} तक लौटेंगे ({m} मिनट में)', updated_by: '{name} ने अपडेट किया', upcoming_break: 'आज बाद में: {reason}, {from} से {time}',
    tab_record: 'मेरा रिकॉर्ड', tab_clinic_queue: 'कतार नियंत्रण', tab_patients: 'मरीज़', hello: 'नमस्ते, {name}', reminders_set: 'रोज़ के रिमाइंडर सेट हो गए ({n})', reminders_web: 'दिन में {n} बार के रिमाइंडर सेट हुए। ब्राउज़र में ये तभी बजेंगे जब यह पेज खुला हो।',
  },
};

export function translate(lang, key, vars = {}) {
  const s = (D[lang] && D[lang][key]) || D.en[key] || key;
  return s.replace(/\{(\w+)\}/g, (_m, k) => (vars[k] ?? ''));
}

export function detectLang() {
  try { const code = getLocales()?.[0]?.languageCode; return LANGS[code] ? code : 'en'; } catch { return 'en'; }
}

/** Localised text for a push notification (backend messages are English; rebuild from structured fields). */
export function describePush(m, lang) {
  const t = (k, v) => translate(lang, k, v);
  if (lang === 'en' && m.message) return m.message;
  switch (m.type) {
    case 'YOUR_TURN': return t('your_turn', { room: m.room ?? '' });
    case 'NEXT_IN_LINE': return t('ahead', { n: 0 });
    case 'NEAR_TURN': case 'QUEUE_UPDATE': return `${t('ahead', { n: m.ahead })}. ${t('est_wait', { m: m.etaMinutes })}`;
    case 'REPORT_READY': return t('report_ready');
    case 'DOCTOR_DELAY': return t('doctor_delay', { doctor: m.doctorName, reason: t(`reason_${m.reason}`), time: fmtTime(m.until), m: m.etaMinutes });
    case 'DOCTOR_SCHEDULED': return t('doctor_scheduled', { doctor: m.doctorName, reason: t(`reason_${m.reason}`), from: fmtTime(m.from), time: fmtTime(m.until) });
    case 'DOCTOR_BACK': return t('doctor_back', { doctor: m.doctorName });
    case 'EMERGENCY_REGISTERED': return t('em_registered');
    case 'TRIAGE_UPDATE': return m.status === 'confirmed' ? t('triage_confirmed') : t('triage_downgraded');
    default: return m.message ?? '';
  }
}

/** Reasons a doctor can be away, with a sensible default length (minutes) and icon. Shared by patient and clinician screens. */
export const AVAILABILITY_REASONS = [
  { key: 'rounds', icon: 'walk', mins: 30 }, { key: 'break', icon: 'cafe', mins: 15 }, { key: 'meal', icon: 'restaurant', mins: 30 },
  { key: 'emergency', icon: 'alert-circle', mins: 20 }, { key: 'surgery', icon: 'cut', mins: 60 }, { key: 'meeting', icon: 'people', mins: 30 },
  { key: 'other', icon: 'time', mins: 15 },
];
export const reasonIcon = (key) => (AVAILABILITY_REASONS.find((r) => r.key === key) ?? AVAILABILITY_REASONS[6]).icon;
/** Date/time in the reader's language (English keeps the device's own format). */
export const fmtDate = (iso, lang = 'en', opts = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(iso).toLocaleString(lang === 'en' ? undefined : `${lang}-IN`, opts);
export const fmtTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const minutesFromNow = (iso) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 60000));

/** Recognised emergency reasons patients can choose from (keys match the backend). level 1 = immediate, 2 = urgent. */
export const EMERGENCY_REASONS = [
  { key: 'chest_pain', icon: 'heart', level: 1 }, { key: 'breathing', icon: 'cloud', level: 1 }, { key: 'stroke', icon: 'flash', level: 1 },
  { key: 'unconscious', icon: 'moon', level: 1 }, { key: 'bleeding', icon: 'water', level: 1 }, { key: 'allergy', icon: 'warning', level: 1 },
  { key: 'infant_fever', icon: 'thermometer', level: 2 }, { key: 'injury', icon: 'bandage', level: 2 }, { key: 'pregnancy', icon: 'woman', level: 2 }, { key: 'diabetic', icon: 'pulse', level: 2 },
];
