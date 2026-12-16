module chuggy_identity {
  type InstallationId = str
  type TicketRef = { installation: InstallationId, ticket: int }
}
