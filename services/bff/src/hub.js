/** Fan-out hub: maps websocket clients to the patients / doctor boards they subscribe to. */
export class Hub {
  constructor() { this.clients = new Set(); }
  add(ws) { const c = { ws, patientId: null, doctorIds: new Set(), staff: false }; this.clients.add(c); return c; }
  remove(c) { this.clients.delete(c); }
  /** Returns the number of clients the notification was delivered to. */
  dispatch(n) {
    let sent = 0;
    for (const c of this.clients) {
      let wanted;
      if (n.type === 'EMERGENCY_ALERT') wanted = c.staff; // medical detail: clinic staff only
      else wanted = (n.patientId != null && c.patientId === n.patientId) || (n.type === 'QUEUE_BOARD' && c.doctorIds.has(n.doctorId));
      if (wanted && c.ws.readyState === 1) { c.ws.send(JSON.stringify(n)); sent++; }
    }
    return sent;
  }
}
