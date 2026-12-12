// Micro-frontend registry. The shell knows MFEs only by manifest + a loader (each MFE is its own package).
// `roles` decides who sees an entry in the navigation (the backend enforces the same rules independently).
//
// Bundling note: Metro's split chunks (dynamic import()) do not resolve in production web exports of this npm-workspaces
// monorepo ("Requiring unknown module"), so each MFE is resolved with a synchronous require() on first use and ships in
// the same bundle. Sections therefore open instantly, with no network round trip. The registry is still the seam:
// swap `get` for a Re.Pack / Module Federation remote to deploy an MFE independently.
const entry = (id, roles, tKey, icon, get) => {
  let cached;
  return { id, roles, tKey, icon, preload: () => Promise.resolve(), get Component() { cached = cached ?? get(); return cached; } };
};

export const MFES = [
  entry('queue', ['patient'], 'tab_queue', 'people', () => require('@careq/mfe-queue').default),
  entry('prescriptions', ['patient'], 'tab_meds', 'medkit', () => require('@careq/mfe-prescriptions').default),
  entry('labs', ['patient'], 'tab_labs', 'flask', () => require('@careq/mfe-labs').default),
  entry('record', ['patient'], 'tab_record', 'document-text', () => require('@careq/mfe-records').PatientRecord),
  entry('clinic-queue', ['doctor', 'nurse'], 'tab_clinic_queue', 'git-network', () => require('@careq/mfe-clinic-queue').default),
  entry('patients', ['doctor', 'nurse'], 'tab_patients', 'folder-open', () => require('@careq/mfe-records').ClinicianPatients),
];

export const homeFor = (role) => (role === 'patient' ? 'queue' : 'clinic-queue');
