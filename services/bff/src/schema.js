export const typeDefs = /* GraphQL */ `
  type Doctor { id: Int! name: String! specialty: String! room: String! avgConsultMin: Float }
  type User { id: Int! role: String! name: String! doctorId: Int doctorIds: [Int!]! }
  type AuthPayload { token: String! expiresAt: String! user: User! }
  type PatientSummary { id: Int! name: String! age: Int cardNumber: String! }

  type NewPatient { patient: PatientSummary! pin: String! }

  type QueueEntry {
    tokenId: Int! number: Int! patientId: Int! patientName: String!
    priority: Boolean! emergencyReason: String triageLevel: Int triageStatus: String
    ahead: Int! etaMinutes: Int! leaveInMinutes: Int!
  }
  type NowServing { tokenId: Int! number: Int! }
  type AvailabilityBlock { id: Int! doctorId: Int! reason: String! note: String startsAt: String! endsAt: String! setBy: String! setByRole: String! }
  type Availability { state: String! current: AvailabilityBlock upcoming: [AvailabilityBlock!]! }
  type QueueView { doctor: Doctor! avgConsultMin: Float! nowServing: NowServing waiting: [QueueEntry!]! availability: Availability! generatedAt: String! }

  type MyToken { tokenId: Int! number: Int! status: String! doctorId: Int! doctorName: String! room: String! emergencyReason: String triageStatus: String }
  type Appointment { id: Int! slotStart: String! reason: String status: String! doctorName: String! specialty: String! }

  type Prescription {
    id: Int! medicine: String! dosage: String! morning: Boolean! afternoon: Boolean! night: Boolean!
    withFood: Boolean! pillsRemaining: Int! daysLeft: Int! refillAlert: Boolean! doctorName: String!
  }
  type Checkin { prescriptionId: Int! slot: String! taken: Boolean! date: String! }

  type LabValue { name: String! value: Float! unit: String status: String! range: String }
  type LabReport { id: ID! testName: String! summary: String! values: [LabValue!]! createdAt: String! hasAlerts: Boolean! }

  type Vital {
    id: Int! recordedAt: String! recordedBy: String! bpSystolic: Int bpDiastolic: Int pulse: Int spo2: Int tempC: Float weightKg: Float
  }
  type VisitNote { id: Int! createdAt: String! author: String! note: String! }
  type AccessEntry { at: String! actor: String! role: String! action: String! }

  input LabValueInput { name: String! value: Float! }
  input VitalInput { bpSystolic: Int bpDiastolic: Int pulse: Int spo2: Int tempC: Float weightKg: Float }
  input PrescriptionInput {
    medicine: String! dosage: String! pills: Int! morning: Boolean! afternoon: Boolean! night: Boolean! withFood: Boolean!
  }

  type Query {
    me: User!
    doctors: [Doctor!]!
    queue(doctorId: Int!): QueueView!
    searchPatients(q: String): [PatientSummary!]!
    patient(id: Int!): PatientSummary!
    myTokens(patientId: Int!): [MyToken!]!
    appointments(patientId: Int!): [Appointment!]!
    prescriptions(patientId: Int!): [Prescription!]!
    todaysCheckins(patientId: Int!): [Checkin!]!
    labReports(patientId: Int!): [LabReport!]!
    vitals(patientId: Int!): [Vital!]!
    visitNotes(patientId: Int!): [VisitNote!]!
    accessLog(patientId: Int!): [AccessEntry!]!
  }

  type Mutation {
    login(type: String!, id: String!, secret: String!): AuthPayload!
    takeToken(doctorId: Int!, patientId: Int, priority: Boolean = false, emergencyReason: String): MyToken!
    registerPatient(name: String!, age: Int!, phone: String): NewPatient!
    resetPatientPin(patientId: Int!): NewPatient!
    reviewEmergency(tokenId: Int!, confirm: Boolean!): Boolean!
    advanceQueue(doctorId: Int!): NowServing
    markNoShow(tokenId: Int!): Boolean!
    bookAppointment(patientId: Int, doctorId: Int!, slotStart: String!, reason: String): Appointment!
    checkInMedication(prescriptionId: Int!, slot: String!, taken: Boolean = true): Boolean!
    uploadLabReport(patientId: Int!, testName: String!, values: [LabValueInput!]!): LabReport!
    recordVitals(patientId: Int!, input: VitalInput!): Boolean!
    addVisitNote(patientId: Int!, note: String!): Boolean!
    addPrescription(patientId: Int!, input: PrescriptionInput!): Boolean!
    setAvailability(doctorId: Int!, reason: String!, minutes: Int!, startsAt: String, note: String): AvailabilityBlock!
    extendAvailability(id: Int!, addMinutes: Int!): AvailabilityBlock!
    endAvailability(id: Int!): Boolean!
  }
`;
