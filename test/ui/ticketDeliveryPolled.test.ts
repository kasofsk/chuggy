import assert from "node:assert/strict";
import test from "node:test";

import { actionReachAncestryDefaults } from "../../src/interpreter/actionReachAncestry.ts";
import { ticketActionReachAnswerSecsMax } from "../../src/interpreter/ticketActionReach.ts";
import { apiTimeoutMsDefault } from "../../ui/chuggy-ui/app/core/apiRequest.ts";
import { ticketDeliveryPolledMs } from "../../ui/chuggy-ui/app/core/ticketDelivery.ts";

test("the console asks for a ticket's action reach as often as the server would ask again of a commit it could not weigh", () => {
  assert.equal(
    ticketDeliveryPolledMs,
    actionReachAncestryDefaults.undecidedWaitSecs * 1000,
  );
});

test("a ticket's action reach is answered before the console gives up on the read", () => {
  assert.ok(ticketActionReachAnswerSecsMax * 1000 < apiTimeoutMsDefault);
});
