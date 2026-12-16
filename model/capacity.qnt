module execution_capacity {
  type ExecutionStatus = Queued | Admitted | Launching | Running | Terminal | Cancelled
  type Entitlement = { reserved: int, maximum: int }

  type Execution = {
    id: int,
    project: int,
    ticket: int,
    task: int,
    account: int,
    sourceSeq: int,
    sourceEffect: int,
    status: ExecutionStatus
  }

  pure def ownsSlot(status: ExecutionStatus): bool = match status {
    | Admitted => true
    | Launching => true
    | Running => true
    | Queued => false
    | Terminal => false
    | Cancelled => false
  }

  pure def activeCount(xs: Set[Execution]): int =
    xs.filter(e => ownsSlot(e.status)).size()

  pure def accountActiveCount(xs: Set[Execution], account: int): int =
    xs.filter(e => e.account == account and ownsSlot(e.status)).size()

  pure def identityUnique(xs: Set[Execution]): bool =
    xs.forall(e =>
      xs.filter(other => and {
        other.project == e.project,
        other.ticket == e.ticket,
        other.task == e.task
      }).size() == 1)

  pure def provenanceWellFormed(xs: Set[Execution]): bool =
    xs.forall(e => e.project > 0 and e.sourceSeq > 0 and e.sourceEffect >= 0)

  pure def legalStatusMove(before: ExecutionStatus, after: ExecutionStatus, requirementNamed: bool): bool =
    match before {
      | Queued => after == Admitted or after == Cancelled or (after == Terminal and not(requirementNamed))
      | Admitted => after == Launching or after == Terminal or after == Cancelled
      | Launching => after == Running or after == Terminal or after == Cancelled
      | Running => after == Terminal or after == Cancelled
      | Terminal => after == Terminal
      | Cancelled => after == Cancelled
    }

  pure def reservationDeficit(
      entitlements: int -> Entitlement,
      xs: Set[Execution],
      account: int): int =
    val left = entitlements.get(account).reserved - accountActiveCount(xs, account)
    if (left > 0) left else 0

  pure def mayAdmit(
      cluster: int,
      entitlements: int -> Entitlement,
      xs: Set[Execution],
      e: Execution): bool = and {
    e.status == Queued,
    activeCount(xs) < cluster,
    accountActiveCount(xs, e.account) < entitlements.get(e.account).maximum
  }

  pure def preferredOver(
      entitlements: int -> Entitlement,
      xs: Set[Execution],
      left: Execution,
      right: Execution): bool =
    reservationDeficit(entitlements, xs, left.account) > 0 and
      reservationDeficit(entitlements, xs, right.account) == 0

  pure def capacitySafe(
      cluster: int,
      entitlements: int -> Entitlement,
      xs: Set[Execution]): bool = and {
    activeCount(xs) <= cluster,
    identityUnique(xs),
    provenanceWellFormed(xs),
    xs.forall(e => and {
        entitlements.get(e.account).reserved >= 0,
        entitlements.get(e.account).maximum >= entitlements.get(e.account).reserved,
        accountActiveCount(xs, e.account) <= entitlements.get(e.account).maximum
      })
  }
}
